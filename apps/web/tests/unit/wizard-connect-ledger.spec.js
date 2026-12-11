// apps/web/tests/unit/wizard-connect-ledger.spec.js
//
// The WizardConnect modal's LEDGER (BCH) connector row — the hardware
// wallet's listing among the connect options (same contract as the
// MetaMask row): (1) no browser transport → disabled + "Not supported",
// (2) supported → connect through the REAL ledger store module (the
// adapter mocked at the lib boundary), (3) connected → the Ledger pill
// with the short address + BCH balance + Disconnect, (4) a rejected
// connect surfaces INLINE (this popup's error slot).
//
// Same skeleton as wizard-connect-metamask.spec.js.

import { shallowMount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const { wcState } = vi.hoisted(() => ({ wcState: { v: 'idle' } }))

vi.mock('@paytaca/wizardconnect-vue', async () => {
    const { ref: vueRef } = await import('vue')

    return {
        useWizardConnect: () => ({
            state: vueRef(wcState.v),
            manager: vueRef({
                hasPath: vi.fn(() => true),
                getXpubNode: vi.fn(() => ({ publicKey: new Uint8Array(33), chainCode: new Uint8Array(32) })),
                getSessionPaths: vi.fn(() => []),
                signTransaction: vi.fn(),
            }),
            uri: vueRef('wizardconnect://abc'),
            qrUri: vueRef('wizardconnect://abc'),
            walletName: vueRef(''),
            connect: vi.fn(),
            disconnect: vi.fn(),
            error: vueRef(undefined),
        }),
        AlphanumericQRCode: { name: 'AlphanumericQRCode', template: '<div />' },
    }
})

vi.mock('@wizardconnect/core/hdwalletv1-serialize', () => ({
    transactionToHex: () => 'unsignedhex',
}))

vi.mock('@/lib/bch/provider', () => ({
    getCluster: vi.fn(async () => ({
        request: vi.fn(),
        getUtxos: vi.fn(),
        /* The ledger store's refreshBalance + refreshTokens edges. */
        getBalance: vi.fn(async () => ({ confirmed: 123456, unconfirmed: 0 })),
        getUtxosWithTokens: vi.fn(async () => []),
    })),
}))

vi.mock('@/lib/bch/external-wallet', () => ({
    buildPaymentTransaction: vi.fn(),
    deriveChainAddress: vi.fn(),
    fetchFeeSats: vi.fn(async () => 300n),
    fetchSourceOutputs: vi.fn(async () => []),
    parseBchToSats: vi.fn(),
    parseRecipientAddress: vi.fn(),
    selectCoins: vi.fn(),
    signedTxidFromHex: vi.fn(),
    sourceOutputToWire: vi.fn(),
}))

/* The Ledger ADAPTER boundary: the modal's row drives the REAL store
   module against this fake device (the metamask pattern — the FakeProvider
   equivalent for hardware). Hoisted for the mock factory. */
const { adapterInstance } = vi.hoisted(() => ({
    adapterInstance: {
        connect: vi.fn(),
        disconnect: vi.fn(),
        getAddress: vi.fn(),
    },
}))

adapterInstance.connect.mockImplementation(async () => {})
adapterInstance.disconnect.mockImplementation(async () => {})
adapterInstance.getAddress.mockImplementation(async (path, opts) => ({
    path,
    address: 'bitcoincash:qqntm6ckq9r87v47xsjwnddxqha4slm63v2u67zf0x',
    publicKey: '02aa',
}))

vi.mock('@/lib/hardware/ledger.js', () => ({
    LedgerHardwareWallet: class {
        connect = adapterInstance.connect
        disconnect = adapterInstance.disconnect
        getAddress = adapterInstance.getAddress
    },
}))

import { useStore, StoreCompatPlugin, ensureStoreFacade, getStoreFacade } from '@/store'
import WizardConnect from '@/components/popups/WizardConnect.vue'

const mountModal = () => shallowMount(WizardConnect, {
    props: { active: true },
    global: {
        mocks: {
            $store: getStoreFacade(),
            $router: { push: vi.fn(), back: vi.fn() },
        },
        stubs: { teleport: true, Animation: true },
    },
})

describe('WizardConnect — the Ledger (BCH) connector row', () => {
    beforeEach(() => {
        window.localStorage.clear()
        delete globalThis.__nito_store_facade__
        delete navigator.usb
        vi.clearAllMocks()
        adapterInstance.connect.mockImplementation(async () => {})
        adapterInstance.connect.mockClear()

        const pinia = createPinia()
        pinia.use(StoreCompatPlugin)
        setActivePinia(pinia)
        ensureStoreFacade(useStore())

        wcState.v = 'idle'
    })

    it('renders the row disabled + "Not supported" without a browser transport', async () => {
        await getStoreFacade().dispatch('ledger/init')

        const wrapper = mountModal()
        await new Promise((r) => setTimeout(r, 30))

        const connect = wrapper.findAll('button').find((b) => b.text().includes('Ledger (BCH)'))

        expect(connect).toBeTruthy()
        expect(connect.attributes('disabled')).toBeDefined()
        expect(wrapper.find('.hw-hint').text()).toContain('Not supported in this browser')
    })

    it('connects through the real module and shows the Ledger pill', async () => {
        navigator.usb = { requestDevice() {} }
        await getStoreFacade().dispatch('ledger/init')

        const wrapper = mountModal()
        await new Promise((r) => setTimeout(r, 30))

        const connect = wrapper.findAll('button').find((b) => b.text().includes('Ledger (BCH)'))

        expect(connect.attributes('disabled')).toBeUndefined()

        await wrapper.vm.connectLedger()
        await new Promise((r) => setTimeout(r, 30))

        const connected = wrapper.find('.hw-connected')

        expect(connected.exists()).toBe(true)
        expect(connected.text()).toContain('Ledger')
        expect(connected.text()).toContain('BCH')
        expect(connected.text()).toContain('bitcoincash:qqnt…67zf0x')
        expect(connected.text()).toContain('0.00123456 BCH')

        const disconnect = wrapper.findAll('button').find((b) => b.text() === 'Disconnect')
        expect(disconnect).toBeTruthy()

        delete navigator.usb
    })

    it('surfaces a rejected connect inline (the popup error slot)', async () => {
        navigator.usb = { requestDevice() {} }
        await getStoreFacade().dispatch('ledger/init')

        adapterInstance.connect.mockRejectedValueOnce(new Error('No device selected.'))

        const wrapper = mountModal()
        await new Promise((r) => setTimeout(r, 30))

        await wrapper.vm.connectLedger()
        await new Promise((r) => setTimeout(r, 30))

        expect(wrapper.find('.hw-error').text()).toContain('Ledger connection failed')
        expect(wrapper.find('.hw-error').text()).toContain('No device selected')

        delete navigator.usb
    })

    it('disconnects back to the connector row', async () => {
        navigator.usb = { requestDevice() {} }
        await getStoreFacade().dispatch('ledger/init')

        const wrapper = mountModal()
        await new Promise((r) => setTimeout(r, 30))

        await wrapper.vm.connectLedger()
        await new Promise((r) => setTimeout(r, 30))

        await wrapper.vm.disconnectLedger()
        await new Promise((r) => setTimeout(r, 30))

        expect(wrapper.find('.hw-connected').exists()).toBe(false)
        expect(wrapper.find('.hw-hint').exists()).toBe(false)
        expect(wrapper.findAll('button').find((b) => b.text().includes('Ledger (BCH)'))).toBeTruthy()

        delete navigator.usb
    })
})
