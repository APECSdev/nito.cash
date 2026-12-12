/* Unit tests for the aleo store module (store/modules/aleo.js).
 *
 * The account derivation and the record scan are mocked at their module
 * boundaries; the real Pinia-backed facade is used so the namespaced
 * action/getter wiring is exercised (the cashaccount-store pattern). The
 * REAL SDK golden derivation lives in aleo-account.spec.js.
 */

import { beforeEach, describe, expect, it, vi } from 'vitest'
import { nextTick } from 'vue'
import { createPinia, setActivePinia } from 'pinia'

const { deriveMock, scanMock, creditsMock, buildMock, submitMock } = vi.hoisted(() => ({
    deriveMock: vi.fn(),
    scanMock: vi.fn(),
    creditsMock: vi.fn(),
    buildMock: vi.fn(),
    submitMock: vi.fn(),
}))

vi.mock('@/lib/aleo/account.js', async (importOriginal) => {
    /* Keep the PURE edges real; stub only the wasm-backed derivation. */
    const actual = await importOriginal()

    return { ...actual, deriveAleoAccount: deriveMock }
})

vi.mock('@/lib/aleo/send.js', async (importOriginal) => {
    /* Keep the PURE edges real (parseTokenRecord's regex parse — the
       record-selection tests exercise it); stub the wasm-backed build +
       broadcast. */
    const actual = await importOriginal()

    return {
        ...actual,
        buildUsdcxTransfer: buildMock,
        submitUsdcxTransaction: submitMock,
    }
})

vi.mock('@/lib/aleo/scan.js', () => ({
    scanUsdcxRecords: scanMock,
    scanAleoCredits: creditsMock,
    parseTokenRecords: vi.fn(),
}))

vi.mock('@/lib/bch/provider.js', () => ({
    getCluster: vi.fn(async () => ({})),
    closeAllClusters: vi.fn(async () => {}),
    ElectrumMethods: {},
    FulcrumCluster: class {},
}))

vi.mock('@/lib/solana.js', () => ({
    SOLANA_RPC: 'https://rpc.test',
    solanaAccountFromEntropy: () => ({ address: 'So1anaAddr', publicKey: new Uint8Array(32), privateKey: new Uint8Array(32) }),
    fetchSolBalance: vi.fn(async () => 0),
}))

import { useStore, StoreCompatPlugin, ensureStoreFacade } from '@/store'
import piniaPersist from 'pinia-plugin-persistedstate'

const ENTROPY = 'ab'.repeat(32)

const ACCOUNT = {
    privateKey: 'APrivateKey1test',
    viewKey: 'AViewKey1test',
    address: 'aleo1' + 'a'.repeat(58), /* 63 chars total */
}

let facade
let store

beforeEach(() => {
    delete globalThis.__nito_store_facade__
    window.localStorage.clear()

    const pinia = createPinia()
    pinia._a = {}
    pinia.use(StoreCompatPlugin)
    /* Register the persist plugin too (pinia defers plugins until an app
       exists; _a satisfies that) so the persistence test is real. */
    pinia.use(piniaPersist)
    setActivePinia(pinia)
    store = useStore()
    facade = ensureStoreFacade(store)

    deriveMock.mockReset()
    scanMock.mockReset()
})

