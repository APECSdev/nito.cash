// src/lib/pool/bls-action.js
//
// The BLS pool's SIX-INPUT signature-free action tx (the handoff §2 shape):
//
//   inputs  0/1  the TAGGED FUEL PAIR — program locking, mutable NFTs whose
//                commitments are SHA256(carrier[0..64]) = SHA256(nf0_LE ‖ nf1_LE)
//                of THIS action (the author-binding; a DEPOSIT's FT rides input 0)
//          2     the TOKENLESS STEP (its sats join the fee; carries the 3rd chunk)
//          3     the STATE NFT — 64-B commitment = LE32(noteRoot) ‖ nullSetRoot,
//                FT amount = the pool balance
//          4/5   walkA / walkB — the nullifier-SMT walk witnesses (P2SH32)
//   out0    the 201-B OP_RETURN carrier (nf0|nf1|cm0|cm1|cm2|newRoot|pv8|sign)
//   out1    the new STATE NFT (newRoot ‖ finalNullRoot, the new balance)
//   out2    UNSHIELD ONLY: the public payout (≥1,000 sats — the token dust floor)
//
// Port of pool-op-role2-bls.mjs's tx assembly; the witness encodings come from
// the vendored bench (bls/protocol.mjs prove + txPushes, bls/vm.mjs
// unlockingsFor). ORACLE: the live UNSHIELD 42d2d655… reproduces BYTE-EXACT
// from this builder given the same op + prevouts (tests/unit/pool-bls-action.spec.js).

import { binToHex, encodeDataPush, encodeTransactionBCH, hash256, hexToBin, instantiateSha256 } from '@bitauth/libauth'

import { fromSnarkjs } from './bls/math.mjs'
import { prove, txPushes } from './bls/protocol.mjs'
import { unlockingsFor } from './bls/vm.mjs'

/* the state NFT's sat value (the float that carries forward action to action). */
export const BLS_STATE_FLOAT = 10000n

/* the unshield payout's sat value (≥ the measured 1,000-sat token dust floor). */
export const BLS_PAYOUT_SATS = 1000n

/* the 3-out carrier payload: nf0|nf1|cm0|cm1|cm2|newRoot|pv(8)|sign(1), all
   limbs LE (port of pool-hook-bls.mjs carrierOf(…, 3) — pinned byte-exact by
   the live-action oracle). */
export function blsCarrierOf({ nf0, nf1, cm0, cm1, cm2, newRoot, pv, sign }) {
    const b = new Uint8Array(201)
    const put = (v, off, l) => {
        let x = BigInt(v)
        for (let i = 0; i < l; i += 1) {
            b[off + i] = Number(x & 0xffn)
            x >>= 8n
        }
    }
    put(nf0, 0, 32)
    put(nf1, 32, 32)
    put(cm0, 64, 32)
    put(cm1, 96, 32)
    put(cm2, 128, 32)
    put(newRoot, 160, 32)
    put(pv, 192, 8)
    put(sign, 200, 1)

    return b
}

/* LE32 of a field element (the VM-number form the carrier + commitments use). */
export const le32Of = (v) => {
    const b = new Uint8Array(32)
    let x = BigInt(v)
    for (let i = 0; i < 32; i += 1) {
        b[i] = Number(x & 0xffn)
        x >>= 8n
    }

    return b
}

const sha256Raw = async (bytes) => new Uint8Array((await instantiateSha256()).hash(bytes))

/**
 * Build the six-input action transaction.
 *
 * @param op        the proved op (the bls-op.json shape): covenant limbs,
 *                  publicSignals, proof, nullSet {nullSetRootBefore, midRoot,
 *                  sibsA, sibsB, finalNullRoot}, pv, sign, isDeposit.
 * @param pool      the registry pool entry (the program blobHex, the
 *                  trampolineRedeemHex, the walkScriptHex, the lockings).
 * @param prevouts  the action's six prevout specs: { inA, inB, inStep, inS,
 *                  inWA, inWB } — each { txid, vout, sats, tag?, ftAmount?,
 *                  commitment? } (the lock's outputs + the prior state NFT).
 * @param walletLockingHex  the payout destination locking (UNSHIELD only).
 * @param balanceBefore   the pool balance the state NFT carries (FT units).
 */
