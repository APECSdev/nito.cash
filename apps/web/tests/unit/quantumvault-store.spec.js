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
import { QV_ESCAPE_FEE, QV_TEMPLATE, QV_V5_ESCAPE_FEE, QV_V5_WITHDRAW_FEE, QV_WITHDRAW_FEE } from '@/store/modules/quantumvault.js'

/* ── The fake keyset (the derivation boundary mock) ── */

const { deriveMock, fakeKeys, fakeKeysV1, fakeKeysV5, fakeKeysV1V5 } = vi.hoisted(() => {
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
    /* The SAME keyset's v5 (rev-5.0) template params — the shared-keyset
       property (only the script parameters differ). */
    const fakeV5 = {
        template: 'v5',
        routerB: U(70, 0x0c),
        prevoutB: U(63, 0x0d),
        vaultLock: Uint8Array.from([0xa9, 0x14, ...U(20, 0x0e), 0x87]),
        compoundPk: U(66, 0x09),
        mainBranchHash: U(32, 0x0f),
        escBranchHash: U(32, 0x10),
        paramBRoot: U(32, 0x12),
        lockingType: 'p2sh20',
    }
    const fakeKeysV5 = { ...fakeKeys, v5: fakeV5 }
    /* A SECOND keyset (account 1) — a distinct lock, the re-key target. */
    const fakeKeysV1 = { ...fakeKeys, vaultLock: Uint8Array.from([0xa9, 0x14, ...U(20, 0x11), 0x87]) }
    const fakeKeysV1V5 = { ...fakeKeysV1, v5: { ...fakeV5, vaultLock: Uint8Array.from([0xa9, 0x14, ...U(20, 0x13), 0x87]) } }
    /* The DEFAULT keyset carries BOTH templates' params — the real
       deriveQuantumVaultKeys always computes them on one keygen pass. */
    return { deriveMock: vi.fn(() => fakeKeysV5), fakeKeys, fakeKeysV1, fakeKeysV5, fakeKeysV1V5 }
})

vi.mock('@/lib/quantum-vault/derivation.js', () => ({
    deriveQuantumVaultKeys: (...a) => deriveMock(...a),
}))

/* ── The tx-builder boundary mock ── */

const { verifyGate, fundMock, withdrawMock, escapeMock, withdrawV5Mock, escapeV5Mock } = vi.hoisted(() => ({
    verifyGate: vi.fn(() => true),
    fundMock: vi.fn(async () => ({
        transaction: { version: 2, locktime: 0, inputs: [{ unlockingBytecode: new Uint8Array(1) }], outputs: [] },
        sourceOutputs: [{ lockingBytecode: new Uint8Array(25), valueSatoshis: 60000n }],
    })),
    withdrawMock: vi.fn(async () => ({ transaction: {}, sourceOutputs: [{ lockingBytecode: new Uint8Array(23), valueSatoshis: 60000n }] })),
    escapeMock: vi.fn(async () => ({ transaction: {}, sourceOutputs: [{ lockingBytecode: new Uint8Array(23), valueSatoshis: 60000n }] })),
    withdrawV5Mock: vi.fn(async () => ({ transaction: {}, sourceOutputs: [{ lockingBytecode: new Uint8Array(23), valueSatoshis: 60000n }] })),
    escapeV5Mock: vi.fn(async () => ({ transaction: {}, sourceOutputs: [{ lockingBytecode: new Uint8Array(23), valueSatoshis: 60000n }] })),
}))

