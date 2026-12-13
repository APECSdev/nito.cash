/*
 * PUSD shielded pool (Chipnet PoC) — wallet-side note store.
 *
 * Holds the user's shielded notes and the pool commitment leaves the wallet
 * knows about. Persistence is split: `sealed` (an AES-256-GCM ciphertext of
 * the note list, keyed from the wallet entropy — see src/lib/pool/seal.js)
 * and the public `leaves` persist via the root pinia-plugin-persistedstate
 * (cookie on the `nito` target, localStorage otherwise), while the decrypted
 * `notes` mirror is runtime-only (`omit: ['pool.notes']` in
 * src/store/index.js) and rehydrated by the unlockPool action at boot.
 * Scope caveat: the profile store persists the master seed in the same
 * storage, so against a reader of that storage this is defense-in-depth,
 * not a hard boundary (see private-payments/roadmap).
 */

/* Import seal/unseal helpers. */
import { deriveSealKey, sealJSON, unsealJSON } from '@/lib/pool/seal.js'

/* Import the note-detection scan (blocker #2 wiring — see lib/pool/scan.js). */
import { scanPool } from '@/lib/pool/scan.js'
import { getDefaultPool, getProverPool, getPools, getNoteMailbox } from '@/lib/pool/registry.js'
/* B3 — the off-chain note delivery (the Nostr note mailbox). */
import { buildNoteEvent, buildReceiptEvent, dpTag, fetchNotePacketsWithRetry, fetchReceipts, packetTag, publishEvent } from '@/lib/pool/note-mailbox.js'
import { deriveDeliveryPoint, encryptNote, encryptNoteMulti6, decryptPacketMulti6 } from '@/lib/pool/carrier.js'
import { deriveSpendKey, noteCommitment, nullifier } from '@/lib/pool/notes.js'

/* Import the end-to-end action orchestrator (blocker #4 wiring — see
   lib/pool/actions.js). */
import { assembleLeaves, parseDeliveryPoint, selectInNotes, submitPoolAction } from '@/lib/pool/actions.js'
import { ownerPubFromDeliveryPoint } from '@/lib/pool/carrier.js'

/* The role-2 (3-input tagged pool) pipeline: the orchestrator, the real prover
   chain, the witness generator, the carrier, and the blank selection. */
import { submitRole2Action as submitRole2ActionLib, submitRole2ActionV3 as submitRole2ActionV3Lib, submitRole2ActionV4h as submitRole2ActionV4HLib, matchStandingFuelNotes } from '@/lib/pool/role2-actions.js'
import { PROVING_WASM_URL, PROVING_ZKEY_URL, PROVING_WASM_3OUT_URL, PROVING_ZKEY_3OUT_URL, PROVING_WASM_V3_URL, PROVING_ZKEY_V3_URL, PROVING_ZKEY_V3_MPC_URL, PROVING_WASM_BLS_URL, PROVING_ZKEY_BLS_URL, PROVING_WASM_MULTI6_URL, PROVING_ZKEY_MULTI6_URL, buildPoolWitness, buildPoolWitness3out, buildPoolWitnessV3, generateProof } from '@/lib/pool/prover.js'
import { nullifierWalkData } from '@/lib/pool/smt.js'
/* The BLS12-381 pipeline (the BN254 migration target): the witness/op/op
   orchestrator + the BLS note cryptography (the store's note records carry
   the pool-variant cm/nf). */
import { submitBlsAction as submitBlsActionLib, buildBlsWitness, buildBlsOp } from '@/lib/pool/bls-actions.js'
import { scanMulti6Pool } from '@/lib/pool/multi6-scan'
import { submitMulti6Action as submitMulti6ActionLib, buildMulti6Op } from '@/lib/pool/multi6-actions'
import { buildMulti6Witness } from '@/lib/pool/multi6-witness'
import { shapeMulti6Action } from '@/lib/pool/multi6-shape'
import { nullifierMulti6 } from '@/lib/pool/notes-multi6'
import { signMulti6UserInput, multi6UserInputPlaceholder } from '@/lib/pool/multi6-userinput'
import { noteCommitmentBls, nullifierBls } from '@/lib/pool/notes-bls.js'
/* verifier-role2 is the node-side witness generator (it reads its fixtures
   with node:fs); the store imports it lazily inside prove(). */
import { encodeRole2Carrier } from '@/lib/pool/role2-carrier.js'
import { selectBlanks } from '@/lib/pool/blanks.js'
import { hash256 } from '@bitauth/libauth'
import { buildBuyBlankTx, vendingScripthash } from '@/lib/pool/blank-vending.js'

/* Import byte helpers + the Fulcrum provider (quorum-verified chain data). */
import { addressToLockingBytecode, bytesToHex, derivePath, hexToBytes, toPrivateKeyBytes, toPublicKeyBytes } from '@/lib/bch/crypto.js'
import { getCluster } from '@/lib/bch/provider.js'

/* Runtime-only seal key — never persisted, never part of store state. */
let _sealKey = null

/* The in-flight scanPool promises, keyed by the scanned pool id (SINGLE-
   FLIGHT — the Wallet view's passive mount-scan must never race the submit
   path's pre-action scan; a scan for the DEFAULT pool must never satisfy a
   submit's SELECTED-pool scan). */
const _scanPromises = new Map()
/* B3 — the id-stable receipt guard: ONE receipt publish per packet per
 * session. buildReceiptEvent mints FRESH keys + a fresh createdAt per call,
 * so an unguarded rescan would re-burst every historical packet as BRAND-NEW
 * events on the relays — measured on the acceptance VM (runs 31/32): B's
 * first scan published 9 receipts (27 relay connections in seconds) and
 * EVERY fetch after the burst came back EMPTY (the relays' connection
 * rate-limit). A FAILED publish is NOT marked — the next scan retries it. */
const _receiptsSent = new Set()

/* Initialize state. */
const state = {
    /* Notes owned by this wallet — RUNTIME-ONLY mirror (excluded from
       persistence; rehydrated from `sealed` by the unlockPool action).
       Each: { value, ownerPub, rho, r, nk, cm, nf, leafIndex, spent }
       (field elements as decimal strings). */
    notes: [],

    /* Pool commitment leaves the wallet has recorded (in append order).
       Public on-chain data — persisted as plaintext. */
    leaves: [],

    /* AES-256-GCM ciphertext of `notes`, keyed from the wallet entropy —
       the only note data that persists. */
    sealed: null,

    /* Last note-detection scan checkpoint (informational; the scan is a
       full rescan by design — chipnet-scale). { height, txid, actionCount }. */
    scan: null,

    /* The last MULTI6 pool scan (scanMulti6Pool's result — the leaves/
       spentKeys/prevouts/holdings/float). DISPLAY-ONLY cache: submits
       ALWAYS dispatch a fresh scan (a stale prevout would die at the VM
       gate — never worth it). */
    multi6Scan: null,

    /* The MULTI6 out-of-band outbox: note packets for RECIPIENT out-notes
       (this generation has NO mailbox — the carrier is the statement, so
       the sender exports the note secrets for the recipient to import
       via recordNote; runtime-only for now — the receive-flow UX is a
       separate product work item). Each: { to, value, rho, r, nk, catHi,
       catLo, cm, leafIndex, txid } (field elements as decimal strings). */
    m6Outbox: [],

    /* B3 — the TRANSFER outbox: NP01 packets this wallet has SENT that are
       not yet acknowledged. Each: { packetHex, actionTxid, dpTag, eventId,
       eventKeys: { publicKey, privateKey }, receiptSeen, publishedAt }.
       The packet CONTENT is ciphertext to the RECIPIENT's delivery point
       (useless to anyone else); the event keys are throwaway per-note
       identities (kept so a re-publish reuses the SAME event id — relays
       dedupe naturally). Persisted plaintext via the root store. */
    outbox: [],
}

/* Getters. */
const getters = {
    getNotes: (state) => state.notes,

    getUnspentNotes: (state) => state.notes.filter((n) => !n.spent),

    getLeaves: (state) => state.leaves,

    getNoteCount: (state) => state.notes.length,

    getShieldedBalance: (state) =>
        state.notes
            .filter((n) => !n.spent)
            .reduce((sum, n) => sum + BigInt(n.value), 0n),
}

