// apps/web/tests/unit/store/metamask-store.spec.js
//
// The MetaMask (EIP-1193) session store module: provider detection (single
// + multi-injection), the connect flow, the live change events, and the
// app-side disconnect — against a FakeProvider implementing the EIP-1193
// subset the module uses (request router + on/removeListener emitter).
//
// Uses the same real Pinia-backed facade pattern as pool-store.spec.js.

import { createPinia, setActivePinia } from 'pinia'
import piniaPersist from 'pinia-plugin-persistedstate'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { useStore, StoreCompatPlugin, ensureStoreFacade, getStoreFacade } from '@/store'

/* A minimal EIP-1193 provider fake. */
class FakeProvider {
    constructor({ accounts = [], chainId = '0x1', balance = '0x0', rejectConnect = false } = {}) {
        this.isMetaMask = true
        this.listeners = {}
        this.accounts = accounts
        this.chainId = chainId
        this.balance = balance
        this.rejectConnect = rejectConnect
        this.requests = []
    }

    on(event, handler) {
        (this.listeners[event] = this.listeners[event] || []).push(handler)
    }

    removeListener(event, handler) {
        this.listeners[event] = (this.listeners[event] || []).filter((h) => h !== handler)
    }

    /* Fire an event at the subscribed handlers (as MetaMask would). */
    emit(event, payload) {
        (this.listeners[event] || []).forEach((h) => h(payload))
    }

    async request({ method, params }) {
        this.requests.push({ method, params })

        if (method === 'eth_requestAccounts') {
            if (this.rejectConnect) {
                const err = new Error('User rejected the request.')
                err.code = 4001
                throw err
            }
            return this.accounts
        }

        if (method === 'eth_chainId') {
            return this.chainId
        }

        if (method === 'eth_getBalance') {
            return this.balance
        }

        throw new Error(`FakeProvider: unhandled method ${method}`)
    }
}

const ACCOUNT = '0xAb5801a7D398351b12bE3991C4d66Acc028f1bA2'

