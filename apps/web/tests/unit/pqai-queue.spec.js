// apps/web/tests/unit/pqai-queue.spec.js
//
// The PQAI public flush-queue indicator (lib/pool/pqai/queue.js): the pure
// HISTORY ARITHMETIC over the two scripthash histories (deposits = D minus
// both-touching; flushes = the both-touching set minus the GENESIS, excluded
// BY TXID per the F2 ruling; queued = deposits - flushes*BATCH), the electrum
// scripthash derivation (sha256 of the locking, byte-REVERSED — pinned against
// tier 1's REAL lockings), the fresh-pool and flushed states, the withdrawable
// flag (flushes > 0), and the whole fleet scan (7 pools, tier order, the
// network-keyed registry resolution through getCluster's networkId).
//
// The F2 ruling (the Hush response, 2026-12-14): `lastFlushHeight` is NULL
// until a REAL flush — the genesis is excluded by its txid (the registry
// carries each pool's genesis), so the count and the height can never
// disagree. The fixtures therefore use each pool's REAL genesis txid.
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

import { getPqaiPool, PQAI_PARAMS } from '@/lib/pool/pqai/registry.js'
import { scanPqaiFleet, scanPqaiQueue } from '@/lib/pool/pqai/queue.js'

/* Tier 1's REAL lockings + their electrum scripthashes (sha256 of the
   locking script, byte-REVERSED — the convention pinned by the repo's
   scan specs; computed independently of the implementation with
   python's hashlib: digest()[::-1].hex(), NOT a char-wise hex reverse). */
const TIER1_D_SH = '736ebd3ac9327e80abd564c8bc34da73aa46f98b8cf9e18813b9735bc15621bd'
const TIER1_W_SH = '88f3686f9fcbae8a54bebfc4086167fa9f06b0c7763e03c5906e61cb99ab07c9'

/* Each pool's REAL genesis entry (height 100 — the F2 exclusion matches
   the TXID, so the fixtures must carry the real ones). */
const genesisOf = (pool) => ({ tx_hash: pool.genesis, height: 100 })

/* A synthetic history: N deposits + the genesis + the flush txs on the D
   side; the W side carries the genesis + the flushes (a flush spends
   BOTH covenants). */
const DEPOSITS = Array.from({ length: 20 }, (_, i) => ({
    tx_hash: 'dep' + String(i).padStart(61, '0'),
    height: 200 + i,
}))
const FLUSHES = [
    { tx_hash: 'flush'.padEnd(59, '0') + 'aa', height: 300 },
    { tx_hash: 'flush'.padEnd(59, '0') + 'bb', height: 320 },
]
const dHistory = (genesis, deposits, flushes) => [genesis, ...deposits, ...flushes]
const wHistory = (genesis, flushes) => [genesis, ...flushes]

describe('lib/pool/pqai/queue.js — the public flush-queue indicator', () => {
    beforeEach(() => {
        vi.clearAllMocks()
        getClusterMock.mockResolvedValue(cluster)
    })

    it('queries the ELECTRUM SCRIPHASHES of BOTH lockings (sha256, reversed)', async () => {
        const pool = getPqaiPool('chipnet', 1)

        cluster.getScripthashHistory
            .mockResolvedValueOnce([genesisOf(pool)]) /* the D side */
            .mockResolvedValueOnce([genesisOf(pool)]) /* the W side */

        await scanPqaiQueue(cluster, pool)

        expect(cluster.getScripthashHistory).toHaveBeenCalledTimes(2)
        expect(cluster.getScripthashHistory).toHaveBeenNthCalledWith(1, TIER1_D_SH)
        expect(cluster.getScripthashHistory).toHaveBeenNthCalledWith(2, TIER1_W_SH)
    })

    it('counts a FRESH pool: the queued deposits, no flush, not withdrawable', async () => {
        const pool = getPqaiPool('chipnet', 1)
        const genesis = genesisOf(pool)

        /* 3 deposits, nothing flushed yet. */
        cluster.getScripthashHistory
            .mockResolvedValueOnce(dHistory(genesis, DEPOSITS.slice(0, 3), []))
            .mockResolvedValueOnce(wHistory(genesis, []))

        const state = await scanPqaiQueue(cluster, pool)

        /* F2 (the Hush ruling, 2026-12-14): the genesis is excluded BY TXID —
           lastFlushHeight is NULL until a real flush (the as-shipped code
           reported the genesis height; patched per the blessed option (a)). */
        expect(state).toEqual(expect.objectContaining({
            tier: 1,
            deposits: 3,
            flushes: 0,
            queued: 3,
            untilFlush: PQAI_PARAMS.batch - 3,
            lastFlushHeight: null,
            withdrawable: false,
        }))
    })

    it('counts a FLUSHED fleet state: the FIFO depth + the withdrawable flag', async () => {
        const pool = getPqaiPool('chipnet', 1)
        const genesis = genesisOf(pool)

        /* 20 deposits, 2 flushes consumed 2 x BATCH = 16 -> 4 queued. */
        cluster.getScripthashHistory
            .mockResolvedValueOnce(dHistory(genesis, DEPOSITS, FLUSHES))
            .mockResolvedValueOnce(wHistory(genesis, FLUSHES))

        const state = await scanPqaiQueue(cluster, pool)

        expect(state.deposits).toBe(20)
        expect(state.flushes).toBe(2)
        expect(state.queued).toBe(20 - 2 * PQAI_PARAMS.batch)
        expect(state.untilFlush).toBe(PQAI_PARAMS.batch - (20 - 2 * PQAI_PARAMS.batch))
        expect(state.lastFlushHeight).toBe(320)
        expect(state.withdrawable).toBe(true)
    })

    it('carries the tier + denomination in every row', async () => {
        const pool = getPqaiPool('chipnet', 7)

        cluster.getScripthashHistory.mockResolvedValue([genesisOf(pool)])

        const state = await scanPqaiQueue(cluster, pool)

        expect(state.tier).toBe(7)
        expect(state.d).toBe(pool.chipnetD)
    })

    it('scans the WHOLE fleet in tier order through the given network cluster', async () => {
        /* Every pool sees its OWN real genesis (the F2 exclusion matches the
           txid): the D call + the W call per pool, in tier order. */
        let call = 0
        cluster.getScripthashHistory.mockImplementation(async () => {
            const pool = getPqaiPool('chipnet', Math.floor(call / 2) + 1)
            call += 1
            return [genesisOf(pool)]
        })

        const fleet = await scanPqaiFleet('chipnet')

        /* C4: the fleet scan resolves the NETWORK-KEYED registry list. */
        expect(getClusterMock).toHaveBeenCalledWith('chipnet')
        expect(fleet.length).toBe(7)
        expect(fleet.map((f) => f.tier)).toEqual([1, 2, 3, 4, 5, 6, 7])
        expect(fleet.every((f) => f.deposits === 0 && f.flushes === 0 && f.queued === 0)).toBe(true)
        expect(fleet.every((f) => f.untilFlush === PQAI_PARAMS.batch)).toBe(true)
        expect(fleet.every((f) => f.lastFlushHeight === null && f.withdrawable === false)).toBe(true)
    })
})
