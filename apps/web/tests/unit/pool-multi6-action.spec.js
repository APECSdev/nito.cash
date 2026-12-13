// tests/unit/pool-multi6-action.spec.js
//
// The MULTI6 action-envelope builder — pinned against the committed release
// fixtures (our-multi6.fixtures.json: REAL proofs under the closed three-slot
// chain) using the generator's deterministic scenario values (the same table
// as pool-multi6-crypto.spec.js): the class dispatch (E/M2/T/DS/DE/U), the
// fixed 7-input envelope, the fee carve EXACTLY bch, the class outputs'
// arithmetic (the spawned/grown/remaindered holdings, the payout), and the
// class-table rejections. The program unlockings exercise the vendored
// protocol end-to-end (prove → txPushes → unlockingsFor) on the multi6
// blob/R — the 3-blob layout baked into bls/protocol.mjs.

import { readFileSync } from 'node:fs'
import { join } from 'node:path'

import { describe, expect, it } from 'vitest'
import { encodeDataPush } from '@bitauth/libauth'

import { buildMulti6Action, classOfMulti6, MULTI6_DUST_SATS } from '@/lib/pool/multi6-action'
import { PROGRAM_DEPLOYED } from '@/lib/pool/multi6/programs'
import { parseEnvelopeUnlocking } from '@/lib/pool/multi6-envelope'
import { noteCommitmentMulti6, nullifierMulti6 } from '@/lib/pool/notes-multi6'
import { carrierMulti6, carrierOutputMulti6, nullSetWitnessMulti6, stateCommitmentMulti6 } from '@/lib/pool/multi6/wire'

const fx = JSON.parse(readFileSync(join(process.cwd(), 'tests/fixtures/pool/our-multi6.fixtures.json'), 'utf8'))
const PUSD = 0x2469acc5afa4b10cb5b5c04afb89c3a3ffd61c5da9c01e26d00951cae2a02544n
const limbs = (c) => [c >> 128n, c & ((1n << 128n) - 1n)]
const RELEASE_KEY = { deposit: 'proof1', 'transfer-fee': 'committed', unshield: 'dense' }

/* the generator's deterministic scenario parts (si = the scenario index). */
function scenarioParts(si) {
    const K = BigInt(si) * 1000n
    const nf0 = nullifierMulti6(222n, 1001n + K)
    const nf1 = nullifierMulti6(333n, 1002n + K)
    const outNote = (j) => {
        const table = [
            { cat: PUSD, v: [75n, 50n, 1000n] },                       // deposit (si=0)
            { cat: PUSD, v: [60n, 40n, 4000n] },                       // transfer-fee (si=1)
            { cat: PUSD, v: [50n, 4000n, 0n] },                        // unshield (si=2)
        ][si]
        const [cHi, cLo] = table.cat === PUSD ? limbs(PUSD) : [0n, 0n]
        return noteCommitmentMulti6(cHi, cLo, table.v[j], 444n + BigInt(j), 2001n + K + BigInt(j), 6001n + K + BigInt(j))
    }
    const [depHi, depLo] = limbs(PUSD)
    const stmt = [
        { pv: 125n, pvSign: 0n, bch: 1000n, bchSign: 0n },             // deposit
        { pv: 0n, pvSign: 0n, bch: 1000n, bchSign: 1n },               // transfer-fee
        { pv: 250n, pvSign: 1n, bch: 1000n, bchSign: 1n },             // unshield
    ][si]
    return {
        /* NOTE: newRoot here is a TEST SENTINEL (the envelope spec pins the
           legs + the dispatch, not the circuit binding — the real orchestrator
           computes the merkle append root; the crypto spec pins THAT). */
        sc: { nf0, nf1, cm0: outNote(0), cm1: outNote(1), cm2: outNote(2), depCatHi: depHi, depCatLo: depLo, newRoot: 0x1234abcdn, ...stmt },
        publicSignals: fx.fixtures[RELEASE_KEY[['deposit', 'transfer-fee', 'unshield'][si]]].inputs,
        proof: fx.fixtures[RELEASE_KEY[['deposit', 'transfer-fee', 'unshield'][si]]].proof,
        nullSet: nullSetWitnessMulti6([], nf0, nf1),
    }
}

const POOL = (floatSats) => ({
    inProg0: { txid: '11'.repeat(32), vout: 1, sats: 1000n },
    inProg1: { txid: '11'.repeat(32), vout: 2, sats: 1000n },
    inProg2: { txid: '11'.repeat(32), vout: 3, sats: 1000n },
    inState: { txid: '11'.repeat(32), vout: 0, sats: 1000n },
    inWA: { txid: '22'.repeat(32), vout: 0, sats: 1000n },
    inWB: { txid: '22'.repeat(32), vout: 1, sats: 1000n },
    inFloat: { txid: '33'.repeat(32), vout: 0, sats: floatSats },
})
const WALLET = '76a914000000000000000000000000000000000000000088ac'

