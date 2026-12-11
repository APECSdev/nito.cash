/* Unit tests for the aleo store module (store/modules/aleo.js).
 *
 * The account derivation and the record scan are mocked at their module
 * boundaries; the real Pinia-backed facade is used so the namespaced
 * action/getter wiring is exercised (the cashaccount-store pattern). The
 * REAL SDK golden derivation lives in aleo-account.spec.js.
 */

import { beforeEach, describe, expect, it, vi } from 'vitest'
import { nextTick } from 'vue'
import { createPinia, setActivePinia } from 'pinia'

const { deriveMock, scanMock, creditsMock } = vi.hoisted(() => ({
    deriveMock: vi.fn(),
    scanMock: vi.fn(),
    creditsMock: vi.fn(),
}))

vi.mock('@/lib/aleo/account.js', async (importOriginal) => {
    /* Keep the PURE edges real; stub only the wasm-backed derivation. */
    const actual = await importOriginal()

    return { ...actual, deriveAleoAccount: deriveMock }
})

vi.mock('@/lib/aleo/scan.js', () => ({
    scanUsdcxRecords: scanMock,
    scanAleoCredits: creditsMock,
    parseTokenRecords: vi.fn(),
}))

vi.mock('@/lib/bch/provider.js', () => ({
    getCluster: vi.fn(async () => ({})),
    closeAllClusters: vi.fn(async () => {}),
    ElectrumMethods: {},
    FulcrumCluster: class {},
}))

vi.mock('@/lib/solana.js', () => ({
    SOLANA_RPC: 'https://rpc.test',
    solanaAccountFromEntropy: () => ({ address: 'So1anaAddr', publicKey: new Uint8Array(32), privateKey: new Uint8Array(32) }),
    fetchSolBalance: vi.fn(async () => 0),
}))

import { useStore, StoreCompatPlugin, ensureStoreFacade } from '@/store'
import piniaPersist from 'pinia-plugin-persistedstate'

const ENTROPY = 'ab'.repeat(32)

const ACCOUNT = {
    privateKey: 'APrivateKey1test',
    viewKey: 'AViewKey1test',
    address: 'aleo1' + 'a'.repeat(58), /* 63 chars total */
}

let facade
let store

beforeEach(() => {
    delete globalThis.__nito_store_facade__
    window.localStorage.clear()

    const pinia = createPinia()
    pinia._a = {}
    pinia.use(StoreCompatPlugin)
    /* Register the persist plugin too (pinia defers plugins until an app
       exists; _a satisfies that) so the persistence test is real. */
    pinia.use(piniaPersist)
    setActivePinia(pinia)
    store = useStore()
    facade = ensureStoreFacade(store)

    deriveMock.mockReset()
    scanMock.mockReset()
})

describe('store/modules/aleo — initAleo (the session account derivation)', () => {
    it('derives the account from the wallet seed and exposes the getters', async () => {
        store.profile.ms = ENTROPY
        deriveMock.mockResolvedValue(ACCOUNT)

        const ok = await facade.dispatch('aleo/initAleo')

        expect(ok).toBe(true)
        /* Default (mainnet BCH) → the mainnet Aleo SDK build. */
        expect(deriveMock).toHaveBeenCalledWith(ENTROPY, 0, 'mainnet')
        expect(facade.getters['aleo/getAleoAddress']).toBe(ACCOUNT.address)
        expect(facade.getters['aleo/isAleoReady']).toBe(true)
        expect(facade.state.aleo.viewKey).toBe(ACCOUNT.viewKey)
        expect(facade.state.aleo.privateKey).toBe(ACCOUNT.privateKey)
    })

    it('is a no-op without a wallet seed (the unlockPool convention)', async () => {
        /* No profile.ms — nothing to derive from. */
        const ok = await facade.dispatch('aleo/initAleo')

        expect(ok).toBe(false)
        expect(deriveMock).not.toHaveBeenCalled()
        expect(facade.getters['aleo/isAleoReady']).toBe(false)
    })

    it('is idempotent within the session (no second wasm round)', async () => {
        store.profile.ms = ENTROPY
        deriveMock.mockResolvedValue(ACCOUNT)

        await facade.dispatch('aleo/initAleo')
        await facade.dispatch('aleo/initAleo')

        expect(deriveMock).toHaveBeenCalledTimes(1)
    })

    it('surfaces a derivation failure through displayError and stays not-ready', async () => {
        store.profile.ms = ENTROPY
        deriveMock.mockRejectedValue(new Error('wasm exploded'))

        const ok = await facade.dispatch('aleo/initAleo')

        expect(ok).toBe(false)
        expect(facade.getters['aleo/isAleoReady']).toBe(false)
        /* The error reached the global toast queue (system.em). */
        expect(facade.state.system.em).toContain('wasm exploded')
    })
})

