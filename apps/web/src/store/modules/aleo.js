// apps/web/src/store/modules/aleo.js
//
// The USDCx (Aleo) rail's session state: the deterministic Aleo account
// derived from the wallet's OWN master seed, plus the USDCx record scan
// (the RECEIVE path) through Provable's public Record Scanner Service.
//
// The account derivation is in src/lib/aleo/account.js (domain-separated
// sha256 of the wallet entropy → SnarkVM PrivateKey; the spend key NEVER
// leaves the device — see that file's header for the full trust notes).
// The record scan is in src/lib/aleo/scan.js.
//
// SESSION-ONLY STATE, like the metamask module: nothing here is meant to
// survive a page reload — the account is RE-DERIVED on demand from the
// persisted master seed (profile.ms, already in the store's persisted
// state), so persisting a copy would add no information. The root store's
// persist.omit carries the whole `aleo` key.
//
// WASM BUDGET: deriving the account loads the official @provablehq SnarkVM
// wasm (21.8 MB, lazily fetched the first time ANY Aleo action runs — it is
// NEVER part of the app's initial bundle; the libs dynamic-import the SDK).
// initAleo therefore only runs when a USDCx surface is opened (the Receive
// view's USDCx tab), not at boot — a non-USDCx user never downloads it.

/* The account derivation + the format edges (the scan is imported lazily
   through the same SDK loader — both libs dynamic-import the SDK, so a
   static import of them here stays cheap: NO wasm is loaded at module
   evaluation time). */
import {
    ALEO_GAS_INSUFFICIENT_MICRO,
    ALEO_GAS_LOW_MICRO,
    ALEO_PRIORITY_FEE_MICRO,
    deriveAleoAccount,
    formatUsdcx,
    isAleoAddress,
} from '@/lib/aleo/account.js'

/* Initialize state. */
const state = {
    /* The Aleo account (string forms — no wasm handles in reactive state):
       aleo1… address, AViewKey1… view key, APrivateKey1… spend key. The
       spend key lives here only for the FUTURE send path (transfer_private
       proving); it never leaves the device. */
    address: null,
    viewKey: null,
    privateKey: null,

    /* Whether the account has been derived THIS session (re-derived from
       the seed on every boot — see the header note). */
    ready: false,

    /* Whether an account-derivation or record-scan is in flight (the UI
       busy/disabled states). */
    busy: false,

    /* The last USDCx scan result: micro-unit balance (string — BigInt-safe)
       + the owned-record count + the timestamp. */
    balanceMicro: null,
    recordCount: null,
    lastScan: null,

    /* The last ALEO (credits) GAS scan: public + private + total
       microcredits (strings — BigInt-safe) + the timestamp. Drives the
       receive/send gas notices (the owner order 2026-12-11). */
    creditsPublicMicro: null,
    creditsPrivateMicro: null,
    creditsTotalMicro: null,
    lastCreditsScan: null,

    /* The PUBLIC USDCx balance (micro base units, string — BigInt-safe):
       what the Circle xReserve bridge delivered INTO the program's
       balances mapping (handoff §13.17 — bridge deposits arrive PUBLIC).
       Drives the SHIELD surface (the public→private conversion). */
    usdcxPublicMicro: null,
}