describe('store/modules/metamask', () => {
    beforeEach(() => {
        window.localStorage.clear()
        delete globalThis.__nito_store_facade__

        const pinia = createPinia()
        pinia._a = {}
        pinia.use(StoreCompatPlugin)
        pinia.use(piniaPersist)
        setActivePinia(pinia)
        ensureStoreFacade(useStore())

        /* A fresh provider world per test. */
        delete window.ethereum
    })

    it('init reports not-installed without a provider', async () => {
        const facade = getStoreFacade()

        const detected = await facade.dispatch('metamask/init')

        expect(detected).toBe(false)
        expect(facade.state.metamask.installed).toBe(false)
    })

    it('init detects the injected provider and subscribes to its events', async () => {
        const facade = getStoreFacade()

        const provider = new FakeProvider({ accounts: [ACCOUNT] })
        window.ethereum = provider

        const detected = await facade.dispatch('metamask/init')

        expect(detected).toBe(true)
        expect(facade.state.metamask.installed).toBe(true)
        expect(facade.state.metamask.connected).toBe(false)

        /* All three EIP-1193 session events are subscribed. */
        expect(Object.keys(provider.listeners).sort()).toEqual(['accountsChanged', 'chainChanged', 'disconnect'])
    })

    it('init prefers the isMetaMask-flagged provider in a multi-injection world', async () => {
        const facade = getStoreFacade()

        const other = new FakeProvider()
        other.isMetaMask = false
        const metamask = new FakeProvider({ accounts: [ACCOUNT], chainId: '0x1' })
        window.ethereum = { providers: [other, metamask] }

        await facade.dispatch('metamask/init')
        await facade.dispatch('metamask/connect')

        expect(facade.state.metamask.address).toBe(ACCOUNT)
        expect(metamask.requests.map((r) => r.method)).toContain('eth_requestAccounts')
        expect(other.requests).toHaveLength(0)
    })

    it('connect stores the account, chain and formatted balance', async () => {
        const facade = getStoreFacade()

        window.ethereum = new FakeProvider({
            accounts: [ACCOUNT],
            chainId: '0x1',
            balance: '0x6f05b59d3b20000', // 0.5 ETH
        })
        await facade.dispatch('metamask/init')

        const address = await facade.dispatch('metamask/connect')

        expect(address).toBe(ACCOUNT)
        expect(facade.state.metamask.connected).toBe(true)
        expect(facade.state.metamask.address).toBe(ACCOUNT)
        expect(facade.state.metamask.chainId).toBe('0x1')
        expect(facade.state.metamask.balance).toBe('0.5')
    })

    it('connect propagates a user rejection and leaves state clean', async () => {
        const facade = getStoreFacade()

        window.ethereum = new FakeProvider({ accounts: [], rejectConnect: true })
        await facade.dispatch('metamask/init')

        await expect(facade.dispatch('metamask/connect'))
            .rejects.toThrow('User rejected the request.')

        expect(facade.state.metamask.connected).toBe(false)
        expect(facade.state.metamask.address).toBeNull()
        expect(facade.state.metamask.balance).toBeNull()
    })

    it('accountsChanged with [] resets the session (the user revoked us)', async () => {
        const facade = getStoreFacade()

        const provider = new FakeProvider({ accounts: [ACCOUNT] })
        window.ethereum = provider
        await facade.dispatch('metamask/init')
        await facade.dispatch('metamask/connect')

        provider.emit('accountsChanged', [])

        expect(facade.state.metamask.connected).toBe(false)
        expect(facade.state.metamask.address).toBeNull()
    })

    it('accountsChanged with a new account switches the tracked address', async () => {
        const facade = getStoreFacade()

        const provider = new FakeProvider({
            accounts: [ACCOUNT],
            balance: '0x6f05b59d3b20000', // 0.5 ETH
        })
        window.ethereum = provider
        await facade.dispatch('metamask/init')
        await facade.dispatch('metamask/connect')

        const SECOND = '0xAb5801a7D398351b12bE3991C4d66Acc028f1bB7'
        provider.accounts = [SECOND]
        provider.balance = '0xde0b6b3a7640000' // 1 ETH

        provider.emit('accountsChanged', [SECOND])

        /* The event handler is async; let the balance refresh settle. */
        await new Promise((r) => setTimeout(r, 10))

        expect(facade.state.metamask.address).toBe(SECOND)
        expect(facade.state.metamask.balance).toBe('1')
        expect(facade.state.metamask.connected).toBe(true)
    })

    it('chainChanged updates the chain id and re-reads the balance', async () => {
        const facade = getStoreFacade()

        const provider = new FakeProvider({
            accounts: [ACCOUNT],
            chainId: '0x1',
            balance: '0x0',
        })
        window.ethereum = provider
        await facade.dispatch('metamask/init')
        await facade.dispatch('metamask/connect')

        provider.chainId = '0x89'
        provider.balance = '0x2386f26fc10000' // 0.01 ETH

        provider.emit('chainChanged', '0x89')

        await new Promise((r) => setTimeout(r, 10))

        expect(facade.state.metamask.chainId).toBe('0x89')
        expect(facade.state.metamask.balance).toBe('0.01')
    })

    it('the provider disconnect event resets the session', async () => {
        const facade = getStoreFacade()

        const provider = new FakeProvider({ accounts: [ACCOUNT] })
        window.ethereum = provider
        await facade.dispatch('metamask/init')
        await facade.dispatch('metamask/connect')

        provider.emit('disconnect')

        expect(facade.state.metamask.connected).toBe(false)
    })

    it('disconnect (app-side) forgets the session', async () => {
        const facade = getStoreFacade()

        window.ethereum = new FakeProvider({ accounts: [ACCOUNT] })
        await facade.dispatch('metamask/init')
        await facade.dispatch('metamask/connect')

        await facade.dispatch('metamask/disconnect')

        expect(facade.state.metamask.connected).toBe(false)
        expect(facade.state.metamask.address).toBeNull()
        expect(facade.state.metamask.chainId).toBeNull()
        expect(facade.state.metamask.balance).toBeNull()
        /* installed stays true — the extension is still there. */
        expect(facade.state.metamask.installed).toBe(true)
    })

    it('a re-init tears down the previous provider listeners', async () => {
        const facade = getStoreFacade()

        const providerA = new FakeProvider({ accounts: [ACCOUNT] })
        window.ethereum = providerA
        await facade.dispatch('metamask/init')

        const providerB = new FakeProvider({ accounts: [ACCOUNT] })
        window.ethereum = providerB
        await facade.dispatch('metamask/init')

        /* providerA must no longer have live listeners (the event KEYS
           remain with EMPTY arrays after removeListener — assert the
           handler lists, not the key count). */
        expect(Object.values(providerA.listeners).every((h) => h.length === 0)).toBe(true)
        expect(Object.values(providerB.listeners).every((h) => h.length === 1)).toBe(true)

        /* Events on the DEAD provider must not touch the session. */
        providerA.emit('accountsChanged', [])
        expect(facade.state.metamask.connected).toBe(false)
    })

    it('never persists the session state', async () => {
        const facade = getStoreFacade()

        window.ethereum = new FakeProvider({
            accounts: [ACCOUNT],
            chainId: '0x1',
            balance: '0xde0b6b3a7640000',
        })
        await facade.dispatch('metamask/init')
        await facade.dispatch('metamask/connect')

        const persisted = window.localStorage.getItem('vuex')
        expect(persisted).toBeTruthy()
        expect(JSON.parse(persisted)).not.toHaveProperty('metamask')
        expect(persisted).not.toContain(ACCOUNT)
    })
})
