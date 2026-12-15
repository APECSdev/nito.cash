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
        getTransaction: vi.fn(async () => '00'),
    },
    getClusterMock: vi.fn(),
}))

vi.mock('@/lib/bch/provider.js', () => ({
    getCluster: getClusterMock,
}))

import { binToHex, encodeTransaction, hexToBin, sha256 } from '@bitauth/libauth'
import { getPqaiPool, PQAI_PARAMS, tierCanWithdraw } from '@/lib/pool/pqai/registry.js'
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

/* A raw tx hex whose output at the tier's D locking carries the note NFT
   (a REAL deposit) or is tokenless (a MISDIRECT) — built with libauth's own
   encoder so the queue's decodeTransaction round-trips real bytes. */
const rawDepositHex = (pool, { tokenless }) => {
    const output = {
        valueSatoshis: 546n,
        lockingBytecode: hexToBin(pool.dLocking),
    }
    if (!tokenless) {
        output.token = {
            category: hexToBin('aa'.repeat(32)),
            amount: 0n,
            nft: { commitment: new Uint8Array(0), capability: 'none' },
        }
    }
    return binToHex(encodeTransaction({
        version: 2,
        lockTime: 0,
        inputs: [{
            outpointIndex: 0,
            outpointTransactionHash: hexToBin('bb'.repeat(32)),
            unlockingBytecode: new Uint8Array(),
            sequenceNumber: 4294967295,
        }],
        outputs: [output],
    }))
}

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

        /* 3 deposits (all REAL — the raw fetch resolves token-bearing
           outputs), nothing flushed yet. */
        cluster.getTransaction.mockImplementation(async () => rawDepositHex(pool, { tokenless: false }))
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

    it('counts a FLUSHED fleet state: the FIFO depth + the F1 deposit-only truth', async () => {
        const pool = getPqaiPool('chipnet', 1)
        const genesis = genesisOf(pool)

        /* 20 deposits, 2 flushes consumed 2 x BATCH = 16 -> 4 queued. */
        cluster.getTransaction.mockImplementation(async () => rawDepositHex(pool, { tokenless: false }))
        cluster.getScripthashHistory
            .mockResolvedValueOnce(dHistory(genesis, DEPOSITS, FLUSHES))
            .mockResolvedValueOnce(wHistory(genesis, FLUSHES))

        const state = await scanPqaiQueue(cluster, pool)

        expect(state.deposits).toBe(20)
        expect(state.flushes).toBe(2)
        expect(state.queued).toBe(20 - 2 * PQAI_PARAMS.batch)
        expect(state.untilFlush).toBe(PQAI_PARAMS.batch - (20 - 2 * PQAI_PARAMS.batch))
        expect(state.lastFlushHeight).toBe(320)
        /* F1 (the ruling, 2026-12-14): tier 1 (D = 10,000 <= PHI = 210,000)
           can NEVER self-fund a withdrawal — deposit-only, even when
           flushed. The as-shipped code said true here; re-pinned. */
        expect(state.withdrawable).toBe(false)
        expect(tierCanWithdraw(pool)).toBe(false)
    })

    it('a flushed tier ABOVE PHI reads withdrawable (tier 4 passes, fee-heavy)', async () => {
        const pool = getPqaiPool('chipnet', 4)
        const genesis = genesisOf(pool)

        cluster.getTransaction.mockImplementation(async () => rawDepositHex(pool, { tokenless: false }))
        cluster.getScripthashHistory
            .mockResolvedValueOnce(dHistory(genesis, DEPOSITS.slice(0, 8), FLUSHES.slice(0, 1)))
            .mockResolvedValueOnce(wHistory(genesis, FLUSHES.slice(0, 1)))

        const state = await scanPqaiQueue(cluster, pool)

        expect(state.flushes).toBe(1)
        expect(state.withdrawable).toBe(true) /* D = 500,000 > PHI */
    })

    it('C1: excludes TOKENLESS MISDIRECTS — only NFT-bearing deposits count', async () => {
        const pool = getPqaiPool('chipnet', 2)
        const genesis = genesisOf(pool)

        /* 3 candidates at the D locking: two REAL deposits (the NFT on the
           D-locked output), one tokenless MISDIRECT the engine can never
           consume. */
        const real = rawDepositHex(pool, { tokenless: false })
        const misdirect = rawDepositHex(pool, { tokenless: true })
        const candidates = [DEPOSITS[0], DEPOSITS[1], DEPOSITS[2]]
        cluster.getTransaction.mockImplementation(async (txid) =>
            txid === candidates[2].tx_hash ? misdirect : real)
        cluster.getScripthashHistory
            .mockResolvedValueOnce(dHistory(genesis, candidates, []))
            .mockResolvedValueOnce(wHistory(genesis, []))

        const state = await scanPqaiQueue(cluster, pool)

        expect(state.deposits).toBe(2)
        expect(state.queued).toBe(2)
    })

    it('C1: an UNRESOLVABLE candidate still counts (the queue never under-reports)', async () => {
        const pool = getPqaiPool('chipnet', 3)
        const genesis = genesisOf(pool)

        /* The raw fetch fails for one candidate — it stays in the count. */
        const real = rawDepositHex(pool, { tokenless: false })
        cluster.getTransaction.mockImplementation(async (txid) => {
            if (txid === DEPOSITS[1].tx_hash) throw new Error('electrum down')
            return real
        })
        cluster.getScripthashHistory
            .mockResolvedValueOnce(dHistory(genesis, DEPOSITS.slice(0, 2), []))
            .mockResolvedValueOnce(wHistory(genesis, []))

        const state = await scanPqaiQueue(cluster, pool)

        expect(state.deposits).toBe(2)
    })

    it('carries the tier + denomination in every row', async () => {
        const pool = getPqaiPool('chipnet', 7)

        cluster.getScripthashHistory.mockResolvedValue([genesisOf(pool)])

        const state = await scanPqaiQueue(cluster, pool)

        expect(state.tier).toBe(7)
        expect(state.d).toBe(pool.chipnetD)
    })

    it('scans the WHOLE fleet in tier order through the given network cluster', async () => {
        /* C5 made the per-tier scans CONCURRENT — the mock must answer by
           SCRIPHHASH (deterministic under Promise.all), not by a serial call
           counter. The recipe (sha256 of the locking, byte-REVERSED) is
           pinned byte-exactly by the TIER1_* constants above; this local
           helper re-derives the same digests to key the mock. */
        const scripthashOf = (lockingHex) => {
            const h = sha256.hash(hexToBin(lockingHex))
            return Array.from(h.slice().reverse()).map((b) => b.toString(16).padStart(2, '0')).join('')
        }
        const poolByScripthash = {}
        const allPools = [1, 2, 3, 4, 5, 6, 7].map((t) => getPqaiPool('chipnet', t))
        for (const pool of allPools) {
            poolByScripthash[scripthashOf(pool.dLocking)] = pool
            poolByScripthash[scripthashOf(pool.wLocking)] = pool
        }
        /* Every pool sees its OWN real genesis (the F2 exclusion matches the
           txid): the D call + the W call per pool. */
        cluster.getScripthashHistory.mockImplementation(async (sh) => [genesisOf(poolByScripthash[sh])])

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
