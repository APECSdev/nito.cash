// tests/unit/pool-bls-action.spec.js
//
// The BLS six-input action + lock builders — pinned BYTE-EXACT against the LIVE
// confirmed unshield 42d2d655… and its lock 2369d12d… (all chain-verified during
// the 2026-12-08 handoff review):
//
//   · the vendored witness generator (bls/math.mjs + bls/protocol.mjs — the
//     BLS12-381 SI-GLS split over 4 P2SH32 inputs) reproduces ALL FOUR program
//     unlockings + both walk unlockings byte-exactly from bls-op.json;
//   · buildBlsAction assembles the FULL signature-free action tx — the txid
//     equals the live txid (the strongest possible oracle: no signatures, so
//     the whole transaction is deterministic from the op + prevouts);
//   · the pre-broadcast gate: every input ACCEPTS on the real bch-2026 VM in
//     BOTH consensus and standard modes (the live actions' own gate);
//   · verifyValues (the value-level reference of the split computation)
//     confirms the witness;
//   · the vendored ceremony VK == verification_key_bls.json (c30cf2f0…);
//   · buildBlsLock reproduces the live lock's six outputs byte-exactly
//     (the same inputs + the measured 2 sat/B fee policy → the same change).

import { readFileSync } from 'node:fs'
import { join } from 'node:path'

import { describe, expect, it } from 'vitest'
import { binToHex, hexToBin } from '@bitauth/libauth'

import { fromSnarkjs, VK } from '@/lib/pool/bls/math.mjs'
import { prove, txPushes, verifyValues, PLACE } from '@/lib/pool/bls/protocol.mjs'
import { unlockingsFor, evalTx } from '@/lib/pool/bls/vm.mjs'
import { buildBlsAction } from '@/lib/pool/bls-action'
import { buildBlsLock } from '@/lib/pool/bls-lock'
import { BLS12381_PROGRAM } from '@/lib/pool/verifier-program-bls'
import { getPools } from '@/lib/pool/registry'

const fixture = (name) =>
    JSON.parse(readFileSync(join(process.cwd(), `tests/fixtures/pool/${name}`), 'utf8'))

const op = fixture('bls-op.json')
const scenario = fixture('bls-unshield-scenario.json')
const lockOracle = fixture('bls-lock-oracle.json')
const vkey = fixture('verification_key_bls.json')

/* the LIVE transactions, decoded once (the oracle source). */
const { decodeTransaction } = await import('@bitauth/libauth')
const liveAction = decodeTransaction(hexToBin(scenario.expectedTxHex))
if (typeof liveAction === 'string') throw new Error(liveAction)
const liveLock = decodeTransaction(hexToBin(lockOracle.lockExpectedHex))
if (typeof liveLock === 'string') throw new Error(liveLock)
const liveUnl = liveAction.inputs.map((inp) => binToHex(inp.unlockingBytecode))
const walletLockingHex = binToHex(liveAction.outputs[2].lockingBytecode)

/* the registry entry IS the pool object (dogfoods the registry). */
const pool = getPools('chipnet').find((p) => p.id === 'chipnet-pusd-role2-bls12381')

const prevouts = {
    inA: { ...scenario.prevouts[0] },
    inB: { ...scenario.prevouts[1] },
    inStep: { ...scenario.prevouts[2] },
    inS: { ...scenario.prevouts[3] },
    inWA: { ...scenario.prevouts[4] },
    inWB: { ...scenario.prevouts[5] },
}

const build = async () => buildBlsAction({
    op,
    pool,
    prevouts,
    walletLockingHex,
    balanceBefore: 1000n,
})

describe('the vendored BLS witness generator (the bench port)', () => {
    it('carries the ceremony VK == verification_key_bls.json (sha256 c30cf2f0…)', () => {
        /* the vendored fixtures.js VK (noble points) vs the snarkjs export
           (snarkjs appends the projective "1" to every point — the affine
           coordinates are the leading elements). */
        const g1 = (P) => { const a = P.toAffine(); return [a.x.toString(), a.y.toString()] }
        const g2 = (P) => { const a = P.toAffine(); return [a.x.c0.toString(), a.x.c1.toString(), a.y.c0.toString(), a.y.c1.toString()] }
        expect(g1(VK.alpha)).toEqual(vkey.vk_alpha_1.slice(0, 2).map(String))
        expect(g2(VK.beta)).toEqual(vkey.vk_beta_2.flat().slice(0, 4).map(String))
        expect(g2(VK.gamma)).toEqual(vkey.vk_gamma_2.flat().slice(0, 4).map(String))
        expect(g2(VK.delta)).toEqual(vkey.vk_delta_2.flat().slice(0, 4).map(String))
        expect(VK.ic.map(g1)).toEqual(vkey.IC.map((pt) => pt.slice(0, 2).map(String)))
    })

    it('pins the deployed POOL placement (blob carriers 1/2/3, lens 4229/2200)', () => {
        expect(PLACE.blob).toEqual([1, 2, 3])
        expect(PLACE.blobLens).toEqual([4229, 2200])
    })

    it('reproduces the four program unlockings BYTE-EXACT (the live unshield)', () => {
        const fx = fromSnarkjs({ inputs: op.publicSignals, proof: op.proof })
        const w = prove(fx)
        const pushes = txPushes(w, hexToBin(BLS12381_PROGRAM.blobHex))
        const unl = unlockingsFor(pushes, hexToBin(BLS12381_PROGRAM.trampolineRedeemHex))

        for (let i = 0; i < 4; i += 1) {
            expect(binToHex(new Uint8Array(unl[i]))).toBe(liveUnl[i])
        }
    }, 120000)

    it('verifyValues confirms the witness (the value-level split reference)', () => {
        const fx = fromSnarkjs({ inputs: op.publicSignals, proof: op.proof })
        const w = prove(fx)
        const res = verifyValues(w)

        expect(res.ok).toBe(true)
    })
})

