// src/lib/pool/multi6/wire.js
//
// The MULTI6 WIRE layer — the client's mirrors of the bench's
// pool-hook-multi6.mjs (the carrier + the output wrapper) + smt-nullset.mjs
// (the two-nullifier witness wrappers) + the walk/H witness assembly
// (pool-build-multi6.mjs's walkW/H.unlocking), over the PINNED deployed
// program bytes (program.js — the byte-identical regeneration of the live
// chipnet pool's program, category 7593befd…).
//
// THE SHAPES (MULTI6-COVENANT-PORT-DESIGN.md §2):
//   inputs  0,1,2 = program dust (tokenless, R)   3 = the state NFT   4,5 = walkA/walkB
//           6 = the BCH float (H-locked — the 7th input)   7 = tokH | the user   8 = the user
//   outputs 0 = carrier   1 = state'   2,3,4 = dust'   5,6 = walks'   7 = float'
//           8 = tokH'   9 = the payout (unshield)   +1 = the user change (deposit/topup)
//
// THE WIRE CARRIER: 210 B — the packed layout MINUS newRoot (the 223-B
// standard data-carrier limit is TRANSACTION-TOTAL; the new state output's
// commitment FIRST HALF carries newRoot and the actionHash preimage binds
// it — TIGHTER than the old carrier compare). The 242-B PREIMAGE (WITH
// newRoot) is frozen with the circuit; only the wire drops the last field.

import { encodeDataPush, hexToBin } from '@bitauth/libauth'

import { le32Of } from '../bls-action.js'
import { makeNullSetSmt, smtWalk, SPENT_MARKER } from '../nullset-smt.js'
import { actionHashMulti6 } from '../notes-multi6.js'
import {
    MULTI6_H_SCRIPT_HEX, MULTI6_WALKA_HEX, MULTI6_WALKB_HEX,
} from './program.js'

/* the frozen wire offsets — [start, len) per field, LE limbs (the deployed
   convention; the walk scripts' key extraction and the SMT tooling stay
   byte-identical to the single-asset generation). The 12th field (newRoot)
   rides the state output's commitment first half, NOT the wire. */
export const CARRIER_LEN_MULTI6 = 210
export const CARRIER_PREFIX_MULTI6 = [0x6a, 0x4c, CARRIER_LEN_MULTI6]
export const CARRIER_FIELDS_MULTI6 = [
    ['nf0', 0, 32], ['nf1', 32, 32], ['cm0', 64, 32], ['cm1', 96, 32], ['cm2', 128, 32],
    ['dcHi', 160, 16], ['dcLo', 176, 16], ['pv8', 192, 8], ['pvSign', 200, 1],
    ['bch8', 201, 8], ['bchSign', 209, 1],
]

/* little-endian fixed-width limbs (the deployed carrier convention — the
   mirror of the bench's le()). */
const leLimbs = (v, n) => {
    const b = new Uint8Array(n)
    let x = BigInt(v)
    for (let i = 0; i < n && x > 0n; i += 1) {
        b[i] = Number(x & 0xffn)
        x >>= 8n
    }
    return b
}

/* the 210-B wire carrier from the statement parts (LE limbs, the frozen
   field order). The category limbs ride as dcHi/dcLo — the on-chain compare
   composes them SWAPPED (dcLo ‖ dcHi) via REVERSEBYTES, no extra op. */
export function carrierMulti6({ nf0, nf1, cm0, cm1, cm2, depCatHi, depCatLo, pv, pvSign, bch, bchSign }) {
    const parts = [
        leLimbs(nf0, 32), leLimbs(nf1, 32), leLimbs(cm0, 32), leLimbs(cm1, 32), leLimbs(cm2, 32),
        leLimbs(depCatHi, 16), leLimbs(depCatLo, 16), leLimbs(pv, 8), leLimbs(pvSign, 1),
        leLimbs(bch, 8), leLimbs(bchSign, 1),
    ]
    const carrier = new Uint8Array(parts.reduce((a, p) => a + p.length, 0))
    let at = 0
    for (const p of parts) { carrier.set(p, at); at += p.length }
    if (at !== CARRIER_LEN_MULTI6) throw new Error(`the 210-B wire carrier, got ${at}`)
    return carrier
}

/* the OP_RETURN output (value 0, the standard data-carrier wrapper). */
export const carrierOutputMulti6 = (payload) => new Uint8Array([
    0x6a, 0x4c, payload.length, ...payload,
])

