// tests/unit/pool-multi6-shape.spec.js — the class shaper: each class's shape
// (the in-note picks, the out-note tables, the flow fields) + THE SENTINEL
// RULE (the T2 lesson — a carve beyond the wallet's in-pool BCH is refused)
// + the shape→witness integration (the shaped notes feed buildMulti6Witness
// and PASS the circuit's slot solver + conservation end-to-end).
import { describe, expect, it } from 'vitest'

import { shapeMulti6Action } from '@/lib/pool/multi6-shape'
import { buildMulti6Witness } from '@/lib/pool/multi6-witness'
import { noteCommitmentMulti6 } from '@/lib/pool/notes-multi6'

const PUSD = 0x2469acc5afa4b10cb5b5c04afb89c3a3ffd61c5da9c01e26d00951cae2a02544n
const limbs = (c) => [c >> 128n, c & ((1n << 128n) - 1n)]
const mkNote = (cat, value, index, ownerPub = 111n, nk = 222n) => {
    const [catHi, catLo] = limbs(cat)
    return { value: BigInt(value), ownerPub, rho: 1001n + BigInt(index), r: 5001n + BigInt(index), nk, catHi, catLo, index, spent: false }
}
/* the wallet's fixture-shaped holdings: a 100-FT PUSD note + a 5,000-sat BCH note. */
const NOTES = [mkNote(PUSD, 100n, 0), mkNote(0n, 5000n, 1)]
const FEESATs = 60000n

/* run a shaped (non-deposit) action through the FULL witness — the slot
   solver + the conservation + the append ladder validate the shape. */
function witnessFor(shape, { bchNoteSats } = {}) {
    const isDeposit = shape.inNotes === null
    const inNotes = isDeposit ? null : shape.inNotes.map((n) => ({ note: { value: n.value, ownerPub: n.ownerPub, rho: n.rho, r: n.r, catHi: n.catHi, catLo: n.catLo }, nk: n.nk, index: n.index }))
    /* the leaf list is INDEX-POSITIONED (the in-note order may differ from
       the index order — the T class picks the sentinel first). */
    const leaves = []
    for (const n of (shape.inNotes ?? [])) {
        leaves[Number(n.index)] = noteCommitmentMulti6(n.catHi, n.catLo, n.value, n.ownerPub, n.rho, n.r)
    }
    return buildMulti6Witness({
        inNotes, outNotes: shape.outNotes, leaves,
        pvAbs: shape.pvAbs, pvSign: shape.pvSign, bchAbs: shape.bchAbs, bchSign: shape.bchSign,
        depCategory: PUSD, isDeposit,
    })
}

describe('the multi6 class shaper', () => {
    it('DS: the phantom pair + the 60/40 split + the BCH topup note; the full witness builds', () => {
        const s = shapeMulti6Action({ classId: 'DS', ownNotes: [], amount: 125n, bchAmount: 1000n, feeSats: FEESATs, depCategory: PUSD, ownerPub: 444n })
        expect(s.inNotes).toBe(null)
        expect(s.pvAbs).toBe(125n); expect(s.pvSign).toBe(0n)
        expect(s.bchAbs).toBe(1000n); expect(s.bchSign).toBe(0n)
        expect(s.needsUserInput).toBe(true); expect(s.needsHoldings).toBe(false)
        expect(s.outNotes[0].value + s.outNotes[1].value).toBe(125n)
        expect(s.outNotes[2].catHi).toBe(0n); expect(s.outNotes[2].value).toBe(1000n)
        const w = witnessFor(s)
        expect(w.input.isDeposit).toBe('1')
        expect(w.input.appendSiblings).toHaveLength(3)
    })

    it('DE: identical to DS + the holdings flag', () => {
        const s = shapeMulti6Action({ classId: 'DE', ownNotes: [], amount: 10n, bchAmount: 0n, feeSats: FEESATs, depCategory: PUSD, ownerPub: 444n })
        expect(s.needsHoldings).toBe(true)
        expect(s.bchAbs).toBe(0n)
    })

    it('T: the sentinel note grows by the topup; the witness builds', () => {
        const s = shapeMulti6Action({ classId: 'T', ownNotes: NOTES, amount: 0n, bchAmount: 20000n, feeSats: FEESATs, depCategory: PUSD, ownerPub: 444n })
        expect(s.inNotes[0].catHi).toBe(0n)             /* the sentinel FIRST (the fixture's [BCH, PUSD]) */
        expect(s.outNotes[0].value).toBe(25000n)         /* 5,000 + 20,000 */
        expect(s.outNotes[2].value).toBe(100n)           /* the token passes through */
        expect(s.bchSign).toBe(0n)
        const w = witnessFor(s)
        /* the FIXTURE's own assignment (bch-topup): tokenSlot = 1 (the PUSD
           in-slot), bchSlot = 0 (the sentinel in-slot). */
        expect(w.input.tokenSlot).toEqual(['0', '1', '0'])
        expect(w.input.bchSlot).toEqual(['1', '0', '0'])
    })

    it('E: the carve class — refuses when the sentinel note is too small (THE T2 RULE)', () => {
        expect(() => shapeMulti6Action({ classId: 'E', ownNotes: NOTES, amount: 0n, bchAmount: 0n, feeSats: FEESATs, depCategory: PUSD, ownerPub: 444n }))
            .toThrow(/exceeds the wallet's in-pool BCH/)
        /* with a funded sentinel: the 60/40 self-split + the net BCH note */
        const funded = [NOTES[0], mkNote(0n, 70000n, 1)]
        const s = shapeMulti6Action({ classId: 'E', ownNotes: funded, amount: 0n, bchAmount: 0n, feeSats: FEESATs, depCategory: PUSD, ownerPub: 444n })
        expect(s.bchAbs).toBe(60000n); expect(s.bchSign).toBe(1n)
        expect(s.outNotes[0].value + s.outNotes[1].value).toBe(100n)
        expect(s.outNotes[2].value).toBe(10000n)         /* 70,000 − 60,000 */
        const w = witnessFor(s)
        expect(w.input.tokenSlot).toEqual(['1', '0', '0'])
        expect(w.input.bchSlot).toEqual(['0', '1', '0'])
    })

    it('U: the payout — the carve = fee + the 1,000-sat payout dust; the fixture out-shape', () => {
        const funded = [NOTES[0], mkNote(0n, 70000n, 1)]
        const s = shapeMulti6Action({ classId: 'U', ownNotes: funded, amount: 25n, bchAmount: 0n, feeSats: FEESATs, depCategory: PUSD, ownerPub: 444n })
        expect(s.pvAbs).toBe(25n); expect(s.pvSign).toBe(1n)
        expect(s.bchAbs).toBe(61000n)                    /* fee + dust — the mainnet U's exact carve */
        expect(s.outNotes[0].value).toBe(75n)             /* the token remainder */
        expect(s.outNotes[1].value).toBe(9000n)           /* 70,000 − 61,000 */
        expect(s.outNotes[2].value).toBe(0n)              /* the zero-value filler note */
        expect(s.needsHoldings).toBe(true)
        const w = witnessFor(s)
        expect(w.input.publicValueSign).toBe('1')
    })
})