describe('store/modules/aleo — initAleo (the session account derivation)', () => {
    it('derives the account from the wallet seed and exposes the getters', async () => {
        store.profile.ms = ENTROPY
        deriveMock.mockResolvedValue(ACCOUNT)

        const ok = await facade.dispatch('aleo/initAleo')

        expect(ok).toBe(true)
        /* Default (mainnet BCH) → the mainnet Aleo SDK build. */
        expect(deriveMock).toHaveBeenCalledWith(ENTROPY, 0, 'mainnet')
        expect(facade.getters['aleo/getAleoAddress']).toBe(ACCOUNT.address)
        expect(facade.getters['aleo/isAleoReady']).toBe(true)
        expect(facade.state.aleo.viewKey).toBe(ACCOUNT.viewKey)
        expect(facade.state.aleo.privateKey).toBe(ACCOUNT.privateKey)
    })

    it('is a no-op without a wallet seed (the unlockPool convention)', async () => {
        /* No profile.ms — nothing to derive from. */
        const ok = await facade.dispatch('aleo/initAleo')

        expect(ok).toBe(false)
        expect(deriveMock).not.toHaveBeenCalled()
        expect(facade.getters['aleo/isAleoReady']).toBe(false)
    })

    it('is idempotent within the session (no second wasm round)', async () => {
        store.profile.ms = ENTROPY
        deriveMock.mockResolvedValue(ACCOUNT)

        await facade.dispatch('aleo/initAleo')
        await facade.dispatch('aleo/initAleo')

        expect(deriveMock).toHaveBeenCalledTimes(1)
    })

    it('surfaces a derivation failure through displayError and stays not-ready', async () => {
        store.profile.ms = ENTROPY
        deriveMock.mockRejectedValue(new Error('wasm exploded'))

        const ok = await facade.dispatch('aleo/initAleo')

        expect(ok).toBe(false)
        expect(facade.getters['aleo/isAleoReady']).toBe(false)
        /* The error reached the global toast queue (system.em). */
        expect(facade.state.system.em).toContain('wasm exploded')
    })
})

describe('store/modules/aleo — scanUsdcx (the receive-side balance check)', () => {
    beforeEach(async () => {
        store.profile.ms = ENTROPY
        deriveMock.mockResolvedValue(ACCOUNT)
        await facade.dispatch('aleo/initAleo')
    })

    it('records the balance + record count from the scanner', async () => {
        scanMock.mockResolvedValue({ balanceMicro: '2500500', recordCount: 2 })

        const result = await facade.dispatch('aleo/scanUsdcx')

        expect(scanMock).toHaveBeenCalledWith({ viewKey: ACCOUNT.viewKey, address: ACCOUNT.address, network: 'mainnet' })
        expect(result.balanceMicro).toBe('2500500')
        expect(facade.getters['aleo/getUsdcxBalance']).toBe('2.50')
        expect(facade.state.aleo.recordCount).toBe(2)
        expect(facade.state.aleo.lastScan).not.toBeNull()
    })

    it('maps chipnet BCH to Aleo TESTNET (the chipnet pattern) and threads it through the scan', async () => {
        /* The BCH network toggle does a full-app reload, so the mapping is
           stable for a session — but assert both sides anyway. */
        expect(facade.getters['aleo/getAleoNetwork']).toBe('mainnet')
        expect(facade.getters['aleo/getAleoNetworkLabel']).toBe('Aleo Mainnet')

        store.profile.net = 'chipnet'

        expect(facade.getters['aleo/getAleoNetwork']).toBe('testnet')
        expect(facade.getters['aleo/getAleoNetworkLabel']).toBe('Aleo Testnet')

        /* The scan threads the network to the lib. */
        scanMock.mockResolvedValue({ balanceMicro: '0', recordCount: 0 })
        await facade.dispatch('aleo/scanUsdcx')

        expect(scanMock).toHaveBeenCalledWith({
            viewKey: ACCOUNT.viewKey,
            address: ACCOUNT.address,
            network: 'testnet',
        })
    })

    it('throws (not a silent no-op) before the account is initialized', async () => {
        facade.commit('aleo/setReset')

        await expect(facade.dispatch('aleo/scanUsdcx')).rejects.toThrow('not initialized')
    })

    it('rethrows a scan failure after displayError (the house pattern)', async () => {
        scanMock.mockRejectedValue(new Error('scanner down'))

        await expect(facade.dispatch('aleo/scanUsdcx')).rejects.toThrow('scanner down')

        expect(facade.state.system.em).toContain('scanner down')
    })

    it('drives the busy state through the scan', async () => {
        let resolveScan
        scanMock.mockReturnValue(new Promise((resolve) => { resolveScan = resolve }))

        const inFlight = facade.dispatch('aleo/scanUsdcx')

        /* Busy DURING the flight (the getter flips before the settle). */
        expect(facade.getters['aleo/isAleoBusy']).toBe(true)

        resolveScan({ balanceMicro: '0', recordCount: 0 })
        await inFlight

        expect(facade.getters['aleo/isAleoBusy']).toBe(false)
    })
})

