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
        /* The DEFAULT keyset carries BOTH templates' params (the real
           deriveQuantumVaultKeys always computes them) — post-flip the
           ACTIVE params are the v5 set. */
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
            v5: {
                template: 'v5',
                routerB: U(69, 0x0c),
                prevoutB: U(62, 0x0d),
                vaultLock: Uint8Array.from([0xa9, 0x14, ...U(20, 0x0e), 0x87]),
                compoundPk: U(66, 0x09),
                lockingType: 'p2sh20',
            },
        })),
    }
})

vi.mock('@/lib/quantum-vault/derivation.js', () => ({
    deriveQuantumVaultKeys: (...a) => deriveMock(...a),
}))

const { verifyGate, fundMock, withdrawMock, escapeMock, withdrawV5Mock, escapeV5Mock } = vi.hoisted(() => ({
    verifyGate: vi.fn(() => true),
    fundMock: vi.fn(async () => ({
        transaction: { version: 2, locktime: 0, inputs: [{ unlockingBytecode: new Uint8Array(1) }], outputs: [] },
        sourceOutputs: [{ lockingBytecode: new Uint8Array(25), valueSatoshis: 60000n }],
    })),
    withdrawMock: vi.fn(async () => ({ transaction: {}, sourceOutputs: [{}] })),
    escapeMock: vi.fn(async () => ({ transaction: {}, sourceOutputs: [{}] })),
    withdrawV5Mock: vi.fn(async () => ({ transaction: {}, sourceOutputs: [{}] })),
    escapeV5Mock: vi.fn(async () => ({ transaction: {}, sourceOutputs: [{}] })),
}))

vi.mock('@/lib/quantum-vault/vault-tx.js', () => ({
    buildVaultFundTx: (...a) => fundMock(...a),
    buildVaultWithdrawTx: (...a) => withdrawMock(...a),
    buildVaultEscapeTx: (...a) => escapeMock(...a),
    buildVaultWithdrawTxV5: (...a) => withdrawV5Mock(...a),
    buildVaultEscapeTxV5: (...a) => escapeV5Mock(...a),
    verifyVaultSpend: (...a) => verifyGate(...a),
    tokenFromFulcrum: (tokenData) => {
        if (!tokenData || typeof tokenData.category !== 'string') throw new Error(`vault-tx: malformed token_data: ${JSON.stringify(tokenData)}`)
        const category = new Uint8Array(tokenData.category.length / 2)
        for (let i = 0; i < category.length; i++) category[i] = Number.parseInt(tokenData.category.slice(i * 2, i * 2 + 2), 16)
        const token = { category, amount: BigInt(tokenData.amount ?? 0) }
        if (tokenData.nft) {
            token.nft = { capability: tokenData.nft.capability, commitment: new Uint8Array(0) }
        }
        return token
    },
}))

