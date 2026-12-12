// apps/web/tests/unit/quantumvault-store.spec.js
//
// The Quantum Vault session store (store/modules/quantumvault.js): the lazy
// init (derive from the wallet seed on panel mount, warm cache, re-derive on
// network/seed change), the scripthash UTXO scan (the Fulcrum raw-field
// normalization + the tokenless filter), the CREATE funding flow (the
// sendCrypto input-selection seam: tokenless wallet UTXOs, 1 sat/B, change),
// the hybrid WITHDRAW (the re-vault remainder + the live fee constant) and
// the pure-PQ ESCAPE (the sweep), every spend pre-broadcast GATED (a failed
// gate NEVER reaches the broadcast) — and that the module is SESSION-ONLY
// (persist.omit carries `quantumvault`: nothing key-shaped survives a
// reload).
//
// Same real-facade store mount pattern as the ledger suite; the derivation +
// tx builders are mocked at the module boundary (their byte-level truth is
// pinned by the quantum-vault-{slhdsa,script,tx,derivation} suites).

import { createPinia, setActivePinia } from 'pinia'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { useStore, StoreCompatPlugin, ensureStoreFacade, getStoreFacade } from '@/store'
import piniaPersist from 'pinia-plugin-persistedstate'
import { QV_ESCAPE_FEE, QV_WITHDRAW_FEE } from '@/store/modules/quantumvault.js'

/* ── The fake keyset (the derivation boundary mock) ── */

const { deriveMock, fakeKeys } = vi.hoisted(() => {
    const U = (n, fill) => Uint8Array.from({ length: n }, () => fill)
    const fakeKeys = {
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
    }
    return { deriveMock: vi.fn(() => fakeKeys), fakeKeys }
})

vi.mock('@/lib/quantum-vault/derivation.js', () => ({
    deriveQuantumVaultKeys: (...a) => deriveMock(...a),
}))

/* ── The tx-builder boundary mock ── */

const { verifyGate, fundMock, withdrawMock, escapeMock } = vi.hoisted(() => ({
    verifyGate: vi.fn(() => true),
    fundMock: vi.fn(async () => ({
        transaction: { version: 2, locktime: 0, inputs: [{ unlockingBytecode: new Uint8Array(1) }], outputs: [] },
        sourceOutputs: [{ lockingBytecode: new Uint8Array(25), valueSatoshis: 60000n }],
    })),
    withdrawMock: vi.fn(async () => ({ transaction: {}, sourceOutputs: [{ lockingBytecode: new Uint8Array(23), valueSatoshis: 60000n }] })),
    escapeMock: vi.fn(async () => ({ transaction: {}, sourceOutputs: [{ lockingBytecode: new Uint8Array(23), valueSatoshis: 60000n }] })),
}))

vi.mock('@/lib/quantum-vault/vault-tx.js', () => ({
    buildVaultFundTx: (...a) => fundMock(...a),
    buildVaultWithdrawTx: (...a) => withdrawMock(...a),
    buildVaultEscapeTx: (...a) => escapeMock(...a),
    verifyVaultSpend: (...a) => verifyGate(...a),
}))

/* ── The provider boundary mock ── */

const { cluster, getClusterMock } = vi.hoisted(() => ({
    cluster: {
        getUtxos: vi.fn(async () => []),
        request: vi.fn(async () => []),
        broadcast: vi.fn(async () => 'broadcast-txid-123'),
    },
    getClusterMock: vi.fn(async () => cluster),
}))

vi.mock('@/lib/bch/provider.js', () => ({ getCluster: (...a) => getClusterMock(...a) }))

/* ── Partial crypto mock: only the tx encoder (the rest stays REAL — the
      address/lock + fee-estimation + HD paths are exercised for real) ── */

vi.mock('@/lib/bch/crypto.js', async (importOriginal) => ({
    ...(await importOriginal()),
    encodeTransactionToHex: vi.fn(() => '00ffdead'),
}))