describe('store/modules/aleo — sendUsdcx (the masked transfer pipeline)', () => {
    /* A valid 63-char aleo1 recipient. */
    const RECIPIENT = 'aleo1' + 'b'.repeat(58)

    /* Token record plaintexts (the scanner's `record_plaintext` format —
       the REAL parseTokenRecord parses these in the selection loop). */
    const record = (amountMicro) =>
        `{ owner: ${ACCOUNT.address}.private, amount: ${amountMicro}u128.private, _nonce: 1234group.public }`

    beforeEach(async () => {
        store.profile.ms = ENTROPY
        deriveMock.mockResolvedValue(ACCOUNT)
        await facade.dispatch('aleo/initAleo')

        scanMock.mockReset()
        creditsMock.mockReset()
        buildMock.mockReset()
        submitMock.mockReset()
    })

    it('runs the full pipeline: scan → select → prove → broadcast → notify', async () => {
        scanMock.mockResolvedValue({
            balanceMicro: '10000000',
            recordCount: 2,
            records: [
                { record_plaintext: record(4_000_000) },
                { record_plaintext: record(6_000_000) },
            ],
        })
        creditsMock.mockResolvedValue({ publicMicro: '8997696', privateMicro: '1000000', totalMicro: '9997696' })
        buildMock.mockResolvedValue({ transaction: { id: () => 'at1test' }, txid: 'at1test', bracket: null })
        submitMock.mockResolvedValue({ id: 'at1test' })

        const stages = []
        const result = await facade.dispatch('aleo/sendUsdcx', {
            recipient: RECIPIENT,
            amountMicro: 5_000_000n,
            onStage: (s) => stages.push(s),
        })

        /* The stages fired in order. */
        expect(stages).toEqual(['scanning', 'proving', 'broadcasting', 'sent'])

        /* The build got the LARGEST record that covers (6M — not the first
           listed 4M), the per-weight priority default, and the mirror mode. */
        expect(buildMock).toHaveBeenCalledWith({
            networkKey: 'mainnet',
            privateKey: ACCOUNT.privateKey,
            recipient: RECIPIENT,
            amountMicro: 5_000_000n,
            recordPlaintext: record(6_000_000),
            priorityFee: 3000,
        })

        expect(submitMock).toHaveBeenCalledWith({ networkKey: 'mainnet', transaction: { id: expect.any(Function) } })
        expect(result.txid).toBe('at1test')

        /* The success notification landed in the global queue. */
        expect(facade.state.system.nm).toContain('at1test')

        /* The send's own scan refreshed the balance state. */
        expect(facade.state.aleo.balanceMicro).toBe('10000000')
    })

    it('skips foreign-owned plaintexts and fails closed when NO record covers', async () => {
        scanMock.mockResolvedValue({
            balanceMicro: '4000000',
            recordCount: 2,
            records: [
                /* Owned, but too small to cover 5M. */
                { record_plaintext: record(4_000_000) },
                /* NOT ours — never a candidate input. */
                { record_plaintext: `{ owner: aleo1${'c'.repeat(58)}.private, amount: 9000000u128.private, _nonce: 1group.public }` },
                /* Not a Token plaintext — skipped, never a crash. */
                { record_plaintext: 'garbage' },
            ],
        })

        await expect(facade.dispatch('aleo/sendUsdcx', {
            recipient: RECIPIENT,
            amountMicro: 5_000_000n,
        })).rejects.toThrow('no single unspent record covers')

        /* The honest message names the largest OWNED record. */
        expect(facade.state.system.em).toContain('4000000')
        expect(buildMock).not.toHaveBeenCalled()
    })

    it('fails closed BEFORE the prove when the gas is below the floor', async () => {
        scanMock.mockResolvedValue({
            balanceMicro: '10000000',
            recordCount: 1,
            records: [{ record_plaintext: record(10_000_000) }],
        })
        creditsMock.mockResolvedValue({ publicMicro: '10000', privateMicro: '0', totalMicro: '10000' })

        await expect(facade.dispatch('aleo/sendUsdcx', {
            recipient: RECIPIENT,
            amountMicro: 1_000_000n,
        })).rejects.toThrow('not enough ALEO credits for gas')

        /* The multi-minute prove was NEVER started. */
        expect(buildMock).not.toHaveBeenCalled()
        /* But the credits state DID refresh (the honest side-effect). */
        expect(facade.state.aleo.creditsTotalMicro).toBe('10000')
        expect(facade.getters['aleo/getGasState']).toBe('insufficient')
    })

    it('PROCEEDS on a failed gas scan (the network fee check is the real guard)', async () => {
        scanMock.mockResolvedValue({
            balanceMicro: '10000000',
            recordCount: 1,
            records: [{ record_plaintext: record(10_000_000) }],
        })
        creditsMock.mockRejectedValue(new Error('mapping down'))
        buildMock.mockResolvedValue({ transaction: {}, txid: 'at1warn' })
        submitMock.mockResolvedValue({})

        const result = await facade.dispatch('aleo/sendUsdcx', {
            recipient: RECIPIENT,
            amountMicro: 1_000_000n,
        })

        expect(result.txid).toBe('at1warn')
        /* No displayError for the gas scan itself (only the console warn). */
        expect(facade.state.system.em).toBeNull()
    })

    it('throws (not a silent no-op) before the account is initialized', async () => {
        facade.commit('aleo/setReset')

        await expect(facade.dispatch('aleo/sendUsdcx', {
            recipient: RECIPIENT,
            amountMicro: 1_000_000n,
        })).rejects.toThrow('not initialized')
    })

    it('validates the recipient + amount client-side (never reaches the scan)', async () => {
        await expect(facade.dispatch('aleo/sendUsdcx', {
            recipient: 'not-an-aleo-address',
            amountMicro: 1_000_000n,
        })).rejects.toThrow('valid aleo1… recipient')

        await expect(facade.dispatch('aleo/sendUsdcx', {
            recipient: RECIPIENT,
            amountMicro: 0n,
        })).rejects.toThrow('positive micro-USDCx')

        await expect(facade.dispatch('aleo/sendUsdcx', {
            recipient: RECIPIENT,
            amountMicro: '1000' /* a string, not BigInt — rejected */,
        })).rejects.toThrow('positive micro-USDCx')

        expect(scanMock).not.toHaveBeenCalled()
    })

    it('rethrows a build/broadcast failure after displayError (the house pattern)', async () => {
        scanMock.mockResolvedValue({
            balanceMicro: '10000000',
            recordCount: 1,
            records: [{ record_plaintext: record(10_000_000) }],
        })
        creditsMock.mockResolvedValue({ publicMicro: '9997696', privateMicro: '0', totalMicro: '9997696' })
        buildMock.mockRejectedValue(new Error('wasm exploded mid-proof'))

        await expect(facade.dispatch('aleo/sendUsdcx', {
            recipient: RECIPIENT,
            amountMicro: 1_000_000n,
        })).rejects.toThrow('wasm exploded mid-proof')

        expect(facade.state.system.em).toContain('wasm exploded mid-proof')
        expect(submitMock).not.toHaveBeenCalled()
    })

    it('drives the busy state through the pipeline', async () => {
        let resolveBuild
        buildMock.mockReturnValue(new Promise((resolve) => { resolveBuild = resolve }))
        scanMock.mockResolvedValue({
            balanceMicro: '10000000',
            recordCount: 1,
            records: [{ record_plaintext: record(10_000_000) }],
        })
        creditsMock.mockResolvedValue({ publicMicro: '9997696', privateMicro: '0', totalMicro: '9997696' })

        const inFlight = facade.dispatch('aleo/sendUsdcx', {
            recipient: RECIPIENT,
            amountMicro: 1_000_000n,
        })

        /* Busy DURING the flight. */
        expect(facade.getters['aleo/isAleoBusy']).toBe(true)

        resolveBuild({ transaction: {}, txid: 'at1busy' })
        await inFlight

        expect(facade.getters['aleo/isAleoBusy']).toBe(false)
    })
})

