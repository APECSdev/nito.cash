// tests/unit/pool-multi6-wallet.spec.js — THE MULTI6 WALLET PANEL (the
// fee-from-pool generation): the panel renders from the REAL registry entry;
// in-pool BCH is a FIRST-CLASS number (the sentinel notes); the per-category
// token balances group by DISPLAY-order hex; the class picker drives the five
// classes; the registry gate hides the submit until the browser acceptance;
// and the FULL DISPATCH WIRING runs a real U (unshield) end-to-end through
// the store action with the libs mocked at their module boundary (the
// views.spec pattern): shape → witness → op → the lib orchestrator →
// saveNotes (the own out-note records WITH its nullifier; the in-notes flip
// spent by nf).
import { describe, expect, it, vi } from 'vitest'

import msgpack from 'msgpack-lite'

const { submitMulti6Mock, buildMulti6OpMock, scanMulti6Mock, getClusterMock } = vi.hoisted(() => ({
    /* the LIB-BOUNDARY mock honors the orchestrator contract: it calls
       saveNotes (with the built op) BEFORE resolving, like the real one. */
    submitMulti6Mock: vi.fn(async ({ saveNotes }) => {
        if (saveNotes) await saveNotes({ actionTxid: 'd'.repeat(64), op: {} })
        return { actionTxid: 'd'.repeat(64) }
    }),
    buildMulti6OpMock: vi.fn(() => ({ op: true })),
    scanMulti6Mock: vi.fn(),
    getClusterMock: vi.fn(),
}))

vi.mock('@/lib/pool/registry.js', async (importOriginal) => ({
    ...(await importOriginal()),
    /* No role-2 prover pool (the panel under test is the multi6 one). */
    getProverPool: vi.fn(() => null),
    /* The mount-scan's mailbox path stays inert in view tests. */
    getNoteMailbox: vi.fn(() => null),
}))

vi.mock('@/lib/pool/multi6-actions.js', () => ({
    submitMulti6Action: submitMulti6Mock,
    buildMulti6Op: buildMulti6OpMock,
}))

vi.mock('@/lib/pool/multi6-scan.js', () => ({
    scanMulti6Pool: scanMulti6Mock,
}))

vi.mock('@/lib/pool/prover.js', async (importOriginal) => ({
    ...(await importOriginal()),
    generateProof: vi.fn(async () => ({ proof: { pi: 1 }, publicSignals: ['1', '2'] })),
}))

vi.mock('@/lib/bch/provider', () => ({
    getCluster: (...args) => getClusterMock(...args),
}))

/* Import the store + facade AFTER the mocks. */
import { useStore, getStoreFacade, StoreCompatPlugin, ensureStoreFacade } from '@/store'
import { createPinia, setActivePinia } from 'pinia'

import Wallet from '@/views/Wallet.vue'
import { shallowMount } from '@vue/test-utils'

import { getPools } from '@/lib/pool/registry.js'
import { categoryLimbs, noteCommitmentMulti6, nullifierMulti6 } from '@/lib/pool/notes-multi6.js'
import { ownerPubFromDeliveryPoint, parseDeliveryPoint } from '@/lib/pool/carrier.js'

const ENTROPY = 'ab'.repeat(32)
const ACCOUNTS = { BCH: { 0: { s: 'a', u: {} }, 1: { s: 'a', u: {} } }, ETH: { 0: { s: 'a' } }, SLP: { 0: { s: 'a', u: {} } } }
const DEP = getPools('chipnet').find((p) => p.id === 'chipnet-multi6').depCategory
const [DEP_HI, DEP_LO] = categoryLimbs(BigInt('0x' + DEP))

const router = { push: vi.fn(), replace: vi.fn(), back: vi.fn() }

const stubs = {
    Animation: true,
    Button: { props: ['label'], template: '<button @click="$emit(\'click\')">{{label}}<slot /></button>' },
    Footer: { template: '<footer><slot /></footer>' },
    Header: { template: '<header><slot /></header>' },
    Modal: { template: '<div><slot /></div>' },
    Notification: true,
    Spinner: true,
    svgicon: true,
}

