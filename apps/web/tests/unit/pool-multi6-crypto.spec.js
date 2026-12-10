// tests/unit/pool-multi6-crypto.spec.js
//
// The MULTI-ASSET crypto core for the fee-from-pool generation — pinned
// against the RELEASE FIXTURE PAIR (our-multi6.fixtures.json, sha256
// 0c7a9a6d… — the M2-class release role2-proving-assets-multi6-bls12381-v1):
// five REAL Groth16 proofs under the CLOSED three-slot ceremony chain
// (setup d2c1f7ee… → Nito #1 5739aded… → Hush #2 6b20838e… → the owner #3
// 408978bb… final), groth16-verified "OK!" ×5 + a tampered-actionHash
// control rejected during the 2026-12-10 integration review.
//
// The oracle: the fixtures' publicSignals [merkleRoot, actionHash] reproduce
// BYTE-EXACT from the generator's DETERMINISTIC scenario values
// (pusd-shielded-pool e7bdd16 bls12-381/gen-our-fixtures-multi6.mjs — the
// witness schema reference) via OUR ported module — the note commitments
// (Poseidon(6)/t7), the nullifiers, the depth-20 tree and the PACKED
// 242-byte actionHash all agree with the circuit that minted the proofs.
// The scenarios use the generator's DEFAULT harness category
// (0x2469acc5…): the category is PRIVATE witness (inside the note
// commitments) — the proofs are category-agnostic and the deployed pool's
// actions carry their own categories per-action.

import { readFileSync } from 'node:fs'
import { join } from 'node:path'

import { describe, expect, it } from 'vitest'

import { actionHashMulti6, categoryLimbs, noteCommitmentMulti6, nullifierMulti6, packedActionHashPreimage, SENTINEL_CATEGORY, zhBls } from '@/lib/pool/notes-multi6'
import { poseidonBls } from '@/lib/pool/poseidon-bls'

/* NOTE: resolved via process.cwd() (the vitest root = apps/web) — the
   `new URL(literal, import.meta.url)` pattern is REWRITTEN by Vite's import
   analysis to a jsdom http://localhost URL for resolvable assets (the
   wrong-asset-trap probe, pool-prover-pin.spec.js:59) and breaks under
   fileURLToPath. */
const fixture = (name) =>
    JSON.parse(readFileSync(join(process.cwd(), `tests/fixtures/pool/${name}`), 'utf8'))

const fx = fixture('our-multi6.fixtures.json')
const zh = zhBls()

/* the generator's merkle path (the Map/zeros-fallback semantics — identical
   conventions to the single-asset tree). */
function merklePath(leaves, index) {
    const pe = [], pb = []
    let idx = index
    let cur = new Map(leaves.map((v, i) => [i, v]))
    for (let d = 0; d < 20; d += 1) {
        const s = idx % 2 === 0 ? idx + 1 : idx - 1
        pe.push(cur.get(s) ?? zh[d]); pb.push(idx % 2)
        const nx = new Map()
        const ks = new Set([...cur.keys()].map((k) => k >> 1)); ks.add(idx >> 1)
        for (const k of ks) nx.set(k, poseidonBls([cur.get(2 * k) ?? zh[d], cur.get(2 * k + 1) ?? zh[d]]))
        cur = nx; idx >>= 1
    }
    return { pathElements: pe, pathBits: pb, root: cur.get(0) ?? zh[20] }
}

const limbsOf = (cat) => categoryLimbs(cat)
const H = poseidonBls

/* ---- the generator's deterministic scenario table (verbatim semantics) ---- */
const PUSD = 0x2469acc5afa4b10cb5b5c04afb89c3a3ffd61c5da9c01e26d00951cae2a02544n
const OTHER = 0x9999999999999999999999999999999999999999999999999999999999999999n
const CATS = { PUSD: limbsOf(PUSD), OTHER: limbsOf(OTHER), BCH: [SENTINEL_CATEGORY, SENTINEL_CATEGORY] }
const RELEASE_KEY = { deposit: 'proof1', 'transfer-fee': 'committed', unshield: 'dense', multi2: 'zero', 'bch-topup': 'max' }