/* ── The real store (the repo's standard facade pattern) ── */

const ENTROPY_HEX = '11'.repeat(32)
/* A REAL mainnet CashAddress (derived from the test entropy's m/44'/145'/0'/0/0
   via the app's own toCashAddress — validated by addressToLockingBytecode). */
const RECIPIENT = 'bitcoincash:qqxvt7ern0wd9zh45tqy0v70ajt7rna6qgk0lx7pt5'

describe('store/modules/quantumvault — the Quantum Vault session', () => {
    beforeEach(() => {
        vi.clearAllMocks()
        window.localStorage.clear()
        delete globalThis.__nito_store_facade__

        const pinia = createPinia()
        pinia._a = {}
        pinia.use(StoreCompatPlugin)
        /* The persist plugin too — the session-only assertion is real. */
        pinia.use(piniaPersist)
        setActivePinia(pinia)
        ensureStoreFacade(useStore())

        /* The wallet: a master seed + one BCH account (the msgpack'd
           accounts model, committed through the REAL mutation). */
        const facade = getStoreFacade()
        facade.state.profile.ms = ENTROPY_HEX
        facade.state.profile.net = 'mainnet'
        facade.commit('wallets/setAccounts', { BCH: { 0: { s: 'a', u: {} } } })

        /* Fresh per test: the cluster responds empty until a test seeds it. */
        cluster.getUtxos.mockImplementation(async () => [])
        cluster.request.mockImplementation(async () => [])
        cluster.broadcast.mockImplementation(async () => 'broadcast-txid-123')
        verifyGate.mockImplementation(() => true)
    })

    const facade = () => getStoreFacade()
    const seedVault = async () => {
        await facade().dispatch('quantumvault/init')
    }
    const seedUtxos = (utxos) => {
        facade().commit('quantumvault/SET_UTXOS', utxos)
    }

    it('init derives the keyset from the wallet seed (RAM-only, warm-cached)', async () => {
        await seedVault()

        expect(deriveMock).toHaveBeenCalledWith({ entropyHex: ENTROPY_HEX, network: 'mainnet' })
        const state = facade().state.quantumvault
        expect(state.keys).toBeTruthy()
        expect(state.network).toBe('mainnet')
        expect(state.seedFingerprint).toBe(ENTROPY_HEX.slice(0, 16))
        /* The params carry NO secret keys — only the public script material. */
        expect(state.params).toBeTruthy()
        expect(state.params.router).toBeTruthy()
        expect(state.params.vaultLock).toBeTruthy()
        expect(Object.keys(state.params)).not.toContain('slhSecretKey')
        expect(Object.keys(state.params)).not.toContain('escSlhSecretKey')

        /* Warm cache: the second init does NOT re-derive. */
        await facade().dispatch('quantumvault/init')
        expect(deriveMock).toHaveBeenCalledTimes(1)

        /* force re-derives. */
        await facade().dispatch('quantumvault/init', { force: true })
        expect(deriveMock).toHaveBeenCalledTimes(2)
    })

    it('init re-derives when the wallet seed changes', async () => {
        await seedVault()
        facade().state.profile.ms = '22'.repeat(32)
        await facade().dispatch('quantumvault/init')
        expect(deriveMock).toHaveBeenCalledTimes(2)
        expect(deriveMock).toHaveBeenLastCalledWith({ entropyHex: '22'.repeat(32), network: 'mainnet' })
    })

    it('init rejects without a wallet seed (displayError + rethrow)', async () => {
        facade().state.profile.ms = null
        await expect(facade().dispatch('quantumvault/init')).rejects.toThrow(/Restore or create/)
        expect(facade().state.quantumvault.keys).toBeNull()
    })

    it('scanVaultUtxos normalizes the raw Fulcrum fields and drops token-bearing UTXOs', async () => {
        await seedVault()
        cluster.request.mockImplementation(async () => [
            { tx_hash: 'aaa', tx_pos: 0, value: 1000, height: 700 },
            { tx_hash: 'bbb', tx_pos: 1, value: 2000, height: 701, token_data: { category: 'cc', amount: 5 } },
        ])

        const utxos = await facade().dispatch('quantumvault/scanVaultUtxos')

        /* The scripthash listunspent call (sha256 of the vault lock, reversed). */
        const [method, scripthash] = cluster.request.mock.calls[0]
        expect(method).toBe('blockchain.scripthash.listunspent')
        expect(scripthash).toMatch(/^[0-9a-f]{64}$/)
        /* Normalized display-order fields; the token-bearing UTXO excluded. */
        expect(utxos).toEqual([{ txid: 'aaa', vout: 0, satoshis: 1000, height: 700 }])
        expect(facade().state.quantumvault.totalSats).toBe(1000)
    })

    it('createVault funds the vault from the wallet\'s tokenless UTXOs (gate -> broadcast)', async () => {
        await seedVault()
        cluster.getUtxos.mockImplementation(async () => [
            { tx_hash: 'funding-tx', tx_pos: 0, value: 60000 },
            { tx_hash: 'token-tx', tx_pos: 1, value: 70000, token_data: { category: 'dd' } },
        ])

        const txid = await facade().dispatch('quantumvault/createVault', { satoshis: 50000 })

        /* Only the tokenless UTXO was selected. */
        const [fundArgs] = fundMock.mock.calls[0]
        expect(fundArgs.fundingUtxos).toHaveLength(1)
        const [input] = fundArgs.fundingUtxos
        expect(input.txid).toBe('funding-tx')
        expect(input.satoshis).toBe(60000)
        /* The per-input keys were derived from the wallet HD node. */
        expect(input.privateKey.length).toBe(32)
        expect(input.publicKey.length).toBe(33)
        expect(input.lockingBytecode.length).toBe(25)

        /* The outputs: the vault deposit + the wallet change. */
        const [vaultOut] = fundArgs.outputs.filter((o) => o.lockingBytecode === fakeKeys.vaultLock)
        expect(vaultOut.satoshis).toBe(50000)
        const [changeOut] = fundArgs.outputs.filter((o) => o.lockingBytecode !== fakeKeys.vaultLock)
        expect(changeOut.satoshis).toBeGreaterThan(545)

        /* The gate ran on every input BEFORE the broadcast. */
        expect(verifyGate).toHaveBeenCalled()
        expect(cluster.broadcast).toHaveBeenCalledWith('00ffdead')
        expect(txid).toBe('broadcast-txid-123')
        expect(facade().state.quantumvault.lastTxid).toBe('broadcast-txid-123')
        expect(facade().state.quantumvault.busy).toBe(false)
    })

    it('createVault rejects an insufficient balance (no broadcast)', async () => {
        await seedVault()
        await expect(facade().dispatch('quantumvault/createVault', { satoshis: 90000 }))
            .rejects.toThrow(/Insufficient/)
        expect(cluster.broadcast).not.toHaveBeenCalled()
    })

    it('withdraw spends the largest vault UTXO with the re-vaulted remainder (the live fee)', async () => {
        await seedVault()
        seedUtxos([{ txid: 'vault-a', vout: 0, satoshis: 40000, height: 700 }, { txid: 'vault-b', vout: 1, satoshis: 60000, height: 700 }])

        await facade().dispatch('quantumvault/withdraw', { satoshis: 20000, recipientAddress: RECIPIENT })

        const [args] = withdrawMock.mock.calls[0]
        /* The LARGEST UTXO, one per action. */
        expect(args.vaultUtxo.txid).toBe('vault-b')
        expect(args.vaultUtxo.satoshis).toBe(60000)
        expect(args.vaultUtxo.lockingBytecode).toEqual(fakeKeys.vaultLock)
        expect(args.router).toEqual(fakeKeys.router)
        /* The full keyset (both legs). */
        expect(args.secpPrivateKey).toEqual(fakeKeys.secpPrivateKey)
        expect(args.slhSecretKey).toEqual(fakeKeys.slhSecretKey)
        /* The outputs: payout + the re-vaulted remainder (the live pattern). */
        const [payout, reVault] = args.outputs
        expect(payout.satoshis).toBe(20000)
        expect(payout.lockingBytecode.length).toBe(25)
        expect(reVault.satoshis).toBe(60000 - 20000 - QV_WITHDRAW_FEE)
        expect(reVault.lockingBytecode).toEqual(fakeKeys.vaultLock)

        expect(verifyGate).toHaveBeenCalled()
        expect(cluster.broadcast).toHaveBeenCalledWith('00ffdead')
        expect(facade().state.quantumvault.busy).toBe(false)
    })

    it('withdraw rejects when the remainder would fall under dust', async () => {
        await seedVault()
        seedUtxos([{ txid: 'vault-a', vout: 0, satoshis: 31000, height: 700 }])
        await expect(facade().dispatch('quantumvault/withdraw', { satoshis: 20000, recipientAddress: RECIPIENT }))
            .rejects.toThrow(/smaller amount/)
        expect(withdrawMock).not.toHaveBeenCalled()
    })

    it('escape sweeps the largest vault UTXO (the full balance minus the live fee)', async () => {
        await seedVault()
        seedUtxos([{ txid: 'vault-a', vout: 0, satoshis: 60000, height: 700 }])

        await facade().dispatch('quantumvault/escape', { recipientAddress: RECIPIENT })

        const [args] = escapeMock.mock.calls[0]
        expect(args.vaultUtxo.txid).toBe('vault-a')
        /* ONLY the escape leg signs. */
        expect(args.escSlhSecretKey).toEqual(fakeKeys.escSlhSecretKey)
        expect(args.escSlhPublicKey).toEqual(fakeKeys.escSlhPublicKey)
        expect(Object.keys(args)).not.toContain('secpPrivateKey')
        /* The sweep: balance − the live escape fee. */
        expect(args.outputs[0].satoshis).toBe(60000 - QV_ESCAPE_FEE)
        expect(args.outputs[0].lockingBytecode.length).toBe(25)

        expect(verifyGate).toHaveBeenCalled()
        expect(cluster.broadcast).toHaveBeenCalledWith('00ffdead')
    })

    it('a FAILED pre-broadcast gate NEVER reaches the broadcast', async () => {
        await seedVault()
        seedUtxos([{ txid: 'vault-a', vout: 0, satoshis: 60000, height: 700 }])
        verifyGate.mockImplementation(() => 'VM rejected the input')

        await expect(facade().dispatch('quantumvault/withdraw', { satoshis: 20000, recipientAddress: RECIPIENT }))
            .rejects.toThrow(/VM gate/)
        expect(cluster.broadcast).not.toHaveBeenCalled()
    })

    it('is SESSION-ONLY: the whole module is omitted from persistence', async () => {
        await seedVault()
        seedUtxos([{ txid: 'vault-a', vout: 0, satoshis: 1000, height: 700 }])

        /* Pinia store subscriptions flush asynchronously (the ledger-spec
           pattern); let the persist plugin write. */
        await new Promise((resolve) => setTimeout(resolve, 0))

        const raw = window.localStorage.getItem('vuex')
        expect(raw).toBeTruthy()
        const persisted = JSON.parse(raw)
        /* Nothing key-shaped survives a reload — the keys re-derive from the
           persisted master seed on demand. */
        expect(persisted.quantumvault).toBeUndefined()
    })

    it('the live-measured fee constants are pinned (the byte-oracle economics)', () => {
        expect(QV_WITHDRAW_FEE).toBe(11542)
        expect(QV_ESCAPE_FEE).toBe(11519)
    })
})
