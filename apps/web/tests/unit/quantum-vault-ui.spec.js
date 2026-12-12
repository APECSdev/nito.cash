// apps/web/tests/unit/quantum-vault-ui.spec.js
//
// The Quantum Vault service panel (views/Concierge/Desk/QuantumVault.vue) —
// the REAL product surface over the session store: the mounted lazy
// derivation + scan (the honest no-seed gate), the balance/lock/path record,
// the three action forms wired to the store (deposit / the hybrid withdraw /
// the Q-Day escape — each reaching the broadcast through the FULL store path
// with the pre-broadcast gate), the busy-state disabling, the honest fee +
// boundary copy, and the fee-constant lines.

import { createPinia, setActivePinia } from 'pinia'
import { flushPromises } from '@vue/test-utils'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { useStore, StoreCompatPlugin, ensureStoreFacade, getStoreFacade } from '@/store'
import piniaPersist from 'pinia-plugin-persistedstate'
import QuantumVault from '@/views/Concierge/Desk/QuantumVault.vue'

/* ── The module-boundary mocks (the store-suite set) ── */

const { deriveMock } = vi.hoisted(() => {
    const U = (n, fill) => Uint8Array.from({ length: n }, () => fill)
    return {
        deriveMock: vi.fn(() => ({
            path: "m/20561'/145'/0'/100'/0'/0'",
            network: 'mainnet',
            secpPrivateKey: U(32, 0x01),
            secpPublicKey: U(33, 0x02),
            slhSecretKey: U(64, 0x03),
            slhPublicKey: U(32, 0x04),
            escSlhSecretKey: U(64, 0x05),
            escSlhPublicKey: U(32, 0x06),
            router: U(317, 0x07),
            vaultLock: Uint8Array.from([0xa9, 0x14, ...U(20, 0x08), 0x87]),
            compoundPk: U(66, 0x09),
            compoundPkHash: U(32, 0x0a),
            escPkHash: U(32, 0x0b),
            lockingType: 'p2sh20',
        })),
    }
})

vi.mock('@/lib/quantum-vault/derivation.js', () => ({
    deriveQuantumVaultKeys: (...a) => deriveMock(...a),
}))

const { verifyGate, fundMock, withdrawMock, escapeMock } = vi.hoisted(() => ({
    verifyGate: vi.fn(() => true),
    fundMock: vi.fn(async () => ({
        transaction: { version: 2, locktime: 0, inputs: [{ unlockingBytecode: new Uint8Array(1) }], outputs: [] },
        sourceOutputs: [{ lockingBytecode: new Uint8Array(25), valueSatoshis: 60000n }],
    })),
    withdrawMock: vi.fn(async () => ({ transaction: {}, sourceOutputs: [{}] })),
    escapeMock: vi.fn(async () => ({ transaction: {}, sourceOutputs: [{}] })),
}))

vi.mock('@/lib/quantum-vault/vault-tx.js', () => ({
    buildVaultFundTx: (...a) => fundMock(...a),
    buildVaultWithdrawTx: (...a) => withdrawMock(...a),
    buildVaultEscapeTx: (...a) => escapeMock(...a),
    verifyVaultSpend: (...a) => verifyGate(...a),
}))

const { cluster } = vi.hoisted(() => ({
    cluster: {
        getUtxos: vi.fn(async () => []),
        request: vi.fn(async () => []),
        broadcast: vi.fn(async () => 'ui-broadcast-txid'),
    },
}))

vi.mock('@/lib/bch/provider.js', () => ({
    getCluster: vi.fn(async () => cluster),
    closeAllClusters: vi.fn(),
    ElectrumMethods: {},
    FulcrumCluster: class {},
}))

vi.mock('@/lib/bch/crypto.js', async (importOriginal) => ({
    ...(await importOriginal()),
    encodeTransactionToHex: vi.fn(() => '00ffdead'),
}))

/* ── The mount harness ── */

const ENTROPY_HEX = '11'.repeat(32)
const RECIPIENT = 'bitcoincash:qqxvt7ern0wd9zh45tqy0v70ajt7rna6qgk0lx7pt5'

import { shallowMount } from '@vue/test-utils'

