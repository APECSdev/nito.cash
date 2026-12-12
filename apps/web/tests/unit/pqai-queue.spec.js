// apps/web/tests/unit/pqai-queue.spec.js
//
// The PQAI public flush-queue indicator (lib/pool/pqai/queue.js): the pure
// HISTORY ARITHMETIC over the two scripthash histories (deposits = D minus
// both-touching; flushes = both minus genesis; queued = deposits -
// flushes*BATCH), the electrum scripthash derivation (sha256 of the locking,
// byte-REVERSED — pinned against tier 1's REAL lockings), the fresh-pool
// and flushed states, the withdrawable flag (flushes > 0), and the whole
// fleet scan (7 pools, tier order, the network handed to getCluster).
//
// The FulcrumCluster is mocked at getCluster (the module boundary); the
// histories are synthetic but shaped exactly like electrum scripthash
// history entries ({tx_hash, height}).

import { beforeEach, describe, expect, it, vi } from 'vitest'

const { cluster, getClusterMock } = vi.hoisted(() => ({
    cluster: {
        getScripthashHistory: vi.fn(async () => []),
    },
    getClusterMock: vi.fn(),
}))

vi.mock('@/lib/bch/provider.js', () => ({
    getCluster: getClusterMock,
}))

import { getPqaiPools, PQAI_PARAMS } from '@/lib/pool/pqai/registry.js'
import { scanPqaiFleet, scanPqaiQueue } from '@/lib/pool/pqai/queue.js'

/* Tier 1's REAL lockings + their electrum scripthashes (sha256 of the
   locking script, byte-REVERSED — the convention pinned by the repo's
   scan specs; computed independently of the implementation with
   python's hashlib: digest()[::-1].hex(), NOT a char-wise hex reverse). */
const TIER1_D_SH = '736ebd3ac9327e80abd564c8bc34da73aa46f98b8cf9e18813b9735bc15621bd'
const TIER1_W_SH = '88f3686f9fcbae8a54bebfc4086167fa9f06b0c7763e03c5906e61cb99ab07c9'

/* A synthetic history: 20 deposits + the genesis + 2 flush txs on the D
   side; the W side carries the genesis + the 2 flushes (a flush spends
   BOTH covenants). */
const GENESIS_TX = { tx_hash: 'genesis'.padEnd(64, '0'), height: 100 }
const DEPOSITS = Array.from({ length: 20 }, (_, i) => ({
    tx_hash: 'dep' + String(i).padStart(61, '0'),
    height: 200 + i,
}))
const FLUSHES = [
    { tx_hash: 'flush'.padEnd(59, '0') + 'aa', height: 300 },
    { tx_hash: 'flush'.padEnd(59, '0') + 'bb', height: 320 },
]

/* A D-history of the synthetic scenario. */
const dHistory = (deposits, flushes) => [GENESIS_TX, ...deposits, ...flushes]
const wHistory = (flushes) => [GENESIS_TX, ...flushes]

describe('lib/pool/pqai/queue.js — the public flush-queue indicator', () => {
    beforeEach(() => {
        vi.clearAllMocks()
        getClusterMock.mockResolvedValue(cluster)
    })

    it('queries the ELECTRUM SCRIPHASHES of BOTH lockings (sha256, reversed)', async () => {
        cluster.getScripthashHistory
            .mockResolvedValueOnce([GENESIS_TX]) /* the D side */
            .mockResolvedValueOnce([GENESIS_TX]) /* the W side */

        await scanPqaiQueue(cluster, getPqaiPools()[0])

        expect(cluster.getScripthashHistory).toHaveBeenCalledTimes(2)
        expect(cluster.getScripthashHistory).toHaveBeenNthCalledWith(1, TIER1_D_SH)
        expect(cluster.getScripthashHistory).toHaveBeenNthCalledWith(2, TIER1_W_SH)
    })

    it('counts a FRESH pool: the queued deposits, no flush, not withdrawable', async () => {
        /* 3 deposits, nothing flushed yet (the genesis is excluded — it
           touched BOTH covenants). */
        cluster.getScripthashHistory
            .mockResolvedValueOnce(dHistory(DEPOSITS.slice(0, 3), []))
            .mockResolvedValueOnce(wHistory([]))

        const state = await scanPqaiQueue(cluster, getPqaiPools()[0])

        /* NOTE (pinned as-shipped): `lastFlushHeight` with ZERO flushes
           reports the GENESIS height — the both-touching set always contains
           the genesis, and the implementation takes Math.max over it. A
           display-semantic nit filed in the review (the UI must check
           `flushes > 0` before reading it as a flush height). */
        expect(state).toEqual(expect.objectContaining({
            tier: 1,
            deposits: 3,
            flushes: 0,
            queued: 3,
            untilFlush: PQAI_PARAMS.batch - 3,
            lastFlushHeight: 100, /* the genesis height — see the note */
            withdrawable: false,
        }))
    })

    it('counts a FLUSHED fleet state: the FIFO depth + the withdrawable flag', async () => {
        /* 20 deposits, 2 flushes consumed 2 x BATCH = 16 -> 4 queued. */
        cluster.getScripthashHistory
            .mockResolvedValueOnce(dHistory(DEPOSITS, FLUSHES))
            .mockResolvedValueOnce(wHistory(FLUSHES))

        const state = await scanPqaiQueue(cluster, getPqaiPools()[0])

        expect(state.deposits).toBe(20)
        expect(state.flushes).toBe(2)
        expect(state.queued).toBe(20 - 2 * PQAI_PARAMS.batch)
        expect(state.untilFlush).toBe(PQAI_PARAMS.batch - (20 - 2 * PQAI_PARAMS.batch))
        expect(state.lastFlushHeight).toBe(320)
        expect(state.withdrawable).toBe(true)
    })

    it('carries the tier + denomination in every row', async () => {
        cluster.getScripthashHistory.mockResolvedValue([GENESIS_TX])

        const state = await scanPqaiQueue(cluster, getPqaiPools()[6])

        expect(state.tier).toBe(7)
        expect(state.d).toBe(getPqaiPools()[6].chipnetD)
    })

    it('scans the WHOLE fleet in tier order through the given network cluster', async () => {
        /* Every pool sees the same synthetic fresh state. */
        cluster.getScripthashHistory.mockResolvedValue([GENESIS_TX])

        const fleet = await scanPqaiFleet('chipnet')

        expect(getClusterMock).toHaveBeenCalledWith('chipnet')
        expect(fleet.length).toBe(7)
        expect(fleet.map((f) => f.tier)).toEqual([1, 2, 3, 4, 5, 6, 7])
        expect(fleet.every((f) => f.deposits === 0 && f.queued === 0)).toBe(true)
        expect(fleet.every((f) => f.untilFlush === PQAI_PARAMS.batch)).toBe(true)
    })
})