export async function buildBlsAction({ op, pool, prevouts, walletLockingHex, balanceBefore }) {
    const program = pool.program
    const R = hexToBin(program.trampolineRedeemHex)
    const blob = hexToBin(program.blobHex)

    /* the scenario limbs (LE hex → field elements) */
    const leBig = (hex) => BigInt('0x' + hex.match(/../g).reverse().join(''))
    const c = op.covenant
    const sc = {
        nf0: leBig(c.nf0), nf1: leBig(c.nf1),
        cm0: leBig(c.cm0), cm1: leBig(c.cm1), cm2: leBig(c.cm2),
        newRoot: leBig(c.newMerkleRoot),
        pv: BigInt(op.pv), sign: BigInt(op.sign),
    }

    /* the author-binding: the fuel tags MUST be this action's nullifier hash. */
    const opTag = binToHex(await sha256Raw(new Uint8Array([...hexToBin(c.nf0), ...hexToBin(c.nf1)])))
    for (const fuel of [prevouts.inA, prevouts.inB]) {
        if (fuel.tag !== opTag) throw new Error(`fuel tag ${fuel.tag?.slice(0, 16)}… != this op's nullifier hash ${opTag.slice(0, 16)}… (locked for another action)`)
    }

    /* the witness encodings (the vendored bench — pinned byte-exact vs live). */
    const fx = fromSnarkjs({ inputs: op.publicSignals, proof: op.proof })
    const w = prove(fx)
    const pushes = txPushes(w, blob)
    const programUnl = unlockingsFor(pushes, R)

    /* the walk unlockings: [midRoot, sibBlob, redeemA] / [sibBlob, redeemB]. */
    const push = (b) => [...encodeDataPush(Uint8Array.from(b))]
    const walkA = hexToBin(program.walkScriptHex[0])
    const walkB = hexToBin(program.walkScriptHex[1])
    const sibBlobA = new Uint8Array([...op.nullSet.sibsA.flatMap((h) => [...hexToBin(h)])])
    const sibBlobB = new Uint8Array([...op.nullSet.sibsB.flatMap((h) => [...hexToBin(h)])])
    const walkWA = Uint8Array.from([...push(hexToBin(op.nullSet.midRoot)), ...push(sibBlobA), ...push(walkA)])
    const walkWB = Uint8Array.from([...push(sibBlobB), ...push(walkB)])

    /* assemble the six inputs (sequenceNumber 0xfffffffe, version 2, locktime 0). */
    const mkIn = (spec, unlocking) => ({
        outpointTransactionHash: hexToBin(spec.txid),
        outpointIndex: spec.vout,
        sequenceNumber: 0xfffffffe,
        unlockingBytecode: new Uint8Array(unlocking),
    })
    const inputs = [
        mkIn(prevouts.inA, programUnl[0]),
        mkIn(prevouts.inB, programUnl[1]),
        mkIn(prevouts.inStep, programUnl[2]),
        mkIn(prevouts.inS, programUnl[3]),
        mkIn(prevouts.inWA, walkWA),
        mkIn(prevouts.inWB, walkWB),
    ]

    /* the outputs. NOTE: libauth encodes the token category from the DISPLAY
       order (it reverses on both encode and decode — the measured live-tx
       behavior), so the token payloads take pool.assetCategory, NOT the
       on-chain LE form. */
    const cat = hexToBin(pool.assetCategory)
    const carr = blsCarrierOf(sc)
    const balance = BigInt(balanceBefore)
    const newBal = balance + sc.pv - 2n * sc.sign * sc.pv
    const newCommit = new Uint8Array([...le32Of(sc.newRoot), ...hexToBin(op.nullSet.finalNullRoot)])
    const outputs = [
        { lockingBytecode: new Uint8Array([0x6a, 0x4c, carr.length, ...carr]), valueSatoshis: 0n },
        { lockingBytecode: hexToBin(program.lockingBytecode), valueSatoshis: BLS_STATE_FLOAT, token: { category: cat, amount: newBal, nft: { capability: 'mutable', commitment: newCommit } } },
    ]
    if (sc.sign === 1n) {
        outputs.push({ lockingBytecode: hexToBin(walletLockingHex), valueSatoshis: BLS_PAYOUT_SATS, token: { category: cat, amount: sc.pv } })
    }

    const tx = { version: 2, locktime: 0, inputs, outputs }

    /* the REAL source outputs (for the pre-broadcast VM gate). */
    const fuelToken = (spec) => ({ category: cat, amount: spec.ftAmount != null ? BigInt(spec.ftAmount) : 0n, nft: { capability: 'mutable', commitment: hexToBin(spec.tag) } })
    const stateCommit = new Uint8Array([...le32Of(BigInt(op.publicSignals[0])), ...hexToBin(op.nullSet.nullSetRootBefore)])
    const sources = [
        { lockingBytecode: hexToBin(program.lockingBytecode), valueSatoshis: BigInt(prevouts.inA.sats), token: fuelToken(prevouts.inA) },
        { lockingBytecode: hexToBin(program.lockingBytecode), valueSatoshis: BigInt(prevouts.inB.sats), token: fuelToken(prevouts.inB) },
        { lockingBytecode: hexToBin(program.lockingBytecode), valueSatoshis: BigInt(prevouts.inStep.sats) },
        { lockingBytecode: hexToBin(program.lockingBytecode), valueSatoshis: BigInt(prevouts.inS.sats), token: { category: cat, amount: balance, nft: { capability: 'mutable', commitment: stateCommit } } },
        { lockingBytecode: hexToBin(program.walkLockings[0]), valueSatoshis: BigInt(prevouts.inWA.sats) },
        { lockingBytecode: hexToBin(program.walkLockings[1]), valueSatoshis: BigInt(prevouts.inWB.sats) },
    ]

    const hex = binToHex(encodeTransactionBCH(tx))
    const sha = await instantiateSha256()
    const txid = binToHex(new Uint8Array(hash256(hexToBin(hex), sha)).reverse())
    const satsIn = inputs.reduce((a, _, i) => a + BigInt(sources[i].valueSatoshis), 0n)
    const satsOut = outputs.reduce((a, o) => a + o.valueSatoshis, 0n)

    return { tx, sources, hex, txid, fee: satsIn - satsOut, newBal, opTag }
}