/* the actionHash (public n1) — parity-routed through notes-multi6's packed
   preimage (the BE 242-B shape incl. newRoot, the top-3-bits clear); this
   alias keeps the bench's naming for the builder/scan consumers. */
export const actionHashOfMulti6 = (sc) => actionHashMulti6(
    sc.nf0, sc.nf1, sc.cm0, sc.cm1, sc.cm2, sc.depCatHi, sc.depCatLo,
    sc.pv, sc.pvSign, sc.bch, sc.bchSign, sc.newRoot,
)

/* the SMT key form: the carrier's 32-B LE nullifier slice. */
export const nullifierKeyMulti6 = (nf) => le32Of(BigInt(nf))
const keyHex = (k) => Array.from(k, (b) => b.toString(16).padStart(2, '0')).join('')

/* ── the nullifier-set witnesses ──────────────────────────────────────────
   The live-pool shape: `occupiedKeysHex` = the nullifier keys already in
   the set (the scan tracks them; the empty list = the genesis/smoke shape).
   Mirrors smt-nullset.mjs 1:1: sibsA/midRoot walk nf0 against the set's
   root; sibsB/finalNullRoot walk nf1 against midRoot. */
export function nullSetWitnessMulti6(occupiedKeysHex, nf0, nf1) {
    const kA = nullifierKeyMulti6(nf0)
    const kB = nullifierKeyMulti6(nf1)
    const empty = new Uint8Array(32)
    const smt0 = makeNullSetSmt(occupiedKeysHex)
    const nullSetRootBefore = smt0.root()
    const sibsA = smt0.siblingsFor(keyHex(kA))
    if (!binEq(smtWalk(empty, kA, sibsA), nullSetRootBefore)) {
        throw new Error('SMT old-walk A mismatch (replay? the slot is spent)')
    }
    const midRoot = smtWalk(SPENT_MARKER, kA, sibsA)
    const smt1 = makeNullSetSmt([...occupiedKeysHex, keyHex(kA)])
    if (!binEq(smt1.root(), midRoot)) throw new Error('midRoot mismatch (walk vs tree)')
    const sibsB = smt1.siblingsFor(keyHex(kB))
    if (!binEq(smtWalk(empty, kB, sibsB), midRoot)) {
        throw new Error('SMT old-walk B mismatch (replay? the slot is spent)')
    }
    const finalNullRoot = smtWalk(SPENT_MARKER, kB, sibsB)
    return { sibsA, sibsB, midRoot, finalNullRoot, nullSetRootBefore }
}

const binEq = (a, b) => a.length === b.length && a.every((x, i) => x === b[i])

/* ── the fixed-input witnesses (the walks + the H-float redeem) ──────────
   Walk layouts UNCHANGED from the deployed generation: walkA
   [midRoot(32) ‖ sibsA blob ‖ redeemA]; walkB [sibsB blob ‖ redeemB]. The
   H-lock has NO witness items — the unlocking is just the redeem push. */
const push = (b) => [...encodeDataPush(Uint8Array.from(b))]
/* siblingsFor yields RAW 32-B Uint8Array subtree hashes (254 of them = the
   8,128-B blob the walk redeems consume). */
const sibBlob = (sibs) => new Uint8Array([...sibs.flatMap((s) => [...Uint8Array.from(s)])])

export function walkWitnessesMulti6(nullSet) {
    return {
        walkA: Uint8Array.from([
            ...push(Uint8Array.from(nullSet.midRoot)),
            ...push(sibBlob(nullSet.sibsA)),
            ...push(hexToBin(MULTI6_WALKA_HEX)),
        ]),
        walkB: Uint8Array.from([
            ...push(sibBlob(nullSet.sibsB)),
            ...push(hexToBin(MULTI6_WALKB_HEX)),
        ]),
        h: Uint8Array.from([...push(hexToBin(MULTI6_H_SCRIPT_HEX))]),
    }
}

/* the 64-B state commitments: the OLD state read (input 3) and the NEW
   state (output 1) — [noteRoot(32-LE) ‖ nullSetRoot(32)]. The noteRoot
   limbs ride LITTLE-ENDIAN (the deployed convention — le32Of). */
export const stateCommitmentMulti6 = (noteRoot, nullSetRoot) =>
    Uint8Array.from([...le32Of(BigInt(noteRoot)), ...nullSetRoot])