const scenarios = [
    { label: 'deposit', deposit: true,
      inCats: ['PUSD', 'BCH'], inV: [0n, 0n],
      outCats: ['PUSD', 'PUSD', 'BCH'], outV: [75n, 50n, 1000n],
      pvAbs: 125n, pvSign: 0n, bchAbs: 1000n, bchSign: 0n, depCat: 'PUSD' },
    { label: 'transfer-fee', deposit: false,
      inCats: ['PUSD', 'BCH'], inV: [100n, 5000n],
      outCats: ['PUSD', 'PUSD', 'BCH'], outV: [60n, 40n, 4000n],
      pvAbs: 0n, pvSign: 0n, bchAbs: 1000n, bchSign: 1n, depCat: 'PUSD' },
    { label: 'unshield', deposit: false,
      inCats: ['PUSD', 'BCH'], inV: [300n, 5000n],
      outCats: ['PUSD', 'BCH', 'PUSD'], outV: [50n, 4000n, 0n],
      pvAbs: 250n, pvSign: 1n, bchAbs: 1000n, bchSign: 1n, depCat: 'PUSD' },
    { label: 'multi2', deposit: false,
      inCats: ['PUSD', 'OTHER'], inV: [100n, 200n],
      outCats: ['PUSD', 'PUSD', 'OTHER'], outV: [60n, 40n, 200n],
      pvAbs: 0n, pvSign: 0n, bchAbs: 0n, bchSign: 0n, depCat: 'PUSD' },
    { label: 'bch-topup', deposit: false,
      inCats: ['BCH', 'PUSD'], inV: [1000n, 50n],
      outCats: ['BCH', 'BCH', 'PUSD'], outV: [3000n, 3000n, 50n],
      pvAbs: 0n, pvSign: 0n, bchAbs: 5000n, bchSign: 0n, depCat: 'PUSD' },
]

/* builds the scenario's full witness math exactly as the generator does
   (the deterministic secrets: ownerPub 111/444+, nk 222/333, rho/r = the
   K-shifted formulas). */
function scenarioResult(si) {
    const sc = scenarios[si]
    const K = BigInt(si) * 1000n
    const ownerPub = 111n
    const inNotes = [0, 1].map((i) => {
        const [cHi, cLo] = CATS[sc.inCats[i]]
        return { cHi, cLo, value: sc.inV[i], ownerPub, rho: 1001n + K + BigInt(i), r: 5001n + K + BigInt(i) }
    })
    const outNotes = [0, 1, 2].map((j) => {
        const [cHi, cLo] = CATS[sc.outCats[j]]
        return { cHi, cLo, value: sc.outV[j], ownerPub: 444n + BigInt(j), rho: 2001n + K + BigInt(j), r: 6001n + K + BigInt(j) }
    })
    const [depHi, depLo] = CATS[sc.depCat]
    const inCm = inNotes.map((n) => noteCommitmentMulti6(n.cHi, n.cLo, n.value, n.ownerPub, n.rho, n.r))
    const outCm = outNotes.map((n) => noteCommitmentMulti6(n.cHi, n.cLo, n.value, n.ownerPub, n.rho, n.r))
    const nf0 = nullifierMulti6(222n, inNotes[0].rho)
    const nf1 = nullifierMulti6(333n, inNotes[1].rho)
    const startLeaves = sc.deposit ? [] : [inCm[0], inCm[1]]
    const merkleRoot = startLeaves.length ? merklePath(startLeaves, 0).root : zh[20]
    const newMerkleRoot = merklePath([...startLeaves, ...outCm], 0).root
    const actionHash = actionHashMulti6(nf0, nf1, outCm[0], outCm[1], outCm[2], depHi, depLo,
        sc.pvAbs, sc.pvSign, sc.bchAbs, sc.bchSign, newMerkleRoot)
    return { sc, inNotes, outNotes, inCm, outCm, nf0, nf1, merkleRoot, newMerkleRoot, actionHash }
}

