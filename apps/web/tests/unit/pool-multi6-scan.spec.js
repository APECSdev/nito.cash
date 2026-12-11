// tests/unit/pool-multi6-scan.spec.js
//
// The multi6 scan engine over the COMMITTED LIVE CHIPNET FIXTURES (the real
// deploy + the five-action matrix fetched from chipnet.bch.ninja:50002,
// tests/fixtures/pool/multi6-chipnet/pool-history.json): the full
// reconstruction — the state-chain ordering, the per-action fold
// validations (append + SMT), the class sequence, and the final pool state
// (15 leaves / 10 nullifier keys / holdings 7,000 FT / float 424,000 sats)
// — plus the tamper rejections (a folded carrier dies loudly).

import { readFileSync } from 'node:fs'
import { join } from 'node:path'

import { describe, expect, it } from 'vitest'

import { getPools } from '@/lib/pool/registry'
import { scanMulti6Pool } from '@/lib/pool/multi6-scan'
import { classOfMulti6 } from '@/lib/pool/multi6-action'
import { hexToBin, decodeTransaction } from '@bitauth/libauth'

const FIX = JSON.parse(readFileSync(join(process.cwd(), 'tests/fixtures/pool/multi6-chipnet/pool-history.json'), 'utf8'))
const POOL = getPools('chipnet').find((p) => p.id === 'chipnet-multi6')

const clusterOf = (history, txs) => ({
    getScripthashHistory: async () => history,
    getTransaction: async (txid) => txs[txid],
})

const MATRIX = ['3c9d85604adf39738427336c93824ebceb8d1eaf47cf62bbc0cfeff99597628f',
    'fe7420ffd8486b6204a24559dab0f277b7c7e5a991b1da8ade4d271d71023883',
    '7a38fae137615d635419702d74bc43e82461ada78cf1448fb4a1f8d2d1e58fd5',
    '7e4ee58ae65f57fb5b7c3ea05a8a9731f3594e635bd439412f231b45a617a76c',
    '7e7d82caea68ae55124a154100f75fe250f23c0541c11cdff9efcc7254d32da7']
const DE_TXID = '7e7d82caea68ae55124a154100f75fe250f23c0541c11cdff9efcc7254d32da7'