/* Actions. */
const actions = {
    /*
     * Record a new (unspent) note and append its commitment as the next leaf.
     * The note's leafIndex is assigned here (current leaf count). Re-seals
     * the persisted ciphertext when the store is unlocked; while locked the
     * note stays runtime-only (nothing secret reaches persistence).
     */
    async recordNote({ commit, state }, note) {
        /* The note-detection scan assigns each received note its REAL on-chain
           leaf position; a locally-created note (pre-scan self-transfer) falls
           back to appending at the current leaf count (the bootstrap
           behavior). */
        const leafIndex = note.leafIndex ?? state.leaves.length

        commit('APPEND_LEAF', { leaf: note.cm })
        commit('ADD_NOTE', { note: { ...note, leafIndex, spent: false } })

        await reseal({ commit, state })
    },

    /* Mark the note with the given nullifier as spent. */
    async spendNote({ commit, state }, { nf }) {
        commit('SPEND_NOTE', { nf })

        await reseal({ commit, state })
    },

    /*
     * Note-detection scan (blocker #2): pull the pool's full action chain
     * from the network (covenant-address history -> decoded actions ->
     * carrier packets), trial-decrypt with this wallet's pool spend key,
     * record any received notes, and mark any on-chain-spent notes.
     *
     * Full rescan by design (chipnet-scale action counts); idempotent —
     * received notes are deduped by commitment, spend marks by nullifier.
     * Requires the wallet seed (no seed -> no-op, like unlockPool).
     */
    async scanPool({ commit, state, dispatch, rootGetters }, payload = {}) {
        /* SINGLE-FLIGHT: the Wallet view mounts a passive scan on every visit
           (the B3 receive leg) — two concurrent scans of the SAME pool would
           race the note bookkeeping. Reuse the in-flight promise FOR THE SAME
           POOL ONLY (the default-pool key is `__default__`). */
        const scanKey = payload.poolId || '__default__'

        if (_scanPromises.has(scanKey)) {
            return _scanPromises.get(scanKey)
        }

        const scanPromise = (async () => {
        const entropyHex = rootGetters['profile/getMasterSeed']

        if (!entropyHex) {
            return null
        }

        /* Set the (active) network's pool: the SELECTED one when the caller
           names it (the 3-out / 2-out selector — the scan's state UTXO, action
           chain and leaves all come from THIS pool), else the default. */
        const network = rootGetters['profile/getNetwork']

        const pool = (payload.poolId && getPools(network).find((p) => p.id === payload.poolId)) || getDefaultPool(network)

        if (!pool) {
            return null
        }

        /* B3 — the scan's pool target (the receive leg is pool-scoped: the
           packets + transfer actions live in the SELECTED pool's chain). */
        console.log('scanPool: scanning pool', pool ? pool.id : '(none)') // eslint-disable-line no-console

        /* Initialize the Fulcrum cluster + the wallet's pool spend key. */
        const cluster = await getCluster(network)

        const spendKey = deriveSpendKey(hexToBytes(entropyHex))

        /* B3 — the off-chain note mailbox: fetch the NP01 packets addressed
           to THIS wallet's delivery point (one poll per scan; guarded — a
           relay outage must NEVER break the chain scan). The fetch runs
           AFTER the chain scan completes (scanPool's fetchPackets seam): a
           pre-scan fetch on a long chain walk misses anything published
           while the scan ran — a recipient opening mid-scan would never see
           a transfer that confirmed during their first scan. The packets
           attach to their actions inside scanPool and flow through the
           EXISTING trial-decrypt + cm-validation path. */
        let mailboxPackets = []
        const mailbox = getNoteMailbox(network)
        const fetchPackets = mailbox
            ? async () => {
                const ownDeliveryPoint = await deriveDeliveryPoint(spendKey)
                const packets = await fetchNotePacketsWithRetry({ mailbox, ownDeliveryPoint })

                /* Stash for the store's OWN post-scan legs (the receipt
                   acknowledges + the outbox sweep read this variable). */
                mailboxPackets = packets

                /* B3 — the fetched packet count + their action txids (the
                   receive leg's visibility line). */
                console.log('note-mailbox: fetched', packets.length, 'packet(s)', packets.map((p) => (p.actionTxid || '').slice(0, 10)).join(',')) // eslint-disable-line no-console
                return packets
            }
            : null

        /* The MULTI6 pool: its OWN scan engine (the state-chain-ordered
           fold validation + the tip legs). The legacy scan (carriers/
           mailbox) does not apply — the multi6 carrier is the statement,
           not a note packet; the wallet's notes record at action time.
           THE ENVELOPE (design v2): on the envelope pools, every action's
           three packets ride input 6's unlocking — the scan trial-decrypts
           each against THIS wallet's spend key and records every note meant
           for it (own sent notes + received ones; dedupe by cm). THIS IS
           THE SEED-ONLY-RESTORE RECOVERY PATH: a wiped device re-derives the
           key, re-scans, and gets EVERY note back from the chain alone. */
        if (pool.variant === 'bls12381-multi6') {
            let recovered = 0
            const scanLeaves = []
            const result = await scanMulti6Pool({
                pool,
                cluster,
                onAction: pool.envelope
                    ? async (rec) => {
                        /* the leaves accumulate per action INSIDE the fold —
                           this action's own three cms FIRST (the cm membership
                           check is as-of-this-action: the mirror of the scan's
                           accumulation order). */
                        scanLeaves.push(rec.sc.cm0, rec.sc.cm1, rec.sc.cm2)
                        if (!rec.envelope) return
                        for (const packet of rec.envelope.packets) {
                            const opening = await decryptPacketMulti6(packet, spendKey, scanLeaves)
                            if (!opening) continue
                            if (state.notes.some((n) => n.cm === String(opening.cm))) continue
                            commit('ADD_NOTE', {
                                note: {
                                    value: String(opening.value), ownerPub: String(opening.ownerPub), rho: String(opening.rho), r: String(opening.r),
                                    nk: String(opening.nk), catHi: String(opening.catHi), catLo: String(opening.catLo),
                                    nf: String(nullifierMulti6(BigInt(opening.nk), BigInt(opening.rho))),
                                    cm: String(opening.cm), leafIndex: opening.leafIndex, spent: false, txid: rec.txid,
                                },
                            })
                            recovered += 1
                            console.log('multi6 envelope: recovered note', String(opening.cm).slice(0, 10), 'value', String(opening.value), 'at leaf', opening.leafIndex, '(tx', rec.txid.slice(0, 10) + ')') // eslint-disable-line no-console
                        }
                    }
                    : undefined,
            })
            /* post-scan: the spent reconciliation — a recovered note a LATER
               action spent is marked spent (the replay chain is the scan's
               own spentKeys). */
            const spentKeySet = new Set(result.spentKeys)
            for (const n of state.notes) {
                if (!n.spent && spentKeySet.has(String(n.nf))) commit('SPEND_NOTE', { nf: String(n.nf) })
            }
            /* the recovered notes must PERSIST (the raw commits bypass the
               reseal — without this a wipe loses them at the next boot). */
            await reseal({ commit, state })
            commit('SET_MULTI6_SCAN', { scan: result })
            console.log('scanPool: multi6 done —', result.actions.length, 'actions,', result.leaves.length, 'leaves,', result.spentKeys.length, 'nullifier keys,', recovered, 'note(s) recovered via the envelope') // eslint-disable-line no-console
            return { scan: result, actions: result.actions, received: [] }
        }

        /* Scan + detect (throws on any chain/validation break). */
        const result = await scanPool({
            cluster,
            pool,
            networkId: network,
            spendKey,
            notes: state.notes,
            mailboxPackets,
            fetchPackets,
        })

        /* B3 — the scan's completion marker (separates a slow scan from a
           completed-but-empty one when debugging the receive leg). */
        console.log('scanPool: lib done —', result?.actions?.length ?? '?', 'actions, received', result?.received?.length ?? '?') // eslint-disable-line no-console

        /* Record received notes (dedupe by commitment — a rescan must not
           double-record). */
        let received = 0

        for (const note of result.received) {
            if (state.notes.some((n) => n.cm === note.cm)) {
                continue
            }

            await dispatch('recordNote', note)

            received += 1
        }

        /* B3 — acknowledge every delivered mailbox packet (a receipt event
           per packet that decrypts for THIS wallet — the note is recorded or
           already present in either case; the receipt clears the sender's
           outbox). Fire-and-forget + guarded. */
        if (mailbox && mailboxPackets.length > 0) {
            ;(async () => {
                for (const { packet } of mailboxPackets) {
                    const tag = packetTag(packet)

                    /* ONE receipt per packet per session (see _receiptsSent). */
                    if (_receiptsSent.has(tag)) continue

                    try {
                        const { event } = buildReceiptEvent({ mailbox, packet })

                        const { delivered } = await publishEvent({ mailbox, event })

                        if (delivered) {
                            _receiptsSent.add(tag)
                        } else {
                            console.error('note-mailbox receipt UNDELIVERED — retrying on the next scan:', tag.slice(0, 16)) // eslint-disable-line no-console
                        }
                    } catch (err) {
                        console.error('note-mailbox receipt failed:', err) // eslint-disable-line no-console
                    }
                }
            })()
        }

        /* B3 — the outbox sweep: clear acknowledged entries, re-publish the
           rest (the SAME event ids — relays dedupe; the re-publish covers
           relays that evicted or were down at send time). Fire-and-forget. */
        if (mailbox && (state.outbox || []).length > 0) {
            ;(async () => {
                try {
                    const pending = (state.outbox || []).filter((e) => !e.receiptSeen)
                    const seen = await fetchReceipts({ mailbox, packets: pending.map((e) => hexToBytes(e.packetHex)) })
                    const cleared = pending.filter((e) => seen.has(packetTag(hexToBytes(e.packetHex))))

                    /* Re-publish everything still pending (cheap: relays
                       dedupe by event id). */
                    for (const entry of pending) {
                        if (seen.has(packetTag(hexToBytes(entry.packetHex)))) continue

                        try {
                            await publishEvent({ mailbox, event: JSON.parse(entry.event) })
                        } catch (err) {
                            console.error('note-mailbox outbox republish failed:', err) // eslint-disable-line no-console
                        }
                    }

                    if (cleared.length > 0) {
                        commit('SET_OUTBOX', { outbox: (state.outbox || []).filter((e) => !seen.has(packetTag(hexToBytes(e.packetHex)))) })
                    }
                } catch (err) {
                    console.error('note-mailbox outbox sweep failed:', err) // eslint-disable-line no-console
                }
            })()
        }

        /* Mark on-chain-spent notes (spendNote is idempotent). */
        let spent = 0

        for (const nf of result.spent) {
            const note = state.notes.find((n) => n.nf === nf && !n.spent)

            if (note) {
                await dispatch('spendNote', { nf })

                spent += 1
            }
        }

        /* Checkpoint (public data). */
        commit('SET_SCAN', {
            height: result.tipHeight,
            txid: result.tipTxid,
            actionCount: result.actions.length,
        })

        /* `scan` carries the RAW engine result (the ordered action chain) —
           submitPoolAction assembles the witness tree from it. */
        return { received, spent, actions: result.actions.length, scan: result }
        })().finally(() => {
            /* Release the single-flight slot (a rejection propagates to the
               original caller; later callers start a fresh scan). */
            _scanPromises.delete(scanKey)
        })

        _scanPromises.set(scanKey, scanPromise)

        return scanPromise
    },

    /*
     * B3 — deliver a TRANSFER's recipient note off-chain (the Nostr note
     * mailbox). Called right after the action broadcast: encrypts the
     * RECIPIENT's out-note with the existing NP01 packet machinery and
     * publishes it to the configured relays. The packet enters the outbox
     * FIRST (persisted before any network attempt — a relay outage must
     * never lose the note material; the sweep re-publishes until the
     * recipient's receipt clears it).
     *
     * Params: { result (the submit return: actionTxid + outNotes),
     *   recipientDeliveryPoint (hex), network }.
     */
    async deliverTransferNote({ state, commit, rootGetters }, { result, recipientDeliveryPoint, network }) {
        const mailbox = getNoteMailbox(network)

        if (!mailbox) {
            /* No mailbox configured for this network — nothing we can do
               (the registry gates this by configuration). */
            console.error('note-mailbox: no mailbox configured for', network) // eslint-disable-line no-console
            return null
        }

        /* The RECIPIENT'S out-note(s): EVERY out-note whose ownerPub is
           the delivery point's BabyJub public key. A transfer to a third
           party has ONE (the recipient's); the SENDER's own self-delivery
           (the deposit path, or a transfer's change pair) can have SEVERAL
           (the 3-out 40/30/30 split + the transfer change notes) — deliver
           EVERY one, or the un-delivered siblings live only in the local
           seal and orphan on any wallet restore (measured: the 57-PUSD
           split siblings, 2026-11-29). */
        const recipientOwnerPub = await ownerPubFromDeliveryPoint(parseDeliveryPoint(recipientDeliveryPoint))

        const outNoteList = (result.outNotes || []).filter((n) => BigInt(n.ownerPub) === recipientOwnerPub)

        if (outNoteList.length === 0) {
            throw new Error('The transfer produced no recipient out-note to deliver.')
        }

        /* Build EVERY matching packet FIRST (the outbox owns durability),
           persist them all in ONE commit, THEN publish. */
        const pendingEvents = []
        const outbox = [...(state.outbox || [])]

        for (const outNote of outNoteList) {
            /* The NP01 packet (encrypted to the recipient's delivery point). */
            const packet = await encryptNote({
                value: BigInt(outNote.value),
                ownerPub: recipientOwnerPub,
                rho: BigInt(outNote.rho),
                r: BigInt(outNote.r),
            }, parseDeliveryPoint(recipientDeliveryPoint))

            const { event, keys } = buildNoteEvent({ mailbox, recipientDeliveryPoint, packet, actionTxid: result.actionTxid })

            outbox.push({
                packetHex: bytesToHex(packet),
                actionTxid: result.actionTxid,
                dpTag: dpTag(parseDeliveryPoint(recipientDeliveryPoint)),
                eventId: event.id,
                event: JSON.stringify(event),
                eventKeys: {
                    publicKey: bytesToHex(keys.publicKey),
                    privateKey: bytesToHex(keys.privateKey),
                },
                receiptSeen: false,
                publishedAt: Date.now(),
            })

            pendingEvents.push(event)
        }

        commit('SET_OUTBOX', { outbox })

        /* Publish (the sweep re-publishes on failure — a rejection here
           must not fail the transfer, which is already on-chain). */
        const deliveries = []

        for (const event of pendingEvents) {
            const { delivered } = await publishEvent({ mailbox, event })
            deliveries.push({ eventId: event.id, delivered })
        }

        return { eventId: deliveries[0].eventId, delivered: deliveries.some((d) => d.delivered) }
    },

    /*
     * B3 — re-publish every pending outbox entry NOW (called at boot when
     * the pool unlocks: the recipient may come online before the first
     * scan; the delivery window should not wait for one). Fire-and-forget
     * safe: relays dedupe by event id.
     */
    async republishOutbox({ state, rootGetters }) {
        const network = rootGetters['profile/getNetwork']
        const mailbox = getNoteMailbox(network)

        if (!mailbox) {
            return null
        }

        for (const entry of (state.outbox || [])) {
            if (entry.receiptSeen) continue

            try {
                await publishEvent({ mailbox, event: JSON.parse(entry.event) })
            } catch (err) {
                console.error('note-mailbox republish failed:', err) // eslint-disable-line no-console
            }
        }

        return true
    },

    /*
     * Blocker #4 wiring — the end-to-end SHIELD / TRANSFER / UNSHIELD flow.

    /*
     * Blocker #4 wiring — the end-to-end SHIELD / TRANSFER / UNSHIELD flow.
     * Refreshes the note state (full scan — which also yields the ordered
     * action chain that IS the witness tree), then delegates to
     * lib/pool/actions.js submitPoolAction (in-note/funding selection →
     * witness → Groth16 proof → signed tx → broadcast). On success the
     * wallet's own output notes are recorded + the spent in-notes marked
     * (pre-scan bootstrap; the next scanPool reconciles against the real
     * chain and dedupes by commitment).
     *
     * Params: { action: 'shield'|'transfer'|'unshield', amount: BigInt|number
     *   (PUSD base units), recipientDeliveryPoint?: hex (transfer only) }.
     * Requires a wallet-prover-compatible pool (registry.js getProverPool) —
     * every registered pool is flagged false today (runner-gated vkey
     * lineage; chipnet-pusd-v2's step program pins the bench's 5-input
     * layout while the builder emits 8), so this dispatch THROWS (with a
     * user-visible error) until a generalized-program pool is registered.
     */
    async submitPoolAction({ dispatch, state, rootGetters }, { action, amount, recipientDeliveryPoint, onStage }) {
        const entropyHex = rootGetters['profile/getMasterSeed']

        if (!entropyHex) {
            const error = new Error('Open your wallet first (no seed set).')

            dispatch('displayError', error, { root: true })

            throw error
        }

        const network = rootGetters['profile/getNetwork']

        const pool = getProverPool(network)

        if (!pool) {
            const error = new Error('No wallet-prover-compatible pool is registered on this network yet (awaiting a Path-A deployment under the wallet-committed key).')

            dispatch('displayError', error, { root: true })

            throw error
        }

        /* Refresh notes/leaves + fetch the ordered action chain in one sweep. */
        const scanned = await dispatch('scanPool')

        if (!scanned || !scanned.scan) {
            const error = new Error('The pool scan returned no action chain — try again.')

            dispatch('displayError', error, { root: true })

            throw error
        }

        const cluster = await getCluster(network)

        const spendKey = deriveSpendKey(hexToBytes(entropyHex))

        /* Wallet-side funding material (the wallets store's own views —
           the SAME account model sendCrypto signs with). */
        const hdNode = rootGetters['wallets/getHDNode']
        const accounts = rootGetters['wallets/getAddresses']('BCH') || []
        const derivationPath = rootGetters['wallets/getDerivationPath']('BCH')
        const accountBase = derivationPath.split('/').slice(0, 4).join('/')
        const changeAddress = rootGetters['wallets/getChangeAddress']('BCH')

        let result

        try {
            result = await submitPoolAction({
                cluster, pool, networkId: network,
                scan: scanned.scan,
                hdNode, accounts, accountBase, derivationPath,
                spendKey, ownNotes: state.notes,
                action,
                amount: BigInt(amount),
                recipientDeliveryPoint,
                onStage,
                changeAddress,
                /* UNSHIELD pays the transparent payout to the FIRST account
                   address (the wallet's own receiving address). */
                payoutAddress: (accounts[0] && accounts[0].address) || changeAddress,
            })
        } catch (error) {
            /* Warn user (BEFORE the rethrow, so the caller's rejection
               handler runs — the sendCrypto.js pattern). */
            dispatch('displayError', error, { root: true })

            throw error
        }

        /* Record the wallet's own output notes (leafIndex = the pre-scan
           append position; the next scanPool reconciles + dedupes by cm). */
        for (const note of result.outNotes) {
            await dispatch('recordNote', note)
        }

        /* Mark the spent in-notes (spendNote is idempotent). */
        for (const nf of result.spentNfs) {
            await dispatch('spendNote', { nf })
        }

        dispatch('displayNotification', 'Pool action broadcast!', { root: true })

        return result
    },

    /* v8 ignore start — the off-chain note bookkeeping is exercised by the
       web-platform acceptance; the note primitives are covered by pool-notes. */
    /*
     * Record the role-2 action's off-chain out-notes (the 169-B carrier has no
     * room for the NP01 packet, so the wallet keeps them locally; a later scan
     * reconciles by commitment).
     */
    async recordRole2Notes({ dispatch, state }, { outNotes, leafIndexBase = null, pool = null }) {
        /* The pool-variant note cryptography: the BLS12-381 pools'
           commitments + nullifiers are Poseidon-over-Fr_BLS (notes-bls.js —
           the scan's received-note path matches); every other pool keeps the
           BN254 pair. */
        const isBls = pool && (pool.variant === 'bls12381' || pool.txInputCount === 6)
        const cmOf = isBls ? noteCommitmentBls : noteCommitment
        const nfOf = isBls ? nullifierBls : nullifier

        for (const [index, n] of (outNotes || []).entries()) {
            /* A transfer's RECIPIENT note has no `nk` (it is the recipient's
               key) — only the wallet's own notes are recorded locally. */
            if (n.nk === undefined || n.nk === null) continue

            const cm = await cmOf(BigInt(n.value), BigInt(n.ownerPub), BigInt(n.rho), BigInt(n.r))
            const nf = await nfOf(BigInt(n.nk), BigInt(n.rho))

            /* The GLOBAL tree index (the genesis leaves + every prior
               action's cm0/cm1). `state.leaves` is only the wallet's own
               list — using it as the index mis-points the Merkle path (the
               transfer's circuit membership check fails, Pool_255:147). */
            const leafIndex = leafIndexBase !== null ? leafIndexBase + index : state.leaves.length

            await dispatch('recordNote', {
                value: String(n.value),
                ownerPub: String(n.ownerPub),
                rho: String(n.rho),
                r: String(n.r),
                nk: String(n.nk),
                cm: String(cm),
                nf: String(nf),
                leafIndex,
                spent: false,
            })
        }
    },

    /*
     * Role-2 action — the 3-input tagged pool (SHIELD / TRANSFER / UNSHIELD).
     *
     * Refreshes the role-2 scan, then runs the REAL pipeline:
     *   witness (buildPoolWitness) → proof (generateProof) → the 3 unlockings
     *   (produceRole2Inputs, sized against the real pool shape) → the 169-B
     *   carrier → submitRole2Action (the lock + the action, broadcast together).
     *
     * Params: { action: 'shield'|'transfer'|'unshield', amount: BigInt|number
     *   (PUSD base units), recipientDeliveryPoint?: hex (transfer only),
     *   standingFuel?: [utxo, utxo] (B2 — exactly TWO fuel UTXOs already at
     *   the program: a lock whose action never broadcast; no fresh lock is
     *   built, the deposit tag binds the in-note pair, and the sweep's
     *   shield amount must equal the standing fuel0's FT) }.
     * Requires the role-2 pool to be walletProverCompatible (the registry
     * flag flips only after the web-platform acceptance).
     */
    /* v8 ignore start — the proving half is exercised end-to-end by the
       web-platform chipnet acceptance (scripts/pool-accept.mjs pins the
       witness byte-exactly); the store gates are unit-tested above. */
    async submitRole2Action({ dispatch, state, rootGetters }, { action, amount, recipientDeliveryPoint, onStage, poolId = 'chipnet-pusd-role2', standingFuel = null, standingWalk = null, standingHoldings = null, standingSlot = null }) {
        const entropyHex = rootGetters['profile/getMasterSeed']

        if (!entropyHex) {
            const error = new Error('Open your wallet first (no seed set).')

            dispatch('displayError', error, { root: true })

            throw error
        }

        const network = rootGetters['profile/getNetwork']
        const pool = getPools(network).find((p) => p.id === poolId)

        if (!pool) {
            const error = new Error('The role-2 pool is not registered on this network.')

            dispatch('displayError', error, { root: true })

            throw error
        }

        if (pool.walletProverCompatible !== true) {
            const error = new Error('The role-2 pool is not wallet-prover-compatible yet (awaiting the web-platform acceptance).')

            dispatch('displayError', error, { root: true })

            throw error
        }

        /* Scan THE SELECTED pool — the state UTXO, the action chain and the
           witness tree all come from the scan, so a 3-out submission must
           never scan the (2-out) default pool. */
        console.log('submit: the pre-action scan starting…') // eslint-disable-line no-console
        let scanned = await dispatch('scanPool', { poolId: pool.id })
        console.log('submit: the scan done —', scanned?.scan?.actions?.length ?? '?', 'actions') // eslint-disable-line no-console

        if (!scanned || !scanned.scan) {
            const error = new Error('The pool scan returned no action chain — try again.')

            dispatch('displayError', error, { root: true })

            throw error
        }

        const cluster = await getCluster(network)
        const changeAddress = rootGetters['wallets/getChangeAddress']('BCH')
        const hdNode = rootGetters['wallets/getHDNode']
        const accounts = rootGetters['wallets/getAddresses']('BCH') || []
        const derivationPath = rootGetters['wallets/getDerivationPath']('BCH')
        const accountBase = derivationPath.split('/').slice(0, 4).join('/')
        const payoutAddress = (accounts[0] && accounts[0].address) || changeAddress

        /* Fulcrum UTXOs (tx_hash / tx_pos / value / token_data) normalized to
           the builders' shape (txid / vout / sats / token). */
        const normalize = (utxo) => ({
            txid: utxo.txid || utxo.tx_hash,
            vout: utxo.vout ?? utxo.tx_pos,
            sats: BigInt(utxo.sats ?? utxo.value),
            token: utxo.token || (utxo.token_data ? {
                category: utxo.token_data.category,
                amount: BigInt(utxo.token_data.amount),
                ...(utxo.token_data.nft ? {
                    nft: { capability: utxo.token_data.nft.capability, commitment: utxo.token_data.nft.commitment || '' },
                } : {}),
            } : undefined),
        })

        /* The pool's own UTXOs (the state NFT lives at the program). */
        const poolUtxos = (await cluster.getUtxosWithTokens(scanned.scan.address)).map(normalize)

        /* The blanks are USER-HELD (the lock signs them as P2PKH) — they must
           be selected from the wallet's own UTXOs, never the pool address.
           The lock signs EVERY input with ONE key, so the blanks + funding +
           supply must all sit at the SAME wallet address: group by address
           and pick the first group that can fund the whole lock. */
        const walletUtxos = []

        for (const account of accounts) {
            const utxos = await cluster.getUtxosWithTokens(account.address)

            for (const utxo of utxos || []) {
                walletUtxos.push({ ...normalize(utxo), address: account.address, account })
            }
        }

        /* The PUBLIC value: the deposit for SHIELD/DEPOSIT and the payout for
           UNSHIELD (sign=1); a TRANSFER's public value is 0. The v3 DEPOSIT is
           the onboarding: phantom in-notes (no imported notes, no bootstrap
           seeds — the empty genesis tree), the FT rides fuel0 exactly like a
           shield (sign=0). */
        const isV3 = pool.variant === 'v3' || pool.txInputCount === 5
        /* v4h (the C architecture — the MAINNET Preview v0 pool): the 7-input
           shape; the categories SPLIT (the pool's own category for the
           state/blanks; the HELD asset — real PUSD — for the deposit/holdings
           line). */
        const isV4H = pool.variant === 'v4h' || pool.txInputCount === 7
        /* BLS12-381 (the BN254 migration target): the SIX-input shape — the
           deposit IS the shield path (phantom in-notes — the circuit gates
           membership off), so the wallet's FIRST shield on the live pool
           needs no held notes. */
        const isBls = pool.variant === 'bls12381' || pool.txInputCount === 6
        const shield = action === 'shield' || action === 'unshield' || action === 'deposit' ? BigInt(amount) : 0n
        const transferAmount = action === 'transfer' ? BigInt(amount) : 0n
        const sign = action === 'unshield' ? 1n : 0n
        const outs = pool.outputs === 3 || pool.carrierBytes === 201 ? 3 : 2

        /* The state UTXO is the tip action's out1 (the new state NFT); at
           TRUE genesis (no actions yet) it is the DEPLOY's out1 (the seeded
           state — the very first action spends it). RETRIED: the pool UTXO
           fetch rides electrum-cash listunspent, whose {}-empty shape flake
           (measured across the mainnet + chipnet probes) would otherwise fail
           the FIRST transfer after a just-confirmed shield with "state UTXO
           not found" — a transient, never a real miss (the tip's out1 is
           deterministic). */
        let tip = scanned.scan.actions[scanned.scan.actions.length - 1]
        let stateUtxo = null
        /* THE CONFIRM RACE (measured live, twice): a back-to-back action's
           scan can run while the user's PREVIOUS action is still in the
           mempool — the scan's tip is then the PRIOR action whose state
           output the pending tx already spends (electrum listunspent drops
           mempool-spent UTXOs) and the state lookup misses. The retry RE-SCANS
           (the tip advances once the pending action confirms); re-fetching
           UTXOs against the stale tip can never recover. */
        for (let attempt = 0; attempt < 4 && !stateUtxo?.token?.nft?.commitment; attempt += 1) {
            const utxosNow = attempt === 0 ? poolUtxos : (await cluster.getUtxosWithTokens(scanned.scan.address)).map(normalize)
            stateUtxo = tip
                ? utxosNow.find((u) => u.txid === tip.txid && u.vout === 1)
                : utxosNow.find((u) => u.txid === pool.deployTxid && u.vout === 0) || null
            if (!stateUtxo?.token?.nft?.commitment) {
                await new Promise((r) => setTimeout(r, 4000))
                const rescanned = await dispatch('scanPool', { poolId: pool.id })
                if (rescanned?.scan) {
                    scanned = rescanned
                    tip = scanned.scan.actions[scanned.scan.actions.length - 1]
                    console.log('submit: the state miss — rescanned,', scanned.scan.actions.length, 'actions') // eslint-disable-line no-console
                }
            }
        }

        /* v4h — the holdings line (in5): the PRIOR action's out2 (the H-locked
           FT carrying the committed balance — the scan already validated
           out2's amount == the committed balance, so the outpoint is
           CONSTRUCTED from the scan's chain, not re-queried: the H locking is
           a different scripthash from the pool's); the genesis flag (the first
           action ever — its lock funds the tokenless in5 slot). */
        const genesisNow = scanned.scan.actions.length === 0
        let holdings = null
        if (isV4H && tip) {
            holdings = { txid: tip.txid, vout: 2, sats: Number(pool.holdingsSats || 1000) }
        }

        if (!stateUtxo || !stateUtxo.token?.nft?.commitment) {
            const error = new Error('The role-2 state UTXO was not found at the pool address.')

            dispatch('displayError', error, { root: true })

            throw error
        }

        /* B2 — the STANDING-FUEL path: exactly TWO fuel UTXOs already at the
           program (a lock whose action never broadcast). No fresh lock is
           built; the deposit tag the lock wrote on both fuel UTXOs binds the
           in-note pair the recovery MUST reuse (matchStandingFuelNotes). The
           standing fuel0's FT IS the shield deposit; an unshield/transfer
           lock carries none (the payout comes from the state). */
        let standingPair = null

        if (standingFuel) {
            /* The standing-fuel sweep is a BN254-pool path (the deposit tag
               binds the in-note pair over the BN254 nullifiers —
               matchStandingFuelNotes). The BLS pool's recovery equivalent is
               NOT wired yet; refuse loudly rather than mis-derive the pair. */
            if (isBls) {
                const error = new Error('The standing-fuel sweep is not wired for the BLS12-381 pool yet.')

                dispatch('displayError', error, { root: true })

                throw error
            }

            if (!Array.isArray(standingFuel) || standingFuel.length !== 2 || !standingFuel[0] || !standingFuel[1]) {
                const error = new Error('The standing-fuel sweep needs exactly TWO fuel UTXOs at the program.')

                dispatch('displayError', error, { root: true })

                throw error
            }

            const fuelTags = standingFuel.map((u) => String(u.token?.nft?.commitment ?? '').replace(/^0x/, '').toLowerCase())
            const fuel0Ft = BigInt(standingFuel[0].token?.amount ?? 0)
            const fuel1Ft = BigInt(standingFuel[1].token?.amount ?? 0)

            if (!fuelTags[0] || fuelTags[0] !== fuelTags[1]) {
                const error = new Error('The two standing fuel UTXOs must carry the SAME deposit tag.')

                dispatch('displayError', error, { root: true })

                throw error
            }

            if (fuel1Ft !== 0n) {
                const error = new Error('The standing fuel1 must carry no FT (the deposit rides fuel0 only).')

                dispatch('displayError', error, { root: true })

                throw error
            }

            if (action === 'shield') {
                /* The sweep's deposit already rides the fuel — the amount and
                   the fuel0 FT must agree (token conservation on-chain). */
                if (shield !== fuel0Ft) {
                    const error = new Error('The shield amount (' + shield + ') must equal the standing fuel0\u2026s FT (' + fuel0Ft + ') — the deposit already rides the fuel.')

                    dispatch('displayError', error, { root: true })

                    throw error
                }
            } else if (fuel0Ft !== 0n) {
                const error = new Error('A standing-fuel ' + action + ' needs a 0-FT fuel0 (only a shield deposits through the lock).')

                dispatch('displayError', error, { root: true })

                throw error
            }

            standingPair = await matchStandingFuelNotes({ commitment: fuelTags[0], ownNotes: state.notes, bootstrapNotes: pool.bootstrapNotes })

            if (!standingPair) {
                const error = new Error('No in-note pair (own notes or the public bootstrap pair) matches the standing fuel\u2026s deposit tag — the fuel is not recoverable by this wallet.')

                dispatch('displayError', error, { root: true })

                throw error
            }
        }

        /* A plain BCH UTXO funds the lock: 2 x 15,000 fuel sats + the lock fee
           (the blanks and the supply add their own sats to the lock's inputs). */
        const byAddress = new Map()

        for (const utxo of walletUtxos) {
            if (!byAddress.has(utxo.address)) byAddress.set(utxo.address, [])

            byAddress.get(utxo.address).push(utxo)
        }

        let lockSet = null
        let lockKey = null

        /* The standing-fuel path needs NO fresh lock — no blanks, no funding,
           no supply, no P2PKH key. */
        for (const [address, utxos] of (!standingFuel ? byAddress : [])) {
            const blanks = selectBlanks(utxos, pool.assetCategory)

            /* Accumulate the plain UTXOs (largest first) until the fuel +
               fee fit — the lock signs every input with the same key. The v3
               lock needs 2×23,000 fuel + 2×2,000 walk dust + fee. */
            /* The v4h lock also funds the H pair (in6 always + in5 at genesis).
               The BLS lock needs 2×30,000 fuel + the 1,000-sat tokenless step
               + 2×2,000 walk dust + the ~1.6k lock fee (2 sat/B on ~820 B). */
            const genesisNow = scanned.scan.actions.length === 0
            const fundingNeed = isV3
                ? 2n * BigInt(pool.fuelSats || 23000) + 2n * BigInt(pool.walkSats || 2000) + 600n
                : isV4H
                    ? 2n * BigInt(pool.fuelSats || 23000) + 2n * BigInt(pool.walkSats || 2000) + (genesisNow ? 2n : 1n) * BigInt(pool.holdingsSats || 1000) + 600n
                    : isBls
                        ? 2n * BigInt(pool.fuelSats || 30000) + BigInt(pool.program?.stepSats || 1000) + 2n * BigInt(pool.program?.walkSats || 2000) + 2000n
                        : 32000n
            const funding = []
            let fundTotal = 0n

            for (const u of utxos.filter((c) => !c.token).sort((a, b) => (a.sats < b.sats ? 1 : -1))) {
                funding.push(u)
                fundTotal += u.sats
                if (fundTotal >= fundingNeed) break
            }

            /* Only a SHIELD/DEPOSIT moves FT through the lock; an UNSHIELD's
               payout comes from the STATE (a deposit would double the FT and
               break the program's conservation check). */
            /* The deposit SUPPLY: the HELD asset on v4h (the user pre-sends
               their real PUSD to their wallet — the Hush's §3 answer), the
               pool category on the legacy pools. */
            const supplyCategory = isV4H ? (pool.heldCategory ?? pool.assetCategory) : pool.assetCategory
            const supply = (action === 'shield' || ((isV3 || isV4H || isBls) && action === 'deposit')) && shield > 0n
                ? utxos.find((u) => u.token && u.token.category === supplyCategory && !u.token.nft && u.token.amount >= shield)
                : null

            /* Acceptance debug — the lock-search verdict per address (the
               mainnet first-run diagnosis; the blanks/funding/supply
               breakdown in one line). */
            console.log('submit: locksearch', address.slice(0, 20) + '…', 'utxos', utxos.length, 'tokens', utxos.filter((u) => u.token).map((u) => String(u.token.category).slice(0, 8) + ':' + String(u.token.amount) + (u.token.nft ? '+nft' : '')).join(',') || '(none)', 'blanks', blanks ? blanks.length : 0, 'fundNeed', fundingNeed.toString(), 'fundTotal', fundTotal.toString(), 'supply', supply ? String(supply.token.amount) : 'none') // eslint-disable-line no-console

            if (!blanks) continue

            if (funding.length === 0 || fundTotal < fundingNeed - 2000n) continue

            if ((action === 'shield' || action === 'deposit') && shield > 0n && !supply) continue

            lockSet = { address, account: funding[0].account, blanks, funding, supply }
            break
        }

        if (!lockSet && !standingFuel) {
            const error = new Error(shield > 0n
                ? 'The lock needs ONE wallet address holding 2 blanks + 30,000 sats of plain BCH + a ' + pool.assetCategory.slice(0, 8) + '… FT UTXO covering the deposit.'
                : 'The lock needs ONE wallet address holding 2 blanks + 30,000 sats of plain BCH.')

            dispatch('displayError', error, { root: true })

            throw error
        }

        console.log('submit: the funding', lockSet ? 'FOUND at ' + lockSet.address.slice(0, 20) + '…' : 'NOT FOUND (standing)', '', standingFuel ? 'standing' : '') // eslint-disable-line no-console
        if (lockSet) {
            /* The lock signs with the selected address's HD key — the pool spend
               key is NOT a BCH key and must never sign P2PKH inputs. */
            const lockPath = lockSet.account.branch === 1
                ? `${accountBase}/1/${lockSet.account.index}`
                : `${derivationPath}/${lockSet.account.index}`
            const lockNode = derivePath(hdNode, lockPath)
            lockKey = { privateKey: toPrivateKeyBytes(lockNode), publicKey: toPublicKeyBytes(lockNode) }
        }

        const prove = async () => {
            /* The FULL witness tree: the registry genesis leaves followed by
               every action's cm0/cm1 at the scan-assigned global indices. */
            const leaves = assembleLeaves(scanned.scan, pool)

            /* EXACTLY two in-notes: the STANDING path spends the pair the
               fuel's deposit tag binds (matchStandingFuelNotes above); the
               fresh-lock path spends the wallet's own (largest first), filled
               with the pool's published bootstrap notes for a first deposit. */
            const { picked: inNotes } = standingPair
                ? { picked: standingPair }
                /* A v3 DEPOSIT spends NO in-notes (the phantom path — the
                   empty-genesis onboarding): the selection must be skipped
                   entirely, else it throws before the witness can engage. */
                : (isV3 || isV4H || isBls) && action === 'deposit'
                    ? { picked: null }
                    : selectInNotes({
                action,
                amount: BigInt(amount),
                ownNotes: state.notes,
                /* The bootstrap pair funds the GENESIS action only. After any
                   action exists it is spent; reusing it double-spends the
                   seeds and tags the deposit with a PUBLIC nullifier pair
                   (the standing-lock finding, 2026-11-26). */
                bootstrapNotes: scanned.scan.actions.length === 0 ? pool.bootstrapNotes : [],
            })

            /* Fresh out-note secrets (the nk · G convention — spendable later). */
            const { buildBabyjub } = await import('circomlibjs')
            const bbj = await buildBabyjub()
            const F = bbj.F
            const modr = (x) => ((x % F.p) + F.p) % F.p
            const pubOf = (nk) => { const p = bbj.mulPointEscalar(bbj.Base8, nk); const x = BigInt(F.toObject(p[0])); if (x >= F.p) throw new Error('out-note ownerPub out of range'); return x }
            /* CSPRNG note secrets (the old tx-derived seed was public data). */
            const rnd = async () => {
                const bytes = new Uint8Array(32)
                crypto.getRandomValues(bytes)
                return modr(BigInt('0x' + [...bytes].map((b) => b.toString(16).padStart(2, '0')).join('')))
            }

            /* A v3 deposit carries NO in-notes (the phantom path) — the sum
               is the empty 0n, not a null crash. */
            const inSum = (inNotes || []).reduce((sum, n) => sum + n.note.value, 0n)
            const outSum = inSum + (sign ? -shield : shield)
            if (outSum < 0n) throw new Error('The selected notes do not cover the unshield amount.')

            /* The fixed 2-out shape (value-conserved):
               shield   : out0 = SELF (total + amount)  out1 = SELF 0
               transfer : out0 = RECIPIENT (amount)     out1 = SELF (total - amount)
               unshield : out0 = SELF (total - amount)  out1 = SELF 0 */
            const selfNote = async (value) => {
                /* DP-KEYED (the received-note scheme — scan.js sets a
                   received note's nk to the wallet's deterministic pool
                   spend key): the owner pub IS the delivery-point pub, so a
                   deposit's own notes ride the SAME NP01 packet schema a
                   transfer recipient gets ({value, ownerPub, rho, r} —
                   complete: nk re-derives from the seed) and survive ANY
                   wallet restore through the mailbox. The random per-note
                   keys orphaned every pre-fix deposit (measured: three frozen
                   deposits tonight — the notes lived only in the session
                   seal, and the self-delivery find mismatched the dp pub
                   with 'no recipient out-note to deliver'). */
                const nk = BigInt(deriveSpendKey(hexToBytes(entropyHex)))
                return { value, ownerPub: pubOf(nk), rho: await rnd(), r: await rnd(), nk }
            }

            let outNotes

            if (outs === 3) {
                if (action === 'transfer') {
                    if (outSum < transferAmount) throw new Error('The selected notes do not cover the transfer amount.')

                    const recipientOwnerPub = await ownerPubFromDeliveryPoint(parseDeliveryPoint(recipientDeliveryPoint))
                    const change = outSum - transferAmount
                    const half = change / 2n

                    outNotes = [
                        { value: transferAmount, ownerPub: recipientOwnerPub, rho: await rnd(), r: await rnd() },
                        await selfNote(change - half),
                        await selfNote(half),
                    ]
                } else {
                    /* The 3-out demo's 40/30/30 split (the note-management shape). */
                    const out0 = outSum * 2n / 5n
                    const out1 = outSum * 3n / 10n

                    outNotes = [await selfNote(out0), await selfNote(out1), await selfNote(outSum - out0 - out1)]
                }
            } else if (action === 'transfer') {
                if (outSum < transferAmount) throw new Error('The selected notes do not cover the transfer amount.')

                const recipientOwnerPub = await ownerPubFromDeliveryPoint(parseDeliveryPoint(recipientDeliveryPoint))

                outNotes = [
                    { value: transferAmount, ownerPub: recipientOwnerPub, rho: await rnd(), r: await rnd() },
                    await selfNote(outSum - transferAmount),
                ]
            } else if (action === 'shield') {
                outNotes = [await selfNote(outSum), await selfNote(0n)]
            } else {
                outNotes = [await selfNote(outSum), await selfNote(0n)]
            }

            /* ── THE BLS12-381 PATH — the migration target's pipeline ──
               The witness (the op-tooling's exact recipe, oracle-pinned vs
               the regenerated live ops), the snarkjs fullProve against the
               CEREMONY assets (the Worker mirror — snarkjs 0.7.6 proves
               bls12-381 natively), then the op assembly. The BLS deposit IS
               the shield verb (phantom in-notes — the circuit gates membership
               off), so a wallet's FIRST shield on the live pool needs no held
               notes. */
            if (isBls) {
                const isDeposit = action === 'deposit' || action === 'shield'

                const witness = buildBlsWitness({
                    inNotes: isDeposit ? null : inNotes,
                    outNotes: outNotes.map(({ value, ownerPub, rho, r }) => ({ value, ownerPub, rho, r })),
                    leaves,
                    publicValueAbs: shield,
                    publicValueSign: sign,
                    isDeposit,
                    assetCategory: BigInt('0x' + pool.assetCategory),
                    spentKeys: scanned.scan.spentKeys || [],
                })

                /* The Worker-mirrored ceremony assets (the 168.5-MB zkey cannot
                   ship on Pages; the pinned mirror serves it with CORS *). */
                const { proof, publicSignals } = await generateProof(witness.input, PROVING_WASM_BLS_URL, PROVING_ZKEY_BLS_URL)

                /* The op (the bls-op.json shape) the six-input builder
                   consumes; outNotes carry the wallet's OWN nk for the local
                   record (the recipient's out-note has none — the recipient
                   re-derives theirs from their seed at the mailbox). */
                const op = buildBlsOp(witness, { proof, publicSignals }, {
                    action: isDeposit ? 'deposit' : action,
                    outNotes,
                    balanceBefore: BigInt(stateUtxo.token.amount),
                })

                return op
            }

            /* ── THE V4H (the C architecture) PATH — the holdings pipeline ── */
            if (isV4H) {
                /* The witness binds the HELD asset (the real PUSD — the circuit's
                   category witness; the check-6 lesson). */
                const { input, cm, newMerkleRoot, nf } = await buildPoolWitnessV3({
                    inNotes: action === 'deposit' ? null : inNotes,
                    outNotes: outNotes.map(({ value, ownerPub, rho, r }) => ({ value, ownerPub, rho, r })),
                    leaves,
                    publicValueAbs: shield,
                    publicValueSign: sign,
                    assetCategory: BigInt('0x' + pool.heldCategory),
                    isDeposit: action === 'deposit',
                })

                /* M2 — the v4h (mainnet) proofs come from the POST-MPC zkey
                   (de7875e3… — the three-contribution chain); the wasm is the
                   SAME circuit (a9b4b03d…). The chipnet v3 branch below keeps
                   the chipnet 1-of-1 trio (942f8fc5…). */
                const { proof, publicSignals } = await generateProof(input, PROVING_WASM_V3_URL, PROVING_ZKEY_V3_MPC_URL)

                const carrier = encodeRole2Carrier({
                    nf0: nf[0], nf1: nf[1], cm0: cm[0], cm1: cm[1], cm2: cm[2],
                    newRoot: newMerkleRoot, pv: shield, sign,
                }, 3)

                /* The walk data: the SCAN's spent-key set + this action's keys. */
                const leHexOf = (value) => {
                    const bytes = new Uint8Array(32)
                    let x = BigInt(value)
                    for (let i = 0; i < 32; i += 1) { bytes[i] = Number(x & 0xffn); x >>= 8n }
                    return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('')
                }
                const walk = nullifierWalkData({
                    spentKeys: scanned.scan.spentKeys || [],
                    kA: leHexOf(nf[0]),
                    kB: leHexOf(nf[1]),
                })

                /* The balance: the scan's VALIDATED chain (the state NFT is
                   FT-less in v4h — the authenticated balance is the
                   commitment's third field, which the scan re-derived). */
                const priorActions = scanned.scan.actions || []
                const balance = priorActions.length ? priorActions[priorActions.length - 1].newBalance : 0n
                const newBalance = balance + shield - 2n * sign * shield

                const scenarioArgs = {
                    sc: { nf0: nf[0], nf1: nf[1], cm0: cm[0], cm1: cm[1], cm2: cm[2], newRoot: newMerkleRoot, pv: shield, sign },
                    n0: BigInt(publicSignals[0]),
                    nullSet: walk,
                    balance,
                    /* BYTES, not the hex string — v7SourceOutputs feeds these
                       straight into new Uint8Array(categoryDisplay): a string
                       there becomes 64 ZERO bytes (the wrong category) and
                       the fill-sizing evals fail on EVERY iteration — the
                       40-iteration grind froze the first mainnet v4h run
                       (the Hush tool passes Buffer.from(x, 'hex')). */
                    categoryDisplay: hexToBytes(pool.assetCategory),
                    assetCategoryDisplay: hexToBytes(pool.heldCategory),
                }

                const { produceRole2InputsV4h, v4hHUnlocking, v4hHoldingsCovenant } = await import('@/lib/pool/verifier-role2-v4h.js')
                /* The H covenant: rebuilt from the deployed pins + asserted
                   against the registry record (the drift guard). */
                const hc = v4hHoldingsCovenant({
                    progLockingHashHex: pool.program.progLockingHash,
                    walkAHashHex: pool.program.walkPins[0],
                    walkBHashHex: pool.program.walkPins[1],
                })
                if (hc.lockingHex !== pool.program.hLockingHex) throw new Error('pool: the H covenant drifted from the deployed record')
                const hUnlocking = v4hHUnlocking({
                    progLockingHashHex: pool.program.progLockingHash,
                    walkAHashHex: pool.program.walkPins[0],
                    walkBHashHex: pool.program.walkPins[1],
                })

                const { unlockings, walkUnlockings } = produceRole2InputsV4h({
                    proof,
                    publicSignals,
                    categoryOnChain: pool.categoryOnChain,
                    assetCategoryOnChain: pool.assetCategoryOnChain,
                    walkAHash: pool.program.walkPins[0],
                    walkBHash: pool.program.walkPins[1],
                    hScript: hc.script,
                    hLocking: hexToBytes(hc.lockingHex),
                    scenarioArgs,
                })

                /* The 96-B commitment: LE32(newRoot) ‖ finalNullRoot ‖ LE32(newBalance). */
                const rootLE = new Uint8Array(32)
                let rootValue = newMerkleRoot
                for (let i = 0; i < 32; i += 1) { rootLE[i] = Number(rootValue & 0xffn); rootValue >>= 8n }
                const bal32 = new Uint8Array(32)
                let balValue = newBalance
                for (let i = 0; i < 32; i += 1) { bal32[i] = Number(balValue & 0xffn); balValue >>= 8n }

                return {
                    carrier,
                    unlockings,
                    walkUnlockings,
                    hUnlocking,
                    newRoot: rootLE,
                    finalNullRoot: hexToBytes(walk.finalNullRoot),
                    newBalance,
                    outNotes,
                }
            }

            /* ── THE V3 (pool4) PATH — the walk-data pipeline ── */
            if (isV3) {
                const { input, cm, newMerkleRoot, nf } = await buildPoolWitnessV3({
                    /* a DEPOSIT spends NO in-notes (the phantom path — the
                       empty-genesis onboarding); transfer/unshield select the
                       same pair as the 3-out flow. */
                    inNotes: action === 'deposit' ? null : inNotes,
                    outNotes: outNotes.map(({ value, ownerPub, rho, r }) => ({ value, ownerPub, rho, r })),
                    leaves,
                    publicValueAbs: shield,
                    publicValueSign: sign,
                    assetCategory: BigInt('0x' + pool.assetCategory),
                    isDeposit: action === 'deposit',
                })

                const { proof, publicSignals } = await generateProof(input, PROVING_WASM_V3_URL, PROVING_ZKEY_V3_URL)

                const carrier = encodeRole2Carrier({
                    nf0: nf[0], nf1: nf[1], cm0: cm[0], cm1: cm[1], cm2: cm[2],
                    newRoot: newMerkleRoot, pv: shield, sign,
                }, 3)

                /* The walk data: the SCAN's reconstructed spent-key set +
                   THIS action's two keys (the SMT anchors at the live state
                   commitment's second half; a replay THROWS here). */
                const leHexOf = (value) => {
                    const bytes = new Uint8Array(32)
                    let x = BigInt(value)
                    for (let i = 0; i < 32; i += 1) { bytes[i] = Number(x & 0xffn); x >>= 8n }
                    return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('')
                }
                const walk = nullifierWalkData({
                    spentKeys: scanned.scan.spentKeys || [],
                    kA: leHexOf(nf[0]),
                    kB: leHexOf(nf[1]),
                })

                const balance = BigInt(stateUtxo.token.amount)
                const scenarioArgs = {
                    sc: { nf0: nf[0], nf1: nf[1], cm0: cm[0], cm1: cm[1], cm2: cm[2], newRoot: newMerkleRoot, pv: shield, sign },
                    n0: BigInt(publicSignals[0]),
                    nullSet: walk,
                    balance,
                    categoryDisplay: stateUtxo.token.category,
                }

                const { produceRole2InputsV3 } = await import('@/lib/pool/verifier-role2-v3.js')
                /* The walk unlockings come WITH the transaction build (the
                   scripts ride as the redeem pushes — v3.1; the P2SH32 wraps
                   are the on-chain lockings). */
                const { unlockings, walkUnlockings } = produceRole2InputsV3({
                    proof,
                    publicSignals,
                    categoryOnChain: pool.categoryOnChain,
                    walkAHash: pool.program.walkPins[0],
                    walkBHash: pool.program.walkPins[1],
                    scenarioArgs,
                })

                const newBalance = balance + shield - 2n * sign * shield
                const rootLE = new Uint8Array(32)
                let rootValue = newMerkleRoot
                for (let i = 0; i < 32; i += 1) { rootLE[i] = Number(rootValue & 0xffn); rootValue >>= 8n }

                return {
                    carrier,
                    unlockings,
                    walkUnlockings,
                    newRoot: rootLE,
                    finalNullRoot: hexToBytes(walk.finalNullRoot),
                    newBalance,
                    outNotes,
                }
            }

            const witness = outs === 3
                ? await buildPoolWitness3out({
                    inNotes,
                    outNotes: outNotes.map(({ value, ownerPub, rho, r }) => ({ value, ownerPub, rho, r })),
                    leaves,
                    publicValueAbs: shield,
                    publicValueSign: sign,
                    assetCategory: BigInt('0x' + pool.assetCategory),
                })
                : await buildPoolWitness({
                    inNotes,
                    outNotes: outNotes.map(({ value, ownerPub, rho, r }) => ({ value, ownerPub, rho, r })),
                    leaves,
                    publicValueAbs: shield,
                    publicValueSign: sign,
                    assetCategory: BigInt('0x' + pool.assetCategory),
                })

            /* The Worker-mirrored proving assets (the 97 MB zkey cannot ship
               on Pages; the relative defaults are local-dev only). */
            const { proof, publicSignals } = await generateProof(witness, outs === 3 ? PROVING_WASM_3OUT_URL : PROVING_WASM_URL, outs === 3 ? PROVING_ZKEY_3OUT_URL : PROVING_ZKEY_URL)
            const commitment = String(stateUtxo.token.nft.commitment || '')
            const oldNull = hexToBytes(commitment).slice(32)
            const newRoot = BigInt(witness.newMerkleRoot)
            const nf0 = BigInt(witness.nf[0])
            const nf1 = BigInt(witness.nf[1])
            const cm0 = BigInt(witness.cm[0])
            const cm1 = BigInt(witness.cm[1])
            const cm2 = outs === 3 ? BigInt(witness.cm[2]) : undefined
            const carrier = encodeRole2Carrier({ nf0, nf1, cm0, cm1, ...(outs === 3 ? { cm2 } : {}), newRoot: BigInt(newRoot), pv: shield, sign }, outs)
            const sha256 = async (bytes) => new Uint8Array(await crypto.subtle.digest('SHA-256', bytes))
            /* The new nullifier set: SHA256(oldNull ‖ nf0 ‖ nf1) with nf0/nf1
               in the carrier's LE byte order — the program recomputes it from
               exactly those bytes (the pool-hook's check 7). */
            const newNull = await sha256(new Uint8Array([...oldNull, ...carrier.slice(0, 64)]))
            const scenarioArgs = {
                sc: { nf0, nf1, cm0, cm1, ...(outs === 3 ? { cm2 } : {}), newRoot: BigInt(newRoot), pv: shield, sign },
                n0: BigInt(publicSignals[0]),
                balance: BigInt(stateUtxo.token.amount),
                oldNull,
                categoryDisplay: stateUtxo.token.category,
            }
            const unlockings = outs === 3
                ? (await import('@/lib/pool/verifier-role2-3out.js')).produceRole2Inputs3out({ proof, publicSignals, categoryOnChain: pool.categoryOnChain, scenarioArgs })
                : (await import('@/lib/pool/verifier-role2.js')).produceRole2Inputs({ proof, publicSignals, scenarioArgs })
            const newBalance = BigInt(stateUtxo.token.amount) + shield - 2n * sign * shield

            /* The state NFT commitment carries the 32-byte LE root. */
            const rootLE = new Uint8Array(32)
            let rootValue = newRoot
            for (let i = 0; i < 32; i += 1) { rootLE[i] = Number(rootValue & 0xffn); rootValue >>= 8n }

            return { carrier, unlockings, newRoot: rootLE, newNull, newBalance, outNotes }
        }

        console.log('submit: the payoutAddress', payoutAddress, '— the orchestrator starting…') // eslint-disable-line no-console
        let result
        try {
            const submit = async (lib, extra = {}) => lib({
                pool,
                state: stateUtxo,
                /* The standing-fuel path passes the TWO fuel UTXOs and builds
                   NO fresh lock (no blanks/funding/supply/P2PKH key). */
                ...(standingFuel
                    ? (isV3
                        /* The v3 standing lock: the fuel pair AND the walk pair
                           (the sweep tool supplies both). */
                        ? { standing: { fuel: standingFuel, walk: standingWalk } }
                        : isV4H
                            /* The v4h standing lock: fuel + walks + the H
                               pair (holdings + slot — the sweep tool). */
                            ? { standing: { fuel: standingFuel, walk: standingWalk, holdings: standingHoldings, slot: standingSlot } }
                            : { standingFuel })
                    : {
                    blanks: lockSet.blanks,
                    funding: lockSet.funding,
                    supply: lockSet.supply,
                    /* v4h: the holdings line (the prior action's out2) + the
                       genesis flag (the first action's lock funds in5). */
                    ...(isV4H ? { holdings, isGenesis: genesisNow } : {}),
                }),
                /* The lock's DEPOSIT (a shield/deposit only) — the public
                   value rides the proof/carrier separately. */
                shield: (action === 'shield' || action === 'deposit') ? shield : 0n,
                ...(standingFuel ? {} : {
                    changeAddress: lockSet.address,
                    privateKey: lockKey.privateKey,
                }),
                prove,
                broadcast: (hex) => {
                    /* Acceptance debug: the harness evaluates the captured tx on
                       the BCH-2026 VM when a broadcast is rejected. */
                    if (typeof window !== 'undefined') window.__lastBroadcastHex = hex
                    /* CAPTURE-ONLY mode (the mainnet action-builder diagnosis):
                       the page sets window.__CAPTURE_ONLY = true to build the
                       lock + action WITHOUT touching the chain — the hexes
                       land on window.__capturedHexes for the offline VM eval.
                       Nothing burns while the builder is being fixed. */
                    if (typeof window !== 'undefined' && window.__CAPTURE_ONLY) {
                        ;(window.__capturedHexes = window.__capturedHexes || []).push(hex)
                        /* The REAL computed txid (DSHA of the signed tx,
                           display-reversed) — the action's inputs reference
                           the lock by this, so the captured pair must be
                           self-consistent for the offline VM eval. */
                        return bytesToHex(hash256(hexToBytes(hex)).reverse())
                    }
                    return cluster.broadcast(hex)
                },
                onStage,
                saveNotes: async (notes) => {
                    await dispatch('recordRole2Notes', {
                        ...notes,
                        pool,
                        leafIndexBase: (pool.genesisLeafCount || (pool.genesisLeaves || []).length) + scanned.scan.actions.length * outs,
                    })
                },
                payoutAddress,
                ...extra,
            })

            result = isBls
                ? await submit(submitBlsActionLib)
                : isV4H
                    ? await submit(submitRole2ActionV4HLib)
                    : isV3
                        ? await submit(submitRole2ActionV3Lib)
                        : await submit(submitRole2ActionLib)
        } catch (error) {
            /* Acceptance debug — the FULL failure surface (the broadcast's
               raw rejection text is otherwise visible only in the transient
               error notification; the mainnet action-phase diagnosis needs it
               on the console — the displayError toast is gone in seconds). */
            console.error('submit: the action pipeline failed:', error) // eslint-disable-line no-console
            dispatch('displayError', error, { root: true })
            throw error
        }

        /* B3 — the off-chain note delivery: a TRANSFER's recipient out-note
           is encrypted (the NP01 packet) + published to the note mailbox.
           GUARDED: the action is ALREADY on-chain — a mailbox failure must
           never fail the submit (the outbox entry is committed BEFORE the
           publish and re-delivers on every scan until receipted). */
        if (action === 'transfer' && recipientDeliveryPoint && result && Array.isArray(result.outNotes) && result.outNotes.length > 0) {
            try {
                const delivery = await dispatch('deliverTransferNote', { result, recipientDeliveryPoint, network: rootGetters['profile/getNetwork'] })

                dispatch('displayNotification', delivery && delivery.delivered
                    ? 'Transfer broadcast — the recipient note is delivered.'
                    : 'Transfer broadcast — the recipient note is queued for delivery.', { root: true })
            } catch (err) {
                console.error('note-mailbox delivery failed:', err) // eslint-disable-line no-console

                dispatch('displayNotification', 'Transfer broadcast — the recipient note will be re-delivered on your next scan.', { root: true })
            }
        }

        /* B3-RESTORE — a DEPOSIT (the Shield-first verb) SELF-DELIVERS its
           own notes to the depositor's own delivery point. The deposit's
           out-notes otherwise live ONLY in the local seal (the on-chain
           carrier carries commitments, never preimages), so a wallet
           restore orphaned them forever: the first mainnet resume run
           restored A fresh and the transfer died on "needs two input notes"
           while the deposited PUSD sat unspendable in the H slot (the
           restore-fragility class that burned the first 5). The SAME
           mailbox path a transfer recipient uses (fetch → trial-decrypt →
           cm-dedup → record → receipt clears the outbox) now recovers a
           depositor's notes after ANY restore. Identically guarded: the
           action is already on-chain; a mailbox failure never fails the
           submit. */
        if ((action === 'deposit' || action === 'shield') && result && Array.isArray(result.outNotes) && result.outNotes.length > 0) {
            try {
                const ownDeliveryPointBytes = await deriveDeliveryPoint(deriveSpendKey(hexToBytes(entropyHex)))
                /* deliverTransferNote takes the 64-hex DELIVERY POINT STRING
                   (parseDeliveryPoint validates the hex — the bytes form
                   failed the parse; measured on the first chipnet v4h run). */
                const ownDeliveryPoint = Array.from(ownDeliveryPointBytes, (b) => b.toString(16).padStart(2, '0')).join('')
                const delivery = await dispatch('deliverTransferNote', { result, recipientDeliveryPoint: ownDeliveryPoint, network: rootGetters['profile/getNetwork'] })

                dispatch('displayNotification', delivery && delivery.delivered
                    ? 'Shield complete — your shielded note is backed up to your private delivery point.'
                    : 'Shield complete — your shielded note delivery is queued.', { root: true })
            } catch (err) {
                console.error('note-mailbox self-delivery failed:', err) // eslint-disable-line no-console

                dispatch('displayNotification', 'Shield complete — your note will be re-delivered to your delivery point on your next scan.', { root: true })
            }
        }

        dispatch('displayNotification', 'Role-2 action broadcast!', { root: true })
        return result
    },
    /* v8 ignore stop */

    /*
     * Derive the seal key from the wallet entropy and decrypt the persisted
     * ciphertext into the runtime-only `notes` mirror. No-op (returns false)
     * when no seed is set yet; returns whether the store is unlocked.
     */
    async unlockPool({ commit, state, dispatch, rootGetters }) {
        const entropyHex = rootGetters['profile/getMasterSeed']

        if (!entropyHex) {
            return false
        }

        _sealKey = await deriveSealKey(entropyHex)

        if (state.sealed) {
            const notes = await unsealJSON(state.sealed, _sealKey)

            commit('SET_NOTES', { notes })
        }

        /* B3 — re-publish any pending outbox notes at boot (fire-and-forget:
           relays dedupe by event id; unlockPool must not block on them). */
        if ((state.outbox || []).length > 0) {
            dispatch('republishOutbox').catch((err) => {
                console.error('note-mailbox boot republish failed:', err) // eslint-disable-line no-console
            })
        }

        return true
    },

    /*
     * G5 — BUY tag blanks from the pool's VENDING MACHINE (the permissionless,
     * operator-free acquisition: the buyer's tokenless funding input pays the
     * exact pinned price to the operator P2PKH and the blank lands at the
     * funding input's OWN locking — no signature, no permission; the covenant
     * builder is buildBuyBlankTx, live-proven against the chipnet machine
     * 2026-11-28, buy 5c83810f…).
     *
     * One transaction per blank, each from a DISTINCT tokenless funding UTXO
     * (the change of buy N is unconfirmed when buy N+1 builds — distinct
     * inputs never conflict). The blanks land at the SAME address the lock
     * funding uses (account 0 — the payout address), so a fresh blank is
     * immediately lock-fundable.
     */
    async buyBlanks({ rootGetters }, { poolId, count = 2 }) {
        const network = rootGetters['profile/getNetwork']
        const pool = (poolId && getPools(network).find((p) => p.id === poolId)) || null

        if (!pool || !pool.vending) {
            throw new Error('pool: no vending machine registered for this pool')
        }

        const cluster = await getCluster(network)
        const hdNode = rootGetters['wallets/getHDNode']
        const accounts = rootGetters['wallets/getAddresses']('BCH') || []
        const derivationPath = rootGetters['wallets/getDerivationPath']('BCH')
        const accountBase = derivationPath.split('/').slice(0, 4).join('/')
        const account = accounts[0]

        if (!account) {
            throw new Error('pool: no wallet address to fund the blank buy')
        }

        /* The buyer signs with the ADDRESS's HD key (the pool spend key is
         * NOT a BCH key and must never sign P2PKH inputs). */
        const buyPath = account.branch === 1
            ? `${accountBase}/1/${account.index}`
            : `${derivationPath}/${account.index}`
        const buyNode = derivePath(hdNode, buyPath)
        const privateKey = toPrivateKeyBytes(buyNode)
        const publicKey = toPublicKeyBytes(buyNode)
        const buyerLockingHex = bytesToHex(addressToLockingBytecode(account.address))

        /* The machine's stock — the scripthash listunspent CARRIES token_data
         * (the extra include_tokens param BREAKS the scripthash form — the
         * measured live-Fulcrum quirk; see scripts/buy-blanks.mjs). */
        const scripthash = await vendingScripthash(hexToBytes(pool.vending.lockingBytecode))
        const machineUtxos = await cluster.request('blockchain.scripthash.listunspent', scripthash)
        const isBlank = (u) => {
            const t = u.token_data
            return t && t.nft && t.category === pool.assetCategory
                && (t.nft.commitment === '' || t.nft.commitment === undefined)
                && !String(t.nft.capability).match(/minting/i)
                && BigInt(t.amount || 0) === 0n
        }
        const blanks = (Array.isArray(machineUtxos) ? machineUtxos : []).filter(isBlank)
            .sort((a, b) => a.tx_hash.localeCompare(b.tx_hash))

        if (blanks.length === 0) {
            throw new Error('pool: the vending machine is sold out — the operator restocks it')
        }

        /* The funding: DISTINCT tokenless UTXOs at the buyer address (the raw
         * Fulcrum form: tx_hash / tx_pos / value / token_data), one per buy,
         * each covering the price + the fee buffer. */
        const addressUtxos = await cluster.getUtxosWithTokens(account.address)
        const fundings = (Array.isArray(addressUtxos) ? addressUtxos : [])
            .filter((u) => !u.token_data && Number(u.value) >= pool.vending.priceSats + 2000)
            .sort((a, b) => Number(b.value) - Number(a.value))

        const n = Math.min(Number(count) || 1, blanks.length, fundings.length)

        if (n < 1) {
            throw new Error(fundings.length === 0
                ? 'pool: no spendable BCH at the wallet address to buy blanks'
                : 'pool: not enough machine stock for the requested blanks')
        }

        const txids = []
        for (let i = 0; i < n; i += 1) {
            const { hex } = await buildBuyBlankTx({
                machineUtxo: { txid: blanks[i].tx_hash, vout: blanks[i].tx_pos, sats: BigInt(blanks[i].value) },
                fundingUtxo: { txid: fundings[i].tx_hash, vout: fundings[i].tx_pos, sats: BigInt(fundings[i].value) },
                vending: pool.vending,
                categoryDisplayHex: pool.assetCategory,
                buyerLockingHex,
                privateKey,
                publicKey,
            })
            txids.push(await cluster.broadcast(hex))
        }

        return { bought: txids.length, txids }
    },

    /* Drop the seal key and the decrypted mirror (ciphertext stays persisted). */
    lockPool({ commit }) {
        _sealKey = null

        commit('SET_NOTES', { notes: [] })
    },

    /*
     * Destroy ALL pool state (runtime notes, public leaves, the persisted
     * ciphertext AND the derived seal key) — dispatched when the wallet
     * itself is destroyed (Settings → Destroy), so a newly-created wallet
     * starts with a clean pool instead of inheriting stale (undecryptable)
     * leaves/ciphertext from the destroyed one.
     */
    resetPool({ commit }) {
        /* Drop the (derived) seal key. */
        _sealKey = null

        commit('RESET_POOL')
    },

    /*
     * submitMulti6Action — the MULTI-ASSET generation's action path (the
     * fee-from-pool architecture: NO lock, NO blanks, NO fee input):
     *   fresh scan → shape (the class table + the sentinel rule) → witness →
     *   groth16 fullProve under the MULTI6 assets → the op → the lib
     *   orchestrator (build with the exact-size user-input PLACEHOLDER →
     *   the two-pass signing seam → the BOTH-modes VM gate → broadcast) →
     *   the note records (the out-notes with their nk + the in-note
     *   spends).
     *
     * @param {object} payload — { classId: 'DS'|'DE'|'T'|'E'|'U', amount,
     *   bchAmount, depCategoryHex (the deposit/payout category, DISPLAY
     *   hex — REQUIRED), onStage, poolId }.
     */
    async submitMulti6Action({ commit, state, dispatch, rootGetters }, { classId, amount = 0n, bchAmount = 0n, depCategoryHex, recipientDeliveryPoint, onStage, poolId = 'chipnet-multi6' }) {
        const entropyHex = rootGetters['profile/getMasterSeed']

        if (!entropyHex) {
            const error = new Error('Open your wallet first (no seed set).')

            dispatch('displayError', error, { root: true })

            throw error
        }

        const network = rootGetters['profile/getNetwork']
        const pool = getPools(network).find((p) => p.id === poolId)

        if (!pool || pool.variant !== 'bls12381-multi6') {
            const error = new Error(`The multi6 pool ${poolId} is not registered on ${network}.`)

            dispatch('displayError', error, { root: true })

            throw error
        }

        if (!depCategoryHex) {
            const error = new Error('The action needs its asset category (depCategoryHex).')

            dispatch('displayError', error, { root: true })

            throw error
        }

        const depCategory = BigInt('0x' + depCategoryHex)

        /* ALWAYS a fresh scan (the cached multi6Scan is display-only). */
        const scanned = (await dispatch('scanPool', { poolId: pool.id })).scan

        /* the wallet's own note owner (the delivery-point scalar). */
        const spendKey = deriveSpendKey(hexToBytes(entropyHex))
        const ownDeliveryPointBytes = await deriveDeliveryPoint(spendKey)
        const ownDeliveryPoint = Array.from(ownDeliveryPointBytes, (b) => b.toString(16).padStart(2, '0')).join('')
        const ownerPub = await ownerPubFromDeliveryPoint(parseDeliveryPoint(ownDeliveryPoint))

        /* the E-class recipient (a cross-wallet transfer): the delivery
           point → the note-owner scalar (the role2 recipient pattern). */
        let recipientOwnerPub = null

        if (classId === 'E' && recipientDeliveryPoint) {
            recipientOwnerPub = await ownerPubFromDeliveryPoint(parseDeliveryPoint(recipientDeliveryPoint.replace(/^0x/, '')))
        }

        /* the shape (the class table; the sentinel rule refuses an
           over-carve wallet-side). */
        const ownNotes = state.notes.filter((n) => n.catHi !== undefined && n.catLo !== undefined && !n.spent)
        const shape = shapeMulti6Action({ classId, ownNotes, amount, bchAmount, feeSats: pool.feeSats, depCategory, ownerPub, recipientOwnerPub })

        /* the witness (the in-notes wrapped for the builder). */
        const inNotes = shape.inNotes
            ? shape.inNotes.map((n) => ({ note: { value: n.value, ownerPub: n.ownerPub, rho: n.rho, r: n.r, catHi: n.catHi, catLo: n.catLo }, nk: n.nk, index: n.leafIndex }))
            : null
        const witness = buildMulti6Witness({
            inNotes,
            outNotes: shape.outNotes,
            leaves: scanned.leaves,
            spentKeys: scanned.spentKeys,
            pvAbs: shape.pvAbs,
            pvSign: shape.pvSign,
            bchAbs: shape.bchAbs,
            bchSign: shape.bchSign,
            depCategory,
            isDeposit: shape.inNotes === null,
        })

        /* the proof + the op. */
        const proofResult = await generateProof(witness.input, PROVING_WASM_MULTI6_URL, PROVING_ZKEY_MULTI6_URL)
        const op = buildMulti6Op(witness, proofResult)

        /* THE ENVELOPE (design v2): the three out-note openings ride the
           action tx's FLOAT unlocking — own notes encrypted to the wallet's
           own delivery point (the seed-only-restore path), the recipient's
           note to theirs (the recipient's own scan trial-decrypts it from the
           chain — delivery is ATOMIC, recovery is AUTOMATED; the out-of-band
           m6Outbox path is RETIRED). */
        if (pool.envelope) {
            const recipientDpBytes = classId === 'E' && recipientDeliveryPoint
                ? parseDeliveryPoint(recipientDeliveryPoint.replace(/^0x/, ''))
                : null
            op.envelopePackets = await Promise.all(witness.outNotes.map((n, i) => {
                const dp = BigInt(n.ownerPub) === ownerPub
                    ? ownDeliveryPointBytes
                    : (recipientDpBytes && BigInt(n.ownerPub) === recipientOwnerPub
                        ? recipientDpBytes
                        : null)
                if (!dp) throw new Error(`multi6: out-note ${i} has no delivery point to envelope (owner ${String(n.ownerPub).slice(0, 8)}…) — the shape must own every note`)
                return encryptNoteMulti6(n, dp)
            }))
        }

        /* the class legs. */
        const cluster = await getCluster(network)
        let userInput = null
        let holdingsPrevout = null
        let walletLockingHex = null
        let change = null

        if (classId === 'U') {
            /* the payout destination: the wallet's first BCH address. */
            const accounts = rootGetters['wallets/getAddresses']('BCH') || []

            if (!accounts[0]) throw new Error('multi6: no wallet address for the unshield payout')
            walletLockingHex = bytesToHex(addressToLockingBytecode(accounts[0].address))
            const h = (scanned.holdings || []).find((x) => x.category === depCategoryHex)

            if (!h) throw new Error(`multi6: no ${depCategoryHex.slice(0, 8)}… holdings leg at the pool tip — deposit first`)
            holdingsPrevout = { txid: h.txid, vout: h.vout, sats: h.sats, ftAmount: h.ftAmount }
        }

        if (shape.needsUserInput) {
            /* the deposit/topup user UTXO: EXACTLY pvAbs FT of the dep
               category (DS/DE) or a tokenless BCH UTXO (T), signed with its
               address's HD key (the blank-buy pattern). */
            const accounts = rootGetters['wallets/getAddresses']('BCH') || []
            const hdNode = rootGetters['wallets/getHDNode']
            const derivationPath = rootGetters['wallets/getDerivationPath']('BCH')
            const accountBase = derivationPath.split('/').slice(0, 4).join('/')
            let found = null
            let account = null

            for (const acc of accounts) {
                const rawUtxos = await cluster.getUtxosWithTokens(acc.address)
                console.log('multi6 hunt:', classId, acc.address.slice(0, 16), 'raw utxos:', Array.isArray(rawUtxos) ? rawUtxos.length + ' [' + rawUtxos.map((u) => (u.txid || u.tx_hash || '').slice(0, 6) + ':' + (u.vout ?? u.tx_pos) + ' ' + String(u.sats ?? u.value) + (u.token || u.token_data ? ' FT' : '')).join(', ') + ']' : String(rawUtxos).slice(0, 160))
                if (Array.isArray(rawUtxos) && rawUtxos.length && acc === accounts[0]) {
                    console.log('multi6 hunt row0 FULL:', JSON.stringify(rawUtxos[0], (k, v) => typeof v === 'bigint' ? String(v) + 'n' : v))
                }
                const utxos = rawUtxos.map((u) => ({
                    txid: u.txid || u.tx_hash, vout: u.vout ?? u.tx_pos, sats: BigInt(u.sats ?? u.value),
                    token: u.token || (u.token_data ? { category: u.token_data.category, amount: BigInt(u.token_data.amount) } : undefined),
                }))
                const tNeed = BigInt(pool.feeSats) + bchAmount + 1000n
                if (classId === 'T') {
                    const rows = []
                    for (const u of utxos) {
                        rows.push(String(u.sats) + (u.token ? 'FT' : '-') + ':' + String(!u.token && u.sats >= tNeed))
                    }
                    console.log('multi6 hunt T rows:', rows.join(' '), '| need:', String(tNeed), '| bch:', String(bchAmount), '| fee:', String(pool.feeSats), '| type:', typeof bchAmount)
                }
                const cand = classId === 'T'
                    ? utxos.find((u) => !u.token && u.sats >= tNeed)
                    : utxos.find((u) => u.token && u.token.category === depCategoryHex && BigInt(u.token.amount) === shape.pvAbs && u.sats >= BigInt(pool.feeSats) + bchAmount + 1000n + (classId === 'DS' ? 1000n : 0n))
                if (cand) { found = cand; account = acc; break }
            }

            if (!found) throw new Error(`multi6: no wallet UTXO shaped for a ${classId} (need ${shape.pvAbs} FT exactly${classId === 'T' ? ' + sats' : ' + ' + (BigInt(pool.feeSats) + bchAmount + 1000n + (classId === 'DS' ? 1000n : 0n)) + ' sats'})`)

            const keyPath = account.branch === 1
                ? `${accountBase}/1/${account.index}`
                : `${derivationPath}/${account.index}`
            const keyNode = derivePath(hdNode, keyPath)
            const privateKey = toPrivateKeyBytes(keyNode)
            const publicKey = toPublicKeyBytes(keyNode)

            /* the change: sats − fee − bch leg − the spawned-holdings dust
               (DS only — the DE's tokH' is self-funded, their F1 fix). */
            const fee = BigInt(pool.feeSats)
            const bch = BigInt(bchAmount)
            change = { lockingHex: bytesToHex(addressToLockingBytecode(account.address)), sats: found.sats - fee - bch - (classId === 'DS' ? 1000n : 0n) }
            if (BigInt(change.sats) < 1000n) throw new Error(`multi6: the user UTXO is too small for a ${classId} (change ${change.sats} < the 1,000-sat floor)`)

            userInput = {
                spec: { txid: found.txid, vout: found.vout, sats: found.sats, ftAmount: classId === 'T' ? 0n : shape.pvAbs },
                unlocking: multi6UserInputPlaceholder(),
                sourceLockingHex: bytesToHex(addressToLockingBytecode(account.address)),
                address: account.address,
            }
        }

        /* the submit (the lib orchestrator: build → the two-pass sign → the
           VM gate → broadcast). */
        const result = await submitMulti6ActionLib({
            pool,
            poolPrevouts: scanned.prevouts,
            userInput,
            holdingsPrevout,
            walletLockingHex,
            change,
            prove: async () => op,
            broadcast: async (hex, label) => {
                console.log('multi6: broadcasting', label) // eslint-disable-line no-console
                return cluster.broadcast(hex)
            },
            onStage,
            signUserInput: shape.needsUserInput
                ? async (action) => {
                    const accounts = rootGetters['wallets/getAddresses']('BCH') || []
                    const hdNode = rootGetters['wallets/getHDNode']
                    const derivationPath = rootGetters['wallets/getDerivationPath']('BCH')
                    const accountBase = derivationPath.split('/').slice(0, 4).join('/')
                    const account = accounts.find((a) => a.address === userInput.address)
                    if (!account) throw new Error('multi6: the user-input address is no longer in the wallet')
                    const keyPath = account.branch === 1
                        ? `${accountBase}/1/${account.index}`
                        : `${derivationPath}/${account.index}`
                    const keyNode = derivePath(hdNode, keyPath)
                    await signMulti6UserInput(action, { privateKey: toPrivateKeyBytes(keyNode), publicKey: toPublicKeyBytes(keyNode) })
                }
                : null,
            saveNotes: async ({ actionTxid, op: savedOp }) => {
                /* record the wallet's OWN out-notes (with their nk) + mark
                   the in-notes spent. */
                const startIndex = Number(savedOp.appendIndex ?? witness.appendIndex)
                console.log('multi6 saveNotes:', witness.outNotes.length, 'out-notes; own ownerPub', String(ownerPub).slice(0, 8)) // eslint-disable-line no-console
                for (const [i, n] of witness.outNotes.entries()) {
                    console.log('multi6 saveNotes: out-note', i, 'owner', String(n.ownerPub).slice(0, 8), 'value', String(n.value), (BigInt(n.ownerPub) !== ownerPub) ? '→ the recipient (ENVELOPE-delivered on-chain)' : '→ HOLD') // eslint-disable-line no-console
                    if (BigInt(n.ownerPub) !== ownerPub) {
                        /* the recipient's note is not ours to HOLD — it rides
                           THE ENVELOPE (input 6's unlocking, encrypted to
                           their delivery point): the recipient's own scan
                           trial-decrypts it from the chain. The out-of-band
                           m6Outbox export is RETIRED (the owner's ruling —
                           delivery is ATOMIC, recovery is AUTOMATED; there is
                           NO second path and no manual step). */
                        continue
                    }
                    commit('ADD_NOTE', {
                        note: {
                            value: String(n.value), ownerPub: String(n.ownerPub), rho: String(n.rho), r: String(n.r),
                            nk: String(n.nk), catHi: String(n.catHi), catLo: String(n.catLo),
                            nf: String(nullifierMulti6(BigInt(n.nk), BigInt(n.rho))),
                            cm: String(witness.cm[i]), leafIndex: startIndex + i, spent: false, txid: actionTxid,
                        },
                    })
                }
                for (const n of (shape.inNotes ?? [])) {
                    commit('SPEND_NOTE', { nf: String(nullifierMulti6(BigInt(n.nk), BigInt(n.rho))) })
                }

                /* Seal the (runtime-only) notes into the persisted ciphertext
                   — the raw commits above bypass the addNote/spendNote actions
                   that normally reseal; without this, pool.sealed stays NULL
                   and every note the action created is lost on the next boot
                   (measured 2026-12-10: three demo runs lost their DS notes
                   to exactly this gap). */
                await reseal({ commit, state })
            },
        })

        dispatch('displayNotification', `Multi6 ${classId} broadcast — ${result.actionTxid.slice(0, 12)}…`, { root: true })
        return result
    },
}

