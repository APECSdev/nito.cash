// apps/web/tests/unit/store/pool-store-buyblanks.spec.js
//
// The G5 in-wallet blank BUY — the store action against the REAL covenant
// builder (buildBuyBlankTx is pure libmath; only the chain I/O is mocked):
// the machine scripthash stock, the buyer's tokenless funding UTXOs, and the
// broadcast. The blank lands at the funding input's own locking (the
// live-proven chipnet buy: 5c83810f…).
import { createPinia, setActivePinia } from 'pinia'
import piniaPersist from 'pinia-plugin-persistedstate'
import msgpack from 'msgpack-lite'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { useStore, StoreCompatPlugin, ensureStoreFacade, getStoreFacade } from '@/store'

const ENTROPY = 'ab'.repeat(32)

/* The chipnet pool4-v3 vending fields (the registry's LIVE machine — the
 * real registry is used unmocked; only the provider is mocked). */
const POOL_ID = 'chipnet-role2-pool4-v3'

const { clusterMock, scripthashMock } = vi.hoisted(() => ({
    clusterMock: vi.fn(),
    scripthashMock: vi.fn(),
}))

vi.mock('@/lib/bch/provider', () => ({ getCluster: clusterMock }))
/* The vending scripthash is a pure hash of the machine locking — mocked to a
 * fixed value so the Fulcrum request filter is assertable. */
vi.mock('@/lib/pool/blank-vending.js', async (importOriginal) => {
    const real = await importOriginal()
    return { ...real, vendingScripthash: scripthashMock }
})

import { getPools } from '@/lib/pool/registry.js'

/* The machine's exact-blank stock (the raw Fulcrum scripthash form). */
const MACHINE_BLANK = (hash) => ({
    tx_hash: hash,
    tx_pos: 0,
    value: 546,
    token_data: {
        category: getPools('chipnet').find((p) => p.id === POOL_ID).assetCategory,
        amount: 0,
        nft: { capability: 'mutable', commitment: '' },
    },
})

/* A NON-blank machine UTXO (minting-capable + FT-bearing) must NOT be bought. */
const MACHINE_NON_BLANK = {
    tx_hash: 'ee'.repeat(32),
    tx_pos: 0,
    value: 1000,
    token_data: {
        category: MACHINE_BLANK('aa'.repeat(31) + 'bb').token_data.category,
        amount: 5,
        nft: { capability: 'minting', commitment: '' },
    },
}

const BUYER_FUNDING = [
    { tx_hash: 'cc' + 'dd'.repeat(31), tx_pos: 1, value: 50000 },
    { tx_hash: 'ce' + 'dd'.repeat(31), tx_pos: 0, value: 12000 },
]

describe('store/modules/pool — buyBlanks (the G5 vending buy)', () => {
    let facade

    beforeEach(async () => {
        window.localStorage.clear()

        const pinia = createPinia()
        pinia._a = {}
        pinia.use(StoreCompatPlugin)
        pinia.use(piniaPersist)
        setActivePinia(pinia)
        ensureStoreFacade(useStore())

        facade = getStoreFacade()

        facade.state.pool.notes = []
        facade.state.pool.leaves = []
        facade.state.pool.sealed = null
        facade.dispatch('pool/lockPool')

        facade.commit('profile/setMasterSeed', ENTROPY)
        facade.commit('profile/setNetwork', 'chipnet')

        /* The wallets state: one BCH account (msgpack — the getters decode
           it + derive the addresses from the master seed). */
        facade.state.wallets.a = msgpack.encode({ BCH: { 0: { s: 'a', u: {} } } })

        clusterMock.mockReset()
        scripthashMock.mockReset().mockResolvedValue('machine-scripthash-test')
    })

    const mockCluster = ({ machine = [MACHINE_BLANK('aa'.repeat(31) + 'bb'), MACHINE_BLANK('ab'.repeat(31) + 'bc'), MACHINE_NON_BLANK], wallet = BUYER_FUNDING, broadcastTxid = 'bf' + '11'.repeat(31) } = {}) => {
        clusterMock.mockReset().mockResolvedValue({
            request: vi.fn(async (method, param) => {
                if (method === 'blockchain.scripthash.listunspent' && param === 'machine-scripthash-test') {
                    return machine
                }
                return []
            }),
            getUtxosWithTokens: vi.fn(async () => wallet),
            broadcast: vi.fn(async (hex) => {
                if (!/^[0-9a-f]+$/.test(hex)) throw new Error('bad hex')
                return broadcastTxid
            }),
        })
    }

    it('buys one blank per distinct funding UTXO (2 blanks / 2 fundings) and returns the txids', async () => {
        mockCluster()

        const result = await facade.dispatch('pool/buyBlanks', { poolId: POOL_ID, count: 2 })

        expect(result.bought).toBe(2)
        expect(result.txids).toHaveLength(2)
        expect(result.txids[0]).toMatch(/^bf[0-9a-f]{62}$/)

        const cluster = await clusterMock.mock.results[0].value
        expect(cluster.broadcast).toHaveBeenCalledTimes(2)

        /* Each broadcast tx is a REAL covenant buy: 2 inputs, 3 outputs,
         * out1 = the EXACT pinned price (tokenless, to the operator). */
        const { decodeTransaction } = await import('@bitauth/libauth')
        for (const call of cluster.broadcast.mock.calls) {
            const tx = decodeTransaction(Uint8Array.from(call[0].match(/../g).map((h) => parseInt(h, 16))))
            expect(tx.inputs).toHaveLength(2)
            expect(tx.outputs).toHaveLength(3)
            expect(tx.outputs[1].valueSatoshis).toBe(1000n)
        }
    })

    it('buys only as many blanks as there are DISTINCT fundings (the change of buy N is unconfirmed for N+1)', async () => {
        mockCluster({ wallet: [BUYER_FUNDING[0]] })

        const result = await facade.dispatch('pool/buyBlanks', { poolId: POOL_ID, count: 4 })

        expect(result.bought).toBe(1)
    })

    it('buys only the machine\'s exact blanks (a minting-capable UTXO is never taken)', async () => {
        mockCluster({ machine: [MACHINE_NON_BLANK] })

        await expect(facade.dispatch('pool/buyBlanks', { poolId: POOL_ID })).rejects.toThrow(/sold out/)
    })

    it('throws a clean error when the machine scripthash returns empty', async () => {
        mockCluster({ machine: [] })

        await expect(facade.dispatch('pool/buyBlanks', { poolId: POOL_ID })).rejects.toThrow(/sold out/)
    })

    it('throws a clean error when the wallet has no spendable BCH', async () => {
        mockCluster({ wallet: [{
            /* Only a token-bearing UTXO — not buyable funding. */
            tx_hash: 'ab'.repeat(32),
            tx_pos: 0,
            value: 50000,
            token_data: { category: 'x'.repeat(64), amount: 5 },
        }] })

        await expect(facade.dispatch('pool/buyBlanks', { poolId: POOL_ID })).rejects.toThrow(/no spendable BCH/)
    })

    it('rejects pools with no vending machine', async () => {
        mockCluster()

        /* chipnet-pusd-v3 carries NO machine (the old generalized pool). */
        await expect(facade.dispatch('pool/buyBlanks', { poolId: 'chipnet-pusd-v3' })).rejects.toThrow(/no vending machine/)
    })
})
