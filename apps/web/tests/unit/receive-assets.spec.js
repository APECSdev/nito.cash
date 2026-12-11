// apps/web/tests/unit/receive-assets.spec.js
//
// The Receive view's asset picker (owner order 2026-12-11): PUSD, then MUSD,
// then USDCx. PUSD + MUSD are BCH CashTokens and ride the SAME BCH address
// (QR + address + copy unchanged); USDCx shows the honest not-yet state
// (Aleo account support is the next Aleo build) with NO address surfaces.
// Same real-facade mount pattern as metamask-settings.spec.js.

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

vi.mock('@/lib/solana.js', () => ({
    SOLANA_RPC: 'https://rpc.test',
    solanaAccountFromEntropy: () => ({ address: 'So1', publicKey: new Uint8Array(32), privateKey: new Uint8Array(32) }),
    fetchSolBalance: vi.fn(async () => 0),
}))

import { useStore, getStoreFacade, StoreCompatPlugin, ensureStoreFacade } from '@/store'
import Receive from '@/views/Receive.vue'

const ENTROPY = 'ab'.repeat(32)

/* The Button stub MUST render its label PROP (the real Button renders
   `label`, not slot content) and pass `disabled` through. */
const stubs = {
    Animation: true, Backup: true, Import: true, WizardConnect: true,
    SeedVault: true, Passkey: true, Warning: true, Concierge: true, Help: true, Transaction: true,
    Spinner: true, svgicon: true, Toggle: true, Dropdown: true,
    Button: { props: ['label', 'disabled'], template: '<button :disabled="disabled">{{ label }}</button>' },
    Footer: { template: '<footer><slot /></footer>' },
    Header: { template: '<header><slot /></header>' },
    Modal: { template: '<div><slot /></div>' },
    Popup: { template: '<div><slot /></div>' },
    /* QR marker stub — lets the spec assert QR presence/absence per asset. */
    QR: { props: ['value'], template: '<div class="qr-stub" />' },
    /* The REAL Tabs renders the segmented rail (we assert its button order). */
    Tabs: false,
}

const mountReceive = () => shallowMount(Receive, {
    global: {
        mocks: {
            $store: getStoreFacade(),
            $router: { push: vi.fn(), replace: vi.fn(), back: vi.fn() },
            $route: { params: {}, query: {} },
            $t: (k) => k,
        },
        stubs,
    },
})

const tabButtons = (wrapper) => wrapper.findAll('nav button')
const noteText = (wrapper) => wrapper.findAll('div').map((d) => d.text()).find((t) => t.includes('This ONE address'))

describe('views/Receive — the asset picker (PUSD, MUSD, USDCx)', () => {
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
    })

    it('offers exactly PUSD, MUSD then USDCx — in the owner-specified order', () => {
        const wrapper = mountReceive()

        /* The owner order 2026-12-11: PUSD, MUSD, then USDCx. */
        expect(tabButtons(wrapper).map((b) => b.text())).toEqual(['PUSD', 'MUSD', 'USDCx'])
    })

    it('defaults to PUSD and shows the BCH address + QR + the PUSD note', () => {
        const wrapper = mountReceive()

        /* Default selection. */
        expect(wrapper.vm.receiveAsset).toBe('PUSD')

        /* The QR + the full BCH address are rendered. */
        expect(wrapper.find('.qr-stub').exists()).toBe(true)

        const address = wrapper.findAll('div')
            .map((d) => d.text())
            .find((t) => t.startsWith('bitcoincash:'))
        expect(address).toBeTruthy()

        /* The one-address note names ParyonUSD (PUSD). */
        expect(noteText(wrapper)).toContain('ParyonUSD (PUSD)')
    })

    it('MUSD rides the SAME BCH address (QR + address unchanged), note names MUSD', async () => {
        const wrapper = mountReceive()

        const pusdAddress = wrapper.findAll('div')
            .map((d) => d.text())
            .find((t) => t.startsWith('bitcoincash:'))

        await tabButtons(wrapper)[1].trigger('click')

        expect(wrapper.vm.receiveAsset).toBe('MUSD')
        expect(wrapper.find('.qr-stub').exists()).toBe(true)

        const musdAddress = wrapper.findAll('div')
            .map((d) => d.text())
            .find((t) => t.startsWith('bitcoincash:'))
        expect(musdAddress).toBe(pusdAddress)

        expect(noteText(wrapper)).toContain('Moria USD (MUSD)')
    })

    it('USDCx shows the honest not-yet state — no QR, no address, no copy button', async () => {
        const wrapper = mountReceive()

        await tabButtons(wrapper)[2].trigger('click')

        expect(wrapper.vm.receiveAsset).toBe('USDCx')

        /* No QR, no BCH address, no copy button on the Aleo tab. */
        expect(wrapper.find('.qr-stub').exists()).toBe(false)
        expect(wrapper.findAll('div').map((d) => d.text()).some((t) => t.startsWith('bitcoincash:'))).toBe(false)
        expect(wrapper.text()).not.toContain('Copy shareable link')

        /* The coming-soon badge + the Aleo explanation. */
        expect(wrapper.text()).toContain('COMING SOON')
        expect(wrapper.text()).toContain('USDCx lives on Aleo')
    })

    it('copyAddress still copies the full BCH shareable link', async () => {
        const wrapper = mountReceive()

        const address = wrapper.findAll('div')
            .map((d) => d.text())
            .find((t) => t.startsWith('bitcoincash:'))
        expect(address).toBeTruthy()

        /* jsdom has no document.execCommand — mock the clipboard edge. */
        const spy = vi.spyOn(wrapper.vm, 'setClipboard').mockImplementation(() => true)
        await wrapper.vm.copyAddress()

        expect(spy).toHaveBeenCalledTimes(1)
        expect(spy).toHaveBeenCalledWith(address)
    })
})
