// tests/unit/pool-bls-witness.spec.js
//
// The BLS12-381 witness builder + the op assembly — ORACLE-PINNED against
// the REGENERATED live ops (the Hush op-tooling replays deterministically:
// the deposit/transfer/unshield circuit inputs + the .full op records,
// regenerated on the ceremony VPS and committed as fixtures; every limb was
// chain-verified during the state-clobber recovery + our review):
//
//   · the TRANSFER + UNSHIELD circuit inputs reproduce BYTE-EXACT from
//     buildBlsWitness given the prior op's out-notes (the deterministic-rng
//     reproduction of the tooling's seeded secrets) — every field;
//   · the DEPOSIT reproduces every secrets-INDEPENDENT field (the fresh
//     CSPRNG phantoms are the wallet's own — the fixture's seeded pair
//     differs by design): the append witness, the cms, the roots;
//   · the nullSet walk data == the .full records (the on-chain walkA/walkB
//     witnesses);
//   · buildBlsOp binds the proof to the witness (both public inputs) and
//     emits the exact bls-op.json shape — the covenant limbs + nullSet of
//     the LIVE unshield op;
//   · snarkjs 0.7.6 verifies the LIVE op proof under the ceremony VK (the
//     client-side verify path — bls12-381 native);
//   · merklePathBls folds to treeRootBls (the shared tree convention).

import { readFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { join } from 'node:path'

import { describe, expect, it, vi } from 'vitest'
import * as snarkjs from 'snarkjs'
import { hexToBin } from '@bitauth/libauth'

import { buildBlsWitness, buildBlsOp, submitBlsAction, merklePathBls } from '@/lib/pool/bls-actions'
import { treeRootBls } from '@/lib/pool/notes-bls'
import { getPools } from '@/lib/pool/registry'

const fixture = (name) =>
    JSON.parse(readFileSync(join(process.cwd(), `tests/fixtures/pool/${name}`), 'utf8'))

const state = fixture('bls-pool-state.json')
const op = fixture('bls-op.json')
const vkey = fixture('verification_key_bls.json')
const depFull = fixture('bls-op-deposit.full')
const trFull = fixture('bls-op-transfer.full')
const unFull = fixture('bls-op-unshield.full')
const depIn = fixture('bls-op-deposit-input.json')
const trIn = fixture('bls-op-transfer-input.json')
const unIn = fixture('bls-op-unshield-input.json')

const pool = getPools('chipnet').find((p) => p.id === 'chipnet-pusd-role2-bls12381')
const CATEGORY = BigInt('0x' + state.category)

/* The op-tooling's deterministic rng (role2-op-witness-bls.mjs):
   rng(seed) = sha256(`${seed}:${c++}`), consumed mod the BLS scalar field.
   The out-notes burn 4 calls each (nk, ownerPub, rho, r) — after the
   deposit's 8 phantom calls. */
const R_BLS = 0x73eda753299d7d483339d80809a1d80553bda402fffe5bfeffffffff00000001n
const modr = (x) => ((x % R_BLS) + R_BLS) % R_BLS
const rng = (seed) => {
    let c = 0

    return () => BigInt('0x' + createHash('sha256').update(`${seed}:${c++}`).digest('hex'))
}
const seedOf = (suffix) => `bls-op-${state.deployTxid}-${suffix}`
const outNotesOf = (full, seed, skip = 0) => {
    const rnd = rng(seed)

    for (let i = 0; i < skip; i += 1) modr(rnd())

    return full.outNotes.map((rec) => {
        const nk = modr(rnd())
        const ownerPub = modr(rnd())
        const rho = modr(rnd())
        const r = modr(rnd())

        return { value: BigInt(rec.value), ownerPub, rho, r, nk }
    })
}
const inNotesOf = (full, base, indices) => indices.map((i) => ({
    note: {
        value: BigInt(full.outNotes[i - base].value),
        ownerPub: BigInt(full.outNotes[i - base].ownerPub),
        rho: BigInt(full.outNotes[i - base].rho),
        r: BigInt(full.outNotes[i - base].r),
    },
    nk: BigInt(full.outNotes[i - base].nk),
    index: i,
}))

/* the shared diff helper: every input field, JSON-normalized. */
const diffsOf = (witness, expectInput, skip = []) => {
    const diffs = []

    for (const key of Object.keys(expectInput)) {
        if (skip.includes(key)) continue
        if (JSON.stringify(witness.input[key]) !== JSON.stringify(expectInput[key])) diffs.push(key)
    }

    return diffs
}

describe('buildBlsWitness — the live-op oracle', () => {
    it('reproduces the TRANSFER circuit input BYTE-EXACT (every field)', () => {
        const witness = buildBlsWitness({
            inNotes: inNotesOf(depFull, 0, [0, 1]),
            outNotes: outNotesOf(trFull, seedOf('transfer-1000')),
            leaves: depFull.newLeaves,
            publicValueAbs: 0n,
            publicValueSign: 0n,
            isDeposit: false,
            assetCategory: CATEGORY,
            spentKeys: depFull.nullSet.keysAdded,
        })

        expect(diffsOf(witness, trIn)).toEqual([])

        /* the walk data is NOT a circuit-input field — pin it against the
           .full op record (the on-chain walkA/walkB witnesses). */
        expect(witness.nullSet.sibsA).toEqual(trFull.nullSet.sibsA)
        expect(witness.nullSet.midRoot).toBe(trFull.nullSet.midRoot)
        expect(witness.nullSet.sibsB).toEqual(trFull.nullSet.sibsB)
        expect(witness.nullSet.finalNullRoot).toBe(trFull.nullSet.finalNullRoot)
        expect(witness.nullSet.nullSetRootBefore).toBe(trFull.nullSet.nullSetRootBefore)
    }, 120000)

    it('reproduces the UNSHIELD circuit input BYTE-EXACT (every field)', () => {
        const witness = buildBlsWitness({
            inNotes: inNotesOf(trFull, 3, [3, 4]),
            outNotes: outNotesOf(unFull, seedOf('unshield-400')),
            leaves: trFull.newLeaves,
            publicValueAbs: 400n,
            publicValueSign: 1n,
            isDeposit: false,
            assetCategory: CATEGORY,
            spentKeys: [...depFull.nullSet.keysAdded, ...trFull.nullSet.keysAdded],
        })

        expect(diffsOf(witness, unIn)).toEqual([])

        /* the walk data vs the .full record (byte-exact — the live op's
           nullSet, also asserted against bls-op.json below). */
        expect(witness.nullSet.sibsA).toEqual(unFull.nullSet.sibsA)
        expect(witness.nullSet.midRoot).toBe(unFull.nullSet.midRoot)
        expect(witness.nullSet.sibsB).toEqual(unFull.nullSet.sibsB)
        expect(witness.nullSet.finalNullRoot).toBe(unFull.nullSet.finalNullRoot)
        expect(witness.nullSet.nullSetRootBefore).toBe(unFull.nullSet.nullSetRootBefore)
    }, 120000)

    it('reproduces the DEPOSIT\'s secrets-INDEPENDENT fields (the append witness + the cms + the roots)', () => {
        /* the 8 phantom-pair rng calls precede the out-notes' 12. */
        const witness = buildBlsWitness({
            inNotes: null,
            outNotes: outNotesOf(depFull, seedOf('deposit-1000'), 8),
            leaves: [],
            publicValueAbs: 1000n,
            publicValueSign: 0n,
            isDeposit: true,
            assetCategory: CATEGORY,
            spentKeys: [],
        })

        /* the fresh CSPRNG phantoms move the phantom-secret-derived fields
           only (inOwnerPub/inRho/inR/nk + the nullifiers + the actionHash). */
        expect(diffsOf(witness, depIn, ['inOwnerPub', 'inRho', 'inR', 'nk', 'nf', 'actionHash'])).toEqual([])
        /* the phantom STRUCTURE: value-0 pairs with all-zero membership paths. */
        expect(witness.input.inValue).toEqual(['0', '0'])
        expect(witness.input.inPathElements).toHaveLength(2)
        expect(witness.input.inPathBits).toHaveLength(2)
    }, 120000)

    it('anchors the DEPOSIT walk at the EMPTY nullSet (the phantom keys are fresh CSPRNG)', () => {
        const deposit = buildBlsWitness({
            inNotes: null,
            outNotes: outNotesOf(depFull, seedOf('deposit-1000'), 8),
            leaves: [],
            publicValueAbs: 1000n,
            publicValueSign: 0n,
            isDeposit: true,
            assetCategory: CATEGORY,
            spentKeys: [],
        })

        /* the deposit's walk keys derive from the PHANTOM pair's secrets —
           fresh CSPRNG in the wallet (the fixture's seeded pair differs by
           design), so only the ANCHOR is pinned: the genesis set is EMPTY. */
        expect(deposit.nullSet.nullSetRootBefore).toBe(depFull.nullSet.nullSetRootBefore)
        expect(deposit.nullSet.sibsA).toHaveLength(254)
        expect(deposit.nullSet.sibsB).toHaveLength(254)
    }, 120000)

    it('REFUSES a spent key (the replay guard throws inside the walk)', () => {
        expect(() => buildBlsWitness({
            inNotes: inNotesOf(depFull, 0, [0, 1]),
            outNotes: outNotesOf(trFull, seedOf('transfer-1000')),
            leaves: depFull.newLeaves,
            publicValueAbs: 0n,
            publicValueSign: 0n,
            isDeposit: false,
            assetCategory: CATEGORY,
            /* the deposit's OWN keys — replaying the transfer's first nullifier. */
            spentKeys: [...depFull.nullSet.keysAdded, ...trFull.nullSet.keysAdded],
        })).toThrow(/already spent/)
    }, 120000)

    it('merklePathBls folds to treeRootBls (the shared tree convention)', () => {
        const leaves = trFull.newLeaves.map(BigInt)

        for (const idx of [0, 3, 5]) {
            expect(merklePathBls(leaves, idx).root).toBe(treeRootBls(leaves))
        }
    })
})

describe('buildBlsOp — the op assembly + the proof binding', () => {
    /* the unshield witness rebuilt from the transfer's out-notes. */
    const witness = buildBlsWitness({
        inNotes: inNotesOf(trFull, 3, [3, 4]),
        outNotes: outNotesOf(unFull, seedOf('unshield-400')),
        leaves: trFull.newLeaves,
        publicValueAbs: 400n,
        publicValueSign: 1n,
        isDeposit: false,
        assetCategory: CATEGORY,
        spentKeys: [...depFull.nullSet.keysAdded, ...trFull.nullSet.keysAdded],
    })

    it('emits the exact bls-op.json shape (the covenant limbs + the nullSet of the LIVE op)', () => {
        const assembled = buildBlsOp(witness, { proof: op.proof, publicSignals: op.publicSignals }, {
            action: 'unshield',
            outNotes: [],
            balanceBefore: 1000n,
        })

        expect(assembled.covenant).toEqual(op.covenant)
        expect(assembled.nullSet.sibsA).toEqual(op.nullSet.sibsA)
        expect(assembled.nullSet.midRoot).toBe(op.nullSet.midRoot)
        expect(assembled.nullSet.sibsB).toEqual(op.nullSet.sibsB)
        expect(assembled.nullSet.finalNullRoot).toBe(op.nullSet.finalNullRoot)
        expect(assembled.nullSet.nullSetRootBefore).toBe(op.nullSet.nullSetRootBefore)
        expect(assembled.newRoot).toBe(op.newRoot)
        expect(assembled.pv).toBe(op.pv)
        expect(assembled.sign).toBe(op.sign)
    }, 120000)

    it('REFUSES a proof whose public inputs do not bind the witness', () => {
        expect(() => buildBlsOp(witness, { proof: op.proof, publicSignals: ['1', op.publicSignals[1]] }, {
            action: 'unshield',
            outNotes: [],
            balanceBefore: 1000n,
        })).toThrow(/n0/)
    })
})

describe('the client verify path (snarkjs bls12-381)', () => {
    it('verifies the LIVE op proof under the ceremony VK', async () => {
        const ok = await snarkjs.groth16.verify(vkey, op.publicSignals, op.proof)

        expect(ok).toBe(true)
    }, 120000)

    it('REJECTS a mutated public input', async () => {
        const ok = await snarkjs.groth16.verify(vkey, [op.publicSignals[0], '12345'], op.proof)

        expect(ok).toBe(false)
    }, 120000)
})

describe('submitBlsAction — the prove-first orchestrator', () => {
    /* The full flow against the LIVE unshield op: a FRESH test-key lock (the
       live lock's key is Hush's — the signature and therefore the lock TXID
       differ; the lock's SHAPE/amounts/tag are reproduced) → buildBlsAction
       over the fresh lock's actionInputs → the REAL pre-broadcast VM gate
       (every input must ACCEPT, both modes — the live actions' own bar) →
       the broadcast order + the note-delivery hook. */
    const lockOracle = fixture('bls-lock-oracle.json')
    const scenario = fixture('bls-unshield-scenario.json')

    const stateUtxo = {
        txid: scenario.prevouts[3].txid,
        vout: scenario.prevouts[3].vout,
        sats: BigInt(scenario.prevouts[3].sats),
        token: { amount: 1000n },
    }
    const blanks = [lockOracle.lockInputs[1], lockOracle.lockInputs[2]].map((u) => ({ txid: u.txid, vout: u.vout, sats: BigInt(u.sats), token: u.token }))
    const funding = { txid: lockOracle.lockInputs[0].txid, vout: lockOracle.lockInputs[0].vout, sats: BigInt(lockOracle.lockInputs[0].sats) }
    const TEST_KEY = hexToBin('11'.repeat(32))
    const TEST_ADDRESS = 'bchtest:qze8xcnypjah3zjse30pwrvdq497wlm6ygk7lxlj2u'

    it('runs prove → tag → lock → build → gate → broadcast together → saveNotes', async () => {
        const stages = []
        const broadcasts = []
        const broadcast = vi.fn(async (hex, label) => {
            broadcasts.push(label)

            return 'txid-' + label
        })
        const saveNotes = vi.fn()

        const result = await submitBlsAction({
            pool,
            stateUtxo,
            blanks,
            funding,
            supply: null,
            shield: 0n,
            changeAddress: TEST_ADDRESS,
            privateKey: TEST_KEY,
            prove: async () => op,
            broadcast,
            onStage: (name) => stages.push(name),
            saveNotes,
            payoutAddress: TEST_ADDRESS,
        })

        /* the full stage sequence. */
        expect(stages).toEqual(['proving', 'tagging', 'locking', 'building', 'gating', 'broadcasting', 'done'])

        /* the lock: the FRESH test-key signature (a different txid than the
           live 2369d12d…) but the SAME shape — two tagged fuel outputs at the
           program locking carrying THIS op's nullifier hash (== the LIVE
           lock's fuel tag — the tag derives from the op, not the key; the
           oracle stores the 12-char display prefix), the tokenless step,
           the walk pair, the BCH change. */
        const le32 = (v) => {
            const bytes = new Uint8Array(32)
            let x = BigInt(v)
            for (let i = 0; i < 32; i += 1) { bytes[i] = Number(x & 0xffn); x >>= 8n }
            return bytes
        }
        const nf0 = BigInt('0x' + op.covenant.nf0.match(/../g).reverse().join(''))
        const nf1 = BigInt('0x' + op.covenant.nf1.match(/../g).reverse().join(''))
        const tagHex = [...new Uint8Array(await crypto.subtle.digest('SHA-256', new Uint8Array([...le32(nf0), ...le32(nf1)])))]
            .map((b) => b.toString(16).padStart(2, '0')).join('')

        expect(result.lock.hex).not.toBe(lockOracle.lockExpectedHex)
        expect(result.lock.actionInputs.inA.sats).toBe(30000)
        expect(result.lock.actionInputs.inA.tag).toBe(tagHex)
        expect(result.lock.actionInputs.inB.tag).toBe(tagHex)
        expect(result.lock.actionInputs.inA.tag.slice(0, 12)).toBe(lockOracle.lockOutputs[0].token.commit)
        expect(result.lock.txid).not.toBe(lockOracle.lockTxid)

        /* the action: the six inputs spend the FRESH lock (the outpoints
           carry its txid) — the VM gate ACCEPTED every input in both modes
           (the strongest available pin for a fresh-key flow). */
        expect(result.action.tx.inputs).toHaveLength(6)
        expect(result.action.tx.inputs[0].outpointTransactionHash.length).toBe(32)

        /* the broadcast order: lock first, then the action (the action may
           spend the lock's UNCONFIRMED outputs). */
        expect(broadcasts).toEqual(['lock', 'action'])
        expect(result.lockTxid).toBe('txid-lock')
        expect(result.actionTxid).toBe('txid-action')

        /* the off-chain note hook fires with the op's out-notes. */
        expect(saveNotes).toHaveBeenCalledTimes(1)
        expect(saveNotes.mock.calls[0][0].outNotes).toEqual(op.outNotes)
        expect(result.outNotes).toEqual(op.outNotes)
        expect(result.newBalance).toBe(600n)
    }, 240000)

    it('validates its inputs + the prove result shape', async () => {
        await expect(submitBlsAction({ pool, stateUtxo, blanks, funding, changeAddress: TEST_ADDRESS, privateKey: TEST_KEY, broadcast: async () => 'x' }))
            .rejects.toThrow(/prove function/)
        await expect(submitBlsAction({ pool, stateUtxo, blanks, funding, changeAddress: TEST_ADDRESS, privateKey: TEST_KEY, prove: async () => ({ ...op, nullSet: undefined }), broadcast: async () => 'x' }))
            .rejects.toThrow(/nullSet/)
        await expect(submitBlsAction({ pool, stateUtxo, blanks, funding, changeAddress: TEST_ADDRESS, privateKey: TEST_KEY, prove: async () => ({ ...op, proof: null }), broadcast: async () => 'x' }))
            .rejects.toThrow(/op/)
    })
})
