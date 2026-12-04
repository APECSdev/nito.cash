// apps/web/tests/unit/metamask-settings.spec.js
//
// The Settings → Wallet → "CONNECT METAMASK (ETHEREUM)" section: the three
// render states (not detected / installed / connected), the handlers, and
// that a rejected connect surfaces through displayError. Same real-facade
// Settings mount pattern as template-branches.spec.js.

import { mount, shallowMount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import msgpack from 'msgpack-lite'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const { cluster, getClusterMock } = vi.hoisted(() => ({
    cluster: {
        getBalance: vi.fn(async () => ({ confirmed: 1000, unconfirmed: 0 })),
        getHistory: vi.fn(async () => []),
        verboseGetTransaction: vi.fn(async () => ({})),
        getUtxosWithTokens: vi.fn(async () => []),
        subscribeAddresses: vi.fn(async () => {}),
        unsubscribeAddresses: vi.fn(async () => {}),
    },
    getClusterMock: vi.fn(),
}))

vi.mock('@/lib/bch/provider.js', () => ({
    getCluster: getClusterMock,
    closeAllClusters: vi.fn(async () => {}),
    ElectrumMethods: {},
    FulcrumCluster: class {},
}))

vi.mock('@/lib/solana.js', () => ({
    SOLANA_RPC: 'https://rpc.test',
    solanaAccountFromEntropy: () => ({ address: 'So1', publicKey: new Uint8Array(32), privateKey: new Uint8Array(32) }),
    fetchSolBalance: vi.fn(async () => 0),
}))

import { useStore, getStoreFacade, StoreCompatPlugin, ensureStoreFacade } from '@/store'
import Settings from '@/views/Settings.vue'

const ENTROPY = 'ab'.repeat(32)
const router = { push: vi.fn(), replace: vi.fn(), back: vi.fn() }

const ACCOUNT = '0xAb5801a7D398351b12bE3991C4d66Acc028f1bA2'

/* The Button stub MUST render its label PROP (the real Button renders
   `label`, not slot content) and pass `disabled` through. */
const stubs = {
    Animation: true, Backup: true, Import: true, WizardConnect: true,
    SeedVault: true, Passkey: true, Warning: true, Concierge: true, Help: true, Transaction: true,
    QR: true, Spinner: true, svgicon: true, Tabs: true, Toggle: true, Dropdown: true,
    Button: { props: ['label', 'disabled'], template: '<button :disabled="disabled">{{ label }}</button>' },
    Footer: { template: '<footer><slot /></footer>' },
    Header: { template: '<header><slot /></header>' },
    Modal: { template: '<div><slot /></div>' },
    Popup: { template: '<div><slot /></div>' },
}

class FakeProvider {
    constructor({ accounts = [], chainId = '0x1', balance = '0x0', rejectConnect = false } = {}) {
        this.isMetaMask = true
        this.listeners = {}
        this.accounts = accounts
        this.chainId = chainId
        this.balance = balance
        this.rejectConnect = rejectConnect
    }

    on(event, handler) { (this.listeners[event] = this.listeners[event] || []).push(handler) }

    removeListener(event, handler) {
        this.listeners[event] = (this.listeners[event] || []).filter((h) => h !== handler)
    }

    async request({ method }) {
        if (method === 'eth_requestAccounts') {
            if (this.rejectConnect) {
                const err = new Error('User rejected the request.')
                err.code = 4001
                throw err
            }
            return this.accounts
        }
        if (method === 'eth_chainId') return this.chainId
        if (method === 'eth_getBalance') return this.balance
        throw new Error(`FakeProvider: unhandled method ${method}`)
    }
}

const mountSettings = () => shallowMount(Settings, {
    global: {
        mocks: {
            $store: getStoreFacade(),
            $router: router,
            $route: { params: {}, query: {} },
            $t: (k) => k,
        },
        stubs,
    },
})

describe('Settings → Wallet → Connect MetaMask section', () => {
    beforeEach(() => {
        window.localStorage.clear()
        delete globalThis.__nito_store_facade__

        const pinia = createPinia()
        pinia.use(StoreCompatPlugin)
        setActivePinia(pinia)
        const store = useStore()
        ensureStoreFacade(store)

        store.profile.ms = ENTROPY
        store.wallets.a = msgpack.encode({ BCH: { 0: { s: 'a', u: {} } } })
        store.wallets.c = msgpack.encode({ BCH: [0] })

        getClusterMock.mockReset()
        getClusterMock.mockResolvedValue(cluster)
        vi.stubGlobal('fetch', vi.fn(async () => ({ json: async () => ({ 'bitcoin-cash': { usd: 500 } }) })))

        /* A fresh provider world per test. */
        delete window.ethereum
    })

    it('renders the not-detected state with a disabled Connect button', async () => {
        const wrapper = mountSettings()

        /* App-level init() does not run in this spec — drive the store. */
        await wrapper.vm.$store.dispatch('metamask/init')

        wrapper.vm.updateTab('Wallet')
        await new Promise((r) => setTimeout(r, 30))

        expect(wrapper.text()).toContain('CONNECT METAMASK (ETHEREUM)')
        expect(wrapper.find('.mm-status').text()).toContain('MetaMask was not detected')

        const connect = wrapper.findAll('button').find((b) => b.text() === 'Connect MetaMask')
        expect(connect).toBeTruthy()
        expect(connect.attributes('disabled')).toBeDefined()
    })

    it('renders the installed state with an enabled Connect button', async () => {
        const wrapper = mountSettings()

        window.ethereum = new FakeProvider({ accounts: [ACCOUNT] })
        await wrapper.vm.$store.dispatch('metamask/init')

        wrapper.vm.updateTab('Wallet')
        await new Promise((r) => setTimeout(r, 30))

        expect(wrapper.find('.mm-status').exists()).toBe(false)

        const connect = wrapper.findAll('button').find((b) => b.text() === 'Connect MetaMask')
        expect(connect).toBeTruthy()
        expect(connect.attributes('disabled')).toBeUndefined()
    })

    it('connects through the handler and renders the connected state', async () => {
        const wrapper = mountSettings()

        window.ethereum = new FakeProvider({
            accounts: [ACCOUNT],
            chainId: '0x1',
            balance: '0x6f05b59d3b20000', // 0.5 ETH
        })
        await wrapper.vm.$store.dispatch('metamask/init')

        wrapper.vm.updateTab('Wallet')
        await new Promise((r) => setTimeout(r, 30))

        await wrapper.vm.connectMetamask()
        await new Promise((r) => setTimeout(r, 30))

        /* The status line composes chain · short address · balance. */
        expect(wrapper.find('.mm-status').text())
            .toBe('Ethereum Mainnet · 0xAb58…1bA2 · 0.5 ETH')

        const disconnect = wrapper.findAll('button').find((b) => b.text() === 'Disconnect MetaMask')
        expect(disconnect).toBeTruthy()
    })

    it('surfaces a rejected connect through displayError', async () => {
        const wrapper = mountSettings()

        window.ethereum = new FakeProvider({ accounts: [], rejectConnect: true })
        await wrapper.vm.$store.dispatch('metamask/init')

        wrapper.vm.updateTab('Wallet')
        await new Promise((r) => setTimeout(r, 30))

        /* displayError commits the system `em` toast (spied via state). */
        await wrapper.vm.connectMetamask()
        await new Promise((r) => setTimeout(r, 30))

        expect(wrapper.vm.$store.state.system.em)
            .toContain('MetaMask connection failed — User rejected the request.')

        /* The connect button is back/still present (not connected). */
        const connect = wrapper.findAll('button').find((b) => b.text() === 'Connect MetaMask')
        expect(connect).toBeTruthy()
    })

    it('disconnect handler forgets the session app-side', async () => {
        const wrapper = mountSettings()

        window.ethereum = new FakeProvider({ accounts: [ACCOUNT] })
        await wrapper.vm.$store.dispatch('metamask/init')
        await wrapper.vm.$store.dispatch('metamask/connect')

        wrapper.vm.updateTab('Wallet')
        await new Promise((r) => setTimeout(r, 30))

        await wrapper.vm.disconnectMetamask()
        await new Promise((r) => setTimeout(r, 30))

        expect(wrapper.vm.$store.state.metamask.connected).toBe(false)
        expect(wrapper.vm.$store.state.system.nm).toContain('MetaMask disconnected')

        const connect = wrapper.findAll('button').find((b) => b.text() === 'Connect MetaMask')
        expect(connect).toBeTruthy()
    })
})
