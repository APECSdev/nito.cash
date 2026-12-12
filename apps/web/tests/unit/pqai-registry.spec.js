// apps/web/tests/unit/pqai-registry.spec.js
//
// The PQAI tier-fleet registry (lib/pool/pqai/registry.js): the self-funding
// parameters, the seven chipnet tier pools' SHAPE (the D/W covenant lockings
// read off each genesis — P2SH32 aa20…87, unique per tier; the unique
// genesis txids; the ascending D ladder on BOTH networks), the withdrawal
// self-funding gate, and the deposit cost.
//
// NOTE (the review finding, filed for the Hush team 2026-12-14): the header
// + README say "the chipnet tiers 1-4 DO NOT offer withdrawals", but
// tierCanWithdraw compares chipnetD against PHI (210,000) — tier 4's
// chipnetD (500,000) is ABOVE PHI and the function returns TRUE. The spec
// pins the CODE's actual behavior with the boundary called out so the
// day the intent is resolved (PHI vs the documented tiers-1-4 rule), this
// pin makes the change deliberate.

import { describe, expect, it } from 'vitest'

import {
    PQAI_PARAMS,
    PQAI_POOLS,
    depositCost,
    getPqaiPool,
    getPqaiPools,
    tierCanWithdraw,
} from '@/lib/pool/pqai/registry.js'

/* The C4 ruling (the Hush response, 2026-12-14): the registry is
   NETWORK-KEYED — a mainnet tier is a different POOL, never a conditional
   denomination; the chipnet list is the only live one today. */
const CHIPNET = PQAI_POOLS.chipnet

describe('lib/pool/pqai/registry.js — the seven-tier fleet', () => {
    it('pins the self-funding parameters', () => {
        expect(PQAI_PARAMS.batch).toBe(8) // the k=3 flush chunk
        expect(PQAI_PARAMS.n).toBe(2) // the m1n2 pair withdrawal
        expect(PQAI_PARAMS.feeDep).toBe(10000) // f: the prepaid flush share
        expect(PQAI_PARAMS.phi).toBe(210000) // PHI: the prepaid withdrawal fee
        expect(PQAI_PARAMS.wFloat).toBe(100000) // the W genesis float
        expect(PQAI_PARAMS.network).toBe('chipnet') // the rehearsal network
    })

    it('is NETWORK-KEYED (the C4 ruling): chipnet is the only live list, mainnet empty until staged', () => {
        expect(Object.keys(PQAI_POOLS)).toEqual(['chipnet'])
        expect(getPqaiPools('chipnet')).toBe(CHIPNET)
        expect(getPqaiPools('mainnet')).toEqual([])
        expect(getPqaiPools('unknown-net')).toEqual([])
    })

    it('ships SEVEN chipnet tiers, 1..7, in order', () => {
        expect(CHIPNET.length).toBe(7)
        expect(CHIPNET.map((p) => p.tier)).toEqual([1, 2, 3, 4, 5, 6, 7])
    })

    it('carries the ASCENDING D ladder on both networks', () => {
        const chipnet = CHIPNET.map((p) => BigInt(p.chipnetD))
        const mainnet = CHIPNET.map((p) => BigInt(p.mainnetD))

        /* Strictly ascending, every tier. */
        for (let i = 1; i < chipnet.length; i++) {
            expect(chipnet[i] > chipnet[i - 1]).toBe(true)
            expect(mainnet[i] > mainnet[i - 1]).toBe(true)
        }

        /* The documented stage (mainnet ≈ $25 … $25,000 at $250/BCH). */
        expect(mainnet[0]).toBe(10_000_000n)
        expect(mainnet[6]).toBe(10_000_000_000n)
    })

    it('carries the D/W covenant lockings read off each genesis (P2SH32, unique)', () => {
        const seenLockings = new Set()
        const seenGenesis = new Set()

        for (const pool of CHIPNET) {
            /* The P2SH32 shape: aa20 <32 bytes> 87 (68 hex chars). */
            expect(pool.dLocking).toMatch(/^aa20[0-9a-f]{64}87$/)
            expect(pool.wLocking).toMatch(/^aa20[0-9a-f]{64}87$/)
            expect(pool.dLocking).not.toBe(pool.wLocking)

            /* Every locking + every genesis is unique across the fleet. */
            seenLockings.add(pool.dLocking)
            seenLockings.add(pool.wLocking)
            expect(pool.genesis).toMatch(/^[0-9a-f]{64}$/)
            seenGenesis.add(pool.genesis)
        }

        expect(seenLockings.size).toBe(14)
        expect(seenGenesis.size).toBe(7)
    })

    it('resolves one tier + the whole list (the network-keyed seam)', () => {
        expect(getPqaiPool('chipnet', 3).tier).toBe(3)
        expect(getPqaiPool('chipnet', 99)).toBeUndefined()
        expect(getPqaiPool('mainnet', 1)).toBeUndefined()
    })

    it('gates withdrawals on the self-funding rule (the F1 ruling: tiers 1-3)', () => {
        /* The F1 RULING (the Hush response, 2026-12-14): the CODE stands —
           the old "tiers 1-4" prose was their arithmetic slip, corrected to
           tiers 1-3 everywhere. Tier 4 (500k > PHI 210k) IS withdrawable —
           fee-heavy (~44% net cost, the chipnet-only awkward band) — and the
           UI must disclose the fee on its card. */
        expect(tierCanWithdraw(getPqaiPool('chipnet', 1))).toBe(false) // 10,000
        expect(tierCanWithdraw(getPqaiPool('chipnet', 2))).toBe(false) // 50,000
        expect(tierCanWithdraw(getPqaiPool('chipnet', 3))).toBe(false) // 100,000
        expect(tierCanWithdraw(getPqaiPool('chipnet', 4))).toBe(true) // 500,000 — the fee-heavy band
        expect(tierCanWithdraw(getPqaiPool('chipnet', 5))).toBe(true)
        expect(tierCanWithdraw(getPqaiPool('chipnet', 6))).toBe(true)
        expect(tierCanWithdraw(getPqaiPool('chipnet', 7))).toBe(true)
    })

    it('computes the all-in deposit cost (D + f)', () => {
        expect(depositCost(getPqaiPool('chipnet', 1))).toBe(10000n + 10000n)
        expect(depositCost(getPqaiPool('chipnet', 7))).toBe(10_000_000n + 10_000n)
    })
})
