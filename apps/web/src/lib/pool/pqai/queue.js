// src/lib/pool/pqai/queue.js
//
// THE PQAI PUBLIC FLUSH-QUEUE INDICATOR (wallet side) — the answer to
// "how many deposits are queued? how many until the flush?" from PUBLIC
// CHAIN DATA ALONE: no server, no operator, no state file.
//
// The property (verified live against the whole chipnet fleet 2026-12-13):
// every deposit is a plain transaction at the pool's D-covenant locking, and
// every flush spends BOTH the D and the W covenant UTXOs — so the histories
// of the two published lockings give the whole picture:
//   deposits  = the D history minus the txs that also touched W
//   flushes   = the txs that touched both, minus the genesis
//   queue     = deposits - flushes x BATCH     (the FIFO queue depth)
//   until     = BATCH - queue                  (deposits until the next flush)
// The D covenant's own NFT commitment binds SHA-256 of the whole queue and
// every flush re-derives it on chain, so this public count can never
// disagree with the covenant's books.
//
// Uses the wallet's existing FulcrumCluster (lib/bch/provider.js), matching
// the deployment network ('chipnet').

import { hexToBin, sha256 } from '@bitauth/libauth'
import { getCluster } from '../../bch/provider.js'
import { getPqaiPools, PQAI_PARAMS } from './registry.js'

const scripthashOf = (lockingHex) => {
  /* NOTE (the review fix, 2026-12-14): libauth's `sha256` export is the
     hash OBJECT (the repo's own callers — smt.js/seal.js/notes.js — all
     use `sha256.hash(...)`), not a callable; the shipped `sha256(...)` call
     threw `TypeError: sha256 is not a function` at first runtime (caught by
     the pqai-queue spec; the Phase 1 commit shipped with no specs). */
  const h = sha256.hash(hexToBin(lockingHex))
  return Array.from(h.slice().reverse()).map((b) => b.toString(16).padStart(2, '0')).join('')
}

// One tier's public queue state.
export async function scanPqaiQueue (cluster, pool) {
  const dHist = await cluster.getScripthashHistory(scripthashOf(pool.dLocking))
  const wHist = await cluster.getScripthashHistory(scripthashOf(pool.wLocking))
  const wIds = new Set(wHist.map((h) => h.tx_hash))
  const deposits = dHist.filter((t) => !wIds.has(t.tx_hash)).length // genesis + flushes touched BOTH
  const dIds = new Set(dHist.map((h) => h.tx_hash))
  const both = wHist.filter((h) => dIds.has(h.tx_hash))             // the genesis + the flushes
  /* F2 (the Hush ruling, 2026-12-14): exclude the genesis BY TXID — the
     flush list is exact (the registry carries each pool's genesis txid),
     so the flush count and the height can never disagree again;
     lastFlushHeight is null until a REAL flush has happened. */
  const flushList = both.filter((f) => f.tx_hash !== pool.genesis)
  const flushes = flushList.length
  const queued = deposits - flushes * PQAI_PARAMS.batch
  const lastFlushHeight = flushList.length ? Math.max(...flushList.map((f) => f.height)) : null
  return {
    tier: pool.tier,
    d: pool.chipnetD,
    deposits,
    flushes,
    queued,
    untilFlush: PQAI_PARAMS.batch - queued,
    lastFlushHeight,
    // a queued deposit is NOT yet withdrawable: notes become spendable only
    // after the flush that lands them in the tree (a root must exist).
    withdrawable: flushes > 0
  }
}

// The whole fleet's table, in tier order.
export async function scanPqaiFleet (networkId) {
  const cluster = await getCluster(networkId)
  const out = []
  for (const pool of getPqaiPools(networkId)) out.push(await scanPqaiQueue(cluster, pool))
  return out
}
