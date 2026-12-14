// apps/web/tests/unit/settings-dex.spec.js
//
// Settings → Wallet → the SWAP PROVIDER (DEX) section (owner ruling
// 2026-12-15, from the forum review 2796/6): Cauldron is the DEFAULT swap
// provider; Guanaco is the alternative — both Bitcoin Cash L1 DEXs. The
// pick persists in the profile flags (`f.dx`), governs the auto-swap legs
// the day the engine goes live, and there is NO failover logic (the
// owner's order — ONE active provider). Same real-facade mount pattern as
// settings-autoswap.spec.js.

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
   `label`, not slot content). Same stub set as settings-autoswap.spec.js. */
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

/* The DEX rows are RAW buttons (no component) — find by their label text. */
const dexRow = (wrapper, label) => wrapper.findAll('button')
    .find((b) => b.text().startsWith(label))

describe('Settings → Wallet → the SWAP PROVIDER (DEX) section', () => {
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

    /* The Wallet-tab switcher + the settle wait (the autoswap pattern). */
    const openWalletTab = async (wrapper) => {
        wrapper.vm.updateTab('Wallet')
        await new Promise((r) => setTimeout(r, 30))
    }

    it('renders both providers with their REAL external links', async () => {
        const wrapper = mountSettings()
        await openWalletTab(wrapper)

        expect(wrapper.text()).toContain('SWAP PROVIDER (DEX)')
        expect(wrapper.text()).toContain('Cauldron')
        expect(wrapper.text()).toContain('(default)')
        expect(wrapper.text()).toContain('Guanaco')

        /* Both DEX links open in a new tab, never leaked referrer state. */
        const cauldron = wrapper.find('a[href="https://cauldron.quest"]')
        expect(cauldron.exists()).toBe(true)
        expect(cauldron.attributes('target')).toBe('_blank')
        expect(cauldron.attributes('rel')).toBe('noopener noreferrer')

        const guanaco = wrapper.find('a[href="https://guanaco.fi"]')
        expect(guanaco.exists()).toBe(true)
        expect(guanaco.attributes('target')).toBe('_blank')
        expect(guanaco.attributes('rel')).toBe('noopener noreferrer')
    })

    it('defaults to Cauldron with NO flags set (the owner\u2019s default)', async () => {
        const wrapper = mountSettings()
        await openWalletTab(wrapper)

        expect(wrapper.vm.dexPreference).toBe('cauldron')
    })

    it('selecting Guanaco persists f.dx === \'guanaco\' + notifies; Cauldoun re-select restores it', async () => {
        const wrapper = mountSettings()
        await openWalletTab(wrapper)

        const facade = getStoreFacade()

        /* Click the Guanaco row. */
        await dexRow(wrapper, 'Guanaco').trigger('click')

        const flags = facade.getters['profile/getFlags']
        expect(flags.dx).toBe('guanaco')
        expect(wrapper.vm.dexPreference).toBe('guanaco')
        expect(facade.state.system.nm).toContain('Guanaco')

        /* Click back to Cauldron — ONE active provider, the user's pick. */
        await dexRow(wrapper, 'Cauldron').trigger('click')

        const flags2 = facade.getters['profile/getFlags']
        expect(flags2.dx).toBe('cauldron')
        expect(wrapper.vm.dexPreference).toBe('cauldron')
        expect(facade.state.system.nm).toContain('Cauldron')
    })
})
