// apps/web/src/lib/cauldron/swap.js
//
// The swap orchestrator: quote → tx.build → VERIFY (verify.js — the
// verify-before-sign gate) → sign OUR funding inputs in place → broadcast.
// The wallet's keys never leave the signer below; the Router never sees
// them; the broadcast goes out through the injected seam (our own Fulcrum
// cluster in the store wiring).
//
// THE SIGNING MODEL (the Router's wire + our in-tree precedents):
// - We sign ONLY the build's inputs_to_sign (our own funding inputs,
//   P2PKH) — the pool covenant scriptSigs arrive prefilled and are left
//   byte-identical (verify.js enforces the no-reorder/no-touch rule).
// - Sighash 0x61 = SIGHASH_ALL|FORKID|SIGHASH_UTXOS (the Router docs: "a
//   signature using SIGHASH_UTXOS commits to every prevout, so pass the
//   complete, ordered source_outputs, NFT data included"). The exact
//   pattern of src/lib/quantum-vault/vault-tx.js (PQ_SIGHASH_TYPE 0x61,
//   generateSigningSerializationBCH over the full sourceOutputs) — and the
//   token-bearing-UTXO sighash coverage the pool build path pinned
//   (build.js: the token prefix must ride the corresponding source output).
// - The unlock is our canonical 100-byte P2PKH Schnorr shape — the same
//   sizing the Router prices by default for a P2PKH funding input
//   (push(65-B sig+hashtype) + push(33-B key)).
//
// MAINNET-ONLY in v1: the Cauldron pools + the Router are mainnet services
// (no testnet/chipnet deployment exists — verified across their docs and
// the live indexer 2026-12-12). The engine's stable-target whitelist is
// PUSD-only per the owner's rulings (MUSD v0/v1 are legacy — v1 was hacked;
// v2 is not live; both are FORBIDDEN as targets).

import { binToHex, encodeDataPush, encodeTransactionBCH, generateSigningSerializationBCH, hash256, instantiateSecp256k1, instantiateSha256 } from '@bitauth/libauth'

import { addressToLockingBytecode } from '../bch/crypto.js'
import { CauldronRouter } from './router.js'
import { verifySwapBuild } from './verify.js'

/* The Cauldron funding-input sighash (the vault-tx precedent). */
export const CAULDRON_SIGHASH_TYPE = 0x61 // SIGHASH_ALL | SIGHASH_FORKID | SIGHASH_UTXOS

/* Memoized libauth wasm instances (the vault-tx pattern). */
let _sha256Instance = null
let _secp256k1 = null
const cryptoInstances = async () => {
    if (!_sha256Instance) _sha256Instance = await instantiateSha256()
    if (!_secp256k1) _secp256k1 = await instantiateSecp256k1()
    return { sha256: _sha256Instance, secp256k1: _secp256k1 }
}

/**
 * Sign ONE funding input in place — Schnorr over the SIGHASH_UTXOS digest
 * of the WHOLE transaction (every prevout committed via the complete,
 * ordered sourceOutputs; the covered scriptCode is the prevout's own lock).
 * @param {object} input
 * @param {object} input.transaction       - the decoded unsigned tx (mutated in place).
 * @param {Array}  input.sourceOutputs     - the libauth-shaped prevouts (verify.js output).
 * @param {number} input.inputIndex        - the input to sign (one of inputs_to_sign).
 * @param {Uint8Array} input.privateKey    - 32 bytes.
 * @param {Uint8Array} input.publicKey     - 33 bytes (compressed).
 */
export const signFundingInput = async ({ transaction, sourceOutputs, inputIndex, privateKey, publicKey }) => {
    const { sha256: sha256Wasm, secp256k1 } = await cryptoInstances()

    const coveredBytecode = sourceOutputs[inputIndex].lockingBytecode
    const preimage = generateSigningSerializationBCH(
        { inputIndex, sourceOutputs, transaction },
        { coveredBytecode, signingSerializationType: Uint8Array.of(CAULDRON_SIGHASH_TYPE) },
        sha256Wasm,
    )
    const digest = hash256(preimage, sha256Wasm)

    const signature = secp256k1.signMessageHashSchnorr(privateKey, digest)
    if (typeof signature === 'string') {
        throw new Error(`cauldron sign: schnorr failed: ${signature}`)
    }

    /* The canonical 100-byte P2PKH unlock: push(sig ‖ hashtype) push(key). */
    const encodedSignature = Uint8Array.from([...signature, CAULDRON_SIGHASH_TYPE])
    transaction.inputs[inputIndex].unlockingBytecode = Uint8Array.from([
        ...encodeDataPush(encodedSignature),
        ...encodeDataPush(publicKey),
    ])
}

/**
 * Price a trade (a thin BigInt→wire adapter over router.routeQuote).
 * @returns {Promise<object>} the live quote (route.input_amount, fill, prices, pools).
 */
