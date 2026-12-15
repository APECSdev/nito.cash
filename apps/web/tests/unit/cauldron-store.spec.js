// apps/web/tests/unit/cauldron-store.spec.js
//
// The Cauldron DEX engine's session store (store/modules/cauldron.js):
// the three-leg BCH abstraction — LEG 2 (the receipt auto-swap, default
// ON with the `as` profile flag), LEG 3 (the send-shortfall quote +
// swap), LEG 1 (the ensureGas seam) — every gate (the shipped master
// flag, mainnet-only, the user flag, seedless, foreign address, busy,
// dust), the funding/selection/key wiring at the lib boundary, the
// session history + toasts, the persist.omit rule (SESSION-ONLY, the
// metamask/aleo/ledger class), the initCauldron re-sync, and THE OPENCONN
// SEAM (a live address.subscribe notification dispatches the receipt leg).
//
// The swap lib (@/lib/cauldron/swap.js) is mocked at its boundary (the
// verify-before-sign gate + the signing have their own byte-exact suite —
// cauldron-verify/cauldron-swap); the Fulcrum cluster is mocked at
// getCluster. The KEY derivation asserts against the REAL crypto helpers
// (the golden-seed path the send flow itself uses).

import { createPinia, setActivePinia } from 'pinia'
import { nextTick } from 'vue'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { useStore, StoreCompatPlugin, ensureStoreFacade, getStoreFacade } from '@/store'
import piniaPersist from 'pinia-plugin-persistedstate'

/* ── The lib-boundary mocks (hoisted for the factories) ── */

const { performSwap, quoteSwap } = vi.hoisted(() => ({
    performSwap: vi.fn(),
    quoteSwap: vi.fn(),
}))

vi.mock('@/lib/cauldron/swap.js', () => ({
    performSwap: (...a) => performSwap(...a),
    quoteSwap: (...a) => quoteSwap(...a),
}))

/* The Guanaco rail's boundaries: fetchGuanacoPools (the network) +
 * performGuanacoSwap (the sign/broadcast) are MOCKED; the pure helpers
 * (buildGuanacoSwap / selectGuanacoRoute / solveSellForArrival) stay REAL —
 * the store's own assembly path is what these specs exercise. */
const { fetchGuanacoPools, performGuanacoSwap } = vi.hoisted(() => ({
    fetchGuanacoPools: vi.fn(),
    performGuanacoSwap: vi.fn(),
}))

vi.mock('@/lib/cauldron/guanaco.js', async (importOriginal) => ({
    ...await importOriginal(),
    fetchGuanacoPools: (...a) => fetchGuanacoPools(...a),
}))

vi.mock('@/lib/cauldron/guanaco-build.js', async (importOriginal) => ({
    ...await importOriginal(),
    performGuanacoSwap: (...a) => performGuanacoSwap(...a),
}))

const { cluster, getClusterMock } = vi.hoisted(() => ({
    cluster: {
        getUtxosWithTokens: vi.fn(async () => []),
        broadcast: vi.fn(async () => 'deadbeefcafe'),
        subscribeAddresses: vi.fn(async () => {}),
        getHistory: vi.fn(async () => []),
        verboseGetTransaction: vi.fn(async () => ({ vout: [] })),
    },
    getClusterMock: vi.fn(async () => cluster),
}))

vi.mock('@/lib/bch/provider.js', () => ({ getCluster: (...a) => getClusterMock(...a) }))

/* ── The REAL key-derivation helpers (the send flow's own path) ── */

import { binToHex } from '@bitauth/libauth'
import {
    addressToLockingBytecode,
    derivePath,
    hdNodeFromEntropy,
    toCashAddress,
    toPrivateKeyBytes,
    toPublicKeyBytes,
} from '@/lib/bch/crypto.js'

/* The shipped constants under test. */
import {
    CAULDRON_ENGINE_ENABLED,
    CAULDRON_MIN_AUTO_SWAP_SATS,
    CAULDRON_STABLE_CATEGORY,
} from '@/store/modules/cauldron.js'

/* ── The golden fixtures ── */

/* A deterministic 32-byte entropy (test-only; no value). */
const ENTROPY = 'ab'.repeat(32)