const stubs = {
    /* The real Button renders its `label` PROP (not slot content). */
    Button: { props: ['label', 'disabled', 'loading'], template: '<button :disabled="disabled || loading" @click="$emit(\'click\')">{{ label }}<slot /></button>' },
    svgicon: true,
}

/* Seed the vault with one on-chain UTXO (the mounted scan picks it up). */
const seedVaultUtxo = (satoshis = 60000) => {
    cluster.request.mockImplementation(async () => [
        { tx_hash: 'vault-in', tx_pos: 0, value: satoshis, height: 800 },
    ])
}

const mountPanel = async ({ withWallet = true } = {}) => {
    const facade = getStoreFacade()
    facade.state.profile.ms = withWallet ? ENTROPY_HEX : null
    facade.state.profile.net = 'mainnet'
    facade.commit('wallets/setAccounts', { BCH: { 0: { s: 'a', u: {} } } })

    const wrapper = shallowMount(QuantumVault, {
        global: {
            mocks: { $store: facade },
            stubs,
        },
    })
    /* The mounted init + scan chain: flush microtasks, then poll the
       deriving state across real task-queue turns (the vault scripthash
       instantiates the WASM sha256 — a macrotask flushPromises cannot
       cover). Bounded at ~2s; a stuck mount surfaces as initState
       'deriving' + a missing actions section. */
    for (let i = 0; i < 200 && wrapper.vm.initState === 'deriving'; i++) {
        await flushPromises()
        await new Promise((resolve) => setTimeout(resolve, 10))
    }
    await flushPromises()
    return wrapper
}

