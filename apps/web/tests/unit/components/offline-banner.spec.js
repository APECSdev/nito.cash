// apps/web/tests/unit/components/offline-banner.spec.js
//
// OfflineBanner.vue (the owner's OFFLINE banner, 2026-12-17): hidden while
// the device is online with live (non-stale) figures; shown when the window
// goes offline (the online/offline events) OR when the store's
// offline.stale flag is set (the Dashboard served the persisted
// last-known snapshot); clearly states the wallet is "Currently Offline!";
// and detaches its window listeners on unmount.
//
// The banner reads `offline.stale` through the REAL store facade (the
// vuex-shim's mapState resolves getStoreFacade().state), so each test
// boots a fresh store and drives the flag through the real mutation.

import { createPinia, setActivePinia } from 'pinia'
import { nextTick } from 'vue'
import { beforeEach, describe, expect, it } from 'vitest'
import { shallowMount } from '@vue/test-utils'

import { useStore, StoreCompatPlugin, ensureStoreFacade, getStoreFacade } from '@/store'
import OfflineBanner from '@/components/OfflineBanner.vue'

beforeEach(() => {
    window.localStorage.clear()
    delete globalThis.__nito_store_facade__

    const pinia = createPinia()
    pinia.use(StoreCompatPlugin)
    setActivePinia(pinia)
    ensureStoreFacade(useStore())
})

const mountBanner = () => shallowMount(OfflineBanner)

describe('components/OfflineBanner', () => {
    it('is hidden while online with live (non-stale) figures', () => {
        const wrapper = mountBanner()

        expect(wrapper.vm.onLine).toBe(true)
        expect(wrapper.find('[role="status"]').exists()).toBe(false)
    })

    it('clearly states the wallet is CURRENTLY OFFLINE when shown (stale figures)', () => {
        getStoreFacade().commit('offline/setStale', true)

        const wrapper = mountBanner()

        expect(wrapper.text()).toContain('Currently Offline!')
        expect(wrapper.text()).toContain('most recent balances')
    })

    it('appears when the window goes OFFLINE (the online/offline events)', async () => {
        const wrapper = mountBanner()

        window.dispatchEvent(new Event('offline'))
        expect(wrapper.vm.onLine).toBe(false)
        await nextTick() /* the DOM re-renders on the next tick */
        expect(wrapper.find('[role="status"]').exists()).toBe(true)

        /* Recovering the connection hides it again. */
        window.dispatchEvent(new Event('online'))
        expect(wrapper.vm.onLine).toBe(true)
        await nextTick()
        expect(wrapper.find('[role="status"]').exists()).toBe(false)
    })

    it('shows for STALE figures even while the device is online', async () => {
        const wrapper = mountBanner()

        /* Device online — the stale flag alone must banner (a live fetch
           failed; the displayed figures are the persisted snapshot). */
        getStoreFacade().commit('offline/setStale', true)
        expect(wrapper.vm.onLine).toBe(true)
        await nextTick() /* the DOM re-renders on the next tick */
        expect(wrapper.find('[role="status"]').exists()).toBe(true)
    })

    it('detaches its window listeners on unmount', () => {
        const wrapper = mountBanner()
        wrapper.unmount()

        /* The listener is gone: the event no longer flips the detached
           component's connectivity state. */
        window.dispatchEvent(new Event('offline'))
        expect(wrapper.vm.onLine).toBe(true)
    })
})
