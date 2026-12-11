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

/* The mocked Aleo account (the derivation is stubbed at the lib boundary —
   the format-correct derivation is pinned against the REAL wasm in
   aleo-account.spec.js). 63-char aleo1 address. */
const ALEO_ADDRESS = 'aleo1' + 'a'.repeat(58)
const ALEO_ACCOUNT = {
    privateKey: 'APrivateKey1test',
    viewKey: 'AViewKey1test',
    address: ALEO_ADDRESS,
}

const { deriveAleoMock, scanAleoMock, creditsAleoMock } = vi.hoisted(() => ({
    deriveAleoMock: vi.fn(),
    scanAleoMock: vi.fn(),
    creditsAleoMock: vi.fn(),
}))

vi.mock('@/lib/aleo/account.js', async (importOriginal) => {
    /* Keep the pure edges real; stub only the wasm-backed derivation. */
    const actual = await importOriginal()

    return { ...actual, deriveAleoAccount: deriveAleoMock }
})

vi.mock('@/lib/aleo/scan.js', () => ({
    scanUsdcxRecords: scanAleoMock,
    scanAleoCredits: creditsAleoMock,
    parseTokenRecords: vi.fn(),
}))

/* Shared handles for the USDCx-tab tests below. */
const scanMock = scanAleoMock