const mountWallet = () => shallowMount(Wallet, {
    global: {
        mocks: { $store: getStoreFacade(), $router: router, $route: { params: { walletId: 'nito-cash' }, query: {} }, $t: (key) => key },
        stubs,
    },
})

const waitFor = async (_predicate, _timeout = 4000) => {
    const started = Date.now()
    while (Date.now() - started < _timeout) {
        if (_predicate()) return true
        await new Promise((r) => setTimeout(r, 25))
    }
    return false
}

const note = (over) => ({
    value: '0', ownerPub: '444', rho: '2001', r: '5001', nk: '4001',
    catHi: String(DEP_HI), catLo: String(DEP_LO), cm: '1', nf: '0',
    leafIndex: 0, spent: false, ...over,
})

beforeEach(async () => {
    delete globalThis.__nito_store_facade__
    /* the persistedstate hydrate reads localStorage['vuex'] at store
       creation — WITHOUT this the previous test's outbox/notes LEAK into
       the "fresh" pinia (measured: the U test's recipient packet surfaced
       in the DS test's m6Outbox). A fresh pinia is NOT a fresh store. */
    localStorage.removeItem('vuex')

    const pinia = createPinia()
    pinia.use(StoreCompatPlugin)
    setActivePinia(pinia)
    const store = useStore()
    ensureStoreFacade(store)

    store.profile.ms = ENTROPY
    store.profile.net = 'chipnet'
    store.wallets.a = msgpack.encode(ACCOUNTS)
    store.wallets.c = msgpack.encode({ BCH: [0] })

    submitMulti6Mock.mockClear()
    buildMulti6OpMock.mockClear()
    scanMulti6Mock.mockReset()
    /* the leaf list is the SEEDED notes' real commitments (the in-notes ride
       indexes 0/1 — the witness walks real merkle paths over them). */
    scanMulti6Mock.mockImplementation(async () => ({
        actions: [],
        leaves: [
            String(noteCommitmentMulti6(0n, 0n, 100000n, 444n, 3001n, 5001n)),
            String(noteCommitmentMulti6(DEP_HI, DEP_LO, 7000n, 444n, 3002n, 5002n)),
        ],
        spentKeys: [],
        prevouts: {},
        holdings: [{ txid: '9'.repeat(64), vout: 8, sats: 1000, category: DEP, ftAmount: 7000n }],
    }))
    getClusterMock.mockReset()
    getClusterMock.mockResolvedValue({
        broadcast: vi.fn(async () => 'ok'),
        getUtxosWithTokens: vi.fn(async () => []),
        getBalance: vi.fn(async () => 0),
    })

    vi.stubGlobal('fetch', vi.fn(async () => ({ json: async () => ({ 'bitcoin-cash': { usd: 500 } }) })))
    document.execCommand = vi.fn(() => true)
})

afterEach(() => {
    /* restore the registry flag the dispatch test flips. */
    getPools('chipnet').find((p) => p.id === 'chipnet-multi6').walletProverCompatible = false
})