/* Getters. */
const getters = {
    /**
     * The Aleo network key for THIS session: the app's BCH network maps to
     * the Aleo network (mainnet → 'mainnet', chipnet → 'testnet') — the
     * chipnet-pattern test mode, so the whole app runs in test mode
     * together (the BCH network toggle does a full-app reload, so the
     * mapping is stable for a session's lifetime).
     */
    getAleoNetwork: (_state, _getters, rootState) => (
        rootState.profile && rootState.profile.net === 'chipnet' ? 'testnet' : 'mainnet'
    ),

    /**
     * The Aleo network's display label ('Aleo Mainnet' / 'Aleo Testnet').
     */
    getAleoNetworkLabel: (_state, getters, _rootState) => (
        getters.getAleoNetwork === 'testnet' ? 'Aleo Testnet' : 'Aleo Mainnet'
    ),

    /**
     * The Aleo account address (aleo1…) — the USDCx receive address.
     */
    getAleoAddress: (state) => state.address,

    /**
     * Whether the Aleo account is derived and valid for this session.
     */
    isAleoReady: (state) => state.ready === true && isAleoAddress(state.address),

    /**
     * Whether an Aleo action (derive/scan) is in flight.
     */
    isAleoBusy: (state) => state.busy === true,

    /**
     * The formatted USDCx balance ('1,234.50') or null before the first
     * scan of the session.
     */
    getUsdcxBalance: (state) => (
        state.balanceMicro === null ? null : formatUsdcx(state.balanceMicro)
    ),

    /**
     * The raw micro-unit USDCx balance (string) or null.
     */
    getUsdcxBalanceMicro: (state) => state.balanceMicro,

    /**
     * The total ALEO (credits) gas balance in microcredits (string) or
     * null before the first fetch of the session.
     */
    getCreditsTotalMicro: (state) => state.creditsTotalMicro,

    /**
     * The formatted PUBLIC USDCx balance ('12.50' — the bridge-delivered,
     * pre-shield amount) or null before the first fetch of the session.
     */
    getUsdcxPublicBalance: (state) => (
        state.usdcxPublicMicro === null ? null : formatUsdcx(state.usdcxPublicMicro)
    ),

    /**
     * The raw micro-unit PUBLIC USDCx balance (string) or null.
     */
    getUsdcxPublicBalanceMicro: (state) => state.usdcxPublicMicro,

    /**
     * The GAS STATE for the notices (the owner order 2026-12-11):
     *   'insufficient' — cannot transact (below the conservative floor);
     *   'low'          — present but likely not enough for many actions;
     *   'ok'           — comfortably funded;
     *   'unknown'      — not fetched yet this session (no notice shown).
     * The thresholds are provisional-pending-measurement — see
     * lib/aleo/account.js (ALEO_GAS_*).
     */
    getGasState: (state) => {
        if (state.creditsTotalMicro === null) {
            return 'unknown'
        }

        const total = BigInt(state.creditsTotalMicro)

        if (total < BigInt(ALEO_GAS_INSUFFICIENT_MICRO)) {
            return 'insufficient'
        }

        if (total < BigInt(ALEO_GAS_LOW_MICRO)) {
            return 'low'
        }

        return 'ok'
    },
}

