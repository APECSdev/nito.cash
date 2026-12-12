// apps/web/tests/unit/settings-autoswap.spec.js
//
// The Settings → Wallet → "AUTO-SWAP INCOMING BCH INTO PUSD" section (LEG 2
// of the Cauldron BCH abstraction, owner-ruled 2026-12-12): the DEFAULT-ON
// toggle (the `as` profile flag — only `false` disables), the
// ADVANCED-USERS-ONLY framing, the honest coming-with-Cauldron note, and
// the flag round-trip (the cauldron store's canAutoSwap getter reads the
// SAME rule — the persisted preference governs the day the engine flips
// live). Same real-facade Settings mount pattern as metamask-settings.

import { shallowMount } from '@vue/test-utils'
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

import { useStore, getStoreFacade, StoreCompatPlugin, ensureStoreFacade } from '@/store'
import Settings from '@/views/Settings.vue'

const ENTROPY = 'ab'.repeat(32)
const router = { push: vi.fn(), replace: vi.fn(), back: vi.fn() }

/* The Button stub MUST render its label PROP (the real Button renders
   `label`, not slot content). The Toggle stub exposes the `on` prop as a
   data attribute and emits `toggle` on click (the real M3 switch's
   contract). */
const stubs = {
    Animation: true, Backup: true, Import: true, WizardConnect: true,
    SeedVault: true, Passkey: true, Warning: true, Concierge: true, Help: true, Transaction: true,
    QR: true, Spinner: true, svgicon: true, Tabs: true, Dropdown: true,
    Button: { props: ['label', 'disabled'], template: '<button :disabled="disabled">{{ label }}</button>' },
    Toggle: {
        props: ['on', 'disabled'],
        emits: ['toggle'],
        template: '<div class="toggle-stub" :data-on="on ? \'true\' : \'false\'" @click="$emit(\'toggle\', !on)" />',
    },
    Footer: { template: '<footer><slot /></footer>' },
    Header: { template: '<header><slot /></header>' },
    Modal: { template: '<div><slot /></div>' },
    Popup: { template: '<div><slot /></div>' },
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

describe('Settings → Wallet → the Cauldron auto-swap section', () => {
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
    })

    /* The Wallet-tab switcher + the settle wait (the metamask-settings
       pattern — the tab content is async-rendered). */
    const openWalletTab = async (wrapper) => {
        wrapper.vm.updateTab('Wallet')
        await new Promise((r) => setTimeout(r, 30))
    }

    it('renders the section with the ADVANCED-USERS-ONLY framing + the honest status note', async () => {
        const wrapper = mountSettings()
        await openWalletTab(wrapper)

        expect(wrapper.text()).toContain('AUTO-SWAP INCOMING BCH INTO PUSD')
        expect(wrapper.text()).toContain('automatically')
        expect(wrapper.text()).toContain('Disabling this is for ADVANCED USERS ONLY')
        expect(wrapper.text()).toContain('(Coming with the Cauldron integration.)')
    })

    it('defaults ON (null flags = the owner\u2019s default-ON ruling) with the engine still code-disabled', async () => {
        const wrapper = mountSettings()
        await openWalletTab(wrapper)

        /* The toggle reflects the DEFAULT-ON state with NO flags set. */
        const toggle = wrapper.find('.toggle-stub')
        expect(toggle.attributes('data-on')).toBe('true')

        /* The engine gate is INDEPENDENT of the user preference: the master
           flag stays code-disabled (the T-D acceptance pin) — canAutoSwap
           stays false until the engine flips live, whatever the user sets. */
        const facade = getStoreFacade()

        expect(facade.state.cauldron.engineEnabled).toBe(false)
        expect(facade.getters['cauldron/canAutoSwap']).toBe(false)
    })

    it('toggling OFF persists f.as === false + notifies; the cauldron flag semantics hold', async () => {
        const wrapper = mountSettings()
        await openWalletTab(wrapper)

        const facade = getStoreFacade()

        /* Toggle OFF. */
        await wrapper.find('.toggle-stub').trigger('click')

        expect(facade.getters['profile/getFlags'].as).toBe(false)
        expect(wrapper.vm.autoSwapOn).toBe(false)
        expect(facade.state.system.nm).toContain('Auto-swap OFF — incoming BCH stays BCH (advanced users only)')

        /* The DEFAULT-ON rule: only `false` disables. */
        expect(facade.getters['cauldron/canAutoSwap']).toBe(false) // engine still disabled

        /* Toggle back ON. */
        await wrapper.find('.toggle-stub').trigger('click')

        expect(facade.getters['profile/getFlags'].as).toBe(true)
        expect(wrapper.vm.autoSwapOn).toBe(true)
        expect(facade.state.system.nm).toContain('Auto-swap ON — incoming BCH converts to PUSD')
    })

    it('a pre-existing f.as === false renders the toggle OFF (persisted preference)', async () => {
        const facade = getStoreFacade()
        facade.commit('profile/setFlags', { as: false })

        const wrapper = mountSettings()
        await openWalletTab(wrapper)

        expect(wrapper.find('.toggle-stub').attributes('data-on')).toBe('false')
    })
})
