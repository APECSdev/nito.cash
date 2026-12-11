// tests/unit/pool-multi6-witness.spec.js
//
// THE WITNESS ORACLE: buildMulti6Witness reproduces the generator's five
// honest fixture inputs BYTE-EXACT (the committed input-*.json — the
// gen-our-fixtures-multi6.mjs deterministic scenarios, the strongest pin:
// every path element, every one-hot slot, the append ladder, the packed
// actionHash). Plus: the carrier↔limbs round-trip, the state-commitment
// decode, the decodeMulti6Action actionHash fold, and the orchestrator
// pipeline (prove → build → VM gate → broadcast) on the real release proof.

import { readFileSync } from 'node:fs'
import { join } from 'node:path'

import { describe, expect, it } from 'vitest'

import { buildMulti6Witness } from '@/lib/pool/multi6-witness'
import { buildMulti6Op, submitMulti6Action } from '@/lib/pool/multi6-actions'
import { buildMulti6Action } from '@/lib/pool/multi6-action'
import { noteCommitmentMulti6 } from '@/lib/pool/notes-multi6'
import { carrierMulti6, carrierOutputMulti6, stateCommitmentMulti6 } from '@/lib/pool/multi6/wire'
import { decodeMulti6Action, decodeStateCommitmentMulti6, isMulti6Carrier, readCarrierMulti6 } from '@/lib/pool/multi6-decode'

const FIXDIR = join(process.cwd(), 'tests/fixtures/pool/multi6-witness')
const readInput = (name) => JSON.parse(readFileSync(join(FIXDIR, `input-${name}.json`), 'utf8'))

const PUSD = 0x2469acc5afa4b10cb5b5c04afb89c3a3ffd61c5da9c01e26d00951cae2a02544n
const OTHER = 0x9999999999999999999999999999999999999999999999999999999999999999n
const CATS = { PUSD, OTHER: OTHER, BCH: 0n }
const limbs = (c) => [c >> 128n, c & ((1n << 128n) - 1n)]

