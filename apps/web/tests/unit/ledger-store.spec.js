// apps/web/tests/unit/ledger-store.spec.js
//
// The Ledger (BCH) session store module (store/modules/ledger.js): the
// transport-support init, the connect flow (address derivation ON DEVICE +
// the balance read), the chipnet path branch, the on-device verify, the
// send wiring, the disconnect hygiene — and that the module is SESSION-
// ONLY (persist.omit carries `ledger`: nothing survives a page reload).
//
// Same real-facade store mount pattern as the metamask suite; the Ledger
// adapter is mocked at the module boundary.

import { createPinia, setActivePinia } from 'pinia'
import { nextTick } from 'vue'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { useStore, StoreCompatPlugin, ensureStoreFacade, getStoreFacade } from '@/store'
import piniaPersist from 'pinia-plugin-persistedstate'

/* ── The adapter boundary mock (hoisted for the factory) ── */

const { adapterInstance, fetchTokenBalances } = vi.hoisted(() => ({
    adapterInstance: {
        connect: vi.fn(),
        disconnect: vi.fn(),
        getAddress: vi.fn(),
    },
    fetchTokenBalances: vi.fn(),
}))

adapterInstance.connect.mockImplementation(async () => {})
adapterInstance.disconnect.mockImplementation(async () => {})
adapterInstance.getAddress.mockImplementation(async (path, opts) => {
    if (opts?.verify) {
        return { path, address: 'bitcoincash:qverify', publicKey: '02ff' }
    }

    return { path, address: 'bitcoincash:qledgerdevice', publicKey: '02aa' }
})

vi.mock('@/lib/hardware/ledger.js', () => ({
    LedgerHardwareWallet: class {
        connect = adapterInstance.connect
        disconnect = adapterInstance.disconnect
        getAddress = adapterInstance.getAddress
    },
}))

vi.mock('@/lib/hardware/ledger-send.js', () => ({
    sendBchFromLedger: vi.fn(async () => ({ txid: 'txid123', feeSatoshis: 1000n })),
    fetchTokenBalances: (...a) => fetchTokenBalances(...a),
    selectInputs: vi.fn(),
    estimateFeeSatoshis: vi.fn(),
}))

fetchTokenBalances.mockImplementation(async () => [])

const { cluster, getClusterMock } = vi.hoisted(() => ({
    cluster: { getBalance: vi.fn(async () => ({ confirmed: 123456, unconfirmed: 0 })) },
    getClusterMock: vi.fn(async () => cluster),
}))

vi.mock('@/lib/bch/provider.js', () => ({ getCluster: (...a) => getClusterMock(...a) }))

/* ── The real store (the repo's standard facade pattern) ── */

