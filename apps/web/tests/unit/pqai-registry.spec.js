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

describe('lib/pool/pqai/registry.js — the seven-tier fleet', () => {
    it('pins the self-funding parameters', () => {
        expect(PQAI_PARAMS.batch).toBe(8) // the k=3 flush chunk
        expect(PQAI_PARAMS.n).toBe(2) // the m1n2 pair withdrawal
        expect(PQAI_PARAMS.feeDep).toBe(10000) // f: the prepaid flush share
        expect(PQAI_PARAMS.phi).toBe(210000) // PHI: the prepaid withdrawal fee
        expect(PQAI_PARAMS.wFloat).toBe(100000) // the W genesis float
        expect(PQAI_PARAMS.network).toBe('chipnet') // the rehearsal network
    })

    it('ships SEVEN tiers, 1..7, in order', () => {
        expect(PQAI_POOLS.length).toBe(7)
        expect(PQAI_POOLS.map((p) => p.tier)).toEqual([1, 2, 3, 4, 5, 6, 7])
    })

    it('carries the ASCENDING D ladder on both networks', () => {
        const chipnet = PQAI_POOLS.map((p) => BigInt(p.chipnetD))
        const mainnet = PQAI_POOLS.map((p) => BigInt(p.mainnetD))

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

        for (const pool of PQAI_POOLS) {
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

    it('resolves one tier + the whole list', () => {
        expect(getPqaiPool(3).tier).toBe(3)
        expect(getPqaiPool(99)).toBeUndefined()
        expect(getPqaiPools()).toBe(PQAI_POOLS)
    })

    it('gates withdrawals on the self-funding rule (the boundary pinned)', () => {
        /* The tiers BELOW PHI (210,000) cannot self-fund a withdrawal. */
        expect(tierCanWithdraw(getPqaiPool(1))).toBe(false) // 10,000
        expect(tierCanWithdraw(getPqaiPool(2))).toBe(false) // 50,000
        expect(tierCanWithdraw(getPqaiPool(3))).toBe(false) // 100,000

        /* THE REVIEW FINDING: tier 4 (500,000) is ABOVE PHI, so the
           function says TRUE — contradicting the header/README's
           "tiers 1-4 do not offer withdrawals". Pinned as-shipped; the
           Hush team resolves the intent (PHI vs the documented rule). */
        expect(tierCanWithdraw(getPqaiPool(4))).toBe(true)

        expect(tierCanWithdraw(getPqaiPool(5))).toBe(true)
        expect(tierCanWithdraw(getPqaiPool(6))).toBe(true)
        expect(tierCanWithdraw(getPqaiPool(7))).toBe(true)
    })

    it('computes the all-in deposit cost (D + f)', () => {
        expect(depositCost(getPqaiPool(1))).toBe(10000n + 10000n)
        expect(depositCost(getPqaiPool(7))).toBe(10_000_000n + 10_000n)
    })
})