/* the generator's scenario table (gen-our-fixtures-multi6.mjs, verbatim) */
const SCENARIOS = [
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

/* the deterministic parts (rho/r/ownerPub/nk — the generator's exact table) */
function buildWitnessFor(sc, si) {
    const K = BigInt(si) * 1000n
    const inNotes = [0, 1].map((i) => {
        const [catHi, catLo] = limbs(CATS[sc.inCats[i]])
        return {
            note: { value: sc.inV[i], ownerPub: 111n, rho: 1001n + K + BigInt(i), r: 5001n + K + BigInt(i), catHi, catLo },
            nk: i === 0 ? 222n : 333n,
            index: i,
        }
    })
    const outNotes = [0, 1, 2].map((j) => {
        const [catHi, catLo] = limbs(CATS[sc.outCats[j]])
        return { value: sc.outV[j], ownerPub: 444n + BigInt(j), rho: 2001n + K + BigInt(j), r: 6001n + K + BigInt(j), catHi, catLo }
    })
    const inCm = inNotes.map((n) => noteCommitmentMulti6(n.note.catHi, n.note.catLo, n.note.value, n.note.ownerPub, n.note.rho, n.note.r))
    return buildMulti6Witness({
        inNotes: sc.deposit ? inNotes : inNotes,
        outNotes,
        leaves: sc.deposit ? [] : [inCm[0], inCm[1]],
        pvAbs: sc.pvAbs, pvSign: sc.pvSign,
        bchAbs: sc.bchAbs, bchSign: sc.bchSign,
        depCategory: CATS[sc.depCat],
        isDeposit: sc.deposit,
    })
}

describe('the multi6 witness (the generator oracle)', () => {
    for (const [si, sc] of SCENARIOS.entries()) {
        it(`reproduces input-${sc.label}.json byte-exact`, () => {
            const oracle = readInput(sc.label)
            const w = buildWitnessFor(sc, si)
            expect(w.input).toEqual(oracle)
            expect(w.actionHash).toBe(BigInt(oracle.actionHash))
            expect(w.merkleRoot).toBe(BigInt(oracle.merkleRoot))
            expect(w.newMerkleRoot).toBe(BigInt(oracle.newMerkleRoot))
        })
    }

    it('throws on a broken conservation (the bad-converter class)', () => {
        const sc = { ...SCENARIOS[1], outV: [60n, 40n, 4000n], outCats: ['PUSD', 'PUSD', 'PUSD'] } // out2 PUSD ≠ its BCH slot
        expect(() => buildWitnessFor(sc, 1)).toThrow()
    })

    it('throws on the fee-over-carve (demand > the actor\'s in-pool BCH)', () => {
        const sc = { ...SCENARIOS[1], bchAbs: 6000n }
        expect(() => buildWitnessFor(sc, 1)).toThrow(/conservation/)
    })
})

describe('the multi6 decode (the chain read-back)', () => {
    const sc0 = buildWitnessFor(SCENARIOS[0], 0)
    const fx = JSON.parse(readFileSync(join(process.cwd(), 'tests/fixtures/pool/our-multi6.fixtures.json'), 'utf8'))

    it('round-trips the carrier limbs + the state commitment', () => {
        const carr = carrierMulti6(sc0.sc)
        const limbsRead = readCarrierMulti6(carr)
        expect(limbsRead.nf0).toBe(sc0.sc.nf0)
        expect(limbsRead.cm2).toBe(sc0.sc.cm2)
        expect(limbsRead.dcHi).toBe(sc0.sc.depCatHi)
        expect(limbsRead.pv8).toBe(sc0.sc.pv)
        expect(limbsRead.bch8).toBe(sc0.sc.bch)
        expect(isMulti6Carrier(carrierOutputMulti6(carr))).toBe(true)
        const commit = stateCommitmentMulti6(sc0.sc.newRoot, sc0.nullSet.finalNullRoot)
        const decoded = decodeStateCommitmentMulti6(commit)
        expect(decoded.newRoot).toBe(sc0.sc.newRoot)
        expect(decoded.nullSetRootHex).toBe(Array.from(sc0.nullSet.finalNullRoot, (b) => b.toString(16).padStart(2, '0')).join(''))
    })

    it('decodeMulti6Action folds the actionHash over carrier + out1\'s commitment', async () => {
        /* a real E-class envelope over the committed transfer-fee proof */
        const sc1 = buildWitnessFor(SCENARIOS[1], 1)
        const r = await buildMulti6Action({
            sc: sc1.sc, publicSignals: [sc1.merkleRoot.toString(), sc1.actionHash.toString()],
            proof: fx.fixtures.committed.proof, nullSet: sc1.nullSet,
            poolPrevouts: {
                inProg0: { txid: '11'.repeat(32), vout: 1, sats: 1000n },
                inProg1: { txid: '11'.repeat(32), vout: 2, sats: 1000n },
                inProg2: { txid: '11'.repeat(32), vout: 3, sats: 1000n },
                inState: { txid: '11'.repeat(32), vout: 0, sats: 1000n },
                inWA: { txid: '22'.repeat(32), vout: 0, sats: 1000n },
                inWB: { txid: '22'.repeat(32), vout: 1, sats: 1000n },
                inFloat: { txid: '33'.repeat(32), vout: 0, sats: 5000n },
            },
        })
        const rec = decodeMulti6Action({ outputs: r.tx.outputs, txid: r.txid })
        expect(rec.actionHash).toBe(sc1.actionHash)
        expect(rec.newRoot).toBe(sc1.sc.newRoot)
        expect(rec.floatSats).toBe(4000n)
        expect(rec.holdings).toBe(null)
        expect(rec.payout).toBe(null)
    })
})

describe('the multi6 orchestrator (prove → build → gate → broadcast)', () => {
    it('runs the full pipeline on the committed transfer-fee proof and broadcasts once', async () => {
        const sc1 = buildWitnessFor(SCENARIOS[1], 1)
        const fxp = JSON.parse(readFileSync(join(process.cwd(), 'tests/fixtures/pool/our-multi6.fixtures.json'), 'utf8'))
        const proofResult = { proof: fxp.fixtures.committed.proof, publicSignals: [sc1.merkleRoot.toString(), sc1.actionHash.toString()] }
        const poolPrevouts = {
            inProg0: { txid: '11'.repeat(32), vout: 1, sats: 1000n },
            inProg1: { txid: '11'.repeat(32), vout: 2, sats: 1000n },
            inProg2: { txid: '11'.repeat(32), vout: 3, sats: 1000n },
            inState: { txid: '11'.repeat(32), vout: 0, sats: 1000n },
            inWA: { txid: '22'.repeat(32), vout: 0, sats: 1000n },
            inWB: { txid: '22'.repeat(32), vout: 1, sats: 1000n },
            inFloat: { txid: '33'.repeat(32), vout: 0, sats: 5000n },
        }
        const seen = []
        const res = await submitMulti6Action({
            pool: { variant: 'bls12381-multi6' },
            poolPrevouts,
            prove: async () => buildMulti6Op(sc1, proofResult),
            broadcast: async (hex) => { seen.push(hex); return 'ab'.repeat(32) },
            onStage: (s) => seen.push(`stage:${s}`),
            saveNotes: async (n) => { seen.push(`saved:${n.stage}`) },
        })
        expect(res.classId).toBe('E')
        expect(res.fee).toBe(1000n)
        expect(res.actionTxid).toBe('ab'.repeat(32))
        expect(seen.filter((x) => x.startsWith('stage:'))).toEqual(['stage:proving', 'stage:building', 'stage:gating', 'stage:broadcasting', 'stage:done'])
        expect(seen).toContain('saved:broadcast')
        /* the broadcast hex decodes back through the scan record */
        const rec = decodeMulti6Action({ outputs: res.action.tx.outputs, txid: res.actionTxid })
        expect(rec.actionHash).toBe(sc1.actionHash)
    }, 60000)

    it('rejects an op whose proof does not bind the witness', async () => {
        const sc1 = buildWitnessFor(SCENARIOS[1], 1)
        expect(() => buildMulti6Op(sc1, { proof: {}, publicSignals: ['1', '2'] })).toThrow('n0')
    })
})
