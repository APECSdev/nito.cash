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