/* The wallet's FIRST branch-0 account (the sendCrypto path convention). */
const BCH_PATH = "m/44'/145'/0'/0/0"
const hdNode = hdNodeFromEntropy(ENTROPY)
const childNode = derivePath(hdNode, BCH_PATH)
const ADDR = toCashAddress(childNode, 'mainnet')
const LOCK_HEX = binToHex(addressToLockingBytecode(ADDR))
const PRIV = toPrivateKeyBytes(childNode)
const PUB = toPublicKeyBytes(childNode)

/* A tokenless (plain BCH) receipt at the wallet address. */
const RECEIPT_UTXO = { tx_hash: 'aa11', tx_pos: 0, value: 20000 }

/* A PUSD coin at the same address (LEG 3's sellable stable). */
const PUSD_UTXO = {
    tx_hash: 'bb22',
    tx_pos: 1,
    value: 657,
    token_data: { category: CAULDRON_STABLE_CATEGORY, amount: 100000 },
}

/* The LEG 2 quote reply shape (router.js routeQuote): selling 20,000 sats
   buys 364 PUSD base units (3.64 PUSD at the live ~5,474 sats/unit peg). */
const SELL_BCH_QUOTE = { input_amount: '20000', output_amount: '364' }

/* The LEG 3/1 quote reply: buying 40,000 sats costs 73,000 PUSD base. */
const BUY_BCH_QUOTE = { input_amount: '73000', output_amount: '40000' }

/* A live-shaped Guanaco pool — the REAL acceptance top pool's reserves
   (the LEG-S route's pool 0: 27.34B sats / 4.91M tokens ≈ the live 5,565
   sats/token PUSD price — the depth passes the 100× guard for the store's
   micro-trades), with the byte-oracle's known-good owner/locking. */
const GUANACO_POOL = {
    category: CAULDRON_STABLE_CATEGORY,
    feeLevel: null,
    lockingBytecode: 'aa20bcc758cd7db3acd3e4a3190d4cf238598e9324504f668d670758d06b497b627287',
    owner: '57866644e0247e91ca2f9b9abf61a98d112440a5',
    satoshis: 27343341084n,
    tokens: 4913864n,
    txid: '0cb459930769122e4768c18c55e31a108c3240d2fbbf3af62d9e83ab867bc200',
    vout: 1,
}

/* The performGuanacoSwap reply shape (the pipeline's normalized result). */
const GUANACO_RESULT = {
    txid: 'c0ffee11',
    signedTxHex: '00',
    build: {},
    quote: { provider: 'guanaco', payoutTokens: 3n },
    minerFeeSats: 700n,
    routerFeeSats: 0n,
    ourBchSats: 0n,
    ourTokenAmount: 3n,
    expectedOutput: 3n,
}

/* The performSwap result shape (swap.js). */
const SWAP_RESULT = {
    txid: 'deadbeefcafe',
    signedTxHex: '0100',
    build: { expected_output: '364' },
    minerFeeSats: 1200n,
    routerFeeSats: 60n,
    ourBchSats: 38800n,
    ourTokenAmount: 364n,
    expectedOutput: 364n,
}

