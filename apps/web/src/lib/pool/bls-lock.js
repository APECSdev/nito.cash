// src/lib/pool/bls-lock.js
//
// The BLS pool's LOCK tx (the "refill", handoff §3) — the user's wallet signs a
// normal P2PKH tx that pre-creates the action's FIVE UTXOs:
//
//   out0  fuel0   — program locking, 30,000 sats, pool-category mutable NFT,
//                   commitment = the action tag SHA256(nf0_LE ‖ nf1_LE);
//                   a DEPOSIT's FT rides here (with the NFT — the live shape)
//   out1  fuel1   — same, 30,000 sats, tagged, no FT
//   out2  step    — program locking, 1,000 sats, TOKENLESS (its sats join the
//                   action fee; it carries the program's 3rd chunk)
//   out3  walkA   — the walkA P2SH32 locking, 2,000 sats
//   out4  walkB   — the walkB P2SH32 locking, 2,000 sats
//   out5  BCH change (+ out6 FT change when a deposit splits the supply UTXO)
//
// The lock spends the wallet's TWO blanks (re-issued as the tagged fuel) + a
// plain funding UTXO (+ the supply UTXO for deposits). The action may spend
// the lock's UNCONFIRMED outputs (first-seen wins; broadcast lock + action
// together). Port of the role-2 lock builder (role2-lock.js) to the BLS shape.
//
// ORACLE: the live UNSHIELD's lock 2369d12d… — the outputs reproduce
// byte-exact given the same tag/amounts/inputs (tests/unit/pool-bls-action.spec.js).

import {
    SigningSerializationTypeBCH,
    cashAddressToLockingBytecode,
    decodeTransaction,
    encodeDataPush,
    encodeTransactionBCH,
    generateSigningSerializationBCH,
    hash256,
    hexToBin,
    instantiateSecp256k1,
    instantiateSha256,
} from '@bitauth/libauth'
import { binToHex } from '@bitauth/libauth'

/* The BLS pool's fuel/step/walk sizing (handoff §3; chain-verified on the live locks). */
export const BLS_FUEL_SATS = 30000n
export const BLS_STEP_SATS = 1000n
export const BLS_WALK_SATS = 2000n

/* The reference lock sizes its fee against 100-byte P2PKH unlockings. */
export const BLS_LOCK_PLACEHOLDER_BYTES = 100

function toBigInt(value) {
    if (typeof value === 'bigint') return value
    if (typeof value === 'number') return BigInt(value)

    return BigInt(value ?? 0)
}

function tokenOf(utxo) {
    return utxo?.token || utxo?.token_data || null
}

function outpointOf(utxo) {
    return {
        outpointTransactionHash: typeof utxo.txid === 'string' ? hexToBin(utxo.txid) : utxo.txidBytes,
        outpointIndex: typeof utxo.txid === 'string' ? utxo.vout : utxo.vout,
        sequenceNumber: 0,
        unlockingBytecode: new Uint8Array(0),
    }
}

/**
 * Build + sign the BLS pool lock tx.
 *
 * @param pool            the registry pool entry (program lockings, walkLockings, assetCategory)
 * @param tag             the 32-B action tag SHA256(carrier[0..64]) (Uint8Array)
 * @param shield          the DEPOSIT's FT amount (0 for transfer/unshield)
 * @param fundingUtxo     the plain-BCH funding UTXO(s) ({ txid, vout, sats })
 * @param blanks          the wallet's TWO blank UTXOs ({ txid, vout, sats })
 * @param supplyUtxo      the FT supply UTXO (deposits only; { txid, vout, sats, amount })
 * @param changeAddress   the wallet's change address (CashAddress)
 * @param privateKey      the wallet's secp256k1 private key (Uint8Array)
 */