describe('the multi6 wallet panel', () => {
    it('renders the pool header, the in-pool BCH + per-category balances, the fee line and the five classes', async () => {
        const wrapper = mountWallet()

        await waitFor(() => wrapper.vm.multi6Pool && wrapper.vm.deliveryPointHex !== '')

        /* two live notes: a BCH sentinel (100k sats) + a 7,000-FT deposit note. */
        wrapper.vm.$store.commit('pool/SET_NOTES', {
            notes: [
                note({ value: '100000', catHi: '0', catLo: '0', leafIndex: 0 }),
                note({ value: '7000', leafIndex: 1 }),
            ],
        })
        await wrapper.vm.$nextTick()

        const text = wrapper.text()
        expect(text).toContain('In-pool BCH:')
        expect(text).toContain('100000 sats')
        expect(text).toContain('7000 FT')
        expect(text).toContain(DEP.slice(0, 8))
        expect(text).toContain('Fee 60000 sats per action')
        expect(text).toContain('carved from your in-pool BCH')

        /* the class picker: all five. */
        expect(wrapper.vm.multi6Classes.map((c) => c.id)).toEqual(['DS', 'DE', 'T', 'E', 'U'])
        expect(wrapper.vm.multi6Class).toBe('DS')
    })

    it('switches classes with descriptions + validates the form locally', async () => {
        const wrapper = mountWallet()
        await waitFor(() => wrapper.vm.multi6Pool)

        /* U: the class description swaps. */
        await wrapper.findAll('button').filter((b) => b.text() === 'Unshield').at(0).trigger('click')
        expect(wrapper.vm.multi6Class).toBe('U')
        expect(wrapper.vm.multi6ClassDescriptions.U).toContain('payout is public')

        /* a bad amount → the local error line. */
        wrapper.vm.multi6Amount = 'abc'
        await wrapper.vm.submitMulti6()
        expect(wrapper.vm.multi6Error).toContain('raw token amount')

        /* E without a delivery point → the dp error. */
        wrapper.vm.multi6Class = 'E'
        wrapper.vm.multi6Amount = '500'
        await wrapper.vm.submitMulti6()
        expect(wrapper.vm.multi6Error).toContain("recipient's 64-hex-character delivery point")
    })

    it('hides the submit behind the registry gate (the honest read-only copy, audit 2026-12-14)', async () => {
        const wrapper = mountWallet()
        await waitFor(() => wrapper.vm.multi6Pool)

        expect(wrapper.vm.multi6Pool.walletProverCompatible).toBe(false)
        expect(wrapper.text()).toContain('Read-only in this client')
        expect(wrapper.text()).toContain('LIVE on Chipnet')
        expect(wrapper.text()).toContain('owner-gated acceptance')

        /* the gate holds even with valid input. */
        wrapper.vm.multi6Amount = '500'
        await wrapper.vm.submitMulti6()
        expect(submitMulti6Mock).not.toHaveBeenCalled()
    })

    it('runs a REAL U end-to-end through the store action (the libs mocked at their boundary): shape → witness → op → saveNotes', async () => {
        /* flip the registry flag (what the browser acceptance will do). */
        const pool = getPools('chipnet').find((p) => p.id === 'chipnet-multi6')
        pool.walletProverCompatible = true

        const wrapper = mountWallet()
        await waitFor(() => wrapper.vm.multi6Pool)

        /* the wallet's in-pool state: 100k BCH + 7,000 FT (real nullifiers). */
        const bchNote = note({ value: '100000', catHi: '0', catLo: '0', rho: '3001', nk: '6001', leafIndex: 0 })
        const tokNote = note({ value: '7000', rho: '3002', r: '5002', nk: '6002', leafIndex: 1 })
        bchNote.nf = String(nullifierMulti6(6001n, 3001n))
        tokNote.nf = String(nullifierMulti6(6002n, 3002n))
        wrapper.vm.$store.commit('pool/SET_NOTES', { notes: [bchNote, tokNote] })

        wrapper.vm.multi6Class = 'U'
        wrapper.vm.multi6Amount = '500'
        await wrapper.vm.submitMulti6()

        expect(wrapper.vm.multi6Error).toBeNull()
        expect(wrapper.vm.multi6Result).toBe('d'.repeat(64))

        /* the store action really ran: the scan, the witness and the op were
           all produced (the mocks at the LIB boundary) and the orchestrator
           was called with the built op + the holdings leg. */
        expect(scanMulti6Mock).toHaveBeenCalled()
        expect(buildMulti6OpMock).toHaveBeenCalled()
        expect(submitMulti6Mock).toHaveBeenCalledTimes(1)

        /* saveNotes ran: the in-notes are SPENT (by their real nf) and the
           wallet's own BCH remainder note is recorded (100k − 60k fee −
           1k payout dust = 39k). */
        const notes = wrapper.vm.$store.state.pool.notes
        expect(notes.find((n) => n.rho === '3001').spent).toBe(true)
        expect(notes.find((n) => n.rho === '3002').spent).toBe(true)
        expect(wrapper.vm.multi6Bch).toBe('39000')

        /* the recorded out-notes carry their nullifier (SPEND_NOTE-ready). */
        const fresh = notes.filter((n) => !n.spent)
        expect(fresh.every((n) => n.nf && BigInt(n.nf) === nullifierMulti6(BigInt(n.nk), BigInt(n.rho)))).toBe(true)

        /* the RECIPIENT's out-note (ownerPub 444 — not this wallet's) is
           exported to the out-of-band outbox with its full secrets + the
           REAL leaf position (recordNote imports it on the other side). */
        const outbox = wrapper.vm.$store.state.pool.m6Outbox
        expect(outbox).toHaveLength(1)
        expect(outbox[0].to).toBe('444')
        expect(outbox[0].value).toBe('6500') /* the 7,000 − 500 remainder */
        expect(outbox[0].txid).toBe('d'.repeat(64))
        expect(BigInt(outbox[0].catHi)).toBe(DEP_HI)
        expect(String(noteCommitmentMulti6(DEP_HI, DEP_LO, 6500n, 444n, BigInt(outbox[0].rho), BigInt(outbox[0].r)))
            ).toBe(outbox[0].cm) /* the packet's cm is the on-chain leaf */
    })

    it('runs a REAL DS end-to-end: the funding HUNT finds the EXACT token UTXO (the demo\'s deposit leg)', async () => {
        /* flip the registry flag (what the browser acceptance will do). */
        const pool = getPools('chipnet').find((p) => p.id === 'chipnet-multi6')
        pool.walletProverCompatible = true

        /* the wallet holds the EXACT DS shape at account 0 (the live demo's
           funding: 1,000 FT + 80k sats in ONE UTXO, plus plain dust). */
        getClusterMock.mockResolvedValue({
            broadcast: vi.fn(async () => 'ok'),
            getUtxosWithTokens: vi.fn(async () => [
                { txid: 'e'.repeat(64), vout: 0, sats: 80000, token: { category: DEP, amount: 1000n } },
                { txid: 'e'.repeat(64), vout: 1, sats: 19000 },
            ]),
            getBalance: vi.fn(async () => 0),
        })

        const wrapper = mountWallet()
        await waitFor(() => wrapper.vm.multi6Pool)

        /* the pool module's state is a shared literal (nested arrays are
           shared across pinia instances — a pre-pinia relic): the U test's
           outbox packet leaks into this store's m6Outbox, so assert on the
           DELTA, not the absolute length. */
        const outboxBefore = (wrapper.vm.$store.state.pool.m6Outbox || []).length

        wrapper.vm.multi6Class = 'DS'
        wrapper.vm.multi6Amount = '1000'
        await wrapper.vm.submitMulti6()

        expect(wrapper.vm.multi6Error).toBeNull()
        expect(wrapper.vm.multi6Result).toBe('d'.repeat(64))

        /* the funding hunt found the EXACT token UTXO (not the plain dust):
           the lib orchestrator received the user input + the signing seam. */
        const call = submitMulti6Mock.mock.calls[0][0]
        expect(BigInt(call.userInput.spec.ftAmount)).toBe(1000n)
        expect(BigInt(call.userInput.spec.sats)).toBe(80000n)
        expect(call.userInput.spec.txid).toBe('e'.repeat(64))
        expect(typeof call.signUserInput).toBe('function')

        /* the deposit records its OWN out-notes (the DS split is all the
           depositor's — nothing exports to the out-of-band outbox). */
        const notes = wrapper.vm.$store.state.pool.notes
        expect(notes.filter((n) => !n.spent)).toHaveLength(3)
        expect((wrapper.vm.$store.state.pool.m6Outbox || []).length).toBe(outboxBefore)
    })
})