vi.mock('@/lib/quantum-vault/vault-tx.js', () => ({
    buildVaultFundTx: (...a) => fundMock(...a),
    buildVaultWithdrawTx: (...a) => withdrawMock(...a),
    buildVaultEscapeTx: (...a) => escapeMock(...a),
    buildVaultWithdrawTxV5: (...a) => withdrawV5Mock(...a),
    buildVaultEscapeTxV5: (...a) => escapeV5Mock(...a),
    verifyVaultSpend: (...a) => verifyGate(...a),
    /* A FAITHFUL stub of the Fulcrum->libauth normalization (the real one is
       vector-pinned in quantum-vault-tx.spec.js — the store flows only need
       the shapes it produces). */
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

/* ── The provider boundary mock ── */

const { cluster, getClusterMock } = vi.hoisted(() => ({
    cluster: {
        getUtxos: vi.fn(async () => []),
        getUtxosWithTokens: vi.fn(async () => []),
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

/* The rev-3.0 lock's Electrum scripthash (the store's own math — sha256 of
   the lock, byte-reversed) for the scan-probe test's per-lock mocking. */
import { instantiateSha256 } from '@bitauth/libauth'
const rev3Scripthash = async () => {
    const sha256 = await instantiateSha256()
    return [...sha256.hash(fakeKeys.vaultLock)].reverse().map((b) => b.toString(16).padStart(2, '0')).join('')
}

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
        cluster.getUtxosWithTokens.mockImplementation(async () => [])
        cluster.request.mockImplementation(async () => [])
        cluster.broadcast.mockImplementation(async () => 'broadcast-txid-123')
        verifyGate.mockImplementation(() => true)
    })

    let broadcastSeq = 0
    const facade = () => getStoreFacade()
    const seedVault = async () => {
        await facade().dispatch('quantumvault/init')
    }
    const seedUtxos = (utxos) => {
        facade().commit('quantumvault/SET_UTXOS', utxos)
    }

    it('init derives the keyset from the wallet seed (RAM-only, warm-cached)', async () => {
        await seedVault()

        expect(deriveMock).toHaveBeenCalledWith({ entropyHex: ENTROPY_HEX, network: 'mainnet', account: 0 })
        const state = facade().state.quantumvault
        expect(state.keys).toBeTruthy()
        expect(state.network).toBe('mainnet')
        expect(state.seedFingerprint).toBe(ENTROPY_HEX.slice(0, 16))
        /* The params carry NO secret keys — only the public script material. */
        expect(state.params).toBeTruthy()
        /* Post-flip the ACTIVE params are the v5 set (router_b/prevout_b). */
        expect(state.params.routerB).toBeTruthy()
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
        expect(deriveMock).toHaveBeenLastCalledWith({ entropyHex: '22'.repeat(32), network: 'mainnet', account: 0 })
    })

    it('init rejects without a wallet seed (displayError + rethrow)', async () => {
        facade().state.profile.ms = null
        await expect(facade().dispatch('quantumvault/init')).rejects.toThrow(/Restore or create/)
        expect(facade().state.quantumvault.keys).toBeNull()
    })

    it('scanVaultUtxos splits tokenless BCH from token holdings (the latent-burn fix: include_tokens)', async () => {
        await seedVault()
        cluster.request.mockImplementation(async () => [
            { tx_hash: 'aaa', tx_pos: 0, value: 1000, height: 700 },
            { tx_hash: 'bbb', tx_pos: 1, value: 2000, height: 701, token_data: { category: 'ab'.repeat(32), amount: '5' } },
            { tx_hash: 'ccc', tx_pos: 2, value: 3000, height: 702, token_data: { category: 'cd'.repeat(32), amount: '9', nft: { capability: 'minting', commitment: '' } } },
        ])

        const utxos = await facade().dispatch('quantumvault/scanVaultUtxos')

        /* The scripthash listunspent call (sha256 of the vault lock, reversed)
           NOW carries include_tokens — without it Fulcrum strips token_data
           and token-bearing UTXOs masquerade as plain spendable BCH (the
           v1 latent-burn path). */
        const [method, scripthash, tokensArg] = cluster.request.mock.calls[0]
        expect(method).toBe('blockchain.scripthash.listunspent')
        expect(scripthash).toMatch(/^[0-9a-f]{64}$/)
        expect(tokensArg).toBe('include_tokens')
        /* The TOKENLESS UTXO is the only spendable BCH. */
        expect(utxos).toEqual([{ txid: 'aaa', vout: 0, satoshis: 1000, height: 700 }])
        expect(facade().state.quantumvault.totalSats).toBe(1000)
        /* The token-bearing UTXOs are tracked as holdings — NEVER in the
           withdrawal selection pool (the burn guard). */
        const state = facade().state.quantumvault
        expect(state.holdings).toHaveLength(2)
        const [fungibleHolding, nftHolding] = state.holdings
        expect(fungibleHolding.txid).toBe('bbb')
        expect(fungibleHolding.vout).toBe(1)
        expect(fungibleHolding.satoshis).toBe(2000)
        expect(fungibleHolding.categoryHex).toBe('ab'.repeat(32))
        expect(fungibleHolding.amount).toBe(5n)
        expect(fungibleHolding.token.amount).toBe(5n)
        expect(fungibleHolding.token.category).toHaveLength(32)
        expect(fungibleHolding.nft).toBeNull()
        expect(nftHolding.txid).toBe('ccc')
        expect(nftHolding.nft).toEqual({ capability: 'minting', commitment: '' })
        expect(nftHolding.token.nft.capability).toBe('minting')

        /* The grouped getter (the panel rows). */
        const grouped = facade().getters['quantumvault/vaultHoldingsByCategory']
        expect(grouped).toHaveLength(2)
        const [row] = grouped
        expect(row.categoryHex).toBe('ab'.repeat(32))
        expect(row.amount).toBe(5n)
        expect(row.utxoCount).toBe(1)
        expect(row.satoshis).toBe(2000)
        /* The raw list getter (the escape picker). */
        expect(facade().getters['quantumvault/vaultHoldings']).toHaveLength(2)
    })

    it('createVault funds the vault from the wallet\'s tokenless UTXOs (gate -> broadcast)', async () => {
        await seedVault()
        cluster.getUtxosWithTokens.mockImplementation(async () => [
            { tx_hash: 'funding-tx', tx_pos: 0, value: 60000 },
            { tx_hash: 'token-tx', tx_pos: 1, value: 70000, token_data: { category: 'dd' } },
        ])

        const txid = await facade().dispatch('quantumvault/createVault', { satoshis: 50000 })

        /* Only the tokenless UTXO was selected (a BCH-only deposit never
           spends other categories — they stay in the wallet untouched). */
        const [fundArgs] = fundMock.mock.calls[0]
        expect(fundArgs.fundingUtxos).toHaveLength(1)
        const [input] = fundArgs.fundingUtxos
        expect(input.txid).toBe('funding-tx')
        expect(input.satoshis).toBe(60000)
        /* The per-input keys were derived from the wallet HD node. */
        expect(input.privateKey.length).toBe(32)
        expect(input.publicKey.length).toBe(33)
        expect(input.lockingBytecode.length).toBe(25)

        /* The outputs: the vault deposit (at the ACTIVE template's lock) + the
           wallet change. */
        const [vaultOut] = fundArgs.outputs.filter((o) => o.lockingBytecode === fakeKeysV5.v5.vaultLock)
        expect(vaultOut.satoshis).toBe(50000)
        const [changeOut] = fundArgs.outputs.filter((o) => o.lockingBytecode !== fakeKeysV5.v5.vaultLock)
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

    it('withdraw spends the largest vault UTXO with the re-vaulted remainder (the v5 fee)', async () => {
        await seedVault()
        seedUtxos([{ txid: 'vault-a', vout: 0, satoshis: 40000, height: 700 }, { txid: 'vault-b', vout: 1, satoshis: 60000, height: 700 }])

        await facade().dispatch('quantumvault/withdraw', { satoshis: 20000, recipientAddress: RECIPIENT })

        /* The DEFAULT rail is v5 since the flag flip. */
        const [args] = withdrawV5Mock.mock.calls[0]
        /* The LARGEST UTXO, one per action. */
        expect(args.vaultUtxo.txid).toBe('vault-b')
        expect(args.vaultUtxo.satoshis).toBe(60000)
        expect(args.vaultUtxo.lockingBytecode).toEqual(fakeKeysV5.v5.vaultLock)
        expect(args.routerB).toEqual(fakeKeysV5.v5.routerB)
        expect(args.prevoutB).toEqual(fakeKeysV5.v5.prevoutB)
        /* The full keyset (both legs). */
        expect(args.secpPrivateKey).toEqual(fakeKeys.secpPrivateKey)
        expect(args.slhSecretKey).toEqual(fakeKeys.slhSecretKey)
        /* The outputs: payout + the re-vaulted remainder (the live pattern). */
        const [payout, reVault] = args.outputs
        expect(payout.satoshis).toBe(20000)
        expect(payout.lockingBytecode.length).toBe(25)
        expect(reVault.satoshis).toBe(60000 - 20000 - QV_V5_WITHDRAW_FEE)
        expect(reVault.lockingBytecode).toEqual(fakeKeysV5.v5.vaultLock)

        expect(verifyGate).toHaveBeenCalled()
        expect(cluster.broadcast).toHaveBeenCalledWith('00ffdead')
        expect(facade().state.quantumvault.busy).toBe(false)
    })

    it('withdraw rejects when the remainder would fall under dust', async () => {
        await seedVault()
        seedUtxos([{ txid: 'vault-a', vout: 0, satoshis: 31000, height: 700 }])
        await expect(facade().dispatch('quantumvault/withdraw', { satoshis: 20000, recipientAddress: RECIPIENT }))
            .rejects.toThrow(/smaller amount/)
        expect(withdrawV5Mock).not.toHaveBeenCalled()
    })

    it('escape sweeps the largest vault UTXO (the full balance minus the v5 fee)', async () => {
        await seedVault()
        seedUtxos([{ txid: 'vault-a', vout: 0, satoshis: 60000, height: 700 }])

        await facade().dispatch('quantumvault/escape', { recipientAddress: RECIPIENT })

        /* The DEFAULT rail is v5 since the flag flip. */
        const [args] = escapeV5Mock.mock.calls[0]
        expect(args.vaultUtxo.txid).toBe('vault-a')
        /* ONLY the escape leg signs. */
        expect(args.escSlhSecretKey).toEqual(fakeKeys.escSlhSecretKey)
        expect(args.escSlhPublicKey).toEqual(fakeKeys.escSlhPublicKey)
        expect(Object.keys(args)).not.toContain('secpPrivateKey')
        /* The sweep: balance − the v5 escape fee. */
        expect(args.outputs[0].satoshis).toBe(60000 - QV_V5_ESCAPE_FEE)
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

    /* ── v2: multi-account indexes + the re-key rotation ── */

    it('init takes an accountIndex — each index is a distinct vault (warm cache keyed on it)', async () => {
        await seedVault()
        expect(facade().state.quantumvault.accountIndex).toBe(0)

        /* Index 1 derives a distinct vault. */
        await facade().dispatch('quantumvault/init', { accountIndex: 1 })
        expect(deriveMock).toHaveBeenLastCalledWith({ entropyHex: ENTROPY_HEX, network: 'mainnet', account: 1 })
        expect(facade().state.quantumvault.accountIndex).toBe(1)

        /* Warm cache: same index twice = no re-derive; a different index does. */
        await facade().dispatch('quantumvault/init', { accountIndex: 1 })
        expect(deriveMock).toHaveBeenCalledTimes(2)
        await facade().dispatch('quantumvault/init', { accountIndex: 2 })
        expect(deriveMock).toHaveBeenCalledTimes(3)

        /* Out of range is refused. */
        await expect(facade().dispatch('quantumvault/init', { accountIndex: -1 })).rejects.toThrow(/account index/)
        await expect(facade().dispatch('quantumvault/init', { accountIndex: 101 })).rejects.toThrow(/account index/)
    })

    it('rekey sweeps every UTXO + holding into the NEXT index lock, then switches the session vault', async () => {
        await seedVault()
        /* The vault holds: one spendable BCH UTXO + one token holding. */
        cluster.request.mockImplementation(async () => [
            { tx_hash: 'ddd', tx_pos: 0, value: 50000, height: 703 },
            { tx_hash: 'eee', tx_pos: 1, value: 40000, height: 704, token_data: { category: 'ab'.repeat(32), amount: '1000' } },
        ])
        /* The account-aware derivation: index 1 = the distinct re-key lock. */
        deriveMock.mockImplementation(({ account }) => (account === 1 ? fakeKeysV1V5 : fakeKeysV5))
        withdrawV5Mock.mockClear()
        broadcastSeq = 0
        cluster.broadcast.mockImplementation(async () => `sweep-txid-${++broadcastSeq}`)

        const result = await facade().dispatch('quantumvault/rekey')

        /* The next index's vault was derived (same seed, account 1). */
        expect(deriveMock).toHaveBeenLastCalledWith({ entropyHex: ENTROPY_HEX, network: 'mainnet', account: 1 })

        /* One two-lock withdrawal per vault UTXO — the BCH leg pays the new
           lock IN FULL (no re-vault output to the old lock). The sweeps ride
           the v5 rail; the new lock is the FLAG template's (v5). */
        expect(withdrawV5Mock).toHaveBeenCalledTimes(2)
        const bchCall = withdrawV5Mock.mock.calls[0][0]
        expect(bchCall.vaultUtxo.txid).toBe('ddd')
        expect(bchCall.vaultUtxo.lockingBytecode).toEqual(fakeKeysV5.v5.vaultLock)
        expect(bchCall.outputs).toEqual([{ satoshis: 50000 - QV_V5_WITHDRAW_FEE, lockingBytecode: fakeKeysV1V5.v5.vaultLock }])
        /* The token holding rides WITH its sats to the new lock (the payload
           moves — never burned, never left behind). */
        const tokenCall = withdrawV5Mock.mock.calls[1][0]
        expect(tokenCall.vaultUtxo.txid).toBe('eee')
        expect(tokenCall.vaultUtxo.token.amount).toBe(1000n)
        expect(tokenCall.outputs).toEqual([
            { satoshis: 40000 - QV_V5_WITHDRAW_FEE, lockingBytecode: fakeKeysV1V5.v5.vaultLock, token: tokenCall.vaultUtxo.token },
        ])

        /* Every sweep was VM-gated before its broadcast. */
        expect(verifyGate).toHaveBeenCalledTimes(2)
        expect(cluster.broadcast).toHaveBeenCalledTimes(2)

        /* The session vault switched to index 1 (and re-scanned). */
        expect(facade().state.quantumvault.accountIndex).toBe(1)
        expect(result).toEqual({ nextIndex: 1, txids: ['sweep-txid-1', 'sweep-txid-2'], skipped: 0 })
        /* The last broadcast is on the record. */
        expect(facade().state.quantumvault.lastTxid).toBe('sweep-txid-2')
    })

    it('rekey honestly refuses an empty vault + skips dust UTXOs (counted, never broadcast)', async () => {
        await seedVault()
        /* Empty: nothing to re-key. */
        await expect(facade().dispatch('quantumvault/rekey')).rejects.toThrow(/nothing to re-key/)

        /* A dust-only vault sweeps NOTHING — and the session vault is NOT
           switched (the dust stays visible behind the panel it lives on). */
        cluster.request.mockImplementation(async () => [
            { tx_hash: 'dust', tx_pos: 0, value: 500, height: 705 },
        ])
        deriveMock.mockImplementation(({ account }) => (account === 1 ? fakeKeysV1V5 : fakeKeysV5))
        await expect(facade().dispatch('quantumvault/rekey')).rejects.toThrow(/Nothing could be swept/)
        expect(withdrawV5Mock).not.toHaveBeenCalled()
        expect(cluster.broadcast).not.toHaveBeenCalled()
        expect(facade().state.quantumvault.accountIndex).toBe(0)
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

    /* ── v5: the template flag + the scan-probe binding + the template
       dispatch (the rev-5.0 port — the flag stays 'rev3' until the chipnet
       acceptance; the finance-rail discipline). ───────────────────── */

    it('the template flag is v5 (the one-constant release, post-acceptance) + the fees are pinned', () => {
        /* THE FLIP: the chipnet acceptance PASSED (2026-12-17) — the v5
           template is the product default. The rev-3.0 rail stays fully
           spendable (the scan-probe binding). */
        expect(QV_TEMPLATE).toBe('v5')
        /* The v5 byte-oracle: the 9,780-B hybrid unlock in its 9,895-B
           1-in/2-out tx; the 9,644-B escape in its 9,727-B 1-in/1-out —
           both at the 1.15 sat/B rate the rev-3.0 constants measured. */
        expect(QV_V5_WITHDRAW_FEE).toBe(11380)
        expect(QV_V5_ESCAPE_FEE).toBe(11187)
    })

    it('init binds the flag template\'s params (v5 by default; the rev-3.0 params still ride at the keyset top level)', async () => {
        await seedVault()
        const state = facade().state.quantumvault
        expect(state.template).toBe('v5')
        expect(state.params.routerB).toBeTruthy()
        expect(state.params.prevoutB).toBeTruthy()
        /* The shared-keyset property: the rev-3.0 params rode the SAME
           derivation (no second SLH keygen pass) — the legacy rail stays
           derivable for the probe. */
        expect(state.keys.router).toBeTruthy()
        expect(state.keys.vaultLock).not.toEqual(state.params.vaultLock)
    })

    it('the scan probe: an empty scan at the flag\'s lock binds the session to the OTHER template\'s funded lock', async () => {
        await seedVault()
        /* Post-flip the flag's (v5) lock scans EMPTY; the rev-3.0 lock
           holds the pre-flip funds — the session BOUNDS to rev3 (the
           migration seam: the legacy vaults never orphan). The scripthash
           call order: the v5 lock first, then the probe. */
        cluster.request.mockImplementation(async (method, scripthash) => {
            const rev3Hash = await rev3Scripthash()
            if (scripthash === rev3Hash) {
                return [{ tx_hash: 'legacy-in', tx_pos: 0, value: 40000, height: 900 }]
            }
            return []
        })

        const utxos = await facade().dispatch('quantumvault/scanVaultUtxos')

        expect(utxos).toEqual([{ txid: 'legacy-in', vout: 0, satoshis: 40000, height: 900 }])
        const state = facade().state.quantumvault
        /* The session BOUND to rev3 — the migration seam (a rev-3.0 vault
           stays spendable after the flag flip). */
        expect(state.template).toBe('rev3')
        expect(state.params.router).toBeTruthy()
        expect(state.params.vaultLock).toEqual(fakeKeys.vaultLock)
        expect(facade().getters['quantumvault/vaultTemplate']).toBe('rev3')
    })

    it('a v5 session withdraws through the v5 wire (the router_b/prevout_b shell + the v5 fee)', async () => {
        await seedVault()
        /* (Post-flip the session is v5 by default — the explicit binding
           stays for the record.) */
        facade().commit('quantumvault/SET_TEMPLATE', {
            template: 'v5',
            params: fakeKeysV5.v5,
        })
        seedUtxos([{ txid: 'v5-a', vout: 0, satoshis: 60000, height: 900 }])

        await facade().dispatch('quantumvault/withdraw', { satoshis: 20000, recipientAddress: RECIPIENT })

        /* The rev-3.0 builder was NOT called. */
        expect(withdrawMock).not.toHaveBeenCalled()
        const [args] = withdrawV5Mock.mock.calls[0]
        expect(args.routerB).toEqual(fakeKeysV5.v5.routerB)
        expect(args.prevoutB).toEqual(fakeKeysV5.v5.prevoutB)
        expect(args.vaultUtxo.lockingBytecode).toEqual(fakeKeysV5.v5.vaultLock)
        /* The re-vaulted remainder carries the V5 byte-oracle fee. */
        expect(args.outputs[1].satoshis).toBe(60000 - 20000 - QV_V5_WITHDRAW_FEE)
        expect(verifyGate).toHaveBeenCalled()
        expect(cluster.broadcast).toHaveBeenCalledWith('00ffdead')
    })

    it('a v5 escape sweeps a HOLDING whole (sats AND payload to the recipient — the token-aware Mode-1 path)', async () => {
        await seedVault()
        facade().commit('quantumvault/SET_TEMPLATE', {
            template: 'v5',
            params: fakeKeysV5.v5,
        })
        seedUtxos([{ txid: 'v5-bch', vout: 0, satoshis: 12000, height: 900 }])
        facade().commit('quantumvault/SET_HOLDINGS', [{
            txid: 'v5-tok',
            vout: 1,
            satoshis: 40000,
            height: 900,
            categoryHex: 'ab'.repeat(32),
            amount: 4321n,
            token: { category: Uint8Array.from({ length: 32 }, () => 0xab), amount: 4321n },
            nft: null,
        }])

        await facade().dispatch('quantumvault/escape', {
            recipientAddress: RECIPIENT,
            holdingTxid: 'v5-tok',
            holdingVout: 1,
        })

        expect(escapeMock).not.toHaveBeenCalled()
        const [args] = escapeV5Mock.mock.calls[0]
        expect(args.vaultUtxo.token.amount).toBe(4321n)
        expect(args.routerB).toEqual(fakeKeysV5.v5.routerB)
        /* The WHOLE exit: the payout carries sats AND the payload. */
        expect(args.outputs[0].satoshis).toBe(40000 - QV_V5_ESCAPE_FEE)
        expect(args.outputs[0].token.amount).toBe(4321n)
        expect(verifyGate).toHaveBeenCalled()
        expect(cluster.broadcast).toHaveBeenCalledWith('00ffdead')
    })

    it('a rev3 session still refuses a holdings escape honestly (the token-blind upstream rail)', async () => {
        await seedVault()
        /* Post-flip the default rail is v5 — bind the LEGACY rail
           explicitly (the probe's other side of the seam). */
        facade().commit('quantumvault/SET_TEMPLATE', {
            template: 'rev3',
            params: {
                router: fakeKeys.router,
                vaultLock: fakeKeys.vaultLock,
                compoundPk: fakeKeys.compoundPk,
                compoundPkHash: fakeKeys.compoundPkHash,
                escPkHash: fakeKeys.escPkHash,
                lockingType: fakeKeys.lockingType,
            },
        })
        seedUtxos([{ txid: 'bch-a', vout: 0, satoshis: 12000, height: 900 }])
        facade().commit('quantumvault/SET_HOLDINGS', [{
            txid: 'tok-a',
            vout: 0,
            satoshis: 40000,
            height: 900,
            categoryHex: 'ab'.repeat(32),
            amount: 7n,
            token: { category: Uint8Array.from({ length: 32 }, () => 0xab), amount: 7n },
            nft: null,
        }])

        await expect(facade().dispatch('quantumvault/escape', {
            recipientAddress: RECIPIENT,
            holdingTxid: 'tok-a',
            holdingVout: 0,
        })).rejects.toThrow(/token-blind/)
        expect(escapeMock).not.toHaveBeenCalled()
        expect(escapeV5Mock).not.toHaveBeenCalled()
        expect(cluster.broadcast).not.toHaveBeenCalled()
    })

    it('a re-key sweeps through the session\'s rail and lands the funds at the FLAG template\'s next lock', async () => {
        /* Post-flip: a v5 session re-keys into the v5 flag's next lock (the
           steady state); a LEGACY rev-3.0 session (probe-bound) re-keys
           across the template boundary INTO v5 — the migration seam, both
           sides proven on chain in the acceptance. */
        deriveMock.mockImplementation((args) => args?.account === 1 ? fakeKeysV1V5 : fakeKeysV5)
        await seedVault()
        facade().commit('quantumvault/SET_TEMPLATE', {
            template: 'v5',
            params: fakeKeysV5.v5,
        })
        /* The scan inside the re-key finds the vault UTXO at the session's
           (v5) lock — seeded through the cluster mock (the re-key always
           re-scans first, never a stale list). */
        cluster.request.mockImplementation(async () => [
            { tx_hash: 'v5-a', tx_pos: 0, value: 60000, height: 900 },
        ])

        await facade().dispatch('quantumvault/rekey')

        expect(withdrawMock).not.toHaveBeenCalled()
        const [args] = withdrawV5Mock.mock.calls[0]
        expect(args.routerB).toEqual(fakeKeysV5.v5.routerB)
        /* The sweep's output lock is the NEXT index's FLAG-template lock. */
        expect(args.outputs[0].lockingBytecode).toEqual(fakeKeysV1V5.v5.vaultLock)
        /* The v5 fee rode the sweep. */
        expect(args.outputs[0].satoshis).toBe(60000 - QV_V5_WITHDRAW_FEE)
        expect(verifyGate).toHaveBeenCalled()
        expect(cluster.broadcast).toHaveBeenCalledWith('00ffdead')
    })

    /* ── v2: the CashToken holdings flows ──────────────────────────────── */

    it('createVault moves ALL the wallet\'s fungible units of the category into the vault (the token deposit)', async () => {
        await seedVault()
        const CATEGORY = 'ef'.repeat(32)
        cluster.getUtxosWithTokens.mockImplementation(async () => [
            { tx_hash: 'plain-1', tx_pos: 0, value: 60000 },
            { tx_hash: 'tok-a', tx_pos: 1, value: 5000, token_data: { category: CATEGORY, amount: '700' } },
            { tx_hash: 'tok-b', tx_pos: 2, value: 5000, token_data: { category: CATEGORY, amount: '300' } },
            { tx_hash: 'other', tx_pos: 3, value: 5000, token_data: { category: '99'.repeat(32), amount: '50' } },
        ])

        await facade().dispatch('quantumvault/createVault', { satoshis: 20000, tokenCategoryHex: CATEGORY })

        const [fundArgs] = fundMock.mock.calls[0]
        /* The two category inputs ride along (the OTHER category is never
           spent) + the plain UTXOs cover the deposit + fee. */
        const tokenInputs = fundArgs.fundingUtxos.filter((u) => u.token)
        expect(tokenInputs).toHaveLength(2)
        const total = tokenInputs.reduce((sum, u) => sum + u.token.amount, 0n)
        expect(total).toBe(1000n)
        /* Each token input carries the libauth-shaped token (the sighash
           sourceOutputs need it or the input NULLFAILs). */
        expect(tokenInputs[0].token.category).toHaveLength(32)
        expect(tokenInputs[0].token.amount).toBe(700n)
        /* The vault output carries the AGGREGATED token + the deposit sats. */
        const [vaultOut] = fundArgs.outputs.filter((o) => o.lockingBytecode === fakeKeysV5.v5.vaultLock)
        expect(vaultOut.token.amount).toBe(1000n)
        expect(vaultOut.token.category).toHaveLength(32)
        expect(vaultOut.satoshis).toBe(20000)
        expect(cluster.broadcast).toHaveBeenCalledWith('00ffdead')
    })

    it('createVault REFUSES a token deposit carrying NFTs (the burn-guard census — never silently skipped)', async () => {
        await seedVault()
        const CATEGORY = 'ef'.repeat(32)
        cluster.getUtxosWithTokens.mockImplementation(async () => [
            { tx_hash: 'plain-1', tx_pos: 0, value: 60000 },
            { tx_hash: 'tok-a', tx_pos: 1, value: 5000, token_data: { category: CATEGORY, amount: '700' } },
            { tx_hash: 'nft-1', tx_pos: 2, value: 5000, token_data: { category: CATEGORY, amount: '0', nft: { capability: 'mutable', commitment: 'aa' } } },
        ])

        await expect(facade().dispatch('quantumvault/createVault', { satoshis: 20000, tokenCategoryHex: CATEGORY }))
            .rejects.toThrow(/NFT-carrying/)
        expect(cluster.broadcast).not.toHaveBeenCalled()
        expect(fundMock).not.toHaveBeenCalled()
    })

    it('createVault validates the category parameter (64 hex chars)', async () => {
        await seedVault()
        await expect(facade().dispatch('quantumvault/createVault', { satoshis: 20000, tokenCategoryHex: 'not-hex' }))
            .rejects.toThrow(/32-byte hex/)
        /* A token deposit also needs the 1,000-sat carrier minimum. */
        await expect(facade().dispatch('quantumvault/createVault', { satoshis: 800, tokenCategoryHex: 'ef'.repeat(32) }))
            .rejects.toThrow(/1,000 satoshis/)
    })

    it('withdraw with a HOLDINGS target spends the token UTXO through the two-lock spend (the token exit path)', async () => {
        await seedVault()
        const CATEGORY = 'ab'.repeat(32)
        cluster.request.mockImplementation(async () => [
            { tx_hash: 'vault-tok', tx_pos: 0, value: 40000, height: 700, token_data: { category: CATEGORY, amount: '4321' } },
        ])
        await facade().dispatch('quantumvault/scanVaultUtxos')
        expect(facade().state.quantumvault.holdings).toHaveLength(1)

        await facade().dispatch('quantumvault/withdraw', { satoshis: 20000, recipientAddress: RECIPIENT, holdingTxid: 'vault-tok', holdingVout: 0 })

        const [args] = withdrawV5Mock.mock.calls[0]
        expect(args.vaultUtxo.txid).toBe('vault-tok')
        expect(args.vaultUtxo.satoshis).toBe(40000)
        /* The token rides the source (the BIP143 sighash covers the prefix). */
        expect(args.vaultUtxo.token.amount).toBe(4321n)
        expect(args.vaultUtxo.token.category).toHaveLength(32)
        /* The payout is plain BCH; the RE-VAULTED remainder carries the full
           token payload — never burned, never sent to the recipient. */
        const [payout, reVault] = args.outputs
        expect(payout.satoshis).toBe(20000)
        expect(payout.token).toBeUndefined()
        expect(reVault.satoshis).toBe(40000 - 20000 - QV_V5_WITHDRAW_FEE)
        expect(reVault.token.amount).toBe(4321n)
        expect(reVault.lockingBytecode).toEqual(fakeKeysV5.v5.vaultLock)
        expect(verifyGate).toHaveBeenCalled()
        expect(cluster.broadcast).toHaveBeenCalledWith('00ffdead')
    })

    it('withdraw of a holding enforces the 1,000-sat token-carrier minimum on the re-vaulted remainder (a clear error, never a burn)', async () => {
        await seedVault()
        cluster.request.mockImplementation(async () => [
            { tx_hash: 'tok-tight', tx_pos: 0, value: 40000, height: 700, token_data: { category: 'ab'.repeat(32), amount: '1' } },
        ])
        await facade().dispatch('quantumvault/scanVaultUtxos')

        /* 40000 - 28500 - 11380 = 120 < 1000: the re-vault could not carry the
           tokens at the carrier minimum. */
        await expect(facade().dispatch('quantumvault/withdraw', { satoshis: 28500, recipientAddress: RECIPIENT, holdingTxid: 'tok-tight', holdingVout: 0 }))
            .rejects.toThrow(/token-carrying output needs/)
        expect(withdrawV5Mock).not.toHaveBeenCalled()
    })

    it('the LEGACY rev-3.0 escape REFUSES a holdings target honestly (the pinned on-chain commitment builder is token-blind)', async () => {
        await seedVault()
        /* Post-flip the default rail is v5 (whose escape is token-aware) —
           bind the LEGACY rail for its refusal pin. */
        facade().commit('quantumvault/SET_TEMPLATE', {
            template: 'rev3',
            params: {
                router: fakeKeys.router,
                vaultLock: fakeKeys.vaultLock,
                compoundPk: fakeKeys.compoundPk,
                compoundPkHash: fakeKeys.compoundPkHash,
                escPkHash: fakeKeys.escPkHash,
                lockingType: fakeKeys.lockingType,
            },
        })
        cluster.request.mockImplementation(async () => [
            { tx_hash: 'vault-tok', tx_pos: 0, value: 40000, height: 700, token_data: { category: 'ab'.repeat(32), amount: '4321' } },
        ])
        await facade().dispatch('quantumvault/scanVaultUtxos')

        await expect(facade().dispatch('quantumvault/escape', { recipientAddress: RECIPIENT, holdingTxid: 'vault-tok', holdingVout: 0 }))
            .rejects.toThrow(/token-blind/)
        expect(escapeMock).not.toHaveBeenCalled()
        expect(escapeV5Mock).not.toHaveBeenCalled()
        expect(cluster.broadcast).not.toHaveBeenCalled()
    })

    it('escape of an unknown holding outpoint re-scans then fails honestly', async () => {
        await seedVault()
        cluster.request.mockImplementation(async () => [])
        await facade().dispatch('quantumvault/scanVaultUtxos')

        await expect(facade().dispatch('quantumvault/escape', { recipientAddress: RECIPIENT, holdingTxid: 'nope', holdingVout: 0 }))
            .rejects.toThrow(/not in the vault scan/)
        expect(escapeV5Mock).not.toHaveBeenCalled()
    })

    it('holdings are NEVER in the withdrawal selection pool (the latent-burn regression)', async () => {
        await seedVault()
        const CATEGORY = 'ab'.repeat(32)
        cluster.request.mockImplementation(async () => [
            { tx_hash: 'vault-a', tx_pos: 0, value: 40000, height: 700 },
            { tx_hash: 'tok-big', tx_pos: 1, value: 900000, height: 700, token_data: { category: CATEGORY, amount: '500' } },
        ])
        await facade().dispatch('quantumvault/scanVaultUtxos')

        /* A withdrawal of the FULL BCH balance must NOT select the big token
           UTXO even though it is the largest — v1 would have (token_data was
           stripped by Fulcrum without include_tokens). */
        await facade().dispatch('quantumvault/withdraw', { satoshis: 20000, recipientAddress: RECIPIENT })
        const [args] = withdrawV5Mock.mock.calls[0]
        expect(args.vaultUtxo.txid).toBe('vault-a')
        expect(args.vaultUtxo.satoshis).toBe(40000)
        expect(args.vaultUtxo.token).toBeUndefined()
        /* And the outputs carry NO token (nothing burned, nothing minted). */
        expect(args.outputs.every((o) => o.token === undefined)).toBe(true)
    })
})