describe('store/modules/ledger — the hardware session', () => {
    beforeEach(() => {
        vi.clearAllMocks()
        window.localStorage.clear()
        delete globalThis.__nito_store_facade__
        delete navigator.usb

        const pinia = createPinia()

        pinia._a = {}
        pinia.use(StoreCompatPlugin)
        /* Register the persist plugin too (pinia defers plugins until an
           app exists; _a satisfies that) so the persistence test is real
           (the aleo-store pattern). */
        pinia.use(piniaPersist)
        setActivePinia(pinia)
        ensureStoreFacade(useStore())
    })

    const facade = () => getStoreFacade()

    it('init detects the browser transport support', () => {
        /* jsdom: no WebHID/WebUSB by default. */
        expect(facade().dispatch('ledger/init')).toBe(false)
        expect(facade().state.ledger.supported).toBe(false)

        navigator.usb = { requestDevice() {} }

        expect(facade().dispatch('ledger/init')).toBe(true)
        expect(facade().state.ledger.supported).toBe(true)
    })

    it('connects: derives the account on device and reads the balance', async () => {
        const address = await facade().dispatch('ledger/connect')

        expect(adapterInstance.connect).toHaveBeenCalled()
        expect(adapterInstance.getAddress).toHaveBeenCalledWith("m/44'/145'/0'/0/0", { verify: false })
        expect(address).toBe('bitcoincash:qledgerdevice')
        expect(facade().state.ledger.connected).toBe(true)
        expect(facade().state.ledger.address).toBe('bitcoincash:qledgerdevice')
        expect(facade().state.ledger.publicKey).toBe('02aa')
        expect(facade().state.ledger.path).toBe("m/44'/145'/0'/0/0")
        expect(facade().state.ledger.balance).toBe('0.00123456')
        expect(facade().state.ledger.balanceSatoshis).toBe(123456)
    })

    it('reads the grouped token holdings on connect (READ-ONLY state)', async () => {
        fetchTokenBalances.mockResolvedValueOnce([
            { category: '050b5934bea9a7713e842371d8fb233b14f5596b', amount: 1000n, utxoCount: 1 },
        ])

        await facade().dispatch('ledger/connect')

        expect(fetchTokenBalances).toHaveBeenCalledWith({
            networkId: 'mainnet',
            address: 'bitcoincash:qledgerdevice',
        })
        expect(facade().state.ledger.tokens).toEqual([
            { category: '050b5934bea9a7713e842371d8fb233b14f5596b', amount: 1000n, utxoCount: 1 },
        ])
    })

    it('refreshTokens is a no-op before a connection and resets to [] on disconnect', async () => {
        /* No session: returns [] without touching the cluster. */
        expect(await facade().dispatch('ledger/refreshTokens')).toEqual([])
        expect(fetchTokenBalances).not.toHaveBeenCalled()

        await facade().dispatch('ledger/connect')
        facade().state.ledger.tokens = [{ category: 'cafe', amount: 5n, utxoCount: 1 }]

        await facade().dispatch('ledger/disconnect')

        expect(facade().state.ledger.tokens).toEqual([])
    })

    it('derives the chipnet path when the network switch says chipnet', async () => {
        facade().commit('profile/setNetwork', 'chipnet')

        await facade().dispatch('ledger/connect')

        expect(adapterInstance.getAddress).toHaveBeenCalledWith("m/44'/1'/0'/0/0", expect.anything())
    })

    it('propagates connect failures (no silent phantom sessions)', async () => {
        adapterInstance.connect.mockRejectedValueOnce(new Error('No device selected'))

        await expect(facade().dispatch('ledger/connect')).rejects.toThrow(/No device selected/)
        expect(facade().state.ledger.connected).toBe(false)
    })

    it('verifies the address ON DEVICE and refuses a mismatch', async () => {
        await facade().dispatch('ledger/connect')

        await expect(facade().dispatch('ledger/verifyOnDevice')).rejects.toThrow(/DIFFERENT address/)
        expect(adapterInstance.getAddress).toHaveBeenLastCalledWith("m/44'/145'/0'/0/0", { verify: true })
    })

    it('sends through the wired builder with the session account', async () => {
        await facade().dispatch('ledger/connect')

        const { sendBchFromLedger } = await import('@/lib/hardware/ledger-send.js')

        const result = await facade().dispatch('ledger/sendBch', {
            toAddress: 'bitcoincash:qpv4n2kyy6w8n50n3xx4ty8etxekksuqnu44erzapf',
            amountSatoshis: 5000n,
        })

        expect(sendBchFromLedger).toHaveBeenCalledWith(expect.objectContaining({
            address: 'bitcoincash:qledgerdevice',
            derivationPath: "m/44'/145'/0'/0/0",
            toAddress: 'bitcoincash:qpv4n2kyy6w8n50n3xx4ty8etxekksuqnu44erzapf',
            amountSatoshis: 5000n,
        }))
        expect(result.txid).toBe('txid123')
    })

    it('refuses to send before a connection exists', async () => {
        await expect(facade().dispatch('ledger/sendBch', { toAddress: 'x', amountSatoshis: 1n }))
            .rejects.toThrow(/not connected/)
    })

    it('disconnects: closes the transport and resets the session', async () => {
        await facade().dispatch('ledger/connect')

        await facade().dispatch('ledger/disconnect')

        expect(adapterInstance.disconnect).toHaveBeenCalled()
        expect(facade().state.ledger.connected).toBe(false)
        expect(facade().state.ledger.address).toBeNull()
        expect(facade().state.ledger.balance).toBeNull()
    })

    it('is SESSION-ONLY: the ledger key is omitted from persistence', async () => {
        await facade().dispatch('ledger/connect')

        /* Pinia store subscriptions flush asynchronously; let the persist
           write land before reading the raw storage key. */
        await nextTick()

        const raw = window.localStorage.getItem('vuex')

        expect(raw).toBeTruthy()

        const persisted = JSON.parse(raw)

        /* The whole module is omitted — a USB device cannot survive a
           reload, and a persisted "connected" would resurrect a phantom
           hardware session. */
        expect(persisted.ledger).toBeUndefined()
        expect(facade().state.ledger.connected).toBe(true)
    })
})
