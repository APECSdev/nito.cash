// apps/web/src/store/modules/ledger.js
//
// Ledger hardware-wallet (BCH) session state: transport-support detection,
// the device connect flow, the derived account, live balance tracking, the
// on-device address verification, the app-side disconnect — and the plain-
// BCH send flow (build → sign on device → broadcast via Fulcrum).
//
// TOKENS (v2): the account's CashToken holdings are READ-ONLY here — the
// grouped balances power the connect surfaces. Token SENDS are upstream-
// blocked (Ledger's BCH app refuses token outputs — see lib/hardware/
// ledger-send.js's header) and plain sends never touch token UTXOs (the
// burn guard, also in ledger-send.js).
//
// SCOPE (v1): the keys NEVER leave the Ledger — this module holds NO
// private keys and derives NOTHING locally (unlike the BCH accounts, which
// come from the wallet's master seed). Every address and every signature
// comes from the device itself; this is the app-side session memory for a
// connected hardware account (the store/modules/metamask.js pattern).
//
// SESSION-ONLY STATE: a device cannot survive a page reload — the root
// store's persist.omit carries the whole `ledger` key. Transport support
// re-detects at every boot via App.vue's init() (like metamask/init).
//
// Ported from the Sidecoin production implementation
// (../sidecoin/apps/wallet/src/hardware/ + their HardwareWalletView flow).

import { getCluster } from '../../lib/bch/provider.js'
/* The PURE helpers come straight from types.js — importing index.js here
   would pull the Ledger SDK statically into the main bundle; the adapter
   itself stays a lazy dynamic-import chunk (getAdapter below). */
import { hardwareTransportSupported, ledgerAccountPath, formatBchSats } from '../../lib/hardware/types.js'
import { sendBchFromLedger, fetchTokenBalances } from '../../lib/hardware/ledger-send.js'

/*
 * Module-scoped adapter bookkeeping. NOT reactive state: the raw transport
 * handle is runtime plumbing; the reactive surface is the state below.
 * A single adapter instance lives for the page's lifetime (the transport
 * is re-opened inside it on every connect — the sidecoin cycle).
 */
let adapter = null

/* Lazy: the Ledger SDK code stays OUT of the main bundle until the user
   actually connects (a dynamic import chunk) — the transports themselves
   load even deeper, inside the adapter's ensureApp. */
const getAdapter = async () => {
    if (!adapter) {
        const { LedgerHardwareWallet } = await import('../../lib/hardware/ledger.js')

        adapter = new LedgerHardwareWallet()
    }

    return adapter
}

/* Initialize state. */
const state = {
    /* Whether this browser can talk to a Ledger at all (WebHID/WebUSB). */
    supported: false,

    /* Whether a device session is open. */
    connected: false,

    /* The connected account: the FULL CashAddress, as returned by the
       device (bitcoincash:q… / bchtest:q…). */
    address: null,

    /* The compressed public key, hex (the device's own derivation). */
    publicKey: null,

    /* The account path (m/44'/{coin}'/0'/0/0 — see ledgerAccountPath). */
    path: null,

    /* The BCH balance, formatted for display (a string like '0.0042'). */
    balance: null,

    /* The raw confirmed satoshis (for the send guard). */
    balanceSatoshis: null,

    /* The account's CashToken holdings, grouped by category — READ-ONLY
     * visibility: [{ category, amount: BigInt, utxoCount }]. Token SENDS
     * are upstream-blocked (the Ledger BCH app refuses token outputs —
     * see lib/hardware/ledger-send.js's header) and token UTXOs are never
     * spent by plain sends (the burn guard). */
    tokens: [],
}

/* Getters. */
const getters = {
    getLedgerState: (state) => state,
}