/* Re-seal the runtime notes into the persisted ciphertext (no-op while locked). */
async function reseal({ commit, state }) {
    if (!_sealKey) {
        console.log('pool reseal: _sealKey is NULL — seal SKIPPED,', state.notes.length, 'notes stranded (arms only via pool/unlockPool)', state.notes.map((n) => String(n.cm).slice(0, 8)).join(',')) // eslint-disable-line no-console
        return
    }

    const sealed = await sealJSON(state.notes, _sealKey)

    commit('SET_SEALED', { sealed })

    /* NOTE: the persistedstate write fires at pinia's FLUSH (subscription
       callbacks are batched), so reading localStorage back synchronously
       here measures a race, not the write — the driver's session-end dump
       is the honest write-outcome probe (measured 2026-12-11: the sync read
       said NOT-WRITTEN while the session-end blob held the seal). */
    console.log('pool reseal: sealed', state.notes.length, 'notes (persisted at the next flush)') // eslint-disable-line no-console
}

/* Mutations. */
const mutations = {
    ADD_NOTE(state, { note }) {
        state.notes.push(note)
    },

    APPEND_LEAF(state, { leaf }) {
        state.leaves.push(leaf)
    },

    SPEND_NOTE(state, { nf }) {
        const note = state.notes.find((n) => n.nf === nf)

        if (note) {
            note.spent = true
        }
    },

    SET_NOTES(state, { notes }) {
        state.notes = notes
    },

    SET_SEALED(state, { sealed }) {
        state.sealed = sealed
    },

    RESET_POOL(state) {
        /* Reset (runtime) notes. */
        state.notes = []

        /* Reset (public) leaves. */
        state.leaves = []

        /* Reset (persisted) ciphertext. */
        state.sealed = null

        /* Reset (public) scan checkpoint. */
        state.scan = null

        /* Reset the (B3) transfer outbox — a destroyed wallet's undelivered
           packets are undeliverable (the recipient's receipt can never clear
           them) and the entries carry delivery metadata. */
        state.outbox = []

        /* Reset the multi6 caches + the out-of-band outbox (same rationale:
           the packets are only meaningful to THIS wallet's recipients). */
        state.multi6Scan = null
        state.m6Outbox = []
    },

    SET_SCAN(state, { height, txid, actionCount }) {
        state.scan = { height, txid, actionCount }
    },

    /* B3 — replace the whole outbox (the scan's receipt sweep + the
       delivery appends both rewrite it wholesale). */
    SET_OUTBOX(state, { outbox }) {
        state.outbox = outbox || []
    },

    /* The multi6 scan cache (display-only — see the state comment). */
    SET_MULTI6_SCAN(state, { scan }) {
        state.multi6Scan = scan
    },

    /* Append one out-of-band delivery packet (the multi6 recipient export). */
    ADD_M6_OUTBOX(state, { packet }) {
        console.log('multi6 ADD_M6_OUTBOX: pushing packet value', String(packet.value), '→ m6Outbox length', state.m6Outbox.length + 1) // eslint-disable-line no-console
        state.m6Outbox.push(packet)
    },
}

/* Export. */
export default {
    namespaced: true,
    state,
    getters,
    actions,
    mutations
}