describe('store/modules/aleo — resetAleo (the logout/teardown path)', () => {
    it('clears the session account + scan state', async () => {
        store.profile.ms = ENTROPY
        deriveMock.mockResolvedValue(ACCOUNT)
        await facade.dispatch('aleo/initAleo')

        scanMock.mockResolvedValue({ balanceMicro: '100', recordCount: 1 })
        await facade.dispatch('aleo/scanUsdcx')

        facade.commit('aleo/setReset')

        expect(facade.state.aleo.address).toBeNull()
        expect(facade.state.aleo.viewKey).toBeNull()
        expect(facade.state.aleo.privateKey).toBeNull()
        expect(facade.state.aleo.ready).toBe(false)
        expect(facade.state.aleo.balanceMicro).toBeNull()
        expect(facade.state.aleo.recordCount).toBeNull()
        expect(facade.state.aleo.lastScan).toBeNull()
    })

    it('carries NO persistence (the whole module is persist-omitted)', async () => {
        /* The omit list carries the whole `aleo` key — session-only by
           design (the account re-derives from the seed). Runtime check:
           nothing from this module lands in the persisted payload. */
        store.profile.ms = ENTROPY
        deriveMock.mockResolvedValue(ACCOUNT)
        await facade.dispatch('aleo/initAleo')

        /* Pinia store subscriptions flush asynchronously; let the persist
           write land before reading the raw storage key. */
        await nextTick()

        const raw = window.localStorage.getItem('vuex')
        const persisted = JSON.parse(raw)

        expect(persisted.aleo).toBeUndefined()
    })
})


