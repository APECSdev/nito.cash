// apps/web/tests/unit/receive-assets.spec.js
//
// The Receive view (owner rulings 2026-12-11 + 2026-12-13): the page
// DEFAULTS to the SHIELDED PUSD card — the pool delivery point in OUR new
// hush1…/hushtest1… bech32m format (NOT the transparent BCH address); the
// transparent PUSD/MUSD + Aleo USDCx surfaces live behind the opt-in
// "Additional assets" reveal below the address. The transparent
// CashToken cards display the TOKEN-AWARE z… form (the forum review
// 2796/6 fix — one address, one bit; the classic q… form rides in the
// accept-BCH reveal). Same real-facade mount pattern as
// metamask-settings.spec.js.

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
import { decodeReceiveCode } from '@/lib/pool/receive-code'
import { tokenAwareCashAddress } from '@/lib/bch/crypto'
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

const { deriveAleoMock, scanAleoMock, creditsAleoMock, publicBalanceAleoMock, convertBuildAleoMock, submitAleoMock } = vi.hoisted(() => ({
    deriveAleoMock: vi.fn(),
    scanAleoMock: vi.fn(),
    creditsAleoMock: vi.fn(),
    publicBalanceAleoMock: vi.fn(),
    convertBuildAleoMock: vi.fn(),
    submitAleoMock: vi.fn(),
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

vi.mock('@/lib/aleo/convert.js', () => ({
    fetchPublicUsdcxBalance: publicBalanceAleoMock,
    buildUsdcxConversion: convertBuildAleoMock,
}))

vi.mock('@/lib/aleo/send.js', () => ({
    buildUsdcxTransfer: vi.fn(),
    submitUsdcxTransaction: submitAleoMock,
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

/* THE ADDITIONAL-ASSETS REVEAL (owner ruling 2026-12-13): the tabs + the
   transparent card render ONLY after the affordance below the shielded
   address is clicked. */
const openAdditional = async (wrapper) => {
    if (wrapper.vm.showAdditionalAssets) return

    const btn = wrapper.findAll('button').find((b) => b.text().includes('Additional assets'))
    expect(btn).toBeTruthy()
    await btn.trigger('click')
}

/* D1 (owner-ruled 2026-12-12): the collapsed line is STABLECOIN-ONLY —
   the BCH facts live in the opt-in "Also want to accept BCH?" reveal. */
const collapsedNote = (wrapper) => wrapper.findAll('div')
    .map((d) => d.text())
    .find((t) => t.includes('no separate PUSD address') || t.includes('MUSD v2 is coming soon'))
const acceptBchButton = (wrapper) => wrapper.findAll('button')
    .find((b) => b.text().includes('Also want to accept BCH'))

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
        /* The public-balance default (the account boot fire-and-forgets the
           fetch — an undefined return would poison the shield line). */
        publicBalanceAleoMock.mockReset()
        publicBalanceAleoMock.mockResolvedValue(0n)
        convertBuildAleoMock.mockReset()
        submitAleoMock.mockReset()
    })

    it('offers exactly PUSD, MUSD then USDCx behind the additional-assets reveal', async () => {
        const wrapper = mountReceive()

        /* Collapsed by default — the shielded card IS the receive page. */
        expect(tabButtons(wrapper).length).toBe(0)

        await openAdditional(wrapper)

        /* The owner order 2026-12-11: PUSD, MUSD, then USDCx. */
        expect(tabButtons(wrapper).map((b) => b.text())).toEqual(['PUSD', 'MUSD', 'USDCx'])

        /* The back toggle returns to the shielded default. */
        const back = wrapper.findAll('button').find((b) => b.text().includes('Back to shielded PUSD'))
        expect(back).toBeTruthy()
        await back.trigger('click')

        expect(wrapper.vm.showAdditionalAssets).toBe(false)
        expect(tabButtons(wrapper).length).toBe(0)
    })

    it('DEFAULTS to SHIELDED PUSD — the hush code + QR, NO transparent address, NO tabs (owner ruling 2026-12-13)', async () => {
        const wrapper = mountReceive()

        /* created() derives the delivery point with REAL crypto (SHA-256 +
           BabyJub) — poll until it lands (a single flush drain is not
           enough; the 2s bound matches the suite's waitFor pattern). */
        const deadline = Date.now() + 2000
        while (!wrapper.vm.deliveryPointCode && Date.now() < deadline) {
            await flushPromises()
        }

        const code = wrapper.vm.deliveryPointCode
        expect(code).toBeTruthy()
        expect(code.startsWith('hush1')).toBe(true)

        /* OUR new format round-trips through the REAL codec. */
        const decoded = decodeReceiveCode(code)
        expect(decoded.network).toBe(wrapper.vm.getNetwork)

        /* The QR + the ruled verbiage render on the shielded card. */
        expect(wrapper.find('.qr-stub').exists()).toBe(true)
        expect(wrapper.text()).toContain('SHIELDED PUSD')
        expect(wrapper.text()).toContain('wallet.shielded-receiving-address') /* $t identity mock */
        expect(wrapper.text()).toContain('Sender, recipient and amount are all masked')

        /* NO transparent surface, NO tabs — the transparent BCH address is
           NOT the default anymore. */
        expect(wrapper.findAll('div').map((d) => d.text()).some((t) => t.startsWith('bitcoincash:'))).toBe(false)
        expect(tabButtons(wrapper).length).toBe(0)

        /* The affordance below the address. */
        const affordance = wrapper.findAll('button').find((b) => b.text().includes('Additional assets'))
        expect(affordance).toBeTruthy()

        /* Copy flips the label (the Wallet panel idiom). */
        wrapper.vm.copyDeliveryPoint()
        expect(wrapper.vm.deliveryPointCopied).toBe(true)
    })

    it('after the reveal: the transparent PUSD card — the TOKEN-AWARE (z…) address + QR + the stablecoin-only line', async () => {
        const wrapper = mountReceive()
        await openAdditional(wrapper)

        /* The (unchanged) transparent PUSD default within the reveal. */
        expect(wrapper.vm.receiveAsset).toBe('PUSD')
        expect(wrapper.find('.qr-stub').exists()).toBe(true)

        /* THE FORUM REVIEW 2796/6 FIX: the displayed address is the
           TOKEN-AWARE z… form — the one-bit re-encode of the SAME hash
           (same funds), NOT the plain q… form token-first sender wallets
           refuse or demand a converter for. */
        const plain = wrapper.vm.getAddress('BCH')
        expect(plain).toMatch(/^bitcoincash:q/)

        const address = wrapper.findAll('div')
            .map((d) => d.text())
            .find((t) => t.startsWith('bitcoincash:z'))
        expect(address).toBe(tokenAwareCashAddress(plain))
        expect(address).not.toBe(plain)

        /* The computed the QR binds carries the same token-aware form. */
        expect(wrapper.vm.receiveAddress).toBe(tokenAwareCashAddress(plain))

        /* The token-aware explainer line. */
        expect(wrapper.text()).toContain('Token-aware CashAddress')
        expect(wrapper.text()).toContain('no address converter needed')

        /* Copy copies the token-aware form (the sender-wallet-friendly
           one — the QR's exact string). */
        const spy = vi.spyOn(wrapper.vm, 'setClipboard').mockImplementation(() => true)
        wrapper.vm.copyAddress()
        expect(spy).toHaveBeenCalledWith(tokenAwareCashAddress(plain))
        spy.mockRestore()

        /* The D1 collapsed line: stablecoin-only, NO BCH mention. */
        expect(collapsedNote(wrapper)).toContain('Send ParyonUSD (PUSD) to this address')
        expect(collapsedNote(wrapper)).toContain('there is no separate PUSD address')
        expect(wrapper.text()).not.toContain('This ONE address')
        expect(wrapper.text()).not.toContain('auto-swapped')
    })

    it('D1: the "Also want to accept BCH?" reveal carries the BCH facts, opt-in', async () => {
        const wrapper = mountReceive()
        await openAdditional(wrapper)

        /* The affordance renders collapsed. */
        const affordance = acceptBchButton(wrapper)
        expect(affordance).toBeTruthy()
        expect(affordance.text()).toContain('▾')

        /* Expand — the reveal carries the signed-off copy. */
        await affordance.trigger('click')

        /* The CLASSIC (token-blind) q… form rides in the reveal — for
           senders whose tooling only understands the plain form. */
        expect(wrapper.text()).toContain('Classic (token-blind) form')
        expect(wrapper.text()).toContain(wrapper.vm.getAddress('BCH'))

        expect(wrapper.text()).toContain('This ONE address receives BOTH Bitcoin Cash (BCH) and')
        expect(wrapper.text()).toContain('ParyonUSD (PUSD) — send either to it')
        expect(wrapper.text()).toContain('auto-swapped into PUSD')
        expect(wrapper.text()).toContain('disable in Settings; for advanced users only')

        /* The cauldron.quest anchor (a REAL external link). */
        const anchor = wrapper.find('a[href="https://cauldron.quest"]')
        expect(anchor.exists()).toBe(true)
        expect(anchor.attributes('target')).toBe('_blank')
        expect(anchor.attributes('rel')).toBe('noopener noreferrer')

        /* Collapse again — the reveal hides. */
        await acceptBchButton(wrapper).trigger('click')

        expect(wrapper.text()).not.toContain('This ONE address')
    })

    it('MUSD rides the SAME BCH address — the honest v2-coming-soon line (the D2 deferral)', async () => {
        const wrapper = mountReceive()
        await openAdditional(wrapper)

        /* Both CashToken tabs display the SAME token-aware z… address. */
        const pusdAddress = wrapper.findAll('div')
            .map((d) => d.text())
            .find((t) => t.startsWith('bitcoincash:z'))
        expect(pusdAddress).toBe(tokenAwareCashAddress(wrapper.vm.getAddress('BCH')))

        await tabButtons(wrapper)[1].trigger('click')

        expect(wrapper.vm.receiveAsset).toBe('MUSD')
        expect(wrapper.find('.qr-stub').exists()).toBe(true)

        const musdAddress = wrapper.findAll('div')
            .map((d) => d.text())
            .find((t) => t.startsWith('bitcoincash:z'))
        expect(musdAddress).toBe(pusdAddress)

        /* The D2 ruling: v2 is not live — the owner's exact copy, nothing
           else (no "send MUSD now" instruction; v1 ended + was hacked). */
        expect(collapsedNote(wrapper)).toContain('MUSD v2 is coming soon')
        expect(wrapper.text()).not.toContain('send either to it')
        expect(wrapper.text()).not.toContain('v1 run has ended')

        /* The MUSD reveal carries the honest v2-rides-it line. */
        await acceptBchButton(wrapper).trigger('click')

        expect(wrapper.text()).toContain('MUSD v2 will ride it when it launches')
    })

    it('USDCx derives the REAL Aleo account — QR + address + copy + balance check', async () => {
        const wrapper = mountReceive()
        await openAdditional(wrapper)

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
        await openAdditional(wrapper)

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
        await openAdditional(wrapper)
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
        await openAdditional(wrapper)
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
        await openAdditional(wrapper)
        await tabButtons(wrapper)[2].trigger('click')
        await flushPromises()

        expect(wrapper.text()).not.toContain('Not enough ALEO')
        expect(wrapper.text()).not.toContain('Low ALEO balance')

        /* Not-yet-fetched (unknown) also renders no notice. */
        creditsAleoMock.mockResolvedValue(null)
        const wrapper2 = mountReceive()
        await openAdditional(wrapper2)
        await tabButtons(wrapper2)[2].trigger('click')
        await flushPromises()

        expect(wrapper2.text()).not.toContain('Not enough ALEO')
        expect(wrapper2.text()).not.toContain('Low ALEO balance')
    })

    it('USDCx scan failures keep the view usable (displayError carries the message)', async () => {
        const wrapper = mountReceive()
        await openAdditional(wrapper)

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
        await openAdditional(wrapper)
        await tabButtons(wrapper)[2].trigger('click')
        await flushPromises()
        expect(wrapper.text()).not.toContain('ALEO TESTNET')

        /* Chipnet BCH ⇒ Aleo testnet — the honest test-mode badge. */
        wrapper = mountReceive()
        await openAdditional(wrapper)
        wrapper.vm.$store.state.profile.net = 'chipnet'
        await tabButtons(wrapper)[2].trigger('click')
        await flushPromises()

        expect(wrapper.text()).toContain('ALEO TESTNET')
    })

    it('USDCx without a wallet seed shows the honest NO WALLET FOUND state', async () => {
        const wrapper = mountReceive()
        await openAdditional(wrapper)

        /* Null the seed AFTER the reveal opens (the transparent card must
           not render seedless — getAddress would crash; production masks
           this via the setup gate) but BEFORE the USDCx click so initAleo
           honestly finds no wallet. */
        wrapper.vm.$store.state.profile.ms = null

        await tabButtons(wrapper)[2].trigger('click')
        await flushPromises()

        expect(wrapper.vm.isAleoReady).toBe(false)
        expect(wrapper.text()).toContain('NO WALLET FOUND')
        expect(wrapper.text()).toContain('create or restore a wallet first')
        expect(wrapper.find('.qr-stub').exists()).toBe(false)
    })

    it('shows the SHIELD surface with the bridge-delivered public balance (the §13.17 product gap)', async () => {
        publicBalanceAleoMock.mockResolvedValue(10_000_000n)

        const wrapper = mountReceive()
        await openAdditional(wrapper)
        await tabButtons(wrapper)[2].trigger('click')
        await flushPromises()

        /* The public-balance line + the SHIELD button (there IS something to
           shield — the bridge delivered PUBLIC USDCx). */
        expect(wrapper.text()).toContain('Public USDCx (from the bridge): 10.00')
        expect(wrapper.text()).toContain('Shield into the private rail')
        expect(wrapper.text()).toContain('visible to anyone')
    })

    it('hides the SHIELD button when the public balance is zero (nothing to shield)', async () => {
        publicBalanceAleoMock.mockResolvedValue(0n)

        const wrapper = mountReceive()
        await openAdditional(wrapper)
        await tabButtons(wrapper)[2].trigger('click')
        await flushPromises()

        /* The honest zero line — but NO button. */
        expect(wrapper.text()).toContain('Public USDCx (from the bridge): 0.00')
        expect(wrapper.text()).not.toContain('Shield into the private rail')
    })

    it('shows the checking line before the first public-balance fetch lands', async () => {
        /* A pending fetch — the account boot fire-and-forgets it. */
        publicBalanceAleoMock.mockReturnValue(new Promise(() => {}))

        const wrapper = mountReceive()
        await openAdditional(wrapper)
        await tabButtons(wrapper)[2].trigger('click')
        await flushPromises()

        expect(wrapper.text()).toContain('Public USDCx (from the bridge): checking…')
        expect(wrapper.text()).not.toContain('Shield into the private rail')
    })

    it('shields the FULL public balance through the REAL store action (the staged rail to the txid)', async () => {
        publicBalanceAleoMock.mockResolvedValue(12_345_600n)
        creditsAleoMock.mockResolvedValue({ publicMicro: '8997696', privateMicro: '0', totalMicro: '8997696' })
        convertBuildAleoMock.mockResolvedValue({ transaction: { id: () => 'at1shielded' }, txid: 'at1shielded' })
        submitAleoMock.mockResolvedValue({ id: 'at1shielded' })

        const wrapper = mountReceive()
        await openAdditional(wrapper)
        await tabButtons(wrapper)[2].trigger('click')
        await flushPromises()

        /* Click SHIELD — the store action drives the mocked pipeline. */
        const button = wrapper.findAll('button').find((b) => b.text() === 'Shield into the private rail')
        expect(button).toBeTruthy()
        await button.trigger('click')
        await flushPromises()

        /* The FULL balance was the default shield amount. */
        expect(convertBuildAleoMock).toHaveBeenCalledWith({
            networkKey: 'mainnet',
            privateKey: ALEO_ACCOUNT.privateKey,
            amountMicro: 12_345_600n,
            priorityFee: 3000,
        })
        expect(submitAleoMock).toHaveBeenCalled()

        /* The done rail + the txid. */
        expect(wrapper.text()).toContain('Shield broadcast complete')
        expect(wrapper.text()).toContain('at1shielded')

        /* The shield line reflects the spend (12.35 → 0.00). */
        expect(wrapper.text()).toContain('Public USDCx (from the bridge): 0.00')
        expect(wrapper.text()).not.toContain('Shield into the private rail')
    })

    it('shows the failed rail when the shield pipeline errors (displayError carries the reason)', async () => {
        publicBalanceAleoMock.mockResolvedValue(10_000_000n)
        creditsAleoMock.mockResolvedValue({ publicMicro: '100', privateMicro: '0', totalMicro: '100' })

        const wrapper = mountReceive()
        await openAdditional(wrapper)
        await tabButtons(wrapper)[2].trigger('click')
        await flushPromises()

        const button = wrapper.findAll('button').find((b) => b.text() === 'Shield into the private rail')
        await button.trigger('click')
        await flushPromises()

        /* The gas gate failed the shield BEFORE the prove — the failed rail. */
        expect(wrapper.text()).toContain('Shield failed — try again.')
        expect(wrapper.vm.shieldStage).toBe('failed')
        expect(wrapper.vm.$store.state.system.em).toContain('USDCx shield error')
        expect(convertBuildAleoMock).not.toHaveBeenCalled()
    })

    it('checkUsdcx refreshes the PUBLIC balance alongside the record scan', async () => {
        publicBalanceAleoMock.mockResolvedValue(5_000_000n)
        scanAleoMock.mockResolvedValue({ balanceMicro: '0', recordCount: 0 })

        const wrapper = mountReceive()
        await openAdditional(wrapper)
        await tabButtons(wrapper)[2].trigger('click')
        await flushPromises()

        publicBalanceAleoMock.mockClear()
        await wrapper.vm.checkUsdcx()
        await flushPromises()

        /* The check re-pulls the public balance (a shield may have moved it). */
        expect(publicBalanceAleoMock).toHaveBeenCalledWith({
            networkKey: 'mainnet',
            address: ALEO_ADDRESS,
        })
    })

    it('copyAddress still copies the full BCH shareable link', async () => {
        const wrapper = mountReceive()
        await openAdditional(wrapper)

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
