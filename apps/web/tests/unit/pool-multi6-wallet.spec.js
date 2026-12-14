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
import { deriveSpendKey } from '@/lib/pool/notes.js'
import { encodeReceiveCode } from '@/lib/pool/receive-code.js'
import {
    ownerPubFromDeliveryPoint, parseDeliveryPoint, deriveDeliveryPoint,
    encryptNoteMulti6, decryptPacketMulti6,
} from '@/lib/pool/carrier.js'
import { hexToBin } from '@bitauth/libauth'

const ENTROPY = 'ab'.repeat(32)
/* the wallet's OWN dp-derived owner — the envelope pool requires every
   out-note dp-addressable (the packet builder refuses foreign owners);
   the default seeded state + the scan leaves are OWN-OWNER. */
let OWN_OWNER = 0n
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
    const spendKey = deriveSpendKey(hexToBin(ENTROPY))
    OWN_OWNER = await ownerPubFromDeliveryPoint(await deriveDeliveryPoint(spendKey))
    /* the leaf list is the SEEDED notes' real commitments (the in-notes ride
       indexes 0/1 — the witness walks real merkle paths over them) — OWN-
       OWNER (the envelope pool's packet builder demands dp-addressable
       owners on every out-note). */
    scanMulti6Mock.mockImplementation(async () => ({
        actions: [],
        leaves: [
            String(noteCommitmentMulti6(0n, 0n, 100000n, OWN_OWNER, 3001n, 5001n)),
            String(noteCommitmentMulti6(DEP_HI, DEP_LO, 7000n, OWN_OWNER, 3002n, 5002n)),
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
    /* restore the registry flags the tests flip — the ENV pool is the panel's
        pool + LIVE since the 2026-12-15 acceptance flip; the old pool stays
        live-but-second. */
    const envPool = getPools('chipnet').find((p) => p.id === 'chipnet-multi6-env')
    envPool.walletProverCompatible = true
    envPool.envelope = true
    const oldPool = getPools('chipnet').find((p) => p.id === 'chipnet-multi6')
    oldPool.envelope = false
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

        /* The five-class surface lives behind the ADVANCED disclosure now
           (the owner's ruling, forum 2796/6 — collapsed by default). */
        expect(wrapper.vm.advancedPool).toBe(false)
        await wrapper.findAll('button')
            .filter((b) => b.text().includes('Advanced pool operations')).at(0).trigger('click')
        expect(wrapper.vm.advancedPool).toBe(true)

        /* U: the class description swaps. */
        await wrapper.findAll('button').filter((b) => b.text() === 'Unshield').at(0).trigger('click')
        expect(wrapper.vm.multi6Class).toBe('U')
        expect(wrapper.vm.multi6ClassDescriptions.U).toContain('payout is public')

        /* a bad amount → the local error line. */
        wrapper.vm.multi6Amount = 'abc'
        await wrapper.vm.submitMulti6()
        expect(wrapper.vm.multi6Error).toContain('raw token amount')

        /* E without a recipient → the receiving-address error. */
        wrapper.vm.multi6Class = 'E'
        wrapper.vm.multi6Amount = '500'
        await wrapper.vm.submitMulti6()
        expect(wrapper.vm.multi6Error).toContain("recipient\u2019s shielded receiving address")

        /* HEX IS TERMINATED (owner's order 2026-12-15): a RAW 64-hex
           delivery point is no longer a valid recipient — the E-class field
           accepts ONLY the checksummed bech32m code. */
        wrapper.vm.multi6TransferTo = '9ced63e732e00920d53cbbdd1d144f17e7994b6259a728422c7203af627d7783'
        await wrapper.vm.submitMulti6()
        expect(wrapper.vm.multi6Error).toContain("recipient\u2019s shielded receiving address")

        /* A WRONG-NETWORK code (a mainnet hush1… while this mount is on
           chipnet) is rejected by the network tag with a NAMED error. */
        wrapper.vm.multi6TransferTo = encodeReceiveCode(hexToBin('9ced63e732e00920d53cbbdd1d144f17e7994b6259a728422c7203af627d7783'), 'mainnet')
        await wrapper.vm.submitMulti6()
        expect(wrapper.vm.multi6Error).toContain('mainnet shielded receiving address')
    })

    it('hides the submit behind the registry gate (the honest read-only copy, audit 2026-12-14)', async () => {
        /* the panel's pool is LIVE post-acceptance — flip it off in-test to
           pin the gate (the afterEach restores it). */
        const pool = getPools('chipnet').find((p) => p.id === 'chipnet-multi6-env')
        pool.walletProverCompatible = false
        const wrapper = mountWallet()
        await waitFor(() => wrapper.vm.multi6Pool)

        expect(wrapper.vm.multi6Pool.walletProverCompatible).toBe(false)

        /* The gate copy lives INSIDE the Advanced disclosure now (the
           five-class surface is collapsed by default — forum 2796/6). */
        await wrapper.findAll('button')
            .filter((b) => b.text().includes('Advanced pool operations')).at(0).trigger('click')

        expect(wrapper.text()).toContain('Read-only in this client')
        expect(wrapper.text()).toContain('LIVE on Chipnet')
        expect(wrapper.text()).toContain('owner-gated acceptance')

        /* the gate holds even with valid input. */
        wrapper.vm.multi6Amount = '500'
        await wrapper.vm.submitMulti6()
        expect(submitMulti6Mock).not.toHaveBeenCalled()
    })

    it('runs a REAL U end-to-end through the store action (the libs mocked at their boundary): shape → witness → op → saveNotes', async () => {
        /* the panel's pool is the ENV pool (LIVE since the acceptance flip) —
           no flag to flip; the envelope path is the exercised contract. */
        const wrapper = mountWallet()
        await waitFor(() => wrapper.vm.multi6Pool)
        expect(wrapper.vm.multi6Pool.id).toBe('chipnet-multi6-env')

        /* the wallet's in-pool state: 100k BCH + 7,000 FT (real nullifiers) —
           OWN-OWNER (the envelope's packet builder demands it). */
        const bchNote = note({ value: '100000', catHi: '0', catLo: '0', ownerPub: String(OWN_OWNER), rho: '3001', nk: '6001', leafIndex: 0 })
        const tokNote = note({ value: '7000', ownerPub: String(OWN_OWNER), rho: '3002', r: '5002', nk: '6002', leafIndex: 1 })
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

        /* THE ENVELOPE RULING (2026-12-14): the recipient's out-note rides
           the action tx's FLOAT unlocking — the out-of-band m6Outbox export is
           RETIRED (delivery is ATOMIC: the recipient's own scan trial-decrypts
           the packet from the chain; recovery is AUTOMATED — no manual step,
           no second path). The outbox stays EMPTY; the note's cm is a real
           on-chain leaf (the witness's own record). */
        const outbox = wrapper.vm.$store.state.pool.m6Outbox
        expect(outbox).toHaveLength(0)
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

describe('THE ENVELOPE (design v2 — the float-scriptSig carrier)', () => {
    /* the E-action on an envelope pool: the three REAL packets attach to the
       op (own notes → the wallet's dp, the recipient's → theirs); the own
       packets decrypt with the WALLET's key against the recorded cms; the
       recipient's packet does NOT (it is addressed elsewhere). */
    it('builds the three real packets on an E action (own + recipient addressed)', async () => {
        const pool = getPools('chipnet').find((p) => p.id === 'chipnet-multi6')
        pool.walletProverCompatible = true
        pool.envelope = true

        const wrapper = mountWallet()
        await waitFor(() => wrapper.vm.multi6Pool)

        /* the E's token-change returns to the IN-NOTE owner — seed it
           OWNED so every out-note has a known delivery point. */
        const spendKey = deriveSpendKey(hexToBin(ENTROPY))
        const ownDp = await deriveDeliveryPoint(spendKey)
        const ownOwner = await ownerPubFromDeliveryPoint(ownDp)
        const recipientSk = 31337n
        const recipientDp = await deriveDeliveryPoint(recipientSk)

        /* the scan's leaves must match the OWN-OWNER seeded notes (the
           beforeEach default seeds 444-owned cms — the witness checks the
           in-note commitments against the scan's leaf list). */
        scanMulti6Mock.mockImplementation(async () => ({
            actions: [],
            leaves: [
                String(noteCommitmentMulti6(0n, 0n, 100000n, ownOwner, 3001n, 5001n)),
                String(noteCommitmentMulti6(DEP_HI, DEP_LO, 7000n, ownOwner, 3002n, 5002n)),
            ],
            spentKeys: [],
            prevouts: {},
            holdings: [],
        }))

        wrapper.vm.$store.commit('pool/SET_NOTES', {
            notes: [
                note({ value: '100000', catHi: '0', catLo: '0', ownerPub: String(ownOwner), rho: '3001', nk: '6001', leafIndex: 0 }),
                note({ value: '7000', ownerPub: String(ownOwner), rho: '3002', r: '5002', nk: '6002', leafIndex: 1 }),
            ],
        })
        wrapper.vm.multi6Class = 'E'
        wrapper.vm.multi6Amount = '500'
        wrapper.vm.multi6TransferTo = encodeReceiveCode(recipientDp, 'chipnet')
        await wrapper.vm.submitMulti6()

        expect(wrapper.vm.multi6Error).toBeNull()
        expect(wrapper.vm.multi6Result).toBe('d'.repeat(64))

        /* the store's envelope block attached the three REAL packets to the
           op (buildMulti6Op's return — the object the store mutates). */
        const op = buildMulti6OpMock.mock.results.at(-1).value
        expect(op.envelopePackets).toHaveLength(3)
        for (const p of op.envelopePackets) expect(p.length).toBe(200)

        /* the OWN packets decrypt with the WALLET's key against the recorded
           cms (the fresh notes' commitments); the RECIPIENT's packet does not
           decrypt with the wallet's key — it is addressed to THEIR dp. */
        const freshCms = wrapper.vm.$store.state.pool.notes.filter((n) => !n.spent).map((n) => BigInt(n.cm))
        let ownOpens = 0
        for (const p of op.envelopePackets) {
            const opened = await decryptPacketMulti6(p, spendKey, freshCms)
            if (opened) ownOpens += 1
        }
        expect(ownOpens).toBe(2)

        const anyWithRecipientKey = await Promise.all(op.envelopePackets.map((p) => decryptPacketMulti6(p, recipientSk, freshCms)))
        expect(anyWithRecipientKey.every((x) => x === null)).toBe(true)   /* the recipient's cm is NOT one of the wallet's recorded leaves */
    })

    /* THE SEED-ONLY-RESTORE RECOVERY PATH: the scan trial-decrypts every
       action's packets, records the notes meant for this wallet (dedupe by
       cm), marks the spent ones (the scan's spentKeys), and reseals. */
    it('recovers notes from the chain scan alone (the trial-decrypt + the spent reconcile)', async () => {
        const pool = getPools('chipnet').find((p) => p.id === 'chipnet-multi6')
        pool.envelope = true

        /* a REAL packet addressed to THIS wallet (the restore scenario: the
           note's cm is a chain leaf, the key re-derives from the seed). */
        const spendKey = deriveSpendKey(hexToBin(ENTROPY))
        const ownDp = await deriveDeliveryPoint(spendKey)
        const opening = {
            catHi: DEP_HI, catLo: DEP_LO, value: 777n,
            ownerPub: 444n, rho: 8001n, r: 9001n, nk: 7001n,
        }
        const packet = await encryptNoteMulti6(opening, ownDp)
        const cm = await noteCommitmentMulti6(DEP_HI, DEP_LO, 777n, 444n, 8001n, 9001n)
        const nf = String(nullifierMulti6(7001n, 8001n))

        /* a note the wallet ALREADY holds that a later action spent (the
           replay chain's key). */
        const spentNote = note({ value: '55', rho: '8101', nk: '7101', cm: '99', nf: String(nullifierMulti6(7101n, 8101n)), spent: false })

        scanMulti6Mock.mockImplementation(async ({ onAction }) => {
            if (onAction) {
                await onAction({
                    txid: 'e'.repeat(64),
                    sc: { cm0: cm, cm1: 1n, cm2: 2n, nf0: 3n, nf1: 4n },
                    envelope: { packets: [packet] },
                })
            }
            return {
                actions: [{ txid: 'e'.repeat(64), sc: { cm0: cm, cm1: 1n, cm2: 2n, nf0: 3n, nf1: 4n }, envelope: { packets: [packet] } }],
                leaves: [cm, 1n, 2n],
                spentKeys: [String(nullifierMulti6(7101n, 8101n))],
                prevouts: {},
                holdings: [],
            }
        })

        const wrapper = mountWallet()
        await waitFor(() => wrapper.vm.multi6Pool)

        wrapper.vm.$store.commit('pool/SET_NOTES', { notes: [spentNote] })
        await wrapper.vm.$store.dispatch('pool/scanPool', { poolId: 'chipnet-multi6' })

        const notes = wrapper.vm.$store.state.pool.notes
        /* the recovered note (dedupe-by-cm ran; the opening is recorded) */
        const recovered = notes.find((n) => n.cm === String(cm))
        expect(recovered).toBeTruthy()
        expect(recovered.value).toBe('777')
        expect(recovered.rho).toBe('8001')
        expect(recovered.nk).toBe('7001')
        expect(recovered.nf).toBe(nf)
        expect(recovered.spent).toBe(false)
        expect(recovered.txid).toBe('e'.repeat(64))
        /* the pre-existing note is marked SPENT (the scan's spentKeys) */
        expect(notes.find((n) => n.rho === '8101').spent).toBe(true)
        /* a SECOND scan does not double-record (the cm dedupe) */
        await wrapper.vm.$store.dispatch('pool/scanPool', { poolId: 'chipnet-multi6' })
        expect(wrapper.vm.$store.state.pool.notes.filter((n) => n.cm === String(cm)).length).toBe(1)
    })
})