describe('store/modules/aleo — fetchCredits (the ALEO gas balance + the gas-state getter)', () => {
    beforeEach(async () => {
        store.profile.ms = ENTROPY
        deriveMock.mockResolvedValue(ACCOUNT)
        await facade.dispatch('aleo/initAleo')
    })

    it('scans BOTH sides (public mapping + private records) and records the totals', async () => {
        creditsMock.mockResolvedValue({ publicMicro: '8997696', privateMicro: '1000000', recordCount: 1, totalMicro: '9997696' })

        const result = await facade.dispatch('aleo/fetchCredits')

        expect(creditsMock).toHaveBeenCalledWith({
            viewKey: ACCOUNT.viewKey,
            address: ACCOUNT.address,
            network: 'mainnet',
        })

        expect(result.totalMicro).toBe('9997696')
        expect(facade.state.aleo.creditsPublicMicro).toBe('8997696')
        expect(facade.state.aleo.creditsPrivateMicro).toBe('1000000')
        expect(facade.getters['aleo/getCreditsTotalMicro']).toBe('9997696')
    })

    it('classifies the gas state: unknown → insufficient → low → ok (the provisional thresholds)', async () => {
        /* unknown before any fetch. */
        expect(facade.getters['aleo/getGasState']).toBe('unknown')

        /* insufficient: 10,000 < 25,000 micro. */
        facade.commit('aleo/setCreditsScan', { publicMicro: '10000', privateMicro: '0', totalMicro: '10000' })
        expect(facade.getters['aleo/getGasState']).toBe('insufficient')

        /* low: 100,000 < 250,000 micro. */
        facade.commit('aleo/setCreditsScan', { publicMicro: '100000', privateMicro: '0', totalMicro: '100000' })
        expect(facade.getters['aleo/getGasState']).toBe('low')

        /* ok: the funded golden-account shape. */
        facade.commit('aleo/setCreditsScan', { publicMicro: '8997696', privateMicro: '1000000', totalMicro: '9997696' })
        expect(facade.getters['aleo/getGasState']).toBe('ok')
    })

    it('throws (not a silent no-op) before the account is initialized', async () => {
        facade.commit('aleo/setReset')

        await expect(facade.dispatch('aleo/fetchCredits')).rejects.toThrow('not initialized')
    })

    it('rethrows WITHOUT displayError (the aux-state deviation — a failed gas check never clobbers a real toast)', async () => {
        creditsMock.mockRejectedValue(new Error('mapping down'))

        await expect(facade.dispatch('aleo/fetchCredits')).rejects.toThrow('mapping down')

        expect(facade.state.system.em).toBeNull()
    })

    it('resetAleo clears the credits state', async () => {
        facade.commit('aleo/setCreditsScan', { publicMicro: '1', privateMicro: '2', totalMicro: '3' })

        facade.commit('aleo/setReset')

        expect(facade.state.aleo.creditsPublicMicro).toBeNull()
        expect(facade.state.aleo.creditsPrivateMicro).toBeNull()
        expect(facade.state.aleo.creditsTotalMicro).toBeNull()
        expect(facade.getters['aleo/getGasState']).toBe('unknown')
    })
})