/* Actions. */
const actions = {
    /**
     * Detect the transport support. Idempotent — dispatched on every App
     * boot (App.vue init), like metamask/init.
     *
     * @returns {boolean} whether a hardware transport exists
     */
    init({ commit }) {
        commit('SET_SUPPORTED', hardwareTransportSupported())

        return hardwareTransportSupported()
    },

    /**
     * Connect: open the transport, derive the account ON DEVICE, read
     * the balance.
     *
     * Rejections (no device, the wrong app open, Ledger Live holding the
     * device, the user declining the on-device prompt when verify=true)
     * PROPAGATE to the caller for displayError.
     *
     * @param {object} opts { verify: boolean } — verify=true shows the
     *   address on the device screen (the receive verify flow)
     * @returns {Promise<string>} the derived CashAddress
     */
    async connect({ commit, dispatch, rootState }, opts = {}) {
        const network = rootState.profile?.net || 'mainnet'
        const path = ledgerAccountPath(network, 0)
        const wallet = await getAdapter()

        await wallet.connect()

        const account = await wallet.getAddress(path, { verify: !!opts.verify })

        commit('SET_ADDRESS', account.address)
        commit('SET_PUBLIC_KEY', account.publicKey)
        commit('SET_PATH', account.path)
        commit('SET_CONNECTED', true)

        /* Balance is best-effort: a failed read leaves the session intact. */
        await dispatch('refreshBalance')
        await dispatch('refreshTokens')

        return account.address
    },

    /**
     * Read the account's BCH balance (confirmed satoshis) over Fulcrum.
     *
     * @returns {Promise<string|null>} the formatted balance
     */
    async refreshBalance({ state, commit, rootState }) {
        if (!state.address) return null

        const network = rootState.profile?.net || 'mainnet'
        const cluster = await getCluster(network)
        const result = await cluster.getBalance(state.address)

        if (!result || typeof result.confirmed === 'undefined') {
            throw new Error('The balance query failed for ' + state.address)
        }

        commit('SET_BALANCE', formatBchSats(result.confirmed))
        commit('SET_BALANCE_SATOSHIS', result.confirmed)

        return formatBchSats(result.confirmed)
    },

    /**
     * Read the account's CashToken holdings (grouped by category) over
     * Fulcrum — READ-ONLY (token sends are upstream-blocked; the state
     * powers the connect surfaces' holdings display). Best-effort next
     * to a session: a failed read leaves the session intact, but errors
     * DO propagate (the caller decides whether to surface).
     *
     * @returns {Promise<Array>} the grouped balances
     */
    async refreshTokens({ state, commit, rootState }) {
        if (!state.address) return []

        const network = rootState.profile?.net || 'mainnet'
        const tokens = await fetchTokenBalances({ networkId: network, address: state.address })

        commit('SET_TOKENS', tokens)

        return tokens
    },

    /**
     * Verify the account address ON DEVICE (the user compares the screen
     * — the anti-exfil confirmation for receiving).
     */
    async verifyOnDevice({ state }) {
        if (!state.connected || !state.path) {
            throw new Error('The Ledger is not connected.')
        }

        const wallet = await getAdapter()
        const account = await wallet.getAddress(state.path, { verify: true })

        if (account.address !== state.address) {
            throw new Error(
                'The device returned a DIFFERENT address (' + account.address +
                ') than the session holds (' + state.address + '). Disconnect and reconnect.',
            )
        }

        return account.address
    },

    /**
     * Build, sign on the device, and broadcast a plain-BCH send from the
     * connected account (lib/hardware/ledger-send.js). Errors propagate
     * for displayError.
     *
     * @param {object} params { toAddress, amountSatoshis }
     * @returns {Promise<object>} { txid, feeSatoshis }
     */
    async sendBch({ state, rootState }, { toAddress, amountSatoshis }) {
        if (!state.connected || !state.address) {
            throw new Error('The Ledger is not connected.')
        }

        const network = rootState.profile?.net || 'mainnet'

        return sendBchFromLedger({
            networkId: network,
            address: state.address,
            derivationPath: state.path,
            wallet: await getAdapter(),
            toAddress,
            amountSatoshis,
        })
    },

    /**
     * Forget the session APP-SIDE and close the transport.
     */
    async disconnect({ commit }) {
        try {
            if (adapter) await adapter.disconnect()
        } catch (_err) {
            /* the transport is already gone */
        }

        commit('RESET_CONNECTION')
    },
}

/* Mutations. */
const mutations = {
    SET_SUPPORTED(state, supported) {
        state.supported = supported
    },

    SET_CONNECTED(state, connected) {
        state.connected = connected
    },

    SET_ADDRESS(state, address) {
        state.address = address
    },

    SET_PUBLIC_KEY(state, publicKey) {
        state.publicKey = publicKey
    },

    SET_PATH(state, path) {
        state.path = path
    },

    SET_BALANCE(state, balance) {
        state.balance = balance
    },

    SET_BALANCE_SATOSHIS(state, balanceSatoshis) {
        state.balanceSatoshis = balanceSatoshis
    },

    SET_TOKENS(state, tokens) {
        state.tokens = Array.isArray(tokens) ? tokens : []
    },

    RESET_CONNECTION(state) {
        state.connected = false
        state.address = null
        state.publicKey = null
        state.path = null
        state.balance = null
        state.balanceSatoshis = null
        state.tokens = []
    },
}

/* Export. */
export default {
    namespaced: true,
    state,
    getters,
    actions,
    mutations,
}
