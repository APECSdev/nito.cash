// src/lib/pool/notes-multi6.js
//
// The MULTI-ASSET note + action-hash crypto core for the fee-from-pool
// generation (the chipnet pool category 7593befd…, deployed 2026-12-09;
// integration handoff 2026-12-10). The generation's ONLY crypto deltas vs
// the single-asset BLS pool:
//   · the note commitment is Poseidon(6)(catHi, catLo, value, ownerPub,
//     rho, r) — the t=7 tranche (state t = n+1 = 7; R_P=63) already tabled
//     in poseidon-bls.js since e13170f — the category lives INSIDE the
//     commitment, so ONE tree holds EVERY category (pusd-shielded-pool
//     2af6929: one ceremony covers every category forever);
//   · the actionHash preimage is the PACKED 242-byte layout (vs the old
//     9x32-B/288-B/5-block shape): nf0|nf1|cm0|cm1|cm2|depCatHi(16)|
//     depCatLo(16)|pvAbs(8)|pvSign(1)|bchAbs(8)|bchSign(1)|newRoot(32) —
//     4 SHA256 blocks instead of 5, which more than pays for the whole
//     multi-asset + conservation + fee machinery (216,868 vs 247,128
//     constraints);
//   · the BCH SENTINEL: in-pool BCH is the pseudo-category (0,0) — BCH
//     notes are sentinel-category notes backed by the on-chain float.
// The tree layer and nullifiers are UNCHANGED (Poseidon(2)/t=3, depth 20,
// the zh ladder; the walk key-extraction stays byte-identical).
//
// ORACLE PINS (tests/unit/pool-multi6-crypto.spec.js): all FIVE release
// fixtures (our-multi6.fixtures.json — REAL proofs under the closed
// three-slot chain) reproduce [merkleRoot, actionHash] byte-exact from the
// generator's deterministic scenario values via THIS module — verified
// 2026-12-10 during the integration review and pinned in the spec.

import { sha256 } from '@noble/hashes/sha2.js'

import { poseidonBls } from './poseidon-bls.js'

export { nullifierBls as nullifierMulti6, zhBls, treeRootBls, TREE_DEPTH_BLS } from './notes-bls.js'

/* A 256-bit category splits into two 128-bit note limbs (the circuit's
   catHi/catLo). The DEPLOYED pool's category limbs are pinned in the spec
   (7593befd… → hi/lo); the sentinel (0,0) = in-pool BCH. */
export const SENTINEL_CATEGORY = 0n
export const categoryLimbs = (category) => [
    BigInt(category) >> 128n,
    BigInt(category) & ((1n << 128n) - 1n),
]

/* The multi-asset note commitment — Poseidon(6)/t=7 over
   (catHi, catLo, value, ownerPub, rho, r). Same shape as the single-asset
   noteCommitmentBls but with the two category limbs ahead of the value. */
export function noteCommitmentMulti6(catHi, catLo, value, ownerPub, rho, r) {
    return poseidonBls([BigInt(catHi), BigInt(catLo), BigInt(value), BigInt(ownerPub), BigInt(rho), BigInt(r)])
}

/* Big-endian fixed-width limbs for the packed preimage (the generator's
   beN — a BigInt into exactly n bytes, zero-padded, most-significant
   first). */
function beLimbs(value, n) {
    const b = new Uint8Array(n)
    let x = BigInt(value)
    for (let i = n - 1; i >= 0 && x > 0n; i -= 1) {
        b[i] = Number(x & 0xffn)
        x >>= 8n
    }
    return b
}

const HEX = []
for (let i = 0; i < 256; i += 1) HEX.push(i.toString(16).padStart(2, '0'))
const toHex = (u8) => {
    let s = ''
    for (const b of u8) s += HEX[b]
    return s
}

/* The packed 242-byte preimage — the twelve fields in BIG-ENDIAN order,
   newRoot AS THE TWELFTH (OFF-WIRE) FIELD. The WIRE carrier is only 210 B
   (the 223-B standard data-carrier limit is TRANSACTION-TOTAL): newRoot
   never rides out0's OP_RETURN — it rides out1's commitment first half and
   the proof binds it (strictly tighter than the old carrier compare). */
export function packedActionHashPreimage(
    nf0, nf1, cm0, cm1, cm2, depCatHi, depCatLo, pvAbs, pvSign, bchAbs, bchSign, newRoot,
) {
    const pre = new Uint8Array(242)
    let at = 0
    for (const [v, n] of [
        [nf0, 32], [nf1, 32], [cm0, 32], [cm1, 32], [cm2, 32],
        [depCatHi, 16], [depCatLo, 16],
        [pvAbs, 8], [pvSign, 1], [bchAbs, 8], [bchSign, 1],
        [newRoot, 32],
    ]) {
        pre.set(beLimbs(v, n), at)
        at += n
    }
    return pre
}

/* The actionHash (public n1): SHA256 over the packed 242-B preimage, the
   top 3 bits of the digest CLEARED (the 253-bit truncate — the leading-bits
   convention from the single-asset circuit carried over). */
export function actionHashMulti6(
    nf0, nf1, cm0, cm1, cm2, depCatHi, depCatLo, pvAbs, pvSign, bchAbs, bchSign, newRoot,
) {
    const pre = packedActionHashPreimage(
        nf0, nf1, cm0, cm1, cm2, depCatHi, depCatLo, pvAbs, pvSign, bchAbs, bchSign, newRoot,
    )
    const digest = sha256(pre)
    digest[0] &= 0x1f
    return BigInt('0x' + toHex(digest))
}