export async function buildBlsLock({
    pool,
    tag,
    shield = 0n,
    fundingUtxo,
    blanks,
    supplyUtxo = null,
    changeAddress,
    privateKey,
    publicKey,
    fuelSats = BLS_FUEL_SATS,
    stepSats = BLS_STEP_SATS,
    walkSats = BLS_WALK_SATS,
}) {
    if (!pool?.program?.lockingBytecode) throw new Error('bls-lock: pool program locking missing')
    if (!Array.isArray(pool.program?.walkLockings) || pool.program.walkLockings.length !== 2) throw new Error('bls-lock: the pool walk lockings are required')
    if (!tag || tag.length !== 32) throw new Error('bls-lock: a 32-byte action tag is required')
    if (!Array.isArray(blanks) || blanks.length !== 2) throw new Error('bls-lock: exactly TWO blanks are required')
    const fundingUtxos = Array.isArray(fundingUtxo) ? fundingUtxo : [fundingUtxo]
    if (fundingUtxos.length === 0 || !fundingUtxos[0]) throw new Error('bls-lock: a funding UTXO is required')

    const sha256 = await instantiateSha256()
    const secp = await instantiateSecp256k1()
    const categoryBytes = hexToBin(pool.assetCategory)
    const programLocking = hexToBin(pool.program.lockingBytecode)
    const changeLocking = cashAddressToLockingBytecode(changeAddress).bytecode
    const pub = publicKey || secp.derivePublicKeyCompressed(privateKey)
    if (typeof pub === 'string') throw new Error('bls-lock: public-key derivation failed: ' + pub)

    const deposit = toBigInt(shield)
    const supplyAmount = supplyUtxo ? toBigInt(tokenOf(supplyUtxo)?.amount) : 0n
    if (deposit > 0n && !supplyUtxo) throw new Error('bls-lock: a shield deposit needs a supply FT UTXO')
    if (deposit > 0n && supplyAmount < deposit) throw new Error('bls-lock: the supply UTXO is smaller than the deposit')

    const inputs = [...fundingUtxos.map(outpointOf), outpointOf(blanks[0]), outpointOf(blanks[1])]
    if (supplyUtxo) inputs.push(outpointOf(supplyUtxo))

    const outputs = [
        /* out0 — fuel0; a DEPOSIT's FT rides here (with the tagged NFT — the live shape). */
        {
            lockingBytecode: programLocking,
            valueSatoshis: toBigInt(fuelSats),
            token: { category: categoryBytes, amount: deposit, nft: { capability: 'mutable', commitment: tag } },
        },
        /* out1 — fuel1 (tagged, no FT). */
        {
            lockingBytecode: programLocking,
            valueSatoshis: toBigInt(fuelSats),
            token: { category: categoryBytes, amount: 0n, nft: { capability: 'mutable', commitment: tag } },
        },
        /* out2 — the TOKENLESS step (burn-by-omission; its sats join the fee). */
        { lockingBytecode: programLocking, valueSatoshis: toBigInt(stepSats) },
        /* out3/out4 — the walk-data UTXOs at the deployed P2SH32 walk lockings. */
        { lockingBytecode: hexToBin(pool.program.walkLockings[0]), valueSatoshis: toBigInt(walkSats) },
        { lockingBytecode: hexToBin(pool.program.walkLockings[1]), valueSatoshis: toBigInt(walkSats) },
        /* BCH change (filled after the fee is measured). */
        { lockingBytecode: changeLocking, valueSatoshis: 0n },
    ]
    const ftChange = supplyAmount - deposit
    if (ftChange > 0n) {
        outputs.push({ lockingBytecode: changeLocking, valueSatoshis: 1000n, token: { category: categoryBytes, amount: ftChange } })
    }

    const transaction = { version: 2, locktime: 0, inputs, outputs }
    const sources = [
        ...fundingUtxos.map((utxo) => ({ lockingBytecode: changeLocking, valueSatoshis: toBigInt(utxo.sats ?? utxo.value) })),
        ...[blanks[0], blanks[1]].map((utxo) => ({
            lockingBytecode: changeLocking,
            valueSatoshis: toBigInt(utxo.sats ?? utxo.value),
            token: { category: categoryBytes, amount: 0n, nft: { capability: 'mutable', commitment: new Uint8Array(0) } },
        })),
        ...(supplyUtxo ? [{
            lockingBytecode: changeLocking,
            valueSatoshis: toBigInt(supplyUtxo.sats ?? supplyUtxo.value),
            token: { category: categoryBytes, amount: supplyAmount },
        }] : []),
    ]

    /* Measure the signed size with 100-byte P2PKH placeholders (reference fee policy
       — 2 sat/B, the measured live-lock policy: the unshield's lock 2369d12d paid
       exactly 1,642 sats over 821 B). */
    const probe = {
        ...transaction,
        inputs: transaction.inputs.map((input) => ({ ...input, unlockingBytecode: new Uint8Array(BLS_LOCK_PLACEHOLDER_BYTES) })),
    }
    const probeFee = BigInt(encodeTransactionBCH(probe).length) * 2n
    const fixed = 2n * toBigInt(fuelSats) + toBigInt(stepSats) + 2n * toBigInt(walkSats) + (ftChange > 0n ? 1000n : 0n)
    const inSats = sources.reduce((sum, source) => sum + source.valueSatoshis, 0n)
    const change = inSats - fixed - probeFee
    if (change < 0n) throw new Error(`bls-lock: funding cannot cover the lock (short ${-change} sats)`)
    transaction.outputs[5].valueSatoshis = change

    /* Sign every input (Schnorr P2PKH, SIGHASH_ALL|FORKID over all outputs). */
    for (let i = 0; i < transaction.inputs.length; i += 1) {
        const serialization = generateSigningSerializationBCH(
            { inputIndex: i, sourceOutputs: sources, transaction },
            { coveredBytecode: changeLocking, signingSerializationType: Uint8Array.of(SigningSerializationTypeBCH.allOutputs) },
            sha256,
        )
        const digest = hash256(serialization, sha256)
        const signature = secp.signMessageHashSchnorr(privateKey, digest)
        if (typeof signature === 'string') throw new Error('bls-lock: Schnorr signing failed: ' + signature)
        transaction.inputs[i].unlockingBytecode = Uint8Array.from([
            ...encodeDataPush(Uint8Array.from([...signature, SigningSerializationTypeBCH.allOutputs])),
            ...encodeDataPush(pub),
        ])
    }

    const hex = binToHex(encodeTransactionBCH(transaction))
    const decoded = decodeTransaction(hexToBin(hex))
    if (typeof decoded === 'string') throw new Error('bls-lock: the lock does not decode: ' + decoded)
    const txid = binToHex(new Uint8Array(hash256(encodeTransactionBCH(transaction), sha256)).reverse())

    return {
        transaction,
        hex,
        txid,
        fee: probeFee,
        fuelSats: toBigInt(fuelSats),
        deposit,
        tag: binToHex(tag),
        /* the action's five prevout specs (buildBlsAction's prevouts object). */
        actionInputs: {
            inA: { txid, vout: 0, sats: Number(fuelSats), tag: binToHex(tag), ...(deposit > 0n ? { ftAmount: deposit.toString() } : {}) },
            inB: { txid, vout: 1, sats: Number(fuelSats), tag: binToHex(tag) },
            inStep: { txid, vout: 2, sats: Number(stepSats) },
            inWA: { txid, vout: 3, sats: Number(walkSats) },
            inWB: { txid, vout: 4, sats: Number(walkSats) },
        },
        carrierBytes: 201,
    }
}
