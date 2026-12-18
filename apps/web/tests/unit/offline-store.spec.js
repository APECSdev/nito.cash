// apps/web/tests/unit/offline-store.spec.js
//
// The OFFLINE BALANCE SNAPSHOT store (store/modules/offline.js — the
// installed-PWA offline display, owner feature 2026-12-17): the persisted
// last-known figures ({ net, walletBalance, nakedPusd, at } — the PUSD
// amount as its decimal STRING, the BigInt serializer landmine), the
// setBalances / setStale mutations, and the persist.omit rule
// (offline.stale is RUNTIME-ONLY — a restored "stale" would banner a
// fresh boot before any fetch ran; offline.bal IS the point of the
// feature and persists).

import { createPinia, setActivePinia } from 'pinia'
import { nextTick } from 'vue'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { useStore, StoreCompatPlugin, ensureStoreFacade, getStoreFacade } from '@/store'
import piniaPersist from 'pinia-plugin-persistedstate'

const facade = () => getStoreFacade()

/* Boot a FRESH persisted store (the cauldron-store spec pattern: the
   persistedstate plugin installed for the real hydration/persistence
   assertions, the facade cache dropped between boots). */
const bootStore = () => {
    window.localStorage.clear()
    delete globalThis.__nito_store_facade__

    const pinia = createPinia()

    pinia._a = {}
    pinia.use(StoreCompatPlugin)

    /* Register the persist plugin too (the persistence test is real —
       the cauldron/ledger store pattern). */
    pinia.use(piniaPersist)

    setActivePinia(pinia)
    ensureStoreFacade(useStore())
}

beforeEach(() => {
    vi.clearAllMocks()

    bootStore()
})

describe('store/offline (the last-known balance snapshot)', () => {
    it('starts empty (no snapshot, not stale)', () => {
        expect(facade().state.offline.bal).toBe(null)
        expect(facade().state.offline.stale).toBe(false)
    })

    it('setBalances stores the snapshot; setStale booleanizes its payload', () => {
        facade().commit('offline/setBalances', {
            net: 'mainnet',
            walletBalance: { satoshis: 37035, value: 0.00037035, rounded: '0.0004', unit: 'BCH', fiat: '$0.19 USD' },
            nakedPusd: '4560',
            at: 1700000000000,
        })

        expect(facade().state.offline.bal.net).toBe('mainnet')
        expect(facade().state.offline.bal.walletBalance.satoshis).toBe(37035)
        expect(facade().state.offline.bal.nakedPusd).toBe('4560')

        facade().commit('offline/setStale', 1)
        expect(facade().state.offline.stale).toBe(true)

        facade().commit('offline/setStale', 0)
        expect(facade().state.offline.stale).toBe(false)
    })

    it('setWalletBalances stores + PERSISTS the WALLET-VIEW snapshot (offline.wbal)', async () => {
        facade().commit('offline/setWalletBalances', {
            net: 'mainnet',
            bchSatoshis: 37035,
            pusdRaw: '0',
            at: 1700000000003,
        })

        expect(facade().state.offline.wbal.bchSatoshis).toBe(37035)

        /* Pinia store subscriptions flush asynchronously (the cauldron-store
           spec pattern). */
        await nextTick()

        const persisted = JSON.parse(window.localStorage.getItem('vuex'))
        expect(persisted.offline.wbal.net).toBe('mainnet')
        expect(persisted.offline.wbal.bchSatoshis).toBe(37035)
        expect(persisted.offline.wbal.pusdRaw).toBe('0')
    })

    it('PERSISTS the snapshot (offline.bal) — the whole point of the feature', async () => {
        facade().commit('offline/setBalances', {
            net: 'chipnet',
            walletBalance: { satoshis: 123, value: 0.00000123, rounded: '0.0000', unit: 'BCH', fiat: null },
            nakedPusd: null,
            at: 1700000000001,
        })

        /* Pinia store subscriptions flush asynchronously (the cauldron-store
           spec pattern). */
        await nextTick()

        const persisted = JSON.parse(window.localStorage.getItem('vuex'))
        expect(persisted.offline.bal).toBeTruthy()
        expect(persisted.offline.bal.net).toBe('chipnet')
        expect(persisted.offline.bal.walletBalance.satoshis).toBe(123)
        expect(persisted.offline.bal.nakedPusd).toBe(null)
    })

    it('OMITS offline.stale from persistence (runtime-only — the persist.omit rule)', async () => {
        facade().commit('offline/setStale', true)

        /* Pinia store subscriptions flush asynchronously. */
        await nextTick()

        const persisted = JSON.parse(window.localStorage.getItem('vuex'))
        expect(persisted.offline.stale).toBeUndefined()

        /* The runtime flag itself still flips in-memory. */
        expect(facade().state.offline.stale).toBe(true)
    })

    it('hydrates the snapshot on a FRESH boot (the offline launch reads it)', async () => {
        facade().commit('offline/setBalances', {
            net: 'mainnet',
            walletBalance: { satoshis: 555, value: 0.00000555, rounded: '0.0000', unit: 'BCH', fiat: '$0.00 USD' },
            nakedPusd: '4560',
            at: 1700000000002,
        })

        /* Pinia store subscriptions flush asynchronously. */
        await nextTick()

        /* A NEW pinia boot (an offline app launch) hydrates the persisted
           payload — and never restores the omitted runtime `stale` flag. */
        delete globalThis.__nito_store_facade__
        const pinia = createPinia()
        pinia._a = {}
        pinia.use(StoreCompatPlugin)
        pinia.use(piniaPersist)
        setActivePinia(pinia)
        ensureStoreFacade(useStore())

        expect(facade().state.offline.bal.walletBalance.satoshis).toBe(555)
        expect(facade().state.offline.bal.nakedPusd).toBe('4560')
        expect(facade().state.offline.stale).toBe(false)
    })
})
