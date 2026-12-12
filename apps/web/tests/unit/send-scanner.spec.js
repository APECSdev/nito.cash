// apps/web/tests/unit/send-scanner.spec.js
//
// The Send view's camera fallback (audit A6, 2026-12-14): startScanner's
// catch block used to re-throw after setting cameraError ("GlitchTip
// alert"), so EVERY camera-less device (a desktop without a webcam, a
// denied permission, headless) logged an UNCAUGHT pageerror while the
// graceful cameraError fallback had already handled the UX. The spec pins
// the fixed contract: a failing QrScanner.start() resolves cleanly with
// cameraError = true — no rethrow, no unhandled rejection.
//
// The qr-scanner lib is mocked at its module boundary (the real camera
// path is the mobile QA pass); the rest of the view boots on the real
// store facade (the send-assets harness pattern).

import { shallowMount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import msgpack from 'msgpack-lite'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const { cluster, getClusterMock, qrStartMock } = vi.hoisted(() => ({
    cluster: {
        getBalance: vi.fn(async () => ({ confirmed: 1000, unconfirmed: 0 })),
        getHistory: vi.fn(async () => []),
        verboseGetTransaction: vi.fn(async () => ({})),
        getUtxosWithTokens: vi.fn(async () => []),
        subscribeAddresses: vi.fn(async () => {}),
        unsubscribeAddresses: vi.fn(async () => {}),
    },
    getClusterMock: vi.fn(),
    /* The library's start(): REJECTS with the exact headless-camera error
       the live audit saw ("Camera not found."). */
    qrStartMock: vi.fn(async () => { throw new Error('Camera not found.') }),
}))

vi.mock('@/lib/bch/provider.js', () => ({
    getCluster: getClusterMock,
    closeAllClusters: vi.fn(async () => {}),
    ElectrumMethods: {},
    FulcrumCluster: class {},
}))

vi.mock('@/lib/solana.js', () => ({
    SOLANA_RPC: 'https://rpc.test',
    solanaAccountFromEntropy: () => ({ address: 'So1', publicKey: new Uint8Array(32), privateKey: new Uint8Array(32) }),
    fetchSolBalance: vi.fn(async () => 0),
}))

vi.mock('qr-scanner', () => ({
    default: class FailingQrScanner {
        constructor() { this.start = qrStartMock; this.stop = vi.fn(); this.destroy = vi.fn() }
    },
}))

/* The Aleo lib mocks (the wasm-backed edges stubbed — the same boundary as
   send-assets.spec; only the camera path is under test here). */
vi.mock('@/lib/aleo/account.js', async () => {
    const real = await vi.importActual('@/lib/aleo/account.js')
    return { ...real, deriveAleoAccount: vi.fn(async () => null) }
})
vi.mock('@/lib/aleo/scan.js', () => ({ scanAleoCredits: vi.fn(async () => []), scanUsdcxRecords: vi.fn(async () => []) }))

import Send from '@/views/Send.vue'
import { StoreCompatPlugin, ensureStoreFacade, useStore, getStoreFacade } from '@/store/index.js'

const ENTROPY = 'ab'.repeat(32)

const bootStore = () => {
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
    return store
}

const mountSend = () => shallowMount(Send, {
    global: {
        mocks: {
            $store: getStoreFacade(),
            $router: { push: vi.fn(), replace: vi.fn(), back: vi.fn() },
            $route: { params: {}, query: {} },
            $t: (k) => k,
        },
        stubs: {
            Address: true, Amount: true, Animation: true, svgicon: true, Toggle: true, Dropdown: true,
            Spinner: true, Tabs: true, Footer: { template: '<footer><slot /></footer>' },
            Header: { template: '<header><slot /></header>' },
            Modal: { template: '<div><slot /></div>' },
            Popup: { template: '<div><slot /></div>' },
        },
    },
})

describe('views/Send — the camera-less fallback (audit A6)', () => {
    beforeEach(() => {
        /* mediaDevices PRESENT (so startScanner takes the scanner path and
           the failure comes from QrScanner.start itself — the headless
           chrome case the live audit caught). */
        navigator.mediaDevices = { getUserMedia: async () => ({ getTracks: () => [] }) }
        qrStartMock.mockClear()
    })

    it('resolves cleanly + sets cameraError when the camera is missing (NO rethrow)', async () => {
        bootStore()
        const wrapper = mountSend()
        await new Promise((r) => setTimeout(r, 60))

        /* The OLD code re-threw here ("GlitchTip alert") — an uncaught
           pageerror on every camera-less device. The fixed contract: the
           call RESOLVES, cameraError flips true (the manual-address
           fallback UI), and the scanner was actually attempted. */
        await expect(wrapper.vm.startScanner()).resolves.toBeUndefined()
        expect(wrapper.vm.cameraError).toBe(true)
        expect(qrStartMock).toHaveBeenCalled()
    })

    it('takes the no-getUserMedia branch gracefully (the jsdom default case)', async () => {
        bootStore()
        delete navigator.mediaDevices
        const wrapper = mountSend()
        await new Promise((r) => setTimeout(r, 60))

        /* No mediaDevices at all: cameraError flips WITHOUT even
           constructing the scanner. */
        await expect(wrapper.vm.startScanner()).resolves.toBeUndefined()
        expect(wrapper.vm.cameraError).toBe(true)
        expect(qrStartMock).not.toHaveBeenCalled()
    })
})
