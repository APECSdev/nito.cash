/* Unit tests for the WizardConnect modal's METAMASK connector row — the
 * "Or connect with" option in the not-connected state. The row shares the
 * session store with Settings (store/modules/metamask.js): connect goes
 * through the REAL module against a fake EIP-1193 provider; the states are
 * (1) provider absent → disabled + "Not detected", (2) present → connect,
 * (3) connected → chain chip + short address + balance + Disconnect.
 * The wizard composable / relay core / external-wallet helpers are mocked
 * (same skeleton as wizard-connect-pay.spec.js).
 */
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

vi.mock('@/lib/bch/provider', () => ({ getCluster: vi.fn(async () => ({ request: vi.fn(), getUtxos: vi.fn() })) }))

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

import { useStore, StoreCompatPlugin, ensureStoreFacade, getStoreFacade } from '@/store'
import WizardConnect from '@/components/popups/WizardConnect.vue'

const ACCOUNT = '0xAb5801a7D398351b12bE3991C4d66Acc028f1bA2'

class FakeProvider {
    constructor({ accounts = [], chainId = '0x1', balance = '0x0', rejectConnect = false } = {}) {
        this.isMetaMask = true
        this.listeners = {}
        this.accounts = accounts
        this.chainId = chainId
        this.balance = balance
        this.rejectConnect = rejectConnect
    }

    on() {}
    removeListener() {}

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
        throw new Error(`unhandled ${method}`)
    }
}

const mountModal = () => shallowMount(WizardConnect, {
    props: { active: true },
    global: {
        mocks: {
            $store: getStoreFacade(),
            $router: { push: vi.fn(), back: vi.fn() },
        },
        /* `teleport: true` (the pay-spec pattern): stubs the built-in
           <Teleport> so the modal tree renders inside the wrapper. */
        stubs: { teleport: true, Animation: true },
    },
})

describe('WizardConnect → MetaMask connector row', () => {
    beforeEach(() => {
        window.localStorage.clear()
        delete globalThis.__nito_store_facade__

        const pinia = createPinia()
        pinia.use(StoreCompatPlugin)
        setActivePinia(pinia)
        ensureStoreFacade(useStore())

        wcState.v = 'idle'
        delete window.ethereum
    })

    it('renders the row as disabled + "Not detected" without a provider', async () => {
        await getStoreFacade().dispatch('metamask/init')

        const wrapper = mountModal()
        await new Promise((r) => setTimeout(r, 30))

        expect(wrapper.find('.mm-connect').exists()).toBe(true)
        expect(wrapper.find('.mm-hint').text()).toContain('Not detected in this browser')

        const connect = wrapper.findAll('button').find((b) => b.text().includes('MetaMask (Ethereum)'))
        expect(connect).toBeTruthy()
        expect(connect.attributes('disabled')).toBeDefined()
    })

    it('connects through the real module and shows the connected row', async () => {
        window.ethereum = new FakeProvider({
            accounts: [ACCOUNT],
            chainId: '0x1',
            balance: '0x6f05b59d3b20000', /* 0.5 ETH */
        })
        await getStoreFacade().dispatch('metamask/init')

        const wrapper = mountModal()
        await new Promise((r) => setTimeout(r, 30))

        const connect = wrapper.findAll('button').find((b) => b.text().includes('MetaMask (Ethereum)'))
        expect(connect.attributes('disabled')).toBeUndefined()

        await wrapper.vm.connectMetaMask()
        await new Promise((r) => setTimeout(r, 30))

        const connected = wrapper.find('.mm-connected')
        expect(connected.exists()).toBe(true)
        expect(connected.text()).toContain('Ethereum Mainnet')
        expect(connected.text()).toContain('0xAb58…1bA2')
        expect(connected.text()).toContain('0.5 ETH')

        const disconnect = wrapper.findAll('button').find((b) => b.text() === 'Disconnect')
        expect(disconnect).toBeTruthy()
    })

    it('surfaces a rejected connect inline (the popup error slot)', async () => {
        window.ethereum = new FakeProvider({ accounts: [], rejectConnect: true })
        await getStoreFacade().dispatch('metamask/init')

        const wrapper = mountModal()
        await new Promise((r) => setTimeout(r, 30))

        await wrapper.vm.connectMetaMask()
        await new Promise((r) => setTimeout(r, 30))

        expect(wrapper.find('.mm-error').text())
            .toContain('MetaMask connection failed — User rejected the request.')
        expect(getStoreFacade().state.metamask.connected).toBe(false)
    })

    it('Disconnect forgets the shared session', async () => {
        window.ethereum = new FakeProvider({ accounts: [ACCOUNT] })
        await getStoreFacade().dispatch('metamask/init')
        await getStoreFacade().dispatch('metamask/connect')

        const wrapper = mountModal()
        await new Promise((r) => setTimeout(r, 30))

        await wrapper.vm.disconnectMetaMask()
        await new Promise((r) => setTimeout(r, 30))

        expect(getStoreFacade().state.metamask.connected).toBe(false)
        expect(wrapper.find('.mm-connected').exists()).toBe(false)
    })
})