describe('views/Concierge/Desk/QuantumVault — the LIVE vault panel', () => {
    beforeEach(() => {
        vi.clearAllMocks()
        window.localStorage.clear()
        delete globalThis.__nito_store_facade__

        const pinia = createPinia()
        pinia._a = {}
        pinia.use(StoreCompatPlugin)
        pinia.use(piniaPersist)
        setActivePinia(pinia)
        ensureStoreFacade(useStore())

        cluster.getUtxos.mockImplementation(async () => [])
        cluster.request.mockImplementation(async () => [])
        cluster.broadcast.mockImplementation(async () => 'ui-broadcast-txid')
        verifyGate.mockImplementation(() => true)
    })

    it('renders the plaque: the product name, the LIVE chip, the honest descriptor', async () => {
        const wrapper = await mountPanel()

        const text = wrapper.text()
        expect(text).toContain('Quantum Vault')
        expect(text).toContain('Live · in-wallet')
        expect(text).toContain('Schnorr + SLH-DSA hybrid · Q-Day escape · scheme 100')
        expect(text).toContain('stateless SLH-DSA-128s (FIPS 205) key')
    })

    it('derives + scans on mount, then shows the balance and the key record', async () => {
        cluster.request.mockImplementation(async () => [
            { tx_hash: 'vault-in', tx_pos: 0, value: 50000, height: 800 },
        ])

        const wrapper = await mountPanel()

        /* The mounted lazy derivation + the scripthash scan. */
        expect(deriveMock).toHaveBeenCalledWith({ entropyHex: ENTROPY_HEX, network: 'mainnet' })
        expect(cluster.request).toHaveBeenCalledWith('blockchain.scripthash.listunspent', expect.any(String))

        const text = wrapper.text()
        expect(text).toContain('Ready')
        expect(text).toContain('50000')
        expect(text).toContain("m/20561'/145'/0'/100'/0'/0' (hardened-only)")
        expect(text).toContain('Network:')
        expect(text).toContain('RAM only')
        expect(text).toContain('24-word phrase')
        /* The vault lock renders as hex. */
        expect(text).toContain('a914')
    })

    it('gates honestly without a wallet seed', async () => {
        const wrapper = await mountPanel({ withWallet: false })

        expect(wrapper.text()).toContain('Restore or create a wallet first')
        expect(wrapper.text()).toContain('No wallet')
        expect(deriveMock).not.toHaveBeenCalled()
    })

    it('deposits through the full store path (form -> action -> gate -> broadcast -> txid)', async () => {
        cluster.getUtxos.mockImplementation(async () => [
            { tx_hash: 'wallet-utxo', tx_pos: 0, value: 60000 },
        ])

        const wrapper = await mountPanel()
        await wrapper.vm.$nextTick()

        wrapper.setData({ depositSats: '50000' })
        await wrapper.vm.$nextTick()

        const buttons = wrapper.findAll('button')
        const depositButton = buttons.find((b) => b.text().includes('Deposit to vault'))
        expect(depositButton).toBeTruthy()
        await depositButton.trigger('click')
        await flushPromises()
        await flushPromises()

        /* The FULL store path ran: the fund builder + the gate + the broadcast. */
        expect(fundMock).toHaveBeenCalled()
        expect(verifyGate).toHaveBeenCalled()
        expect(cluster.broadcast).toHaveBeenCalledWith('00ffdead')
        expect(wrapper.text()).toContain('ui-broadcast-txid')
    })

    it('withdraws through the hybrid action with the parsed amount + recipient', async () => {
        seedVaultUtxo(60000)
        const wrapper = await mountPanel()

        wrapper.setData({ withdrawSats: '20000', withdrawTo: RECIPIENT })
        await wrapper.vm.$nextTick()

        const withdrawButton = wrapper.findAll('button').find((b) => b.text().includes('Withdraw'))
        await withdrawButton.trigger('click')
        await flushPromises()
        await flushPromises()

        const [args] = withdrawMock.mock.calls[0]
        /* The amount + recipient are baked into the builder's outputs. */
        const [payout, reVault] = args.outputs
        expect(payout.satoshis).toBe(20000)
        expect(payout.lockingBytecode.length).toBe(25) // the recipient's P2PKH lock
        expect(reVault.satoshis).toBe(60000 - 20000 - 11542) // the re-vaulted remainder
        expect(verifyGate).toHaveBeenCalled()
        expect(cluster.broadcast).toHaveBeenCalledWith('00ffdead')
    })

    it('escapes with the recipient only (the pure-PQ sweep)', async () => {
        seedVaultUtxo(60000)
        const wrapper = await mountPanel()

        wrapper.setData({ escapeTo: RECIPIENT })
        await wrapper.vm.$nextTick()

        const escapeButton = wrapper.findAll('button').find((b) => b.text().includes('Escape'))
        await escapeButton.trigger('click')
        await flushPromises()
        await flushPromises()

        const [args] = escapeMock.mock.calls[0]
        /* The sweep: the full vault balance minus the live-measured fee. */
        expect(args.outputs[0].satoshis).toBe(60000 - 11519)
        expect(args.outputs[0].lockingBytecode.length).toBe(25)
        expect(verifyGate).toHaveBeenCalled()
        expect(cluster.broadcast).toHaveBeenCalledWith('00ffdead')
    })

    it('renders the honest fees + boundaries + the specification source', async () => {
        const wrapper = await mountPanel()

        const text = wrapper.text()
        /* The live-measured fee lines (raw in the fee rows, grouped in the record). */
        expect(text).toContain('Fee: 11542 sats')
        expect(text).toContain('Fee: 11519 sats')
        expect(text).toContain('11,542 sats per withdrawal')
        /* The vault record. */
        expect(text).toContain("100' — Universal Hybrid + Q-Day Escape")
        expect(text).toContain('SLH-DSA-SHA2-128s (FIPS 205)')
        expect(text).toContain("m/20561'/coin'/account'/100'/0'/index'/leg'")
        /* DO NOT DISTURB — the honest boundaries. */
        expect(text).toContain('escape key is HIDDEN until used')
        expect(text).toContain('no signature counter to lose')
        expect(text).toContain('~10-20 s in-browser')
        expect(text).toContain('One vault UTXO per action')
        expect(text).toContain('v1 holds BCH only')
        /* The specification source link (the clean-room record). */
        const link = wrapper.find('a[href*="bitcoincashresearch.org"]')
        expect(link.exists()).toBe(true)
        expect(link.attributes('href')).toContain('/2745')
    })

    it('disables the action buttons while the store is busy', async () => {
        const wrapper = await mountPanel()

        getStoreFacade().commit('quantumvault/SET_BUSY', true)
        await wrapper.vm.$nextTick()

        /* (A disabled button's DOM attribute reads '' — falsy; test presence.) */
        const disabled = wrapper.findAll('button').filter((b) => b.attributes('disabled') !== undefined)
        expect(disabled.length).toBeGreaterThan(0)
        expect(wrapper.text()).toContain('Signing or scanning…')
    })
})