describe('store/modules/aleo — scanUsdcx (the receive-side balance check)', () => {
    beforeEach(async () => {
        store.profile.ms = ENTROPY
        deriveMock.mockResolvedValue(ACCOUNT)
        await facade.dispatch('aleo/initAleo')
    })

    it('records the balance + record count from the scanner', async () => {
        scanMock.mockResolvedValue({ balanceMicro: '2500500', recordCount: 2 })

        const result = await facade.dispatch('aleo/scanUsdcx')

        expect(scanMock).toHaveBeenCalledWith({ viewKey: ACCOUNT.viewKey, address: ACCOUNT.address, network: 'mainnet' })
        expect(result.balanceMicro).toBe('2500500')
        expect(facade.getters['aleo/getUsdcxBalance']).toBe('2.50')
        expect(facade.state.aleo.recordCount).toBe(2)
        expect(facade.state.aleo.lastScan).not.toBeNull()
    })

    it('maps chipnet BCH to Aleo TESTNET (the chipnet pattern) and threads it through the scan', async () => {
        /* The BCH network toggle does a full-app reload, so the mapping is
           stable for a session — but assert both sides anyway. */
        expect(facade.getters['aleo/getAleoNetwork']).toBe('mainnet')
        expect(facade.getters['aleo/getAleoNetworkLabel']).toBe('Aleo Mainnet')

        store.profile.net = 'chipnet'

        expect(facade.getters['aleo/getAleoNetwork']).toBe('testnet')
        expect(facade.getters['aleo/getAleoNetworkLabel']).toBe('Aleo Testnet')

        /* The scan threads the network to the lib. */
        scanMock.mockResolvedValue({ balanceMicro: '0', recordCount: 0 })
        await facade.dispatch('aleo/scanUsdcx')

        expect(scanMock).toHaveBeenCalledWith({
            viewKey: ACCOUNT.viewKey,
            address: ACCOUNT.address,
            network: 'testnet',
        })
    })

    it('throws (not a silent no-op) before the account is initialized', async () => {
        facade.commit('aleo/setReset')

        await expect(facade.dispatch('aleo/scanUsdcx')).rejects.toThrow('not initialized')
    })

    it('rethrows a scan failure after displayError (the house pattern)', async () => {
        scanMock.mockRejectedValue(new Error('scanner down'))

        await expect(facade.dispatch('aleo/scanUsdcx')).rejects.toThrow('scanner down')

        expect(facade.state.system.em).toContain('scanner down')
    })

    it('drives the busy state through the scan', async () => {
        let resolveScan
        scanMock.mockReturnValue(new Promise((resolve) => { resolveScan = resolve }))

        const inFlight = facade.dispatch('aleo/scanUsdcx')

        /* Busy DURING the flight (the getter flips before the settle). */
        expect(facade.getters['aleo/isAleoBusy']).toBe(true)

        resolveScan({ balanceMicro: '0', recordCount: 0 })
        await inFlight

        expect(facade.getters['aleo/isAleoBusy']).toBe(false)
    })
})