const { cluster } = vi.hoisted(() => ({
    cluster: {
        getUtxos: vi.fn(async () => []),
        getUtxosWithTokens: vi.fn(async () => []),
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
        cluster.getUtxosWithTokens.mockImplementation(async () => [])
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
        expect(deriveMock).toHaveBeenCalledWith({ entropyHex: ENTROPY_HEX, network: 'mainnet', account: 0 })
        expect(cluster.request).toHaveBeenCalledWith('blockchain.scripthash.listunspent', expect.any(String), 'include_tokens')

        const text = wrapper.text()
        expect(text).toContain('Ready')
        expect(text).toContain('50000')
        expect(text).toContain("m/20561'/145'/0'/100'/0'/0' (hardened-only)")
        expect(text).toContain('Network:')
        expect(text).toContain('RAM only')
        expect(text).toContain('seed phrase alone (12 or 24 words)')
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
        cluster.getUtxosWithTokens.mockImplementation(async () => [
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

        /* The DEFAULT rail is v5 since the flag flip. */
        const [args] = withdrawV5Mock.mock.calls[0]
        /* The amount + recipient are baked into the builder's outputs. */
        const [payout, reVault] = args.outputs
        expect(payout.satoshis).toBe(20000)
        expect(payout.lockingBytecode.length).toBe(25) // the recipient's P2PKH lock
        expect(reVault.satoshis).toBe(60000 - 20000 - 11380) // the re-vaulted remainder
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

        /* The DEFAULT rail is v5 since the flag flip. */
        const [args] = escapeV5Mock.mock.calls[0]
        /* The sweep: the full vault balance minus the v5 fee. */
        expect(args.outputs[0].satoshis).toBe(60000 - 11187)
        expect(args.outputs[0].lockingBytecode.length).toBe(25)
        expect(verifyGate).toHaveBeenCalled()
        expect(cluster.broadcast).toHaveBeenCalledWith('00ffdead')
    })

    it('re-keys through the store action (the post-escape rotation button)', async () => {
        seedVaultUtxo(60000)
        const wrapper = await mountPanel()

        /* The vault-index record + the re-key section render. */
        const text = wrapper.text()
        expect(text).toContain('Vault: #0')
        expect(text).toContain('Re-key (post-escape hygiene)')
        expect(text).toContain('vault #1')

        const rekeyButton = wrapper.findAll('button').find((b) => b.text().includes('Re-key vault'))
        expect(rekeyButton).toBeTruthy()
        await rekeyButton.trigger('click')
        /* The full store path — the busy rail closes over multiple sweeps. */
        for (let i = 0; i < 40; i++) {
            await flushPromises()
            await new Promise((r) => setTimeout(r, 25))
        }

        /* The rekey action ran: the real store's rekey dispatched (the
           mocked builders at the boundary — the store suite pins the flow;
           here we pin that the BUTTON dispatches the mapped action). */
        expect(deriveMock).toHaveBeenCalledWith(expect.objectContaining({ account: 1 }))
    })

    it('renders the honest fees + boundaries + the specification source', async () => {
        const wrapper = await mountPanel()

        const text = wrapper.text()
        /* The v5 fee lines (raw in the fee rows, grouped in the record) — the
           byte-oracle constants, the default rail since the flag flip. */
        expect(text).toContain('Fee: 11380 sats')
        expect(text).toContain('Fee: 11187 sats')
        expect(text).toContain('11,380 sats per withdrawal')
        /* The vault record. */
        expect(text).toContain("100' — Universal Hybrid + Q-Day Escape")
        expect(text).toContain('SLH-DSA-SHA2-128s (FIPS 205)')
        expect(text).toContain("m/20561'/coin'/account'/100'/0'/index'/leg'")
        /* DO NOT DISTURB — the honest boundaries. */
        expect(text).toContain('escape key is HIDDEN until used')
        expect(text).toContain('no signature counter to lose')
        expect(text).toContain('~10-20 s in-browser')
        expect(text).toContain('One vault UTXO per action')
        expect(text).toContain('CashTokens in the vault are held as vault holdings')
        /* The specification source link (the clean-room record). */
        const link = wrapper.find('a[href*="bitcoincashresearch.org"]')
        expect(link.exists()).toBe(true)
        expect(link.attributes('href')).toContain('/2745')
    })

    it('renders the holdings rows when the vault scan carries tokens (grouped per category)', async () => {
        cluster.request.mockImplementation(async () => [
            { tx_hash: 'vault-bch', tx_pos: 0, value: 50000, height: 800 },
            { tx_hash: 'tok-1', tx_pos: 1, value: 2000, height: 800, token_data: { category: 'ab'.repeat(32), amount: '4321' } },
            { tx_hash: 'tok-2', tx_pos: 0, value: 3000, height: 800, token_data: { category: 'ab'.repeat(32), amount: '111' } },
        ])

        const wrapper = await mountPanel()

        const text = wrapper.text()
        expect(text).toContain('Vault holdings (CashTokens)')
        /* The short category form + the grouped amount + the UTXO count. */
        expect(text).toContain('abababab')
        expect(text).toContain('4432')
        expect(text).toContain('2 UTXOs')
        /* The honest exit-path note. */
        expect(text).toContain('Not counted in the BCH balance')
        expect(text).toContain('hybrid withdrawal')
        /* The sweep-target picker appears on the WITHDRAW form (a holding exists). */
        expect(wrapper.find('select').exists()).toBe(true)
        /* The BCH balance shows ONLY the tokenless UTXO. */
        expect(text).toContain('50000')
    })

    it('withdraws a HOLDING through the sweep-target picker (the token exit path — the payload re-vaults)', async () => {
        /* A tokenless vault UTXO too, so the mounted scan leaves
           utxos.length > 0 and the action skips the re-scan (the WASM
           macrotask flushPromises cannot cover — the harness landmine). */
        cluster.request.mockImplementation(async () => [
            { tx_hash: 'vault-bch', tx_pos: 0, value: 12000, height: 800 },
            { tx_hash: 'tok-1', tx_pos: 1, value: 40000, height: 800, token_data: { category: 'ab'.repeat(32), amount: '4321' } },
        ])
        const wrapper = await mountPanel()

        /* Pick the holding target + an amount + a recipient, then withdraw. */
        wrapper.setData({ withdrawTarget: 'tok-1:1', withdrawSats: '20000', withdrawTo: RECIPIENT })
        await wrapper.vm.$nextTick()

        const withdrawButton = wrapper.findAll('button').find((b) => b.text().includes('Withdraw'))
        expect(withdrawButton).toBeTruthy()
        await withdrawButton.trigger('click')
        await flushPromises()
        await flushPromises()

        /* The DEFAULT rail is v5 since the flag flip. */
        const [args] = withdrawV5Mock.mock.calls[0]
        expect(args.vaultUtxo.txid).toBe('tok-1')
        expect(args.vaultUtxo.token.amount).toBe(4321n)
        /* The re-vaulted remainder carries the payload; the payout is plain. */
        expect(args.outputs[0].token).toBeUndefined()
        expect(args.outputs[1].token.amount).toBe(4321n)
        expect(cluster.broadcast).toHaveBeenCalledWith('00ffdead')
    })

    it('the deposit\'s optional category field: bad hex disables the button, good hex dispatches the token leg', async () => {
        cluster.request.mockImplementation(async () => [{ tx_hash: 'vault-in', tx_pos: 0, value: 50000, height: 800 }])
        cluster.getUtxosWithTokens.mockImplementation(async () => [
            { tx_hash: 'wallet-utxo', tx_pos: 0, value: 90000 },
            { tx_hash: 'tok-1', tx_pos: 1, value: 5000, token_data: { category: 'ef'.repeat(32), amount: '700' } },
        ])
        const wrapper = await mountPanel()

        wrapper.setData({ depositSats: '50000', depositTokenCategory: 'not-hex' })
        await wrapper.vm.$nextTick()
        const depositButton = () => wrapper.findAll('button').find((b) => b.text().includes('Deposit to vault'))
        expect(depositButton().attributes('disabled') !== undefined).toBe(true)
        expect(fundMock).not.toHaveBeenCalled()

        wrapper.setData({ depositTokenCategory: 'ef'.repeat(32) })
        await wrapper.vm.$nextTick()
        expect(depositButton().attributes('disabled')).toBeUndefined()
        await depositButton().trigger('click')
        await flushPromises()
        await flushPromises()

        const [fundArgs] = fundMock.mock.calls[0]
        expect(fundArgs.fundingUtxos.some((u) => u.token)).toBe(true)
        const vaultLock = getStoreFacade().state.quantumvault.params.vaultLock
        const [vaultOut] = fundArgs.outputs.filter((o) => o.lockingBytecode === vaultLock)
        expect(vaultOut.token.amount).toBe(700n)
    })

    it('renders the v5 template copy when the session binds v5 (the token-aware escape + the byte-oracle fees)', async () => {
        cluster.request.mockImplementation(async () => [
            { tx_hash: 'vault-bch', tx_pos: 0, value: 50000, height: 800 },
            { tx_hash: 'v5-tok', tx_pos: 1, value: 40000, height: 800, token_data: { category: 'ab'.repeat(32), amount: '77' } },
        ])
        const wrapper = await mountPanel()

        /* Bind the session to v5 (the scan-probe path in the store suite;
           here the template mutation directly). */
        getStoreFacade().commit('quantumvault/SET_TEMPLATE', {
            template: 'v5',
            params: {
                template: 'v5',
                routerB: new Uint8Array(70),
                prevoutB: new Uint8Array(63),
                vaultLock: Uint8Array.from([0xa9, 0x14, ...new Uint8Array(20), 0x87]),
                lockingType: 'p2sh20',
            },
        })
        await wrapper.vm.$nextTick()

        const text = wrapper.text()
        /* The v5 fee lines (the byte-oracle) + the token-aware copy. */
        expect(text).toContain('Fee: 11380 sats')
        expect(text).toContain('Fee: 11187 sats')
        expect(text).toContain('11,380 sats per withdrawal')
        expect(text).toContain('Token-aware')
        expect(text).toContain('ephemeral-key Q-Day path')
        expect(text).toContain('they exit WHOLE through the hybrid withdrawal OR the token-aware v5 escape')
        /* The rev-3.0 token-blind copy is GONE in a v5 session. */
        expect(text).not.toContain('token-blind')
        /* The escape card gains the sweep-target picker (v5 + holdings). */
        expect(wrapper.findAll('select').length).toBe(2)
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