/* Actions. */
const actions = {
    /**
     * Derive the session's Aleo account from the wallet's master seed.
     *
     * NO-OP (returns false) when no seed is loaded — mirroring the
     * unlockPool convention — so the UI can show its honest state on a
     * fresh install. Idempotent: an already-derived session account is
     * returned immediately (no second wasm round).
     *
     * NOTE: first call on a boot loads the SnarkVM wasm (21.8 MB) — the
     * action awaits it; the UI shows the busy state.
     */
    async initAleo({ commit, state, getters, rootGetters, dispatch }) {
        if (state.ready) {
            return true
        }

        /* No wallet seed → nothing to derive from (honest no-op). */
        const entropyHex = rootGetters['profile/getMasterSeed']

        if (!entropyHex) {
            return false
        }

        commit('setBusy', true)

        try {
            /* Aleo keys are network-agnostic; the network only selects
               which SDK build's wasm loads. */
            const network = getters.getAleoNetwork

            const account = await deriveAleoAccount(entropyHex, 0, network)

            commit('setAleoAccount', account)

            return true
        } catch (error) {
            console.error('aleo init failed:', error) // eslint-disable-line no-console

            dispatch('displayError', `Aleo account error: ${error.message || error}`, { root: true })

            return false
        } finally {
            commit('setBusy', false)
        }
    },

    /**
     * Scan for owned USDCx records via the Record Scanner Service and
     * record the balance (the RECEIVE-side check for incoming funds).
     *
     * Requires the session account (dispatch initAleo first — the view
     * does). Errors are surfaced through displayError and RETHROWN (the
     * house store pattern — callers that care catch; the UI stays informed
     * either way).
     */
    async scanUsdcx({ commit, state, getters, dispatch }) {
        if (!state.ready || !state.viewKey || !state.address) {
            throw new Error('USDCx scan: the Aleo account is not initialized')
        }

        commit('setBusy', true)

        try {
            const { scanUsdcxRecords } = await import('@/lib/aleo/scan.js')

            const result = await scanUsdcxRecords({
                viewKey: state.viewKey,
                address: state.address,
                network: getters.getAleoNetwork,
            })

            commit('setUsdcxScan', {
                balanceMicro: result.balanceMicro,
                recordCount: result.recordCount,
            })

            return result
        } catch (error) {
            console.error('USDCx scan failed:', error) // eslint-disable-line no-console

            dispatch('displayError', `USDCx scan error: ${error.message || error}`, { root: true })

            /* House pattern: displayError + rethrow on every path. */
            throw error
        } finally {
            commit('setBusy', false)
        }
    },

    /**
     * Fetch the ALEO (credits) GAS balance — the public mapping + the
     * private credits records (the funded-probe-verified path). Drives
     * the gas notices.
     *
     * ERROR HANDLING — a DELIBERATE deviation from the house pattern: NO
     * displayError. The gas check is AUXILIARY state (a transient fetch
     * failure means no notice this round — the next check refreshes; a
     * toast over the receive surface would be noise, and it would CLOBBER
     * a real error toast from the USDCx scan). Logged + RETHROWN so
     * callers that care can catch; the view fire-and-forgets.
     */
    async fetchCredits({ commit, state, getters, dispatch }) {
        if (!state.ready || !state.viewKey || !state.address) {
            throw new Error('ALEO gas check: the Aleo account is not initialized')
        }

        commit('setBusy', true)

        try {
            const { scanAleoCredits } = await import('@/lib/aleo/scan.js')

            const result = await scanAleoCredits({
                viewKey: state.viewKey,
                address: state.address,
                network: getters.getAleoNetwork,
            })

            commit('setCreditsScan', {
                publicMicro: result.publicMicro,
                privateMicro: result.privateMicro,
                totalMicro: result.totalMicro,
            })

            return result
        } catch (error) {
            console.error('ALEO gas check failed:', error) // eslint-disable-line no-console

            /* NO displayError — see the action's ERROR HANDLING note. */
            throw error
        } finally {
            commit('setBusy', false)
        }
    },

    /**
     * Fetch the PUBLIC USDCx balance — the bridge-delivered amount sitting
     * in the program's balances mapping (handoff §13.17: bridge deposits
     * arrive PUBLIC; the private rail starts only after the shield).
     * Drives the SHIELD surface on the receive view.
     *
     * ERROR HANDLING — the fetchCredits AUX pattern: NO displayError (a
     * transient fetch failure means no shield line this round; a toast
     * over the receive surface would be noise and would CLOBBER a real
     * error toast). Logged + RETHROWN; the view fire-and-forgets.
     */
    async fetchUsdcxPublic({ commit, state, getters, dispatch }) {
        if (!state.ready || !state.address) {
            throw new Error('USDCx public balance: the Aleo account is not initialized')
        }

        commit('setBusy', true)

        try {
            const { fetchPublicUsdcxBalance } = await import('@/lib/aleo/convert.js')

            const publicMicro = await fetchPublicUsdcxBalance({
                networkKey: getters.getAleoNetwork,
                address: state.address,
            })

            commit('setUsdcxPublic', String(publicMicro))

            return publicMicro
        } catch (error) {
            console.error('USDCx public balance check failed:', error) // eslint-disable-line no-console

            /* NO displayError — see the action's ERROR HANDLING note. */
            throw error
        } finally {
            commit('setBusy', false)
        }
    },

    /**
     * SHIELD USDCx — the public→private conversion
     * (transfer_public_to_private, the funded-acceptance path, handoff
     * §13.17): converts the account's PUBLIC bridge-delivered balance into
     * a private Token record ONLY the wallet's view key can see.
     *
     * DEFAULTS TO THE FULL PUBLIC BALANCE (the product case: the bridge
     * delivered N — the user shields N). An explicit `amountMicro` opts
     * into a partial shield.
     *
     * THE STAGES (the sendUsdcx pattern): 'scanning' | 'proving' |
     * 'broadcasting' | 'sent' — the view drives its progress rail.
     *
     * THE GAS PRE-FLIGHT: the conversion burns the PUBLIC credits balance
     * (privateFee: false — the fee account is PUBLIC credits specifically,
     * unlike the send's total check): fail-closed below
     * ALEO_GAS_INSUFFICIENT_MICRO BEFORE the multi-minute prove; a FAILED
     * credits scan only warns — the network's fee verification is the real
     * guard.
     *
     * THE FRESH BALANCE: the action reads the public balance ITSELF
     * (lib-direct — the pull-index discipline; a cached value would race
     * a spend) and re-commits it, so the receive surface's shield line is
     * always the pre-shield truth.
     */
    async convertUsdcx({ commit, state, getters, dispatch }, { amountMicro, onStage } = {}) {
        if (!state.ready || !state.privateKey || !state.address) {
            throw new Error('USDCx shield: the Aleo account is not initialized')
        }

        if (amountMicro !== undefined && (typeof amountMicro !== 'bigint' || amountMicro <= 0n)) {
            throw new Error('USDCx shield: the amount must be positive micro-USDCx base units')
        }

        commit('setBusy', true)

        try {
            /* ── stage 1: the fresh public-balance read (the amount source) ── */
            onStage && onStage('scanning')

            const network = getters.getAleoNetwork

            const { fetchPublicUsdcxBalance, buildUsdcxConversion } = await import('@/lib/aleo/convert.js')
            const { submitUsdcxTransaction } = await import('@/lib/aleo/send.js')

            const publicMicro = await fetchPublicUsdcxBalance({
                networkKey: network,
                address: state.address,
            })

            commit('setUsdcxPublic', String(publicMicro))

            if (publicMicro === BigInt(0)) {
                throw new Error(
                    'USDCx shield: no public USDCx to shield — the balance mapping reads zero (bridge deposits arrive as public USDCx first)',
                )
            }

            /* The full-balance default (the bridge-delivery product case). */
            const shieldAmount = amountMicro !== undefined ? amountMicro : publicMicro

            if (shieldAmount > publicMicro) {
                throw new Error(
                    `USDCx shield: the amount (${shieldAmount}) exceeds the public balance (${publicMicro})`,
                )
            }

            /* ── the gas pre-flight (the PUBLIC credits account — see the
               action's header). Fresh, lib-direct, no nested dispatch. ── */
            try {
                const { scanAleoCredits } = await import('@/lib/aleo/scan.js')

                const credits = await scanAleoCredits({
                    viewKey: state.viewKey,
                    address: state.address,
                    network,
                })

                commit('setCreditsScan', {
                    publicMicro: credits.publicMicro,
                    privateMicro: credits.privateMicro,
                    totalMicro: credits.totalMicro,
                })

                if (BigInt(credits.publicMicro) < BigInt(ALEO_GAS_INSUFFICIENT_MICRO)) {
                    throw new Error(
                        `USDCx shield: not enough ALEO credits for gas (${credits.publicMicro} public micro — shielding needs ALEO for the execution fee)`,
                    )
                }
            } catch (gasError) {
                /* The fail-closed path rethrows below (it IS the shield
                   error); only a FAILED credits SCAN warns + proceeds — the
                   network's fee verification still fail-closes at broadcast. */
                if (gasError.message && gasError.message.startsWith('USDCx shield:')) {
                    throw gasError
                }

                console.warn('USDCx shield: the gas pre-flight scan failed — proceeding:', gasError) // eslint-disable-line no-console
            }

            /* ── stage 2: the build (the mirror keys + the prove grind) ── */
            onStage && onStage('proving')

            const built = await buildUsdcxConversion({
                networkKey: network,
                privateKey: state.privateKey,
                amountMicro: shieldAmount,
                priorityFee: Number(ALEO_PRIORITY_FEE_MICRO),
            })

            /* ── stage 3: the broadcast ── */
            onStage && onStage('broadcasting')

            const response = await submitUsdcxTransaction({
                networkKey: network,
                transaction: built.transaction,
            })

            /* The state's shield line reflects the spend immediately (the
               USDCx public balance drops by EXACTLY the amount — the fee
               burns CREDITS, not USDCx). */
            commit('setUsdcxPublic', String(publicMicro - shieldAmount))

            onStage && onStage('sent')

            dispatch('displayNotification', `USDCx shielded into the private rail (${built.txid})`, { root: true })

            return { txid: built.txid, response }
        } catch (error) {
            console.error('USDCx shield failed:', error) // eslint-disable-line no-console

            dispatch('displayError', `USDCx shield error: ${error.message || error}`, { root: true })

            /* House pattern: displayError + rethrow on every path. */
            throw error
        } finally {
            commit('setBusy', false)
        }
    },

    /**
     * SEND USDCx — the masked transfer_private rail (the funded-acceptance
     * path, handoff §13.17). The full pipeline, fresh every send (the
     * scanner is a PULL index — a cached record plaintext would race a
     * spend): scan the unspent records → select the LARGEST single record
     * covering the amount (the circuit takes ONE input record; the change
     * computes in-circuit) → the gas pre-flight → build (the key mirror,
     * ~minutes of proving) → broadcast.
     *
     * THE STAGES (the submitPoolAction pattern): the optional `onStage`
     * callback receives 'scanning' | 'proving' | 'broadcasting' | 'sent' —
     * the view drives its progress rail off them.
     *
     * THE GAS PRE-FLIGHT: a fresh credits scan (the lib-direct path — no
     * nested dispatch, so the shared busy flag never flickers mid-send).
     * Below ALEO_GAS_INSUFFICIENT_MICRO the action FAILS CLOSED BEFORE the
     * multi-minute prove (the broadcast would reject it anyway); a FAILED
     * credits scan only warns — the network's own fee verification is the
     * real guard (and the record scan above has already proven the
     * scanner service is reachable).
     *
     * THE PRIORITY FEE: ALEO_PRIORITY_FEE_MICRO per WEIGHT UNIT (§13.17 —
     * never a naive large number on the heavy circuit).
     */
    async sendUsdcx({ commit, state, getters, dispatch }, { recipient, amountMicro, onStage }) {
        if (!state.ready || !state.privateKey || !state.viewKey || !state.address) {
            throw new Error('USDCx send: the Aleo account is not initialized')
        }

        if (!recipient || !isAleoAddress(recipient)) {
            throw new Error('USDCx send: a valid aleo1… recipient address is required')
        }

        if (typeof amountMicro !== 'bigint' || amountMicro <= 0n) {
            throw new Error('USDCx send: the amount must be positive micro-USDCx base units')
        }

        commit('setBusy', true)

        try {
            /* ── stage 1: the fresh record scan (the input-record source) ── */
            onStage && onStage('scanning')

            const { scanUsdcxRecords } = await import('@/lib/aleo/scan.js')
            const { buildUsdcxTransfer, parseTokenRecord, submitUsdcxTransaction } = await import('@/lib/aleo/send.js')

            const network = getters.getAleoNetwork

            const scan = await scanUsdcxRecords({
                viewKey: state.viewKey,
                address: state.address,
                network,
            })

            /* The scan doubles as the receive-side balance refresh. */
            commit('setUsdcxScan', {
                balanceMicro: scan.balanceMicro,
                recordCount: scan.recordCount,
            })

            /* ── the input-record selection: the LARGEST single record that
               covers the amount (the change rides in-circuit). Skip — don't
               crash on — any plaintext that does not parse as a Token we
               own (the scan filter is Token-only, but defense in depth). */
            const candidates = []

            for (const record of Array.isArray(scan.records) ? scan.records : []) {
                try {
                    const parsed = parseTokenRecord(record.record_plaintext)

                    if (parsed.owner === state.address) {
                        candidates.push({ plaintext: record.record_plaintext, amountMicro: parsed.amountMicro })
                    }
                } catch (_parseError) {
                    /* A non-Token/foreign plaintext never becomes an input. */
                }
            }

            candidates.sort((a, b) => (a.amountMicro > b.amountMicro ? -1 : a.amountMicro < b.amountMicro ? 1 : 0))

            const inputRecord = candidates.find((c) => c.amountMicro >= amountMicro)

            if (!inputRecord) {
                const largest = candidates.length ? candidates[0].amountMicro : BigInt(0)

                throw new Error(
                    `USDCx send: no single unspent record covers this amount — the largest holds ${largest} micro-USDCx (multi-record joins are not supported yet)`,
                )
            }

            /* ── the gas pre-flight (fresh — see the action's header). ── */
            try {
                const { scanAleoCredits } = await import('@/lib/aleo/scan.js')

                const credits = await scanAleoCredits({
                    viewKey: state.viewKey,
                    address: state.address,
                    network,
                })

                commit('setCreditsScan', {
                    publicMicro: credits.publicMicro,
                    privateMicro: credits.privateMicro,
                    totalMicro: credits.totalMicro,
                })

                if (BigInt(credits.totalMicro) < BigInt(ALEO_GAS_INSUFFICIENT_MICRO)) {
                    throw new Error(
                        `USDCx send: not enough ALEO credits for gas (${credits.totalMicro} micro — receiving is free, but sends need ALEO for gas)`,
                    )
                }
            } catch (gasError) {
                /* The fail-closed path rethrows below (it IS the send error);
                   only a FAILED credits SCAN warns + proceeds — the network's
                   fee verification still fail-closes at broadcast. */
                if (gasError.message && gasError.message.startsWith('USDCx send:')) {
                    throw gasError
                }

                console.warn('USDCx send: the gas pre-flight scan failed — proceeding:', gasError) // eslint-disable-line no-console
            }

            /* ── stage 2: the build (the mirror keys + the prove grind) ── */
            onStage && onStage('proving')

            const built = await buildUsdcxTransfer({
                networkKey: network,
                privateKey: state.privateKey,
                recipient,
                amountMicro,
                recordPlaintext: inputRecord.plaintext,
                priorityFee: Number(ALEO_PRIORITY_FEE_MICRO),
            })

            /* ── stage 3: the broadcast ── */
            onStage && onStage('broadcasting')

            const response = await submitUsdcxTransaction({
                networkKey: network,
                transaction: built.transaction,
            })

            onStage && onStage('sent')

            dispatch('displayNotification', `USDCx transfer sent (${built.txid})`, { root: true })

            return { txid: built.txid, response }
        } catch (error) {
            console.error('USDCx send failed:', error) // eslint-disable-line no-console

            dispatch('displayError', `USDCx send error: ${error.message || error}`, { root: true })

            /* House pattern: displayError + rethrow on every path. */
            throw error
        } finally {
            commit('setBusy', false)
        }
    },

    /**
     * Clear the session's Aleo state (logout / wallet destroy / tests).
     * The account re-derives from the seed on the next initAleo.
     */
    resetAleo({ commit }) {
        commit('setReset')
    },
}