describe('store/modules/aleo — resetAleo (the logout/teardown path)', () => {
    it('clears the session account + scan state', async () => {
        store.profile.ms = ENTROPY
        deriveMock.mockResolvedValue(ACCOUNT)
        await facade.dispatch('aleo/initAleo')

        scanMock.mockResolvedValue({ balanceMicro: '100', recordCount: 1 })
        await facade.dispatch('aleo/scanUsdcx')

        facade.commit('aleo/setReset')

        expect(facade.state.aleo.address).toBeNull()
        expect(facade.state.aleo.viewKey).toBeNull()
        expect(facade.state.aleo.privateKey).toBeNull()
        expect(facade.state.aleo.ready).toBe(false)
        expect(facade.state.aleo.balanceMicro).toBeNull()
        expect(facade.state.aleo.recordCount).toBeNull()
        expect(facade.state.aleo.lastScan).toBeNull()
    })

    it('carries NO persistence (the whole module is persist-omitted)', async () => {
        /* The omit list carries the whole `aleo` key — session-only by
           design (the account re-derives from the seed). Runtime check:
           nothing from this module lands in the persisted payload. */
        store.profile.ms = ENTROPY
        deriveMock.mockResolvedValue(ACCOUNT)
        await facade.dispatch('aleo/initAleo')

        /* Pinia store subscriptions flush asynchronously; let the persist
           write land before reading the raw storage key. */
        await nextTick()

        const raw = window.localStorage.getItem('vuex')
        const persisted = JSON.parse(raw)

        expect(persisted.aleo).toBeUndefined()
    })
})


describe('store/modules/aleo — fetchCredits (the ALEO gas balance + the gas-state getter)', () => {
    beforeEach(async () => {
        store.profile.ms = ENTROPY
        deriveMock.mockResolvedValue(ACCOUNT)
        await facade.dispatch('aleo/initAleo')
    })

    it('scans BOTH sides (public mapping + private records) and records the totals', async () => {
        creditsMock.mockResolvedValue({ publicMicro: '8997696', privateMicro: '1000000', recordCount: 1, totalMicro: '9997696' })

        const result = await facade.dispatch('aleo/fetchCredits')

        expect(creditsMock).toHaveBeenCalledWith({
            viewKey: ACCOUNT.viewKey,
            address: ACCOUNT.address,
            network: 'mainnet',
        })

        expect(result.totalMicro).toBe('9997696')
        expect(facade.state.aleo.creditsPublicMicro).toBe('8997696')
        expect(facade.state.aleo.creditsPrivateMicro).toBe('1000000')
        expect(facade.getters['aleo/getCreditsTotalMicro']).toBe('9997696')
    })

    it('classifies the gas state: unknown → insufficient → low → ok (the provisional thresholds)', async () => {
        /* unknown before any fetch. */
        expect(facade.getters['aleo/getGasState']).toBe('unknown')

        /* insufficient: 10,000 < 25,000 micro. */
        facade.commit('aleo/setCreditsScan', { publicMicro: '10000', privateMicro: '0', totalMicro: '10000' })
        expect(facade.getters['aleo/getGasState']).toBe('insufficient')

        /* low: 100,000 < 250,000 micro. */
        facade.commit('aleo/setCreditsScan', { publicMicro: '100000', privateMicro: '0', totalMicro: '100000' })
        expect(facade.getters['aleo/getGasState']).toBe('low')

        /* ok: the funded golden-account shape. */
        facade.commit('aleo/setCreditsScan', { publicMicro: '8997696', privateMicro: '1000000', totalMicro: '9997696' })
        expect(facade.getters['aleo/getGasState']).toBe('ok')
    })

    it('throws (not a silent no-op) before the account is initialized', async () => {
        facade.commit('aleo/setReset')

        await expect(facade.dispatch('aleo/fetchCredits')).rejects.toThrow('not initialized')
    })

    it('rethrows WITHOUT displayError (the aux-state deviation — a failed gas check never clobbers a real toast)', async () => {
        creditsMock.mockRejectedValue(new Error('mapping down'))

        await expect(facade.dispatch('aleo/fetchCredits')).rejects.toThrow('mapping down')

        expect(facade.state.system.em).toBeNull()
    })

    it('resetAleo clears the credits state', async () => {
        facade.commit('aleo/setCreditsScan', { publicMicro: '1', privateMicro: '2', totalMicro: '3' })

        facade.commit('aleo/setReset')

        expect(facade.state.aleo.creditsPublicMicro).toBeNull()
        expect(facade.state.aleo.creditsPrivateMicro).toBeNull()
        expect(facade.state.aleo.creditsTotalMicro).toBeNull()
        expect(facade.getters['aleo/getGasState']).toBe('unknown')
    })
})
