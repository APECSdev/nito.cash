// src/lib/pool/multi6-userinput.js
//
// The multi6 deposit/topup USER-INPUT signer — the TWO-PASS seam. The user
// input rides INSIDE the action tx (no lock tx in this generation), so its
// P2PKH signature must be made over the FINAL action bytes. The BCH sighash
// preimage (BIP143-style SIGHASH_ALL|FORKID) covers the SIGNED input's
// scriptCode (the prevout's P2PKH locking — from sourceOutputs) and the
// other inputs' outpoints/sequences — NEVER any input's unlocking CONTENT.
// So the two passes are sound:
//   pass 1 — buildMulti6Action assembles the tx with a PLACEHOLDER of the
//            exact final unlocking size (100 B: push(65-B sig+hashtype) +
//            push(33-B pubkey) — Schnorr signatures are FIXED-length, so
//            pass-1's fee == pass-2's fee byte-for-byte);
//   pass 2 — signP2pkhInput signs the digest over that tx and substitutes
//            the real unlocking IN PLACE; re-encode + re-derive the txid.
//
// The user input is ALWAYS the LAST input (buildMulti6Action pushes the
// class inputs after the seven fixed legs).

import { binToHex, encodeTransactionBCH, hash256, hexToBin, instantiateSha256 } from '@bitauth/libauth'

import { signP2pkhInput } from '../bch/crypto.js'

/* the exact-final-size placeholder: push(65 zeros) push(33 zeros). */
export function multi6UserInputPlaceholder() {
    return new Uint8Array([0x41, ...new Array(65).fill(0), 0x21, ...new Array(33).fill(0)])
}

/*
 * signMulti6UserInput — sign the LAST input of a built multi6 action in
 * place (the two-pass pass 2) and refresh the hex + txid.
 *
 * @param {object} action   the buildMulti6Action result (tx/sources/hex).
 * @param {object} keys     { privateKey: Uint8Array(32), publicKey: Uint8Array(33) }.
 */
export async function signMulti6UserInput(action, { privateKey, publicKey }) {
    const inputIndex = action.tx.inputs.length - 1
    const source = action.sources[inputIndex]

    if (!source || !source.lockingBytecode) throw new Error('multi6-userinput: the user-input source is missing')

    const bundle = {
        transaction: action.tx,
        sourceOutputs: action.sources,
        coveredBytecodes: action.sources.map((s) => s.lockingBytecode),
    }

    await signP2pkhInput(bundle, inputIndex, privateKey, publicKey)

    action.hex = binToHex(encodeTransactionBCH(action.tx))
    const sha = await instantiateSha256()
    action.txid = binToHex(new Uint8Array(hash256(hexToBin(action.hex), sha)).reverse())

    return action
}