describe('store/modules/cauldron — the three-leg engine session', () => {
    beforeEach(() => {
        vi.clearAllMocks()

        window.localStorage.clear()
        delete globalThis.__nito_store_facade__

        const pinia = createPinia()

        pinia._a = {}
        pinia.use(StoreCompatPlugin)

        /* Register the persist plugin too (the persistence test is real —
           the ledger/aleo store pattern). */
        pinia.use(piniaPersist)

        setActivePinia(pinia)
        ensureStoreFacade(useStore())

        /* Seed the profile: a mainnet wallet with the golden entropy. */
        facade().commit('profile/setMasterSeed', ENTROPY)
        facade().commit('profile/setNetwork', 'mainnet')

        /* Seed the accounts model: ONE active branch-0 BCH account. */
        facade().commit('wallets/setAccounts', { BCH: { 0: { s: 'a', u: {} } } })

        /* Flip the master gate ON for the enabled-path specs (the shipped
           default is asserted separately — the mutation is test-only). */
        facade().commit('cauldron/setEngineEnabled', true)

        /* Default mocks per test (individual tests override). */
        cluster.getUtxosWithTokens.mockResolvedValue([RECEIPT_UTXO])
        quoteSwap.mockResolvedValue({ ...SELL_BCH_QUOTE })
        performSwap.mockResolvedValue({ ...SWAP_RESULT })
        fetchGuanacoPools.mockResolvedValue([GUANACO_POOL])
        performGuanacoSwap.mockResolvedValue({ ...GUANACO_RESULT })
    })

    const facade = () => getStoreFacade()

    /* ── The shipped gate + init ── */

    it('ships LIVE (the post-T-D flip) + the default state', () => {
        /* The one-constant flip is the ONLY way the engine goes live — it
           flipped TRUE in the release commit after the T-D acceptance
           passed (2026-12-15, all legs + the payout confirmed). */
        expect(CAULDRON_ENGINE_ENABLED).toBe(true)

        /* A fresh boot mirrors the constant (nothing else may write it).
           The facade is CACHED on globalThis — drop it so the second boot
           REALLY rebuilds over the new store (the metamask-suite
           discipline). */
        delete globalThis.__nito_store_facade__

        const pinia = createPinia()
        pinia._a = {}
        pinia.use(StoreCompatPlugin)
        setActivePinia(pinia)
        ensureStoreFacade(useStore())

        expect(facade().state.cauldron.engineEnabled).toBe(true)
        expect(facade().state.cauldron.ready).toBe(false)
        expect(facade().state.cauldron.busy).toBe(false)
        expect(facade().state.cauldron.swaps).toEqual([])
    })

    it('initCauldron: ready + the constant re-sync (a test flip RESETS)', () => {
        /* The beforeEach's test flip now MATCHES the shipped constant —
           init re-syncs the mirror to the constant (true). */
        const result = facade().dispatch('cauldron/initCauldron')

        expect(result).toEqual({ enabled: true, ready: true })
        expect(facade().state.cauldron.ready).toBe(true)
        expect(facade().state.cauldron.engineEnabled).toBe(true)
    })

    it('is SESSION-ONLY: the cauldron key is omitted from persistence', async () => {
        await facade().dispatch('cauldron/maybeSwapReceipt', { address: ADDR, satoshi: 20000 })

        expect(performSwap).toHaveBeenCalled()

        /* Pinia store subscriptions flush asynchronously. */
        await nextTick()

        const raw = window.localStorage.getItem('vuex')

        expect(raw).toBeTruthy()

        const persisted = JSON.parse(raw)

        /* The whole module is omitted — the swap history is display-only
           session state; nothing key-shaped lives here anyway. */
        expect(persisted.cauldron).toBeUndefined()
        expect(facade().state.cauldron.swaps.length).toBe(1)
    })

    /* ── LEG 2 — the receipt auto-swap's gates (fail-closed, each reasoned) ── */

    it('LEG 2 no-ops while engine-disabled (the forced kill-switch)', async () => {
        facade().commit('cauldron/setEngineEnabled', false)

        const result = await facade().dispatch('cauldron/maybeSwapReceipt', { address: ADDR })

        expect(result).toEqual({ performed: false, reason: 'engine-disabled' })
        expect(getClusterMock).not.toHaveBeenCalled()
        expect(performSwap).not.toHaveBeenCalled()
    })

    it('LEG 2 no-ops on chipnet (the engine is mainnet-only in v1)', async () => {
        facade().commit('profile/setNetwork', 'chipnet')

        const result = await facade().dispatch('cauldron/maybeSwapReceipt', { address: ADDR })

        expect(result).toEqual({ performed: false, reason: 'network' })
        expect(getClusterMock).not.toHaveBeenCalled()
        expect(performSwap).not.toHaveBeenCalled()
    })

    it('LEG 2 no-ops when the user disabled the flag (as === false)', async () => {
        facade().commit('profile/setFlags', { as: false })

        const result = await facade().dispatch('cauldron/maybeSwapReceipt', { address: ADDR })

        expect(result).toEqual({ performed: false, reason: 'user-disabled' })
        expect(getClusterMock).not.toHaveBeenCalled()
        expect(performSwap).not.toHaveBeenCalled()
    })

    it('THE DISPATCH: the static preference order + the kill-switch matrix', () => {
        /* Defaults (null flags): BOTH on — Cauldron is the preference. */
        expect(facade().getters['cauldron/activeDexProvider']).toBe('cauldron')
        expect(facade().getters['cauldron/dexProviderEnabled']).toBe(true)

        /* Cauldron OFF, Guanaco on: the G2 client-side rail. */
        facade().commit('profile/setFlags', { dxOn: { cauldron: false, guanaco: true } })
        expect(facade().getters['cauldron/cauldronProviderEnabled']).toBe(false)
        expect(facade().getters['cauldron/guanacoProviderEnabled']).toBe(true)
        expect(facade().getters['cauldron/dexProviderEnabled']).toBe(true)
        expect(facade().getters['cauldron/activeDexProvider']).toBe('guanaco')

        /* BOTH OFF: the engine honestly no-ops. */
        facade().commit('profile/setFlags', { dxOn: { cauldron: false, guanaco: false } })
        expect(facade().getters['cauldron/dexProviderEnabled']).toBe(false)
        expect(facade().getters['cauldron/activeDexProvider']).toBe(null)
        expect(facade().getters['cauldron/canAutoSwap']).toBe(false)

        /* Guanaco OFF alone does NOT disable the Cauldron rail. */
        facade().commit('profile/setFlags', { dxOn: { cauldron: true, guanaco: false } })
        expect(facade().getters['cauldron/activeDexProvider']).toBe('cauldron')
    })

    it('LEG 2 + LEG 3 + LEG 1 no-op with BOTH providers toggled OFF', async () => {
        facade().commit('profile/setFlags', { dxOn: { cauldron: false, guanaco: false } })

        const leg2 = await facade().dispatch('cauldron/maybeSwapReceipt', { address: ADDR })
        expect(leg2).toEqual({ performed: false, reason: 'provider-disabled' })

        const leg3 = await facade().dispatch('cauldron/performSendAssist', { neededSats: 5000n, availableSats: 0n })
        expect(leg3).toEqual({ performed: false, reason: 'provider-disabled' })

        const leg1 = await facade().dispatch('cauldron/ensureGas', { requiredSats: 5000n })
        expect(leg1).toEqual({ performed: false, reason: 'provider-disabled' })

        const quote = await facade().dispatch('cauldron/quoteSendAssist', { neededSats: 5000n, availableSats: 0n })
        expect(quote).toEqual({ shortfallSats: 0n, reason: 'provider-disabled' })

        expect(getClusterMock).not.toHaveBeenCalled()
        expect(performSwap).not.toHaveBeenCalled()
        expect(performGuanacoSwap).not.toHaveBeenCalled()
    })

    it('LEG 2 no-ops seedless (no master seed = no keys)', async () => {
        facade().commit('profile/setMasterSeed', null)

        const result = await facade().dispatch('cauldron/maybeSwapReceipt', { address: ADDR })

        expect(result).toEqual({ performed: false, reason: 'no-keys' })
        expect(performSwap).not.toHaveBeenCalled()
    })

    it('LEG 2 no-ops for a FOREIGN address (never signs what is not ours)', async () => {
        const result = await facade().dispatch('cauldron/maybeSwapReceipt', {
            address: 'bitcoincash:qzf03ntr29p6vp5ar5u7gdph9gksc4uplgxfkjvh0g',
        })

        expect(result).toEqual({ performed: false, reason: 'not-our-address' })
        expect(getClusterMock).not.toHaveBeenCalled()
        expect(performSwap).not.toHaveBeenCalled()
    })

    it('LEG 2 no-ops while a swap is in flight (the single-flight guard)', async () => {
        facade().commit('cauldron/setBusy', true)

        const result = await facade().dispatch('cauldron/maybeSwapReceipt', { address: ADDR })

        expect(result).toEqual({ performed: false, reason: 'busy' })
        expect(performSwap).not.toHaveBeenCalled()
    })

    it('LEG 2 dust guard: below the threshold the receipt stays BCH', async () => {
        cluster.getUtxosWithTokens.mockResolvedValue([
            { tx_hash: 'dd44', tx_pos: 0, value: 5000 },
        ])

        const result = await facade().dispatch('cauldron/maybeSwapReceipt', { address: ADDR })

        expect(result).toEqual({ performed: false, reason: 'dust', totalSats: 5000n })
        expect(CAULDRON_MIN_AUTO_SWAP_SATS).toBe(10000n)
        expect(quoteSwap).not.toHaveBeenCalled()
        expect(performSwap).not.toHaveBeenCalled()
    })

    it('LEG 2 token-only receipt: no plain BCH to swap', async () => {
        cluster.getUtxosWithTokens.mockResolvedValue([PUSD_UTXO])

        const result = await facade().dispatch('cauldron/maybeSwapReceipt', { address: ADDR })

        expect(result).toEqual({ performed: false, reason: 'dust', totalSats: 0n })
        expect(performSwap).not.toHaveBeenCalled()
    })

    /* ── LEG 2 — the happy path (the full wiring, byte-asserted) ── */

    it('LEG 2 swaps the receipt: quote -> 3% slippage floor -> the exact swap call', async () => {
        const result = await facade().dispatch('cauldron/maybeSwapReceipt', {
            address: ADDR,
            satoshi: 20000,
        })

        /* The quote: sell the BCH, buy the whitelisted stable. */
        expect(quoteSwap).toHaveBeenCalledWith({
            sell: 'bch',
            buy: CAULDRON_STABLE_CATEGORY,
            amount: 20000n,
            side: 'sell',
        })

        /* The swap: the verified lib contract, byte-asserted. */
        expect(performSwap).toHaveBeenCalledTimes(1)
        const call = performSwap.mock.calls[0][0]

        expect(call.sell).toBe('bch')
        expect(call.buy).toBe(CAULDRON_STABLE_CATEGORY)
        expect(call.side).toBe('sell')
        expect(call.amount).toBe(20000n)

        /* The 3% slippage floor: 364 * 9700 / 10000 = 353. */
        expect(call.minOutput).toBe(353n)

        /* The funding: the tokenless receipt, normalized + our lock. */
        expect(call.funding).toEqual([
            { txid: 'aa11', vout: 0, satoshis: 20000n, lockingBytecodeHex: LOCK_HEX },
        ])

        /* The stable + its change BOTH land at the receiving address. */
        expect(call.receiveAddr).toBe(ADDR)
        expect(call.changeAddr).toBe(ADDR)

        /* THE KEYS: the account's REAL derived pair (the send flow's path). */
        expect(call.privateKeyBytes).toEqual(PRIV)
        expect(call.publicKeyBytes).toEqual(PUB)

        /* The broadcast seam: our own Fulcrum cluster. */
        await call.broadcast('rawhex')
        expect(cluster.broadcast).toHaveBeenCalledWith('rawhex')

        /* The result + the session record + the toast. */
        expect(result.performed).toBe(true)
        expect(facade().state.cauldron.swaps).toEqual([
            expect.objectContaining({
                leg: 'receipt',
                txid: 'deadbeefcafe',
                inSats: 20000n,
                outStableBase: 364n,
            }),
        ])
        expect(facade().state.cauldron.lastError).toBeNull()
        expect(facade().state.system.nm).toContain('Auto-swapped 0.00020000 BCH')
        expect(facade().state.cauldron.busy).toBe(false)
    })

    it('LEG 2 failure path: the toast, the lastError, the busy reset — no swap record', async () => {
        performSwap.mockRejectedValueOnce(new Error('router down'))

        const result = await facade().dispatch('cauldron/maybeSwapReceipt', { address: ADDR })

        expect(result.performed).toBe(false)
        expect(result.reason).toBe('error')
        expect(facade().state.cauldron.lastError).toBe('router down')
        expect(facade().state.cauldron.swaps).toEqual([])
        /* `em` carries the Error OBJECT (displayError takes Errors; `nm`
           carries strings — the app's asymmetric convention). */
        expect(facade().state.system.em.message).toContain('Cauldron auto-swap failed')
        expect(facade().state.cauldron.busy).toBe(false)
    })

    it('LEG 2 quote failure: the same honest failure path', async () => {
        quoteSwap.mockRejectedValueOnce(new Error('quote timeout'))

        const result = await facade().dispatch('cauldron/maybeSwapReceipt', { address: ADDR })

        expect(result.performed).toBe(false)
        expect(result.reason).toBe('error')
        expect(performSwap).not.toHaveBeenCalled()
        expect(facade().state.cauldron.lastError).toBe('quote timeout')
        expect(facade().state.cauldron.busy).toBe(false)
    })

    /* ── THE GUANACO RAIL — the G2 dispatch (cauldron toggled off) ── */

    it('LEG 2 via Guanaco: the sats-driven client-side build + the swap call', async () => {
        facade().commit('profile/setFlags', { dxOn: { cauldron: false, guanaco: true } })

        const result = await facade().dispatch('cauldron/maybeSwapReceipt', { address: ADDR })

        /* The Cauldron router was NEVER touched. */
        expect(quoteSwap).not.toHaveBeenCalled()
        expect(performSwap).not.toHaveBeenCalled()

        /* The pools fetched ONCE (the route selection + the build + the
           perform share them — no drift). */
        expect(fetchGuanacoPools).toHaveBeenCalledWith(CAULDRON_STABLE_CATEGORY)

        /* The swap call: the SATS-DRIVEN shape (side 'sell', sell 'bch',
           the whole receipt) through the G2 pipeline. */
        expect(performGuanacoSwap).toHaveBeenCalledTimes(1)
        const call = performGuanacoSwap.mock.calls[0][0]

        expect(call.sell).toBe('bch')
        expect(call.buy).toBe(CAULDRON_STABLE_CATEGORY)
        expect(call.side).toBe('sell')
        expect(call.amount).toBe(20000n)

        /* The route: the REAL adaptive policy over the mocked pool —
           the 20,000-sat micro-trade takes the SINGLE deepest pool. */
        expect(call.pools).toEqual([GUANACO_POOL])

        /* The slippage floor off the REAL build's quote: the 20,000-sat
           buy over the pool takes 3 base units; 3 * 9700 / 10000 = 2. */
        expect(call.minOutput).toBe(2n)

        /* The funding + the addresses + the keys: the same wire contract. */
        expect(call.funding).toEqual([
            { txid: 'aa11', vout: 0, satoshis: 20000n, lockingBytecodeHex: LOCK_HEX },
        ])
        expect(call.receiveAddr).toBe(ADDR)
        expect(call.changeAddr).toBe(ADDR)
        expect(call.privateKeyBytes).toEqual(PRIV)
        expect(call.publicKeyBytes).toEqual(PUB)

        /* The record + the GUANACO toast. */
        expect(result.performed).toBe(true)
        expect(facade().state.cauldron.swaps).toEqual([
            expect.objectContaining({ leg: 'receipt', txid: 'c0ffee11', outStableBase: 3n }),
        ])
        expect(facade().state.system.nm).toContain('via Guanaco.')
        expect(facade().state.cauldron.busy).toBe(false)
    })

    it('LEG 2 via Guanaco — a route failure is the same honest path', async () => {
        facade().commit('profile/setFlags', { dxOn: { cauldron: false, guanaco: true } })
        fetchGuanacoPools.mockResolvedValueOnce([]) /* no routable pools */

        const result = await facade().dispatch('cauldron/maybeSwapReceipt', { address: ADDR })

        expect(result.performed).toBe(false)
        expect(result.reason).toBe('error')
        expect(performGuanacoSwap).not.toHaveBeenCalled()
        expect(facade().state.system.em.message).toContain('Cauldron auto-swap failed')
        expect(facade().state.cauldron.busy).toBe(false)
    })

    /* ── LEG 3 — the send-shortfall quote + swap ── */

    it('LEG 3 quote: a covered send quotes NOTHING', async () => {
        const result = await facade().dispatch('cauldron/quoteSendAssist', {
            neededSats: 1000,
            availableSats: 5000,
        })

        expect(result).toEqual({ shortfallSats: 0n, reason: 'covered' })
        expect(quoteSwap).not.toHaveBeenCalled()
    })

    it('LEG 3 quote: the shortfall quote (sell the stable, buy BCH)', async () => {
        quoteSwap.mockResolvedValueOnce({ ...BUY_BCH_QUOTE })

        const result = await facade().dispatch('cauldron/quoteSendAssist', {
            neededSats: 41200,
            availableSats: 1200,
        })

        expect(quoteSwap).toHaveBeenCalledWith({
            sell: CAULDRON_STABLE_CATEGORY,
            buy: 'bch',
            amount: 41000n, /* the shortfall + the fee pad */
            side: 'buy',
        })
        expect(result.shortfallSats).toBe(40000n)
        expect(result.neededStableBase).toBe(73000n)
    })

    it('LEG 3 perform: swaps from the ONE biggest-PUSD address (the one-key rule)', async () => {
        quoteSwap.mockResolvedValueOnce({ ...BUY_BCH_QUOTE })
        cluster.getUtxosWithTokens.mockResolvedValue([PUSD_UTXO, RECEIPT_UTXO])

        const result = await facade().dispatch('cauldron/performSendAssist', {
            neededSats: 41200,
            availableSats: 1200,
        })

        expect(performSwap).toHaveBeenCalledTimes(1)

        const call = performSwap.mock.calls[0][0]

        expect(call.sell).toBe(CAULDRON_STABLE_CATEGORY)
        expect(call.buy).toBe('bch')
        expect(call.side).toBe('buy')
        expect(call.amount).toBe(41000n) /* the shortfall + the fee pad */

        /* The funding: the sellable PUSD coin + the plain-BCH coins. */
        expect(call.funding).toEqual([
            {
                txid: 'bb22',
                vout: 1,
                satoshis: 657n,
                lockingBytecodeHex: LOCK_HEX,
                token: { category: CAULDRON_STABLE_CATEGORY, amount: 100000n },
            },
            { txid: 'aa11', vout: 0, satoshis: 20000n, lockingBytecodeHex: LOCK_HEX },
        ])

        /* The bought BCH lands at the wallet's own address. */
        expect(call.receiveAddr).toBe(ADDR)
        expect(call.changeAddr).toBe(ADDR)

        /* The REAL account keys. */
        expect(call.privateKeyBytes).toEqual(PRIV)
        expect(call.publicKeyBytes).toEqual(PUB)

        /* The record + the toast. */
        expect(result.performed).toBe(true)
        expect(facade().state.cauldron.swaps).toEqual([
            expect.objectContaining({
                leg: 'send',
                txid: 'deadbeefcafe',
                inStableBase: 73000n,
                outSats: 38800n,
            }),
        ])
        expect(facade().state.system.nm).toContain('Swapped 730.00 PUSD')
    })

    it('LEG 3 insufficient stable at ONE address: the honest reason, no swap', async () => {
        cluster.getUtxosWithTokens.mockResolvedValue([PUSD_UTXO])

        /* The 100,000-base holdings vs the 200,000-base need. */
        quoteSwap.mockResolvedValueOnce({ input_amount: '200000', output_amount: '100000' })

        const result = await facade().dispatch('cauldron/performSendAssist', {
            neededSats: 41200,
            availableSats: 0,
        })

        expect(result.performed).toBe(false)
        expect(result.reason).toBe('insufficient')
        expect(result.neededStableBase).toBe(200000n)
        expect(result.availableStableBase).toBe(100000n)
        expect(performSwap).not.toHaveBeenCalled()
        expect(facade().state.cauldron.busy).toBe(false)
    })

    it('LEG 3 no stables anywhere: the honest reason', async () => {
        cluster.getUtxosWithTokens.mockResolvedValue([RECEIPT_UTXO])

        const result = await facade().dispatch('cauldron/performSendAssist', {
            neededSats: 41200,
            availableSats: 0,
        })

        expect(result).toEqual({ performed: false, reason: 'no-stables' })
        expect(performSwap).not.toHaveBeenCalled()
    })

    it('LEG 3 quote via Guanaco: the shared arrival solve (the real math)', async () => {
        facade().commit('profile/setFlags', { dxOn: { cauldron: false, guanaco: true } })

        const result = await facade().dispatch('cauldron/quoteSendAssist', {
            neededSats: 41200n,
            availableSats: 1200n,
        })

        expect(quoteSwap).not.toHaveBeenCalled()
        expect(result.shortfallSats).toBe(40000n)

        /* The REAL solve over the mocked pool: the buffered arrival
           target 40,000 + 1,000 pad + 1,600 ≈ 42,600 sats costs 8 base
           units of the 701-token/3.81M-sat pool (the 3% quote margin
           carries the fee + the carrier). */
        expect(result.neededStableBase).toBe(8n)
        expect(result.quote.provider).toBe('guanaco')
        expect(BigInt(result.quote.input_amount)).toBe(8n)
        expect(BigInt(result.quote.output_amount)).toBeGreaterThanOrEqual(42600n)
    })

    it('LEG 3 perform via Guanaco: the arrival-target swap through the client-side rail', async () => {
        facade().commit('profile/setFlags', { dxOn: { cauldron: false, guanaco: true } })
        cluster.getUtxosWithTokens.mockResolvedValue([PUSD_UTXO, RECEIPT_UTXO])

        const result = await facade().dispatch('cauldron/performSendAssist', {
            neededSats: 41200,
            availableSats: 1200,
        })

        expect(quoteSwap).not.toHaveBeenCalled()
        expect(performSwap).not.toHaveBeenCalled()
        expect(performGuanacoSwap).toHaveBeenCalledTimes(1)

        const call = performGuanacoSwap.mock.calls[0][0]
        expect(call.sell).toBe(CAULDRON_STABLE_CATEGORY)
        expect(call.buy).toBe('bch')
        expect(call.side).toBe('buy')
        expect(call.amount).toBe(41000n) /* the shortfall + the fee pad */
        expect(call.pools).toEqual([GUANACO_POOL])

        /* The bought BCH lands at the wallet's own address (the LEG-3
           receive=change=source shape). */
        expect(call.receiveAddr).toBe(ADDR)
        expect(call.changeAddr).toBe(ADDR)
        expect(call.privateKeyBytes).toEqual(PRIV)

        await call.broadcast('rawhex')
        expect(cluster.broadcast).toHaveBeenCalledWith('rawhex')

        expect(result.performed).toBe(true)
        expect(facade().state.cauldron.swaps).toEqual([
            expect.objectContaining({ leg: 'send', txid: 'c0ffee11' }),
        ])
        expect(facade().state.system.nm).toContain('via Guanaco.')
        expect(facade().state.cauldron.busy).toBe(false)
    })

    /* ── LEG 1 — the gas seam ── */

    it('LEG 1 ensureGas: the shared core, recorded under the gas leg', async () => {
        quoteSwap.mockResolvedValueOnce({ ...BUY_BCH_QUOTE })
        cluster.getUtxosWithTokens.mockResolvedValue([PUSD_UTXO])

        const result = await facade().dispatch('cauldron/ensureGas', { requiredSats: 40000 })

        expect(performSwap).toHaveBeenCalledTimes(1)

        const call = performSwap.mock.calls[0][0]

        expect(call.side).toBe('buy')
        expect(call.amount).toBe(41000n) /* the shortfall + the fee pad */

        expect(result.performed).toBe(true)
        expect(facade().state.cauldron.swaps[0].leg).toBe('gas')
    })

    /* ── THE OPENCONN SEAM (the live notification path) ── */

    it('THE SEAM: a live address.subscribe notification dispatches the receipt leg', async () => {
        /* The payment history + verbose tx (openConn's lookup path). */
        cluster.getHistory.mockResolvedValue([{ tx_hash: 'ee55' }])
        cluster.verboseGetTransaction.mockResolvedValue({
            vout: [{ scriptPubKey: { addresses: [ADDR] }, value: 0.0002 }],
        })

        /* Open the connection (captures the subscription callback). */
        await facade().dispatch('blockchain/openConn')

        expect(cluster.subscribeAddresses).toHaveBeenCalled()

        /* A payment lands at the watched address. */
        const callback = cluster.subscribeAddresses.mock.calls[0][1]

        callback(ADDR)

        /* The notification path runs, then the receipt leg fires. */
        await vi.waitFor(() => expect(performSwap).toHaveBeenCalledTimes(1))

        expect(performSwap.mock.calls[0][0].amount).toBe(20000n)
        expect(performSwap.mock.calls[0][0].receiveAddr).toBe(ADDR)
    })
})
