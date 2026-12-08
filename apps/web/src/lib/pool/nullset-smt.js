// src/lib/pool/nullset-smt.js
//
// The BLS pool's ON-CHAIN-ENFORCED nullifier set — a SHA256 sparse Merkle tree
// of depth 254 keyed by the carrier's RAW nullifier limbs (the walk keys ARE
// the LE nf bytes — NOT a hash of them). Port of the Hush walk machinery
// (`bls12-381/verifier-build/walk-scripts.mjs`'s fold + `pool-sweep-bls.mjs`'s
// memoized makeSmt), the exact convention the deployed walkA/walkB scripts
// enforce at consensus:
//   node = sha256(left ‖ right);  bit = (key[i>>3] >> (i&7)) & 1 (LSB-first);
//   OLD walk = fold 32 zero bytes up the 254 siblings → the anchor root
//              (non-membership — the nullifier is not yet spent; replay dies
//              here: a spent slot folds the marker, not zeros);
//   NEW walk = fold the spent marker [1,0…] up the same siblings → the
//              post-insert root (walkA emits midRoot, walkB the final root).
//
// Oracle pins (tests/unit/pool-bls-crypto.spec.js): the four walks of the
// live unshield (bls-op.json's sibsA/sibsB fold to nullSetRootBefore →
// midRoot → finalNullRoot), the byte-exact siblingsFor against the same op,
// and the 6-key root == the on-chain state commitment's nullSet half.

import { binToHex, hexToBin, sha256 } from '@bitauth/libauth'

export const NULL_D = 254
export const SIB_BLOB_LEN = NULL_D * 32

const hash = (bytes) => sha256.hash(new Uint8Array(bytes))
const cat = (a, b) => new Uint8Array([...a, ...b])

/* The empty-slot ladder: szh[0] = 32 zero bytes; szh[i] = sha256(szh[i-1] ‖
   szh[i-1]). szh[254] is the EMPTY_NULL_ROOT — the genesis state NFT's
   commitment second half (chain-verified: e579b9be…7b43, identical to the
   v4h pools' genesis nullSetRoot — the same construction). */
export const EMPTY_NULL_ROOT = (() => {
    let z = new Uint8Array(32)
    for (let i = 0; i < NULL_D; i += 1) z = hash(cat(z, z))

    return z
})()

/* The spent-slot marker leaf. */
export const SPENT_MARKER = new Uint8Array([1, ...Array(31).fill(0)])

/* The SMT bit convention (LSB-first, in-script identical). */
export const smtBitOf = (key, i) => (key[i >> 3] >> (i & 7)) & 1

/* The SMT fold: walk `leaf` up the 254 supplied siblings under `key`. */
export function smtWalk(leaf, key, sibs) {
    let cur = new Uint8Array(leaf)
    for (let i = 0; i < NULL_D; i += 1) {
        const bit = smtBitOf(key, i)
        const left = bit ? sibs[i] : cur
        const right = bit ? cur : sibs[i]
        cur = hash(cat(left, right))
    }

    return cur
}

/* The memoized SMT over a key SET (hex strings of the 32-B keys). Port of
   pool-sweep-bls.mjs's makeSmt verbatim (the curve-independent machinery):
   `root()` — the set's SMT root; `siblingsFor(keyHex)` — the 254-sibling
   witness for a walk to `keyHex` (used to BUILD actions; the OLD/NEW folds
   of the same siblings are the on-chain non-membership/insert proofs). */
export function makeNullSetSmt(keysHex) {
    const S = keysHex.map((h) => new Uint8Array(hexToBin(h)))
    const szh = [new Uint8Array(32)]
    for (let i = 1; i <= NULL_D; i += 1) szh.push(hash(cat(szh[i - 1], szh[i - 1])))
    const memo = new Map()

    const subtree = (mk, h) => {
        const id = binToHex(mk) + '|' + h
        if (memo.has(id)) return memo.get(id)
        let any = false
        for (const k of S) {
            let ok = true
            for (let b = h; b < NULL_D; b += 1) {
                if (smtBitOf(k, b) !== smtBitOf(mk, b)) { ok = false; break }
            }
            if (ok) { any = true; break }
        }
        let r
        if (!any) r = szh[h]
        else if (h === 0) r = SPENT_MARKER
        else {
            const mk0 = new Uint8Array(mk)
            mk0[(h - 1) >> 3] &= ~(1 << ((h - 1) & 7)) & 0xff
            const mk1 = new Uint8Array(mk)
            mk1[(h - 1) >> 3] |= 1 << ((h - 1) & 7)
            r = hash(cat(subtree(mk0, h - 1), subtree(mk1, h - 1)))
        }
        memo.set(id, r)

        return r
    }

    return {
        root: () => subtree(new Uint8Array(32), NULL_D),
        siblingsFor: (keyHex) => {
            const k = hexToBin(keyHex)
            const sibs = []
            for (let i = 0; i < NULL_D; i += 1) {
                const mk = new Uint8Array(k)
                mk[i >> 3] ^= 1 << (i & 7)
                sibs.push(subtree(mk, i))
            }

            return sibs
        },
    }
}