describe('the multi6 action envelope (the class dispatch)', () => {
    it('dispatches the class table from the statement parts', () => {
        const base = { pv: 0n, pvSign: 0n, bch: 0n, bchSign: 0n }
        expect(classOfMulti6({ ...base, bch: 1000n, bchSign: 1n })).toBe('E')
        expect(classOfMulti6(base)).toBe('M2')
        expect(classOfMulti6({ ...base, bch: 5000n, bchSign: 0n })).toBe('T')
        expect(classOfMulti6({ ...base, pv: 125n, pvSign: 0n })).toBe('DS')
        expect(classOfMulti6({ ...base, pv: 125n, pvSign: 0n, holdingsIn: true })).toBe('DE')
        expect(classOfMulti6({ ...base, pv: 250n, pvSign: 1n })).toBe('U')
    })

    it('builds the E envelope: 7 in / 8 out, the fee carved EXACTLY bch, the fixed legs', async () => {
        const p = scenarioParts(1)
        const r = await buildMulti6Action({ sc: p.sc, publicSignals: p.publicSignals, proof: p.proof, nullSet: p.nullSet, poolPrevouts: POOL(5000n) })
        expect(r.classId).toBe('E')
        expect(r.tx.inputs).toHaveLength(7)
        expect(r.tx.outputs).toHaveLength(8)
        expect(r.fee).toBe(p.sc.bch)                 /* 5,000 in - 4,000 float' == the 1,000-sat carve */
        expect(r.floatOut).toBe(4000n)
        /* the carrier + state legs byte-exact vs the wire layer */
        expect(r.tx.outputs[0].lockingBytecode).toEqual(carrierOutputMulti6(carrierMulti6(p.sc)))
        expect(r.tx.outputs[0].valueSatoshis).toBe(0n)
        expect(r.tx.outputs[1].token.nft.commitment).toEqual(stateCommitmentMulti6(p.sc.newRoot, p.nullSet.finalNullRoot))
        expect(r.tx.outputs[1].token.amount).toBe(0n)   /* NO balance on the multi6 state NFT */
        expect(r.tx.inputs[4].unlockingBytecode.length).toBe(8445)   /* the pinned walk-A witness size */
        expect(r.txid).toMatch(/^[0-9a-f]{64}$/)
        /* the dust'/walks' legs */
        expect(r.tx.outputs.slice(2, 7).every((o) => o.valueSatoshis === MULTI6_DUST_SATS)).toBe(true)
    })

    it('builds the U envelope: 8 in / 10 out, tokH\' = the remainder, the payout = pv', async () => {
        const p = scenarioParts(2)
        const r = await buildMulti6Action({
            sc: p.sc, publicSignals: p.publicSignals, proof: p.proof, nullSet: p.nullSet,
            poolPrevouts: POOL(5000n), holdingsPrevout: { txid: '44'.repeat(32), vout: 0, sats: 1000n, ftAmount: 300n },
            walletLockingHex: WALLET,
        })
        expect(r.classId).toBe('U')
        expect(r.tx.inputs).toHaveLength(8)
        expect(r.tx.outputs).toHaveLength(10)
        expect(r.tx.outputs[8].token.amount).toBe(300n - 250n)     /* tokH\' = in - pv */
        expect(r.tx.outputs[9].token.amount).toBe(250n)           /* the payout */
        expect(r.tx.outputs[9].valueSatoshis).toBe(MULTI6_DUST_SATS)
        /* the smoke's conservation: bch (1,000) EXACTLY funds the payout's dust
           (the carve = fee + payout-dust in the real op sizing — here fee 0); the
           float carries the carve (asserted via floatOut below). */
        expect(r.fee).toBe(0n)
        expect(r.floatOut).toBe(4000n)
    })

    it('builds the DS envelope: the spawned holdings + the topup riding the deposit; rejects the wrong FT', async () => {
        const p = scenarioParts(0)
        const userInput = (ft) => ({
            /* sats EXACTLY cover the float delta + the spawned dust (the bench's
               smoke conservation: no change leg → fee 0) */
            spec: { txid: '55'.repeat(32), vout: 0, sats: 2000n, ftAmount: ft },
            unlocking: new Uint8Array(0),
            sourceLockingHex: '51',
        })
        const r = await buildMulti6Action({
            sc: p.sc, publicSignals: p.publicSignals, proof: p.proof, nullSet: p.nullSet,
            poolPrevouts: POOL(5000n), userInput: userInput(125n),
        })
        expect(r.classId).toBe('DS')
        expect(r.tx.inputs).toHaveLength(8)
        expect(r.tx.outputs).toHaveLength(9)
        expect(r.tx.outputs[8].token.amount).toBe(125n)   /* the SPAWNED holdings == pv */
        expect(r.floatOut).toBe(6000n)                    /* 5,000 + the 1,000-sat topup */
        expect(r.fee).toBe(0n)                             /* the deposit funds its own legs (no carve) */
        await expect(buildMulti6Action({
            sc: p.sc, publicSignals: p.publicSignals, proof: p.proof, nullSet: p.nullSet,
            poolPrevouts: POOL(5000n), userInput: userInput(124n),
        })).rejects.toThrow('EXACTLY pv')
        await expect(buildMulti6Action({
            sc: p.sc, publicSignals: p.publicSignals, proof: p.proof, nullSet: p.nullSet,
            poolPrevouts: POOL(5000n),
        })).rejects.toThrow('user input is required')
    })

    it('builds the DE envelope: the holdings GROW (tokH\' = in + pv) with the change leg', async () => {
        const p = scenarioParts(0)
        const r = await buildMulti6Action({
            sc: { ...p.sc, holdingsIn: true }, publicSignals: p.publicSignals, proof: p.proof, nullSet: p.nullSet,
            poolPrevouts: POOL(5000n),
            userInput: { spec: { txid: '55'.repeat(32), vout: 0, sats: 10000n, ftAmount: 125n }, unlocking: new Uint8Array(0), sourceLockingHex: '51' },
            holdingsPrevout: { txid: '44'.repeat(32), vout: 0, sats: 1000n, ftAmount: 175n },
            change: { lockingHex: WALLET, sats: 1000n },
        })
        expect(r.classId).toBe('DE')
        expect(r.tx.inputs).toHaveLength(9)
        expect(r.tx.outputs).toHaveLength(10)
        expect(r.tx.outputs[8].token.amount).toBe(175n + 125n)   /* the grown holdings */
    })

    it('rejects the class-table confusions (U with a user input)', async () => {
        const p = scenarioParts(2)
        await expect(buildMulti6Action({
            sc: p.sc, publicSignals: p.publicSignals, proof: p.proof, nullSet: p.nullSet,
            poolPrevouts: POOL(5000n), holdingsPrevout: { txid: '44'.repeat(32), vout: 0, sats: 1000n, ftAmount: 300n },
            walletLockingHex: WALLET,
            userInput: { spec: { txid: '55'.repeat(32), vout: 0, sats: 1000n }, unlocking: new Uint8Array(0), sourceLockingHex: '51' },
        })).rejects.toThrow('U: the unshield has no user input')
    })
})