describe('the multi-asset crypto core (the fee-from-pool generation)', () => {
    it('reproduces ALL FIVE release fixtures\' [merkleRoot, actionHash] byte-exact', () => {
        for (const [si, sc] of scenarios.entries()) {
            const r = scenarioResult(si)
            const exp = fx.fixtures[RELEASE_KEY[sc.label]].inputs
            expect(BigInt(exp[0])).toBe(r.merkleRoot)
            expect(BigInt(exp[1])).toBe(r.actionHash)
        }
    })

    it('pins the deposit\'s phantom path: empty tree → genesis root zh[20], leafCount 0', () => {
        /* the deposit class carries PHANTOM in-notes (value 0) — the tree is
           EMPTY at genesis, so publicSignals[0] IS the zh ladder top. */
        const r = scenarioResult(0)
        expect(r.sc.deposit).toBe(true)
        expect(r.merkleRoot).toBe(zh[20])
        expect(zh[20]).toBe(4114431861717178184197895769374077586304410975344107986503971619477680900247n)
    })

    it('packs the 242-byte preimage at the circuit\'s exact offsets', () => {
        const r = scenarioResult(1) // transfer-fee
        const pre = packedActionHashPreimage(r.nf0, r.nf1, r.outCm[0], r.outCm[1], r.outCm[2],
            CATS.PUSD[0], CATS.PUSD[1], r.sc.pvAbs, r.sc.pvSign, r.sc.bchAbs, r.sc.bchSign, r.newMerkleRoot)
        expect(pre).toHaveLength(242)
        const beOf = (v, n) => {
            const b = new Uint8Array(n)
            let x = v
            for (let i = n - 1; i >= 0 && x > 0n; i -= 1) { b[i] = Number(x & 0xffn); x >>= 8n }
            return b
        }
        const at = (o, n) => pre.slice(o, o + n)
        expect(at(0, 32)).toEqual(beOf(r.nf0, 32))
        expect(at(32, 32)).toEqual(beOf(r.nf1, 32))
        expect(at(64, 32)).toEqual(beOf(r.outCm[0], 32))
        expect(at(96, 32)).toEqual(beOf(r.outCm[1], 32))
        expect(at(128, 32)).toEqual(beOf(r.outCm[2], 32))
        expect(at(160, 16)).toEqual(beOf(CATS.PUSD[0], 16))
        expect(at(176, 16)).toEqual(beOf(CATS.PUSD[1], 16))
        expect(at(192, 8)).toEqual(beOf(r.sc.pvAbs, 8))
        expect(at(200, 1)).toEqual(beOf(r.sc.pvSign, 1))
        expect(at(201, 8)).toEqual(beOf(r.sc.bchAbs, 8))
        expect(at(209, 1)).toEqual(beOf(r.sc.bchSign, 1))
        expect(at(210, 32)).toEqual(beOf(r.newMerkleRoot, 32))
    })

    it('clears the digest top 3 bits — every fixture actionHash < 2^253', () => {
        for (const [si, sc] of scenarios.entries()) {
            const r = scenarioResult(si)
            expect(r.actionHash < (1n << 253n)).toBe(true)
            expect(BigInt(fx.fixtures[RELEASE_KEY[sc.label]].inputs[1]) < (1n << 253n)).toBe(true)
        }
    })

    it('splits the deployed category into the circuit\'s catHi/catLo limbs', () => {
        const [hi, lo] = categoryLimbs(0x7593befdbbd0afa5b8711d4169e1d41a00986ab59ee881d4590a79e56d9c021bn)
        expect(hi).toBe(0x7593befdbbd0afa5b8711d4169e1d41an)
        expect(lo).toBe(0x00986ab59ee881d4590a79e56d9c021bn)
        /* reassembles; the sentinel splits to (0,0) */
        expect((hi << 128n) | lo).toBe(0x7593befdbbd0afa5b8711d4169e1d41a00986ab59ee881d4590a79e56d9c021bn)
        expect(categoryLimbs(SENTINEL_CATEGORY)).toEqual([0n, 0n])
    })

    it('keeps the sentinel + multi2 semantics: a zero-flow two-token action is expressible', () => {
        /* the multi2 scenario: NO BCH in-note, fee 0 — the zero-flow slot
           relaxation (pvNz/bchNz) keeps the one-hot slot assignments free;
           both categories live in ONE tree (the whole point of the
           generation). */
        const r = scenarioResult(3)
        expect(r.sc.bchAbs).toBe(0n)
        expect(r.sc.pvAbs).toBe(0n)
        const ins = r.inNotes.map((n) => [n.cHi, n.cLo])
        expect(ins[0]).toEqual(CATS.PUSD)
        expect(ins[1]).toEqual(CATS.OTHER)
    })

    it('carries the release fixture pair\'s own bytes (the committed fixture file)', () => {
        /* the file at tests/fixtures/pool/our-multi6.fixtures.json IS the
           release asset (sha256 0c7a9a6d… — pinned in prover.js B4 as the
           mirror's bytes); its five entries all carry full Groth16 proofs
           under the final chain. */
        expect(Object.keys(fx.fixtures).sort()).toEqual(['committed', 'dense', 'max', 'proof1', 'zero'])
        for (const name of Object.values(RELEASE_KEY)) {
            expect(fx.fixtures[name].inputs).toHaveLength(2)
            expect(fx.fixtures[name].proof.protocol).toBe('groth16')
            expect(fx.fixtures[name].proof.curve).toBe('bls12381')
        }
        expect(fx.vk.nPublic).toBe(2)
    })
})
