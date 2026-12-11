// apps/web/tests/unit/ledger-settings.spec.js
//
// The Settings → Wallet → "CONNECT LEDGER (BCH)" section: the render states
// (no transport / supported / connected), the connect + disconnect +
// verify handlers, and the on-device SEND panel (the happy path through the
// REAL ledger store module + a rejected send surfacing inline).
// Same real-facade Settings mount pattern as metamask-settings.spec.js.

import { shallowMount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import msgpack from 'msgpack-lite'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const { cluster, getClusterMock } = vi.hoisted(() => ({
    cluster: {
        getBalance: vi.fn(async () => ({ confirmed: 123456, unconfirmed: 0 })),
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

/* The Ledger ADAPTER boundary — the real store module drives this fake
   device (the FakeProvider equivalent for hardware). Hoisted for the
   mock factories. */
const { adapterInstance, sendBchFromLedger, fetchTokenBalances } = vi.hoisted(() => ({
    adapterInstance: {
        connect: vi.fn(),
        disconnect: vi.fn(),
        getAddress: vi.fn(),
    },
    sendBchFromLedger: vi.fn(),
    fetchTokenBalances: vi.fn(),
}))

adapterInstance.connect.mockImplementation(async () => {})
adapterInstance.disconnect.mockImplementation(async () => {})
adapterInstance.getAddress.mockImplementation(async (path, opts) => ({
    path,
    address: 'bitcoincash:qqntm6ckq9r87v47xsjwnddxqha4slm63v2u67zf0x',
    publicKey: '02aa',
}))
sendBchFromLedger.mockImplementation(async () => ({ txid: '3221e712810b1879f1665bd29bbf21690b7ae3a0086ebea568c24460e449bbc0', feeSatoshis: 1000n }))
fetchTokenBalances.mockImplementation(async () => [])

vi.mock('@/lib/hardware/ledger.js', () => ({
    LedgerHardwareWallet: class {
        connect = adapterInstance.connect
        disconnect = adapterInstance.disconnect
        getAddress = adapterInstance.getAddress
    },
}))

vi.mock('@/lib/hardware/ledger-send.js', () => ({
    sendBchFromLedger: (...a) => sendBchFromLedger(...a),
    fetchTokenBalances: (...a) => fetchTokenBalances(...a),
    selectInputs: vi.fn(),
    estimateFeeSatoshis: vi.fn(),
}))

import { useStore, getStoreFacade, StoreCompatPlugin, ensureStoreFacade } from '@/store'
import Settings from '@/views/Settings.vue'

const ENTROPY = 'ab'.repeat(32)
const router = { push: vi.fn(), replace: vi.fn(), back: vi.fn() }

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

describe('Settings → Wallet → Connect Ledger (BCH) section', () => {
    beforeEach(() => {
        window.localStorage.clear()
        delete globalThis.__nito_store_facade__
        delete navigator.usb
        vi.clearAllMocks()
        adapterInstance.connect.mockImplementation(async () => {})
        sendBchFromLedger.mockResolvedValue({ txid: '3221e712810b1879f1665bd29bbf21690b7ae3a0086ebea568c24460e449bbc0', feeSatoshis: 1000n })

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

    it('renders the not-supported state with a disabled Connect button', async () => {
        const wrapper = mountSettings()

        await wrapper.vm.$store.dispatch('ledger/init')

        wrapper.vm.updateTab('Wallet')
        await new Promise((r) => setTimeout(r, 30))

        expect(wrapper.text()).toContain('CONNECT LEDGER (BCH)')
        expect(wrapper.find('.lg-status').text()).toContain('no hardware-wallet transport')

        const connect = wrapper.findAll('button').find((b) => b.text() === 'Connect Ledger')
        expect(connect).toBeTruthy()
        expect(connect.attributes('disabled')).toBeDefined()
    })

    it('renders the supported state and connects through the handler', async () => {
        navigator.usb = { requestDevice() {} }

        const wrapper = mountSettings()

        await wrapper.vm.$store.dispatch('ledger/init')

        wrapper.vm.updateTab('Wallet')
        await new Promise((r) => setTimeout(r, 30))

        const connect = wrapper.findAll('button').find((b) => b.text() === 'Connect Ledger')

        expect(connect.attributes('disabled')).toBeUndefined()

        await wrapper.vm.connectLedger()
        await new Promise((r) => setTimeout(r, 30))

        /* The status line composes the address · the BCH balance. */
        expect(wrapper.find('.lg-status').text())
            .toContain('bitcoincash:qqntm6ckq9r87v47xsjwnddxqha4slm63v2u67zf0x')
        expect(wrapper.find('.lg-status').text()).toContain('0.00123456 BCH')

        /* The connected panel: verify + disconnect + the send form. */
        expect(wrapper.findAll('button').find((b) => b.text() === 'Verify on Device')).toBeTruthy()
        expect(wrapper.findAll('button').find((b) => b.text() === 'Disconnect Ledger')).toBeTruthy()
        expect(wrapper.find('#lg-recipient').exists()).toBe(true)
        expect(wrapper.find('#lg-amount').exists()).toBe(true)

        /* No tokens: NO token rows, NO blocked note (the panel stays
           clean for plain-BCH accounts). */
        expect(wrapper.findAll('.lg-token').length).toBe(0)
        expect(wrapper.find('.lg-token-note').exists()).toBe(false)

        delete navigator.usb
    })

    it('renders the token holdings as READ-ONLY rows + the blocked-send note', async () => {
        navigator.usb = { requestDevice() {} }

        fetchTokenBalances.mockResolvedValueOnce([
            { category: '050b5934bea9a7713e842371d8fb233b14f5596b', amount: 1250n, utxoCount: 2 },
        ])

        const wrapper = mountSettings()

        await wrapper.vm.$store.dispatch('ledger/init')

        wrapper.vm.updateTab('Wallet')
        await new Promise((r) => setTimeout(r, 30))

        await wrapper.vm.connectLedger()
        await new Promise((r) => setTimeout(r, 30))

        /* The grouped holding: the short category + the grouped amount +
           the UTXO count. */
        const rows = wrapper.findAll('.lg-token')
        expect(rows.length).toBe(1)
        expect(rows[0].text()).toContain('050b5934…596b')
        expect(rows[0].text()).toContain('1,250')
        expect(rows[0].text()).toContain('2 UTXOs')
        expect(rows[0].attributes('title')).toBe('050b5934bea9a7713e842371d8fb233b14f5596b')

        /* The honest blocked-send note (the device app cannot sign token
           transactions — the burn guard). */
        expect(wrapper.find('.lg-token-note').text())
            .toContain('Token sends from a Ledger are not supported yet')

        delete navigator.usb
    })

    it('verifies on device through the handler (a mismatch surfaces via displayError)', async () => {
        navigator.usb = { requestDevice() {} }

        const wrapper = mountSettings()

        await wrapper.vm.$store.dispatch('ledger/init')

        wrapper.vm.updateTab('Wallet')
        await new Promise((r) => setTimeout(r, 30))

        await wrapper.vm.connectLedger()
        await new Promise((r) => setTimeout(r, 30))

        /* The fake device returns the SAME address for verify=true → OK. */
        await wrapper.vm.verifyLedgerOnDevice()
        await new Promise((r) => setTimeout(r, 30))

        expect(adapterInstance.getAddress).toHaveBeenLastCalledWith("m/44'/145'/0'/0/0", { verify: true })

        delete navigator.usb
    })

    it('sends through the on-device panel (build → sign → broadcast → the txid line)', async () => {
        navigator.usb = { requestDevice() {} }

        const wrapper = mountSettings()

        await wrapper.vm.$store.dispatch('ledger/init')

        wrapper.vm.updateTab('Wallet')
        await new Promise((r) => setTimeout(r, 30))

        await wrapper.vm.connectLedger()
        await new Promise((r) => setTimeout(r, 30))

        wrapper.vm.lgRecipient = 'bitcoincash:qpv4n2kyy6w8n50n3xx4ty8etxekksuqnu44erzapf'
        wrapper.vm.lgAmount = '0.0001'

        const send = wrapper.findAll('button').find((b) => b.text() === 'Send via Ledger')
        expect(send).toBeTruthy()

        await wrapper.vm.sendFromLedger()
        await new Promise((r) => setTimeout(r, 30))

        expect(sendBchFromLedger).toHaveBeenCalledWith(expect.objectContaining({
            address: 'bitcoincash:qqntm6ckq9r87v47xsjwnddxqha4slm63v2u67zf0x',
            toAddress: 'bitcoincash:qpv4n2kyy6w8n50n3xx4ty8etxekksuqnu44erzapf',
            amountSatoshis: 10000n,
        }))
        expect(wrapper.find('.lg-txid').text()).toContain('3221e712')

        delete navigator.usb
    })

    it('surfaces a rejected send inline (the panel error slot)', async () => {
        navigator.usb = { requestDevice() {} }

        const wrapper = mountSettings()

        await wrapper.vm.$store.dispatch('ledger/init')

        wrapper.vm.updateTab('Wallet')
        await new Promise((r) => setTimeout(r, 30))

        await wrapper.vm.connectLedger()
        await new Promise((r) => setTimeout(r, 30))

        sendBchFromLedger.mockRejectedValueOnce(new Error('Insufficient funds: the address holds 0 BCH'))

        wrapper.vm.lgRecipient = 'bitcoincash:qpv4n2kyy6w8n50n3xx4ty8etxekksuqnu44erzapf'
        wrapper.vm.lgAmount = '1'

        await wrapper.vm.sendFromLedger()
        await new Promise((r) => setTimeout(r, 30))

        expect(wrapper.find('.lg-error').text()).toContain('Insufficient funds')

        delete navigator.usb
    })

    it('disconnects through the handler and drops the panel', async () => {
        navigator.usb = { requestDevice() {} }

        const wrapper = mountSettings()

        await wrapper.vm.$store.dispatch('ledger/init')

        wrapper.vm.updateTab('Wallet')
        await new Promise((r) => setTimeout(r, 30))

        await wrapper.vm.connectLedger()
        await new Promise((r) => setTimeout(r, 30))

        await wrapper.vm.disconnectLedger()
        await new Promise((r) => setTimeout(r, 30))

        expect(wrapper.find('#lg-recipient').exists()).toBe(false)
        expect(wrapper.findAll('button').find((b) => b.text() === 'Connect Ledger')).toBeTruthy()

        delete navigator.usb
    })
})