describe('buildBlsAction — the six-input signature-free action', () => {
    it('reproduces the LIVE unshield tx BYTE-EXACT (txid 42d2d655…)', async () => {
        const built = await build()

        expect(built.hex).toBe(scenario.expectedTxHex)
        expect(built.txid).toBe('42d2d655bcb1706e3b0896d219d166c96dc41e27f66a5afe9ae1d6ac65e2bdd8')
        expect(built.fee).toBe(64000n)
        expect(built.newBal).toBe(600n)
    }, 120000)

    it('ACCEPTS every input on the real bch-2026 VM, consensus + standard (the pre-broadcast gate)', async () => {
        const built = await build()
        const ctx = { sourceOutputs: built.sources, transaction: built.tx }

        for (const mode of ['consensus', 'standard']) {
            const results = evalTx(ctx, mode)

            for (const r of results) {
                expect(r.ok, `${mode}: ${r.error}`).toBe(true)
            }
        }
    }, 240000)
})

describe('buildBlsLock — the five-UTXO refill', () => {
    it('reproduces the LIVE lock outputs byte-exactly (the measured 2 sat/B policy)', async () => {
        /* a deterministic TEST key (the outputs are signature-independent). */
        const privateKey = new Uint8Array(32)
        for (let i = 0; i < 32; i += 1) privateKey[i] = i + 1

        const tag = hexToBin(prevouts.inA.tag)
        const built = await buildBlsLock({
            pool,
            tag,
            shield: 0n,
            fundingUtxo: { txid: lockOracle.lockInputs[0].txid, vout: lockOracle.lockInputs[0].vout, sats: lockOracle.lockInputs[0].sats },
            blanks: [
                { txid: lockOracle.lockInputs[1].txid, vout: lockOracle.lockInputs[1].vout, sats: lockOracle.lockInputs[1].sats },
                { txid: lockOracle.lockInputs[2].txid, vout: lockOracle.lockInputs[2].vout, sats: lockOracle.lockInputs[2].sats },
            ],
            changeAddress: 'bchtest:qze8xcnypjah3zjse30pwrvdq497wlm6ygk7lxlj2u',
            privateKey,
        })

        /* the live lock's outputs (decoded from the oracle hex). */
        expect(built.transaction.outputs).toHaveLength(liveLock.outputs.length)
        for (let i = 0; i < liveLock.outputs.length; i += 1) {
            expect(built.transaction.outputs[i].valueSatoshis).toBe(liveLock.outputs[i].valueSatoshis)
            expect(binToHex(built.transaction.outputs[i].lockingBytecode)).toBe(binToHex(liveLock.outputs[i].lockingBytecode))
            if (liveLock.outputs[i].token) {
                expect(built.transaction.outputs[i].token.amount).toBe(liveLock.outputs[i].token.amount)
                expect(binToHex(built.transaction.outputs[i].token.nft.commitment)).toBe(binToHex(liveLock.outputs[i].token.nft.commitment))
            }
        }
        /* the fee policy pin: the same probe → the same change (70,716 sats). */
        expect(built.transaction.outputs[5].valueSatoshis).toBe(70716n)
        expect(built.fee).toBe(1642n)
        /* the action-input handoff specs. */
        expect(built.actionInputs.inA).toMatchObject({ vout: 0, sats: 30000, tag: prevouts.inA.tag })
        expect(built.actionInputs.inStep).toMatchObject({ vout: 2, sats: 1000 })
        expect(built.actionInputs.inWA).toMatchObject({ vout: 3, sats: 2000 })
        expect(built.actionInputs.inWB).toMatchObject({ vout: 4, sats: 2000 })
    }, 120000)
})