describe('the ENVELOPE revision (design v2 — the float-scriptSig carrier)', () => {
    /* deterministic 200-B packets (the bench's dummyPackets pattern). */
    const dummyPackets = (tag) => Array.from({ length: 3 }, (_, i) => {
        const p = new Uint8Array(200)
        p[0] = tag
        p[1] = i
        p.fill(tag, 32, 64)
        for (let j = 64; j < 200; j += 1) p[j] = (tag + i + j) & 0xff
        return p
    })

    it('keeps the DEPLOYED default byte-identical: no program, no packets — input 6 stays the bare H push', async () => {
        const p = scenarioParts(1)
        const r = await buildMulti6Action({ sc: p.sc, publicSignals: p.publicSignals, proof: p.proof, nullSet: p.nullSet, poolPrevouts: POOL(5000n) })

        const bare = Uint8Array.from([...encodeDataPush(Uint8Array.from(Buffer.from(PROGRAM_DEPLOYED.hScriptHex, 'hex')))])
        expect(r.tx.inputs[6].unlockingBytecode.length).toBe(bare.length)
        expect(Array.from(r.tx.inputs[6].unlockingBytecode)).toEqual(Array.from(bare))
    })

    it('wires the three packets into input 6\'s unlocking ahead of the H push (parse round-trip)', async () => {
        const p = scenarioParts(1)
        const packets = dummyPackets(0xc1)
        const r = await buildMulti6Action({
            sc: p.sc, publicSignals: p.publicSignals, proof: p.proof, nullSet: p.nullSet,
            poolPrevouts: POOL(5000n),
            program: { ...PROGRAM_DEPLOYED, envelope: true },
            envelopePackets: packets,
        })

        expect(r.classId).toBe('E')
        const hUnlocking = Uint8Array.from([...encodeDataPush(Uint8Array.from(Buffer.from(PROGRAM_DEPLOYED.hScriptHex, 'hex')))])
        const parsed = parseEnvelopeUnlocking(r.tx.inputs[6].unlockingBytecode, hUnlocking)

        expect(parsed).not.toBeNull()
        for (let i = 0; i < 3; i += 1) {
            expect(Array.from(parsed.packets[i])).toEqual(Array.from(packets[i]))
        }
        /* every other input is untouched (the walks, the program unlockings) */
        expect(r.tx.inputs).toHaveLength(7)
    })

    it('REFUSES an envelope pool without the packets (the atomic-delivery invariant)', async () => {
        const p = scenarioParts(1)
        await expect(buildMulti6Action({
            sc: p.sc, publicSignals: p.publicSignals, proof: p.proof, nullSet: p.nullSet,
            poolPrevouts: POOL(5000n),
            program: { ...PROGRAM_DEPLOYED, envelope: true },
        })).rejects.toThrow(/REQUIRES the three note-opening packets/)
    })
})