describe('the multi6 scan (the live chipnet fixtures)', () => {
    it('reconstructs the full pool state: the chain, the folds, the class sequence, the tip legs', async () => {
        const r = await scanMulti6Pool({ pool: POOL, cluster: clusterOf(FIX.history, FIX.txs) })
        expect(r.actions.map((a) => a.txid)).toEqual(MATRIX)
        expect(r.actions.map((a) => a.classId)).toEqual(['DS', 'T', 'E', 'U', 'DE'])
        expect(r.leaves).toHaveLength(15)
        expect(r.spentKeys).toHaveLength(10)
        /* the class ledger the 2026-12-11 response states: DS spawned, U paid out publicly, DE grew the holdings to 7,000 */
        const [, , , u] = r.actions
        expect(u.payout.ftAmount).toBe(1000n)
        expect(r.holdings).toHaveLength(1)
        expect(r.holdings[0].ftAmount).toBe(7000n)
        expect(r.holdings[0].category).toBe('56f3a4e1e6fb1ca7bf53230fb8dc7a8da432102399ffe0280891c244a9efb94f')
        expect(r.holdings[0].txid).toBe(DE_TXID)
        expect(r.holdings[0].vout).toBe(8)
        /* the float + the seven fixed prevouts at the DE outpoints */
        expect(r.floatSats).toBe(424000n)
        expect(r.prevouts.inState.txid).toBe(DE_TXID)
        expect(r.prevouts.inState.vout).toBe(1)
        expect([r.prevouts.inProg0.vout, r.prevouts.inProg1.vout, r.prevouts.inProg2.vout]).toEqual([2, 3, 4])
        expect([r.prevouts.inWA.vout, r.prevouts.inWB.vout, r.prevouts.inFloat.vout]).toEqual([5, 6, 7])
        expect(r.prevouts.inFloat.txid).toBe(DE_TXID)
        /* the state commitment == the tip record's own commitment, the root chain closed */
        expect(r.stateUtxo.commitment).toBe(r.actions[4].stateCommitHex)
        expect(r.currentRoot).toBe(r.actions[4].newRoot)
        expect(r.genesis).toBe(false)
        expect(r.deployTxid).toBe('d5e33ce23871e2fd10e4587e45c2a2d240f881454797a5bda2f094cf651fb779')
    })

    it('tracks the holdings at a NON-TIP outpoint (the live DS→T→E case: the tip E carries no holdings leg, yet the DS\'s out8 is the live one the U must spend)', async () => {
        /* measured live 2026-12-10: after our DS→T→E the tip (the E) has NO
           H-locked fungible output — the still-live 1,000-FT leg sits at the
           DS's out8. Hush's own matrix proves the model (their E 7a38fae1
           emits none; their U 7e4ee58a spends their DS's leg) — truncate the
           fixture to the first three actions and pin the fold. */
        const DEPLOY = 'd5e33ce23871e2fd10e4587e45c2a2d240f881454797a5bda2f094cf651fb779'
        const keep = new Set([DEPLOY, ...MATRIX.slice(0, 3)])
        const cluster = {
            getScripthashHistory: async () => FIX.history.filter((h) => keep.has(h.tx_hash)),
            getTransaction: async (txid) => FIX.txs[txid],
        }
        const r = await scanMulti6Pool({ pool: POOL, cluster })
        expect(r.actions.map((a) => a.classId)).toEqual(['DS', 'T', 'E'])
        expect(r.holdings).toHaveLength(1)
        /* their DS spawned 5,000 FT (their U later paid 1,000 out publicly
           and re-emitted 4,000; the DE grew it to the 7,000 the full-matrix
           test pins) — at THIS truncation the untouched leg is 5,000 @ DS:8. */
        expect(r.holdings[0].ftAmount).toBe(5000n)
        expect(r.holdings[0].category).toBe('56f3a4e1e6fb1ca7bf53230fb8dc7a8da432102399ffe0280891c244a9efb94f')
        expect(r.holdings[0].txid).toBe(MATRIX[0])
        expect(r.holdings[0].vout).toBe(8)
        /* the tip legs (the E) still anchor the seven fixed prevouts */
        expect(r.prevouts.inFloat.txid).toBe(MATRIX[2])
        expect(r.floatSats).toBe(485000n)
    })

    it('throws on a planted carrier (the append fold halt)', async () => {
        /* decode the tip action, flip a byte in the DECODED out0 carrier (the
           cm2 limb, payload offset 128), re-encode — a deterministic tamper
           that cannot land in an input witness. */
        const { binToHex, encodeTransactionBCH } = await import('@bitauth/libauth')
        const dec = decodeTransaction(hexToBin(FIX.txs[MATRIX[4]]))
        dec.outputs[0].lockingBytecode[3 + 128] ^= 1
        const txs = { ...FIX.txs, [MATRIX[4]]: binToHex(encodeTransactionBCH(dec)) }
        await expect(scanMulti6Pool({ pool: POOL, cluster: clusterOf(FIX.history, txs) })).rejects.toThrow('append fold')
    })

    it('throws on a genesis commitment mismatch (the registry anchor)', async () => {
        await expect(scanMulti6Pool({
            pool: { ...POOL, genesisStateCommitment: '00'.repeat(64) },
            cluster: clusterOf(FIX.history, FIX.txs),
        })).rejects.toThrow('genesis')
    })

    it('handles TRUE genesis (the deploy only — the state NFT + the genesis legs)', async () => {
        const DEPLOY = 'd5e33ce23871e2fd10e4587e45c2a2d240f881454797a5bda2f094cf651fb779'
        const dec = decodeTransaction(hexToBin(FIX.txs[DEPLOY]))
        expect(dec.outputs.length).toBeGreaterThan(4)
        const r = await scanMulti6Pool({
            pool: POOL,
            cluster: clusterOf(FIX.history.filter((h) => h.tx_hash === DEPLOY), { [DEPLOY]: FIX.txs[DEPLOY] }),
        })
        expect(r.genesis).toBe(true)
        expect(r.leaves).toHaveLength(0)
        expect(r.actions).toHaveLength(0)
        expect(r.stateUtxo.txid).toBe(DEPLOY)
        expect(r.prevouts.inState.txid).toBe(DEPLOY)
        expect(r.prevouts.inProg0.txid).toBe(DEPLOY)
        expect(r.prevouts.inWA.txid).toBe(DEPLOY)
        expect(r.prevouts.inFloat.txid).toBe(DEPLOY)
    })
})
