// apps/web/tests/unit/settings-dex.spec.js
//
// Settings → Wallet → the SWAP PROVIDERS (DEX) section (owner ruling,
// revised 2026-12-15: BOTH providers ON BY DEFAULT — the user may switch
// EITHER one OFF; the choice is theirs). Both are Bitcoin Cash L1
// decentralized exchanges running the same on-chain covenant protocol.
// The toggles persist in the profile flags (`f.dxOn = { cauldron,
// guanaco }`) and govern the auto-swap legs the day the engine goes
// live. Same real-facade mount pattern as settings-autoswap.spec.js.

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
   contract). Same stub set as settings-autoswap.spec.js. */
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

/* The provider rows carry the `dex-row` marker class — one Toggle each
   (the Wallet tab ALSO renders the auto-swap switch above, so the DEX
   toggles are found by their ROW, never by global index). */
const dexToggle = (wrapper, dexIndex) => wrapper.findAll('.dex-row')[dexIndex].find('.toggle-stub')

describe('Settings → Wallet → the SWAP PROVIDERS (DEX) toggles', () => {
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

    it('renders BOTH providers with their REAL external links', async () => {
        const wrapper = mountSettings()
        await openWalletTab(wrapper)

        expect(wrapper.text()).toContain('SWAP PROVIDERS (DEX)')
        expect(wrapper.text()).toContain('Cauldron')
        expect(wrapper.text()).toContain('Guanaco')
        expect(wrapper.text()).toContain('(on by default)')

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

    it('BOTH default ON with NO flags set (the owner\u2019s both-by-default ruling)', async () => {
        const wrapper = mountSettings()
        await openWalletTab(wrapper)

        /* Two provider rows — Cauldron first, Guanaco second — both ON. */
        const rows = wrapper.findAll('.dex-row')
        expect(rows.length).toBe(2)
        expect(dexToggle(wrapper, 0).attributes('data-on')).toBe('true')
        expect(dexToggle(wrapper, 1).attributes('data-on')).toBe('true')

        expect(wrapper.vm.dexEnabled('cauldron')).toBe(true)
        expect(wrapper.vm.dexEnabled('guanaco')).toBe(true)
    })

    it('toggling Cauldron OFF persists f.dxOn.cauldron === false (Guanaco untouched)', async () => {
        const wrapper = mountSettings()
        await openWalletTab(wrapper)

        await dexToggle(wrapper, 0).trigger('click')

        const flags = getStoreFacade().getters['profile/getFlags']
        expect(flags.dxOn.cauldron).toBe(false)
        expect(flags.dxOn.guanaco).toBe(true)
        expect(wrapper.vm.dexEnabled('cauldron')).toBe(false)
        expect(wrapper.vm.dexEnabled('guanaco')).toBe(true)
        expect(getStoreFacade().state.system.nm).toContain('Cauldron switched off')

        /* Toggle it back ON — the user\u2019s choice, reversible. */
        await dexToggle(wrapper, 0).trigger('click')
        expect(getStoreFacade().getters['profile/getFlags'].dxOn.cauldron).toBe(true)
    })

    it('toggling Guanaco OFF persists f.dxOn.guanaco === false (Cauldron untouched)', async () => {
        const wrapper = mountSettings()
        await openWalletTab(wrapper)

        await dexToggle(wrapper, 1).trigger('click')

        const flags = getStoreFacade().getters['profile/getFlags']
        expect(flags.dxOn.guanaco).toBe(false)
        expect(flags.dxOn.cauldron).toBe(true)
        expect(wrapper.vm.dexEnabled('guanaco')).toBe(false)
        expect(getStoreFacade().state.system.nm).toContain('Guanaco switched off')
    })

    it('BOTH OFF is allowed — the honest both-off copy renders', async () => {
        const wrapper = mountSettings()
        await openWalletTab(wrapper)

        await dexToggle(wrapper, 0).trigger('click')
        await dexToggle(wrapper, 1).trigger('click')

        const flags = getStoreFacade().getters['profile/getFlags']
        expect(flags.dxOn.cauldron).toBe(false)
        expect(flags.dxOn.guanaco).toBe(false)

        /* The honest consequence line. */
        expect(wrapper.text()).toContain('With both off, auto-swaps stay paused')
    })

    it('the store legs honor the toggles (the cauldronProviderEnabled gate)', async () => {
        const facade = getStoreFacade()

        /* With Cauldron toggled OFF the CAULDRON getter reads false — the
           G2 dispatch (live since 2026-12-16) then routes the legs to
           the Guanaco client-side rail (activeDexProvider); the getter
           itself governs only the Cauldron preference. */
        facade.commit('profile/setFlags', { dxOn: { cauldron: false, guanaco: true } })
        expect(facade.getters['cauldron/cauldronProviderEnabled']).toBe(false)
        expect(facade.getters['cauldron/activeDexProvider']).toBe('guanaco')

        facade.commit('profile/setFlags', { dxOn: { cauldron: true, guanaco: false } })
        expect(facade.getters['cauldron/cauldronProviderEnabled']).toBe(true)
        expect(facade.getters['cauldron/activeDexProvider']).toBe('cauldron')

        /* No flags at all — enabled (the default). */
        facade.commit('profile/setFlags', {})
        expect(facade.getters['cauldron/cauldronProviderEnabled']).toBe(true)
    })
})