/* Mutations. */
const mutations = {
    setBusy(state, busy) {
        state.busy = busy
    },

    setAleoAccount(state, account) {
        state.address = account.address
        state.viewKey = account.viewKey
        state.privateKey = account.privateKey
        state.ready = true
    },

    setUsdcxScan(state, scan) {
        state.balanceMicro = scan.balanceMicro
        state.recordCount = scan.recordCount
        state.lastScan = Date.now()
    },

    setCreditsScan(state, scan) {
        state.creditsPublicMicro = scan.publicMicro
        state.creditsPrivateMicro = scan.privateMicro
        state.creditsTotalMicro = scan.totalMicro
        state.lastCreditsScan = Date.now()
    },

    setUsdcxPublic(state, publicMicro) {
        state.usdcxPublicMicro = publicMicro
    },

    setReset(state) {
        state.address = null
        state.viewKey = null
        state.privateKey = null
        state.ready = false
        state.busy = false
        state.balanceMicro = null
        state.recordCount = null
        state.lastScan = null
        state.creditsPublicMicro = null
        state.creditsPrivateMicro = null
        state.creditsTotalMicro = null
        state.lastCreditsScan = null
        state.usdcxPublicMicro = null
    },
}

/* Export the module (namespaced — see src/store/index.js). */
export default {
    namespaced: true,
    state,
    getters,
    actions,
    mutations,
}
