// apps/web/tests/unit/send-assets.spec.js
//
// The Send view's asset picker (the USDCx rail, 2026-12-11): BCH stays the
// unchanged default flow; USDCx is the masked Aleo transfer panel — the
// balance line, the CONTEXTUAL gas banner (the owner order: credits are
// surfaced on send, never a standing surface), the honest not-ready state,
// the client-side validation edges, and the staged send through the REAL
// store action (the libs mocked at their module boundaries — the same
// real-facade mount pattern as receive-assets.spec.js).

import { shallowMount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import msgpack from 'msgpack-lite'
import { beforeEach, describe, expect, it, vi } from 'vitest'

/* ── the lib boundary mocks ── */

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

/* The camera never starts in jsdom (the constructor is faked away — the
   REAL camera path is covered by the mobile QA pass, not the unit suite). */
vi.mock('qr-scanner', () => ({
    default: class FakeQrScanner {
        start() {}
        stop() {}
        destroy() {}
    },
}))

/* The Aleo lib mocks — the wasm-backed edges stubbed, the PURE edges real
   (parseUsdcx / isAleoAddress / parseTokenRecord — the view + the real
   store action exercise them below). */
const { deriveAleoMock, scanAleoMock, creditsAleoMock, buildMock, submitMock } = vi.hoisted(() => ({
    deriveAleoMock: vi.fn(),
    scanAleoMock: vi.fn(),
    creditsAleoMock: vi.fn(),
    buildMock: vi.fn(),
    submitMock: vi.fn(),
}))

vi.mock('@/lib/aleo/account.js', async (importOriginal) => {
    const actual = await importOriginal()

    return { ...actual, deriveAleoAccount: deriveAleoMock }
})

vi.mock('@/lib/aleo/scan.js', () => ({
    scanUsdcxRecords: scanAleoMock,
    scanAleoCredits: creditsAleoMock,
    parseTokenRecords: vi.fn(),
}))

vi.mock('@/lib/aleo/send.js', async (importOriginal) => {
    const actual = await importOriginal()

    return {
        ...actual,
        buildUsdcxTransfer: buildMock,
        submitUsdcxTransaction: submitMock,
    }
})

/* The Cauldron engine lib mocks (LEG 3's send-assist path): the STORE
   actions run REAL — the wire edges are stubbed at the module boundary
   (the cauldron-store suite owns the action contracts). */
const { quoteSwapMock, performSwapMock } = vi.hoisted(() => ({
    quoteSwapMock: vi.fn(),
    performSwapMock: vi.fn(),
}))

vi.mock('@/lib/cauldron/swap.js', () => ({
    quoteSwap: (...a) => quoteSwapMock(...a),
    performSwap: (...a) => performSwapMock(...a),
}))

import { useStore, getStoreFacade, StoreCompatPlugin, ensureStoreFacade } from '@/store'
import Send from '@/views/Send.vue'

/* The engine's stable target (the PUSD-only whitelist constant). */
import { CAULDRON_STABLE_CATEGORY } from '@/store/modules/cauldron.js'

/* ── the fixtures ── */

const ENTROPY = 'ab'.repeat(32)
const ALEO_ADDRESS = 'aleo1' + 'a'.repeat(58)
const ALEO_RECIPIENT = 'aleo1' + 'b'.repeat(58)
const ALEO_ACCOUNT = {
    privateKey: 'APrivateKey1test',
    viewKey: 'AViewKey1test',
    address: ALEO_ADDRESS,
}

/* A Token record plaintext (the scanner format). */
const tokenRecord = (amountMicro) =>
    `{ owner: ${ALEO_ADDRESS}.private, amount: ${amountMicro}u128.private, _nonce: 1234group.public }`

/* Drain the microtask queue (created/mounted + the Aleo warm-up are async). */
const flushPromises = () => new Promise((resolve) => setTimeout(resolve, 0))

/* The Button stub MUST render its label PROP (the real Button renders
   `label`, not slot content) and pass `disabled` through. */
const stubs = {
    Address: true, Amount: true, Animation: true, svgicon: true, Toggle: true, Dropdown: true,
    Spinner: true,
    Button: { props: ['label', 'disabled'], template: '<button :disabled="disabled" @click="$emit(\'click\')">{{ label }}</button>' },
    Footer: { template: '<footer><slot /></footer>' },
    Header: { template: '<header><slot /></header>' },
    Modal: { template: '<div><slot /></div>' },
    Popup: { template: '<div><slot /></div>' },
    /* The REAL Tabs renders the segmented rail (we assert its order). */
    Tabs: false,
}

const mountSend = () => shallowMount(Send, {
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

/* The shared store boot (the receive-assets pattern). */
const bootStore = () => {
    /* A mediaDevices shim so the mounted Send view's camera start takes
       the SUCCESS path (a jsdom without mediaDevices would set cameraError
       — the graceful fallback, no longer a rethrow since audit A6
       2026-12-14 — but the SUCCESS path keeps this spec on the asset rail,
       not the camera branch). */
    if (!navigator.mediaDevices) {
        navigator.mediaDevices = { getUserMedia: async () => ({ getTracks: () => [] }) }
    }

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

    /* The deterministic ticker (the metamask-settings pattern): the view's
       created() refreshes walletBalance through getBalance -> the CoinGecko
       ticker FETCH. On a networked runner the fetch fails fast and the
       refresh settles during the mount flush — but on NETWORK-LESS CI the
       fetch hangs until the stack gives up, the refresh lands AFTER the
       assist tests seed walletBalance, and the seeded balance is OVERWRITTEN
       (the live CI failure on 4c23929: the shortfall read 2000 sats — the
       two-address cluster sum — instead of the seeded 1000). A fast-resolving
       fetch stub pins the ordering everywhere. */
    vi.stubGlobal('fetch', vi.fn(async () => ({ json: async () => ({ 'bitcoin-cash': { usd: 500 } }) })))

    return store
}

/* Warm the Aleo side (the panel's own open path): the account + a scanned
   balance + the gas state — all via the REAL store actions. */
const warmAleo = async (store, { balanceMicro = '10000000', totalMicro = '9997696' } = {}) => {
    deriveAleoMock.mockResolvedValue(ALEO_ACCOUNT)

    scanAleoMock.mockResolvedValue({
        balanceMicro,
        recordCount: 1,
        records: [{ record_plaintext: tokenRecord(Number(balanceMicro)) }],
    })
    creditsAleoMock.mockResolvedValue({ publicMicro: totalMicro, privateMicro: '0', totalMicro })

    const facade = getStoreFacade()

    await facade.dispatch('aleo/initAleo')
    await facade.dispatch('aleo/scanUsdcx')
    await facade.dispatch('aleo/fetchCredits')
}

describe('views/Send — the asset picker (BCH default | USDCx)', () => {
    beforeEach(() => {
        bootStore()

        deriveAleoMock.mockReset()
        scanAleoMock.mockReset()
        creditsAleoMock.mockReset()
        buildMock.mockReset()
        submitMock.mockReset()
    })

    it('renders the segmented rail with BCH as the default (the unchanged flow)', async () => {
        const wrapper = mountSend()
        await flushPromises()

        const tabs = tabButtons(wrapper)

        expect(tabs.map((t) => t.text())).toEqual(['BCH', 'USDCx'])

        /* The BCH flow is what shows: the balance strip + the camera (the
           camera branch — cameraError flips it only after a failed scanner
           start; the fake scanner never starts it). */
        expect(wrapper.text()).toContain('Current balance:')

        /* The USDCx panel is NOT rendered on the BCH tab. */
        expect(wrapper.text()).not.toContain('USDCx balance')
    })

    it('switches to the USDCx panel and warms the account + scans (the Receive pattern)', async () => {
        await warmAleo(bootStore()) /* the seeded mocks land in the fresh store */

        const wrapper = mountSend()
        await flushPromises()

        /* Switch to the USDCx tab (the segmented rail). */
        await tabButtons(wrapper)[1].trigger('click')
        await flushPromises()

        /* The balance line renders through the store getter. */
        expect(wrapper.text()).toContain('USDCx balance: 10.00')

        /* No gas banner in the 'ok' state (credits are surfaced ONLY when
           they matter — the owner order). */
        expect(wrapper.text()).not.toContain('Not enough ALEO')
        expect(wrapper.text()).not.toContain('Low ALEO balance')

        /* The form fields render. */
        expect(wrapper.find('input[placeholder="aleo1… USDCx recipient address"]').exists()).toBe(true)
        expect(wrapper.find('input[inputmode="decimal"]').exists()).toBe(true)

        /* No testnet badge on mainnet (the chipnet-pattern mapping). */
        expect(wrapper.text()).not.toContain('ALEO TESTNET')
    })

    it('shows the testnet badge on chipnet + the honest gas banners', async () => {
        const store = bootStore()
        store.profile.net = 'chipnet'

        await warmAleo(store, { balanceMicro: '10000000', totalMicro: '10000' })

        const wrapper = mountSend()
        await flushPromises()

        await tabButtons(wrapper)[1].trigger('click')
        await flushPromises()

        /* The badge (chipnet BCH ⇒ Aleo testnet). */
        expect(wrapper.text()).toContain('ALEO TESTNET')

        /* The INSUFFICIENT gas banner (10,000 < the 25,000 floor) — the
           contextual surfacing, exactly the Receive pair. */
        expect(wrapper.text()).toContain('Not enough ALEO (credits) to send USDCx')
    })

    it('shows the LOW gas banner between the floor and the ok threshold', async () => {
        const store = bootStore()
        await warmAleo(store, { balanceMicro: '1000000', totalMicro: '100000' })

        const wrapper = mountSend()
        await flushPromises()

        await tabButtons(wrapper)[1].trigger('click')
        await flushPromises()

        expect(wrapper.text()).toContain('Low ALEO balance for gas')
        expect(wrapper.text()).not.toContain('Not enough ALEO')
    })

    it('shows the honest not-ready state without a wallet seed', async () => {
        const store = bootStore()
        store.profile.ms = null /* no wallet — no Aleo account */

        const wrapper = mountSend()
        await flushPromises()

        await tabButtons(wrapper)[1].trigger('click')
        await flushPromises()

        expect(wrapper.text()).toContain('NO WALLET FOUND')
        expect(wrapper.text()).toContain('create or restore a wallet first')
    })
})

describe('views/Send — the USDCx send flow (validation → the staged pipeline)', () => {
    beforeEach(() => {
        bootStore()

        deriveAleoMock.mockReset()
        scanAleoMock.mockReset()
        creditsAleoMock.mockReset()
        buildMock.mockReset()
        submitMock.mockReset()
    })

    /* The shared panel-open helper (the warmed store + the mounted view on
       the USDCx tab). */
    const openPanel = async () => {
        const store = bootStore()
        await warmAleo(store)

        const wrapper = mountSend()
        await flushPromises()

        await tabButtons(wrapper)[1].trigger('click')
        await flushPromises()

        return wrapper
    }

    it('rejects a malformed amount with the parse error (never dispatches)', async () => {
        const wrapper = await openPanel()

        wrapper.vm.usdcxRecipient = ALEO_RECIPIENT
        wrapper.vm.usdcxAmount = '12.505' /* 3 decimals — rejected */

        await wrapper.vm.onSendUsdcx()

        expect(facadeOf(wrapper).state.system.em).toContain('up to 2 decimals')
        expect(wrapper.vm.sendState).not.toBe('sending')
    })

    it('rejects an invalid recipient before the pipeline', async () => {
        const wrapper = await openPanel()

        wrapper.vm.usdcxAmount = '3.00'
        wrapper.vm.usdcxRecipient = 'not-an-aleo-address'

        await wrapper.vm.onSendUsdcx()

        expect(facadeOf(wrapper).state.system.em).toContain('aleo1… USDCx recipient')
        expect(buildMock).not.toHaveBeenCalled()
    })

    it('rejects an amount over the scanned balance (the honest fast path)', async () => {
        const wrapper = await openPanel()

        wrapper.vm.usdcxRecipient = ALEO_RECIPIENT
        wrapper.vm.usdcxAmount = '99.00' /* the scanned balance is 10.00 */

        await wrapper.vm.onSendUsdcx()

        expect(facadeOf(wrapper).state.system.em).toContain('Insufficient USDCx')
        expect(buildMock).not.toHaveBeenCalled()
    })

    it('runs the staged pipeline to done + shows the txid (the REAL store action)', async () => {
        const wrapper = await openPanel()

        /* The send's own fresh scan (the pull-index discipline). */
        scanAleoMock.mockResolvedValue({
            balanceMicro: '10000000',
            recordCount: 1,
            records: [{ record_plaintext: tokenRecord(10_000_000) }],
        })
        creditsAleoMock.mockResolvedValue({ publicMicro: '9997696', privateMicro: '0', totalMicro: '9997696' })
        buildMock.mockResolvedValue({ transaction: { id: () => 'at1view' }, txid: 'at1view' })
        submitMock.mockResolvedValue({ id: 'at1view' })

        wrapper.vm.usdcxRecipient = ALEO_RECIPIENT
        wrapper.vm.usdcxAmount = '3.25'

        await wrapper.vm.onSendUsdcx()

        /* '3.25' parsed → 3_250_000n micro through the REAL action + the
           REAL parseUsdcx (the lib mocks kept it real). */
        expect(buildMock).toHaveBeenCalledWith(expect.objectContaining({
            recipient: ALEO_RECIPIENT,
            amountMicro: 3_250_000n,
        }))

        /* The done state + the txid surface. */
        expect(wrapper.vm.sendState).toBe('done')
        expect(wrapper.vm.lastTxid).toBe('at1view')
        expect(wrapper.text()).toContain('at1view')
        expect(facadeOf(wrapper).state.system.nm).toContain('at1view')
    })

    it('resets to the form (idle) when the pipeline fails', async () => {
        const wrapper = await openPanel()

        scanAleoMock.mockResolvedValue({
            balanceMicro: '10000000',
            recordCount: 1,
            records: [{ record_plaintext: tokenRecord(10_000_000) }],
        })
        creditsAleoMock.mockResolvedValue({ publicMicro: '9997696', privateMicro: '0', totalMicro: '9997696' })
        buildMock.mockRejectedValue(new Error('mirror outage, local synthesis too'))

        wrapper.vm.usdcxRecipient = ALEO_RECIPIENT
        wrapper.vm.usdcxAmount = '3.00'

        await wrapper.vm.onSendUsdcx()

        expect(wrapper.vm.sendState).toBe('idle')
        expect(wrapper.vm.sendStage).toBeNull()
        expect(facadeOf(wrapper).state.system.em).toContain('mirror outage')
    })

    /* ═══ LEG 3 — THE CAULDRON SEND ASSIST (the BCH shortfall card) ═══ */

    /* The BCH-flow shortfall scenario: the wallet holds 10 bits, the send
       needs 50 bits + the fee — a 4,226-sat shortfall. */
    const seedShortfall = async (wrapper) => {
        wrapper.vm.walletBalance = { value: 10, unit: 'bits' }
        wrapper.vm.receiver = 'bitcoincash:qz9x8y7w6v5u4t3s2r1q0p9o8n7m6l5k'
        wrapper.vm.amount = 50
        wrapper.vm.unit = 'bits'
        await flushPromises()
    }

    it('the assist is HIDDEN when the engine is disabled (the kill-switch)', async () => {
        const wrapper = mountSend()
        await flushPromises()

        /* Force the engine gate OFF (post-T-D the shipped constant is
           LIVE — this pins the disabled behavior). */
        getStoreFacade().commit('cauldron/setEngineEnabled', false)
        await seedShortfall(wrapper)

        /* The shortfall is REAL — but the card does not exist while the
           engine gate is off. */
        expect(wrapper.vm.bchShortfallSats).toBe(4226n)
        expect(wrapper.vm.showSwapAssist).toBe(false)
        expect(wrapper.text()).not.toContain('swap PUSD for it via Cauldron')
    })

    it('no card when the wallet covers the send (even with the engine on)', async () => {
        const wrapper = mountSend()
        await flushPromises()

        const facade = getStoreFacade()
        facade.commit('cauldron/setEngineEnabled', true)

        wrapper.vm.walletBalance = { value: 100, unit: 'bits' }
        wrapper.vm.receiver = 'bitcoincash:qz9x8y7w6v5u4t3s2r1q0p9o8n7m6l5k'
        wrapper.vm.amount = 50
        wrapper.vm.unit = 'bits'
        await flushPromises()

        expect(wrapper.vm.bchShortfallSats).toBe(0n)
        expect(wrapper.vm.showSwapAssist).toBe(false)
    })

    it('LEG 3: the shortfall card renders when the engine is enabled + short', async () => {
        const wrapper = mountSend()
        await flushPromises()

        const facade = getStoreFacade()
        facade.commit('cauldron/setEngineEnabled', true)

        await seedShortfall(wrapper)

        expect(wrapper.vm.showSwapAssist).toBe(true)
        expect(wrapper.text()).toContain('Short by 0.00004226 BCH — swap PUSD for it via Cauldron?')
        expect(wrapper.text()).toContain('Get the swap quote')
    })

    it('LEG 3: the quote flow → the quoted line (the REAL store action)', async () => {
        const wrapper = mountSend()
        await flushPromises()

        const facade = getStoreFacade()
        facade.commit('cauldron/setEngineEnabled', true)
        quoteSwapMock.mockResolvedValue({ input_amount: '7300', output_amount: '4226' })

        await seedShortfall(wrapper)

        /* The button renders; the FLOW is driven directly through the view
           method (the house pattern — the Button STUB's undeclared-emits
           fallthrough double-fires @click.native clicks, so count-sensitive
           pipeline tests call the method). */
        const quoteButton = wrapper.findAll('button').find((b) => b.text() === 'Get the swap quote')
        expect(quoteButton).toBeTruthy()
        await wrapper.vm.onQuoteAssist()
        await flushPromises()

        /* The quote went through the REAL store action: sell the WHITELISTED
           stable, buy BCH, the exact shortfall, the buy side. */
        expect(quoteSwapMock).toHaveBeenCalledWith({
            sell: CAULDRON_STABLE_CATEGORY,
            buy: 'bch',
            amount: 5226n, /* the shortfall + the fee pad (the router nets the miner fee) */
            side: 'buy',
        })

        /* The quoted line (the 2-decimal stable display). */
        expect(wrapper.vm.assistStage).toBe('quoted')
        expect(wrapper.text()).toContain('73.00 PUSD → 0.00004226 BCH')
        expect(wrapper.text()).toContain('Swap PUSD → BCH')
    })

    it('LEG 3: the swap flow through the REAL store action → done + the balance refresh', async () => {
        const wrapper = mountSend()
        await flushPromises()

        const facade = getStoreFacade()
        facade.commit('cauldron/setEngineEnabled', true)

        /* The wallet holds PUSD at its address (the one-key selection). */
        cluster.getUtxosWithTokens.mockResolvedValue([
            { tx_hash: 'p1', tx_pos: 0, value: 657, token_data: { category: CAULDRON_STABLE_CATEGORY, amount: 100000 } },
        ])

        quoteSwapMock.mockResolvedValue({ input_amount: '7300', output_amount: '4226' })
        performSwapMock.mockResolvedValue({
            txid: 'swapdone',
            signedTxHex: '00',
            build: {},
            minerFeeSats: 1200n,
            routerFeeSats: 60n,
            ourBchSats: 4100n,
            ourTokenAmount: 0n,
            expectedOutput: 4226n,
        })

        await seedShortfall(wrapper)

        await wrapper.vm.onQuoteAssist()
        await flushPromises()

        const swapButton = wrapper.findAll('button').find((b) => b.text() === 'Swap PUSD → BCH')
        expect(swapButton).toBeTruthy()
        await wrapper.vm.onSwapAssist()
        await flushPromises()

        /* The swap went through the REAL store action: the exact shortfall,
           the whitelisted sell side, our own address as the destination. */
        expect(performSwapMock).toHaveBeenCalledTimes(1)

        const call = performSwapMock.mock.calls[0][0]

        expect(call.sell).toBe(CAULDRON_STABLE_CATEGORY)
        expect(call.buy).toBe('bch')
        expect(call.side).toBe('buy')
        expect(call.amount).toBe(5226n) /* the shortfall + the fee pad */

        /* The done rail + the refreshed balance display. */
        expect(wrapper.vm.assistStage).toBe('done')
        expect(wrapper.text()).toContain('Swap sent — the BCH arrives shortly, then send normally.')
        expect(wrapper.vm.walletBalance).toBeTruthy()
    })

    it('LEG 3: a failed swap → the failed rail + the honest unchanged-funds line + the retry', async () => {
        const wrapper = mountSend()
        await flushPromises()

        const facade = getStoreFacade()
        facade.commit('cauldron/setEngineEnabled', true)

        cluster.getUtxosWithTokens.mockResolvedValue([
            { tx_hash: 'p1', tx_pos: 0, value: 657, token_data: { category: CAULDRON_STABLE_CATEGORY, amount: 100000 } },
        ])

        quoteSwapMock.mockResolvedValue({ input_amount: '7300', output_amount: '4226' })
        performSwapMock.mockRejectedValue(new Error('router down'))

        await seedShortfall(wrapper)

        await wrapper.vm.onQuoteAssist()
        await flushPromises()
        await wrapper.vm.onSwapAssist()
        await flushPromises()

        /* The failed rail — the store surfaced displayError; the view state
           + the retry affordance are here. */
        expect(wrapper.vm.assistStage).toBe('failed')
        expect(wrapper.text()).toContain('Swap failed — your PUSD is unchanged.')
        expect(wrapper.text()).toContain('Try again')
    })
})

/* The view mounts with the FACADE as $store; reach it back for state
   assertions. */
const facadeOf = (wrapper) => wrapper.vm.$store
