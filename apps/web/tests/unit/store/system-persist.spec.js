// apps/web/tests/unit/store/system-persist.spec.js
//
// Pins the TRANSIENT-toast persistence rule: the system module's `nm`
// (notification) and `em` (error) toasts are runtime-only. They auto-dismiss
// via a setTimeout (5s / 7s) that DIES on any page reload — so if their text
// were persisted, a toast that was on screen during a reload would
// RE-HYDRATE on the next boot with no dismiss timer and stick forever
// (live case: Settings' network switch — "Switched to Chipnet (testnet) —
// reloading…" stayed on screen after its own window.location.reload()).
// The store's persist.omit must therefore carry BOTH paths. Uses the same
// real Pinia-backed facade pattern as pool-store.spec.js.

import { createPinia, setActivePinia } from 'pinia'
import piniaPersist from 'pinia-plugin-persistedstate'
import { nextTick } from 'vue'
import { beforeEach, describe, expect, it } from 'vitest'

import { useStore, StoreCompatPlugin, ensureStoreFacade, getStoreFacade } from '@/store'

describe('store/modules/system persistence', () => {
    beforeEach(() => {
        /* Clear any persisted state from a prior test. */
        window.localStorage.clear()

        /* Fresh Pinia + facade (facade is cached on globalThis; a re-ensure
           against a new store in this isolated file realm is fine).
           Pinia defers plugins registered with `use()` until `install(app)`
           when no app is attached (no `app.use(pinia)` in tests), so set
           `_a` first to register the plugins immediately. */
        const pinia = createPinia()
        pinia._a = {}
        pinia.use(StoreCompatPlugin)
        pinia.use(piniaPersist)
        setActivePinia(pinia)
        ensureStoreFacade(useStore())
    })

    it('shows the toast in runtime state but never persists it', async () => {
        const facade = getStoreFacade()

        /* The toast text (the exact live case's message shape). */
        const toastText = 'Switched to Chipnet (testnet) — reloading…'

        /* Fire BOTH toast actions (the 5s/7s dismiss timers are irrelevant
           here — only the persistence of the committed text matters). */
        facade.dispatch('displayNotification', toastText)
        facade.dispatch('displayError', toastText)

        /* Both ARE live in runtime state. */
        expect(facade.state.system.nm).toBe(toastText)
        expect(facade.state.system.em).toBe(toastText)

        /* Pinia store subscriptions flush asynchronously; let the persist
           plugin write before reading storage (same as pool-store.spec). */
        await nextTick()

        /* The persist plugin wrote to localStorage under the 'vuex' key
           (VITE_APP_TARGET is unset in tests -> localStorage storage). */
        const persisted = window.localStorage.getItem('vuex')
        expect(persisted).toBeTruthy()

        const parsed = JSON.parse(persisted)

        /* The toast KEYS are omitted (not even present as null). */
        expect(parsed.system).toBeTruthy()
        expect(parsed.system).not.toHaveProperty('nm')
        expect(parsed.system).not.toHaveProperty('em')

        /* And the toast TEXT never reaches storage in any form. */
        expect(persisted).not.toContain('Switched to Chipnet')

        /* The legitimately-persistent system fields survive. */
        expect(parsed.system).toHaveProperty('as')
        expect(parsed.system).toHaveProperty('sv')
    })

    it('never persists the metamask session state', async () => {
        const facade = getStoreFacade()

        /* Simulate a live detected+connected session. */
        window.ethereum = {
            isMetaMask: true,
            on() {},
            removeListener() {},
            async request({ method }) {
                if (method === 'eth_requestAccounts') return ['0xAb5801a7D398351b12bE3991C4d66Acc028f1bA2']
                if (method === 'eth_chainId') return '0x1'
                if (method === 'eth_getBalance') return '0xde0b6b3a7640000'
                throw new Error(`unhandled ${method}`)
            },
        }

        await facade.dispatch('metamask/init')
        await facade.dispatch('metamask/connect')

        await nextTick()

        const persisted = window.localStorage.getItem('vuex')
        expect(persisted).toBeTruthy()

        /* The whole `metamask` key is omitted — a persisted "connected"
           would resurrect a phantom session on the next boot (the
           extension may be locked or absent). */
        expect(JSON.parse(persisted)).not.toHaveProperty('metamask')

        delete window.ethereum
    })

    it('auto-dismisses the toasts on their timers', async () => {
        const facade = getStoreFacade()

        facade.dispatch('displayNotification', 'nm-timer-test')
        facade.dispatch('displayError', 'em-timer-test')

        expect(facade.state.system.nm).toBe('nm-timer-test')
        expect(facade.state.system.em).toBe('em-timer-test')

        /* Advance past BOTH dismiss delays (5s notification / 7s error). */
        await new Promise((r) => setTimeout(r, 7200))

        expect(facade.state.system.nm).toBeNull()
        expect(facade.state.system.em).toBeNull()
    }, 10000)
})
