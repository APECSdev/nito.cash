// src/lib/pool/notes-bls.js
//
// The BLS pool's note cryptography — mirrors the frozen BLS circuits exactly
// (pusd-shielded-pool `bls12-381/circuits/note_bls12381.circom`):
//   commitment = Poseidon(value, ownerPub, rho, r)   [t=5]
//   nullifier  = Poseidon(nk, rho)                  [t=3]
// All values are plain Fr elements (uniform in r — no BabyJubJub anywhere;
// ownerPub is a raw field element, per the migration handoff §4.3).
//
// Plus the depth-20 note-tree assembly (the op-tooling's fold) and the
// curve-independent 9-field actionHash — the v3 recipe, verified byte-exact
// against the live BLS unshield carrier during the 2026-12-08 handoff review
// (identical to the Hush generator's `actionHashSHA256`).

import { poseidonBls, zeroLadderBls } from './poseidon-bls.js'

export { actionHash3out as actionHashBls } from './notes.js'

/* Merkle tree depth (matches the frozen circuit). */
export const TREE_DEPTH_BLS = 20

/* Note commitment — Poseidon(value, ownerPub, rho, r). */
export function noteCommitmentBls(value, ownerPub, rho, r) {
    return poseidonBls([BigInt(value), BigInt(ownerPub), BigInt(rho), BigInt(r)])
}

/* Nullifier — Poseidon(nk, rho). */
export function nullifierBls(nk, rho) {
    return poseidonBls([BigInt(nk), BigInt(rho)])
}

/* The empty-subtree hash ladder (lazily computed once). */
let _zhBls = null
export function zhBls() {
    if (!_zhBls) _zhBls = zeroLadderBls(TREE_DEPTH_BLS)

    return _zhBls
}

/* The note-tree root over `leaves` (BigInt values at index = position):
   fold sibling pairs level by level, missing slots = zh[depth]. Port of the
   op-tooling's tree assembly (role2-op-witness-bls.mjs's merklePath fold). */
export function treeRootBls(leaves) {
    const zh = zhBls()
    let cur = new Map(leaves.map((v, i) => [i, BigInt(v)]))
    for (let d = 0; d < TREE_DEPTH_BLS; d += 1) {
        const next = new Map()
        const keys = new Set([...cur.keys()].map((k) => k >> 1))
        for (const k of keys) {
            const left = cur.get(2 * k) ?? zh[d]
            const right = cur.get(2 * k + 1) ?? zh[d]
            next.set(k, poseidonBls([left, right]))
        }
        cur = next
    }

    return cur.get(0) ?? zh[TREE_DEPTH_BLS]
}