/* Drain the microtask queue (the tab watcher + initAleo are async). */
const flushPromises = () => new Promise((resolve) => setTimeout(resolve, 0))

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

        deriveAleoMock.mockReset()
        deriveAleoMock.mockResolvedValue(ALEO_ACCOUNT)
        scanAleoMock.mockReset()
        creditsAleoMock.mockReset()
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

    it('USDCx derives the REAL Aleo account — QR + address + copy + balance check', async () => {
        const wrapper = mountReceive()

        /* Opening the USDCx tab triggers initAleo (derivation mocked at the
           lib boundary — the real wasm golden path is aleo-account.spec.js). */
        await tabButtons(wrapper)[2].trigger('click')
        await flushPromises()

        expect(wrapper.vm.receiveAsset).toBe('USDCx')
        expect(wrapper.vm.isAleoReady).toBe(true)

        /* The Aleo QR + the full aleo1 address render. */
        expect(wrapper.find('.qr-stub').exists()).toBe(true)
        const aleoAddress = wrapper.findAll('div')
            .map((d) => d.text())
            .find((t) => t.startsWith('aleo1'))
        expect(aleoAddress).toBeTruthy()
        expect(aleoAddress.startsWith(ALEO_ADDRESS)).toBe(true)

        /* The dedicated USDCx copy + the incoming-funds check render. */
        expect(wrapper.text()).toContain('Copy USDCx receive link')
        expect(wrapper.text()).toContain('Check for incoming USDCx')

        /* No BCH surfaces leak onto the Aleo tab. */
        expect(wrapper.findAll('div').map((d) => d.text()).some((t) => t.startsWith('bitcoincash:'))).toBe(false)
    })

    it('USDCx checkUsdcx surfaces the scanned balance (the Record Scanner pull)', async () => {
        const wrapper = mountReceive()

        await tabButtons(wrapper)[2].trigger('click')
        await flushPromises()

        /* No scan yet this session. */
        expect(wrapper.text()).toContain('No USDCx scan yet this session.')

        scanMock.mockResolvedValue({ balanceMicro: '2500500', recordCount: 2 })
        await wrapper.vm.checkUsdcx()
        await flushPromises()

        /* The 2-decimal balance + the record count. */
        expect(wrapper.text()).toContain('USDCx balance: 2.50')
        expect(wrapper.text()).toContain('2 records')
    })

    it('shows the PERSISTENT insufficient-gas notice when ALEO cannot cover future fees (owner order 2026-12-11)', async () => {
        creditsAleoMock.mockResolvedValue({ publicMicro: '10000', privateMicro: '0', recordCount: 0, totalMicro: '10000' })

        const wrapper = mountReceive()
        await tabButtons(wrapper)[2].trigger('click')
        await flushPromises()

        /* The prominent error-container banner — persistent state, not a toast. */
        expect(wrapper.text()).toContain('Not enough ALEO (credits) to send or swap USDCx')
        expect(wrapper.text()).toContain('Receiving works — senders pay the fees')
        expect(wrapper.text()).not.toContain('Low ALEO balance for gas')
    })

    it('shows the SOFTER low-gas notice when the balance is present but thin', async () => {
        creditsAleoMock.mockResolvedValue({ publicMicro: '100000', privateMicro: '0', recordCount: 0, totalMicro: '100000' })

        const wrapper = mountReceive()
        await tabButtons(wrapper)[2].trigger('click')
        await flushPromises()

        expect(wrapper.text()).toContain('Low ALEO balance for gas')
        expect(wrapper.text()).toContain('0.10 ALEO')
        expect(wrapper.text()).not.toContain('Not enough ALEO (credits)')
    })

    it('shows NO gas notice when the gas is comfortable (or not yet fetched)', async () => {
        /* Comfortable: the funded balance shape (the golden account's real
           testnet state after the owner's 10-credit top-up). */
        creditsAleoMock.mockResolvedValue({ publicMicro: '8997696', privateMicro: '1000000', recordCount: 1, totalMicro: '9997696' })

        const wrapper = mountReceive()
        await tabButtons(wrapper)[2].trigger('click')
        await flushPromises()

        expect(wrapper.text()).not.toContain('Not enough ALEO')
        expect(wrapper.text()).not.toContain('Low ALEO balance')

        /* Not-yet-fetched (unknown) also renders no notice. */
        creditsAleoMock.mockResolvedValue(null)
        const wrapper2 = mountReceive()
        await tabButtons(wrapper2)[2].trigger('click')
        await flushPromises()

        expect(wrapper2.text()).not.toContain('Not enough ALEO')
        expect(wrapper2.text()).not.toContain('Low ALEO balance')
    })

    it('USDCx scan failures keep the view usable (displayError carries the message)', async () => {
        const wrapper = mountReceive()

        await tabButtons(wrapper)[2].trigger('click')
        await flushPromises()

        scanMock.mockRejectedValue(new Error('scanner offline'))

        /* The click handler catches — no unhandled rejection. */
        await wrapper.vm.checkUsdcx()
        await flushPromises()

        expect(wrapper.vm.getUsdcxBalance).toBeNull()
        expect(wrapper.vm.$store.state.system.em).toContain('scanner offline')
    })

    it('USDCx badges ALEO TESTNET when the app runs on chipnet (the chipnet pattern)', async () => {
        /* Mainnet BCH (profile.net unset) shows NO badge. */
        let wrapper = mountReceive()
        await tabButtons(wrapper)[2].trigger('click')
        await flushPromises()
        expect(wrapper.text()).not.toContain('ALEO TESTNET')

        /* Chipnet BCH ⇒ Aleo testnet — the honest test-mode badge. */
        wrapper = mountReceive()
        wrapper.vm.$store.state.profile.net = 'chipnet'
        await tabButtons(wrapper)[2].trigger('click')
        await flushPromises()

        expect(wrapper.text()).toContain('ALEO TESTNET')
    })

    it('USDCx without a wallet seed shows the honest NO WALLET FOUND state', async () => {
        const wrapper = mountReceive()
        wrapper.vm.$store.state.profile.ms = null

        await tabButtons(wrapper)[2].trigger('click')
        await flushPromises()

        expect(wrapper.vm.isAleoReady).toBe(false)
        expect(wrapper.text()).toContain('NO WALLET FOUND')
        expect(wrapper.text()).toContain('create or restore a wallet first')
        expect(wrapper.find('.qr-stub').exists()).toBe(false)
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
