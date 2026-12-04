// apps/web/src/store/modules/metamask.js
//
// MetaMask (EIP-1193) session state: provider detection, the connect flow,
// live account/chain/balance tracking, and the app-side disconnect.
//
// SCOPE (v1): the app acts as the EIP-1193 CLIENT — `window.ethereum` is
// injected by the MetaMask browser extension; ALL key material stays in the
// extension. This module holds NO private keys and derives NOTHING (unlike
// the BCH accounts, which come from the wallet's master seed). It is the
// app-side session memory for a connected extension account.
//
// SESSION-ONLY STATE: nothing here is meant to survive a page reload — the
// extension may be locked or absent on the next boot — so the root store's
// persist.omit carries the whole `metamask` key. Detection + event
// subscriptions re-run at EVERY boot via App.vue's init().
//
// Event model: MetaMask emits `accountsChanged` ([] when the user revokes
// us), `chainChanged` (the active network changed) and `disconnect`. We
// subscribe on init and follow them live so the UI never shows a stale
// account/chain.

/* Import the pure format edge. */
import { formatEth } from '../../lib/ethereum.js'

/*
 * Module-scoped provider/event bookkeeping. NOT reactive state: the raw
 * provider handle and its listeners are runtime plumbing; the reactive
 * surface is the state below.
 */
let provider = null
let listeners = []

/**
 * Find the MetaMask EIP-1193 provider, if any. Handles both the
 * single-injection shape (window.ethereum) and the multi-injection shape
 * (window.ethereum.providers[]), preferring the one flagging isMetaMask.
 */
function detectProvider() {
    if (typeof window === 'undefined' || !window.ethereum) {
        return null
    }

    const candidates = window.ethereum.providers || [window.ethereum]

    return candidates.find((p) => p && p.isMetaMask) || candidates[0] || null
}

/* Subscribe (and remember the subscription for a later clean teardown). */
function subscribe(event, handler) {
    if (provider && typeof provider.on === 'function') {
        provider.on(event, handler)
        listeners.push([event, handler])
    }
}

/* Drop every listener from a prior init (re-boots / tests / HMR). */
function unsubscribeAll() {
    listeners.splice(0).forEach(([event, handler]) => {
        try {
            if (provider && typeof provider.removeListener === 'function') {
                provider.removeListener(event, handler)
            }
        } catch (_err) {
            /* The provider is already gone — nothing to remove. */
        }
    })
}

/* Initialize state. */
const state = {
    /* Whether a MetaMask-like EIP-1193 provider was detected at boot. */
    installed: false,

    /* Whether the user granted account access (eth_requestAccounts). */
    connected: false,

    /* The active account, as returned by the provider. MetaMask keeps its
       own permission record in the EXTENSION; this field is app-side
       session memory only. */
    address: null,

    /* The active chain (EIP-695 hex string, e.g. '0x1'). */
    chainId: null,

    /* The account's ETH balance, formatted for display by
       src/lib/ethereum.js formatEth (a string like '1,234.5'). */
    balance: null,
}

/* Getters. */
const getters = {
    getMetamaskState: (state) => state,
}

/* Actions. */
const actions = {
    /**
     * Detect the provider and subscribe to its change events. Idempotent —
     * safe (and expected) to dispatch on every App boot; a re-init first
     * tears down any listeners from a previous session.
     *
     * @returns {boolean} whether a provider was detected
     */
    init({ commit, dispatch }) {
        unsubscribeAll()

        provider = detectProvider()

        commit('SET_INSTALLED', !!provider)

        if (!provider) {
            return false
        }

        subscribe('accountsChanged', (accounts) => dispatch('handleAccountsChanged', accounts))
        subscribe('chainChanged', (chainId) => dispatch('handleChainChanged', chainId))
        subscribe('disconnect', () => dispatch('handleDisconnected'))

        return true
    },

    /**
     * Connect (eth_requestAccounts) and read the initial chain + balance.
     *
     * Rejections (the user declined the prompt, the extension is locked,
     * …) PROPAGATE to the caller so the UI can surface them via the
     * system displayError action.
     *
     * @returns {Promise<string>} the active account
     */
    async connect({ commit, dispatch }) {
        if (!provider) {
            throw new Error('MetaMask was not detected')
        }

        const accounts = await provider.request({ method: 'eth_requestAccounts' })

        if (!accounts || !accounts.length) {
            throw new Error('No MetaMask account was returned')
        }

        const chainId = await provider.request({ method: 'eth_chainId' })

        commit('SET_ADDRESS', accounts[0])
        commit('SET_CHAIN_ID', chainId)
        commit('SET_CONNECTED', true)

        /* Balance is best-effort: a read-only RPC whose failure leaves the
           rest of the session state intact. */
        await dispatch('refreshBalance')

        return accounts[0]
    },

    /**
     * Read the current account's ETH balance and store the formatted
     * string.
     *
     * @returns {Promise<string|null>} the raw hex-wei result
     */
    async refreshBalance({ state, commit }) {
        if (!provider || !state.address) {
            return null
        }

        const balance = await provider.request({
            method: 'eth_getBalance',
            params: [state.address, 'latest'],
        })

        commit('SET_BALANCE', formatEth(balance))

        return balance
    },

    /**
     * Forget the connection APP-SIDE. There is no EIP-1193 "log out"
     * request: MetaMask retains its own permission, so the next connect
     * returns immediately (without a fresh prompt) unless the user revoked
     * this dApp in the extension.
     */
    disconnect({ commit }) {
        commit('RESET_CONNECTION')
    },

    /**
     * accountsChanged event: [] means the user disconnected us (or locked
     * the extension) — reset; a new account switches the tracked address
     * and re-reads the balance.
     */
    async handleAccountsChanged({ commit, dispatch, state }, accounts) {
        if (!accounts || !accounts.length) {
            commit('RESET_CONNECTION')

            return
        }

        if (accounts[0] !== state.address) {
            commit('SET_ADDRESS', accounts[0])

            await dispatch('refreshBalance')
        }
    },

    /** chainChanged event: follow the new chain and re-read the balance. */
    async handleChainChanged({ commit, dispatch }, chainId) {
        commit('SET_CHAIN_ID', chainId)

        await dispatch('refreshBalance')
    },

    /** disconnect event: the extension's connection to us died. */
    handleDisconnected({ commit }) {
        commit('RESET_CONNECTION')
    },
}

/* Mutations. */
const mutations = {
    SET_INSTALLED(state, installed) {
        state.installed = installed
    },

    SET_CONNECTED(state, connected) {
        state.connected = connected
    },

    SET_ADDRESS(state, address) {
        state.address = address
    },

    SET_CHAIN_ID(state, chainId) {
        state.chainId = chainId
    },

    SET_BALANCE(state, balance) {
        state.balance = balance
    },

    RESET_CONNECTION(state) {
        state.connected = false
        state.address = null
        state.chainId = null
        state.balance = null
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