export const quoteSwap = async ({ sell, buy, amount, side, router }) => {
    const useRouter = router || new CauldronRouter()
    try {
        return await useRouter.routeQuote({ sell, buy, amount: String(amount), side })
    } finally {
        if (!router) useRouter.close()
    }
}

/**
 * THE SWAP. build → verify → sign → broadcast. Fail-closed end to end: a
 * build that fails ANY verify.js check is never signed; a verify pass is
 * never broadcast unsigned; every stage's error propagates to the caller.
 *
 * @param {object} input
 * @param {string} input.sell / input.buy  - "bch" | a 64-hex category (the stable-target
 *        whitelist is enforced at the STORE layer — PUSD-only in v1).
 * @param {bigint} input.amount            - base units of `side`'s asset.
 * @param {string} input.side              - "sell" | "buy".
 * @param {bigint} [input.minOutput]       - the slippage floor (side:"sell").
 * @param {Array<{txid:string, vout:number, satoshis:bigint, lockingBytecodeHex:string, token?:{category:string, amount:bigint}}>} input.funding
 *        OUR UTXOs to offer (the store's selection; the Router only spends
 *        what the route needs: plain BCH coins + coins of the sold token).
 * @param {string} input.receiveAddr       - OUR CashAddr (bought asset / token change).
 * @param {string} input.changeAddr        - OUR CashAddr (BCH change / token→BCH proceeds).
 * @param {Uint8Array} input.privateKeyBytes  - the funding key (32 B).
 * @param {Uint8Array} input.publicKeyBytes   - the funding key (33 B).
 * @param {Function} input.broadcast       - async (signedTxHex) => txid (the Fulcrum seam).
 * @param {CauldronRouter} [input.router]  - an injected Router (tests); one is created otherwise.
 * @param {object} [input.limits]          - verify.js ceiling overrides.
 * @returns {Promise<{txid:string, signedTxHex:string, build:object, minerFeeSats:bigint, routerFeeSats:bigint, ourBchSats:bigint, ourTokenAmount:bigint, expectedOutput:bigint}>}
 */
export const performSwap = async ({
    sell,
    buy,
    amount,
    side,
    minOutput,
    funding,
    receiveAddr,
    changeAddr,
    privateKeyBytes,
    publicKeyBytes,
    broadcast,
    router,
    limits,
}) => {
    if (typeof broadcast !== 'function') {
        throw new Error('cauldron swap: no broadcast seam provided')
    }

    const useRouter = router || new CauldronRouter()
    try {
        /* The wire funding entries (integer strings; token data for the
         * token-bearing coins we offer — PUSD sells). */
        const wireFunding = funding.map((entry) => ({
            txid: entry.txid,
            vout: entry.vout,
            value: String(entry.satoshis),
            script_hex: entry.lockingBytecodeHex,
            ...(entry.token ? { token: { category: entry.token.category, amount: String(entry.token.amount) } } : {}),
        }))

        /* 1. Build the unsigned swap (the Router re-routes against the live
         *    pool state; a stale build is rebuilt on broadcast failure). */
        const build = await useRouter.txBuild({
            sell,
            buy,
            amount: String(amount),
            side,
            funding: wireFunding,
            receiveAddr,
            changeAddr,
            ...(minOutput !== undefined ? { minOutput: String(minOutput) } : {}),
        })

        /* 2. THE GATE — verify everything before a byte is signed. */
        const verified = verifySwapBuild({
            build,
            request: { sell, buy, amount, side, ...(minOutput !== undefined ? { minOutput } : {}) },
            funding,
            receiveLockingBytecode: addressToLockingBytecode(receiveAddr),
            changeLockingBytecode: addressToLockingBytecode(changeAddr),
            limits,
        })

        /* 3. Sign our funding inputs in place (the covenant scriptSigs are
         *    untouched — verify.js already pinned the shape). */
        for (const inputIndex of verified.inputsToSign) {
            await signFundingInput({
                transaction: verified.tx,
                sourceOutputs: verified.sourceOutputs,
                inputIndex,
                privateKey: privateKeyBytes,
                publicKey: publicKeyBytes,
            })
        }

        /* 4. Encode + broadcast through OUR seam. */
        const signedTxHex = binToHex(encodeTransactionBCH(verified.tx))
        const txid = await broadcast(signedTxHex)

        return {
            txid,
            signedTxHex,
            build,
            minerFeeSats: verified.minerFeeSats,
            routerFeeSats: verified.routerFeeSats,
            ourBchSats: verified.ourBchSats,
            ourTokenAmount: verified.ourTokenAmount,
            expectedOutput: BigInt(build.expected_output ?? '0'),
        }
    } finally {
        if (!router) useRouter.close()
    }
}
