/* offline.js — the OFFLINE BALANCE SNAPSHOT (the installed-PWA offline
   display, owner feature 2026-12-17).

   The wallet's balances are LIVE figures: `wallets/getBalance` queries the
   Fulcrum cluster on every call and is never stored in state, so an
   OFFLINE launch (installed PWA, airplane mode) previously showed zeros.
   This module persists the LAST SUCCESSFULLY-FETCHED figures (written by
   Dashboard's created()) so the offline app shell — served by the service
   worker (public/sw.js) — can still display "the most recent wallet
   balances" beneath the OfflineBanner.

   Division of labor (the owner's confirmation, 2026-12-17): the service
   worker caches CODE only (the app shell — network-first document
   strategy, so cached code loads ONLY when actually offline); balance DATA
   lives in this store module, persisted through the same localStorage path
   as the rest of the wallet state. NOTE: every PUSD figure is stored as
   its DECIMAL STRING — the persist serializer THROWS on BigInt (the
   pool.multi6Scan lesson, store/index.js) — and formatPusd accepts a
   decimal-string, so the display needs no reconstruction.

   TWO snapshots (each keyed to the active network — the figures never
   mix across mainnet/chipnet):
     - `bal`  — the DASHBOARD totals (written by Dashboard's created())
     - `wbal` — the PER-WALLET Wallet view figures (written by Wallet's
                created(); the owner's extension order, same session) */

/* Initialize state. */
const state = {
    /**
     * Last-Known Balances
     *
     * The most recent successful fetch, written by Dashboard's created()
     * AFTER the live fetches settle. Keyed to the active network
     * ('mainnet' | 'chipnet' — the figures never mix):
     *     { net, walletBalance, nakedPusd, at }
     */
    bal: null,

    /**
     * Last-Known Wallet-View Balances
     *
     * The most recent successful fetch from the PER-WALLET Wallet view,
     * written by its created() after the live fetches settle:
     *     { net, bchSatoshis, pusdRaw, at }
     * (bchSatoshis = RAW satoshis for the Naked Vault display; pusdRaw =
     * the transparent PUSD base units as their decimal string).
     */
    wbal: null,

    /**
     * Stale (Display) Flag
     *
     * TRUE when a live balance fetch FAILED and the Dashboard is serving
     * the persisted snapshot (offline launch, or the cluster unreachable).
     * Drives the OfflineBanner together with navigator.onLine.
     * RUNTIME-ONLY — never persisted (omitted in store/index.js: a
     * restored "stale" would banner a fresh boot that has not even tried
     * the network yet).
     */
    stale: false,
}

/* Getters. */
const getters = {
    //
}

/* Actions. */
const actions = {
    //
}

/* Mutations. */
const mutations = {
    /**
     * Set (Last-Known) Balances
     */
    setBalances(state, snapshot) {
        state.bal = snapshot
    },

    /**
     * Set (Last-Known) Wallet-View Balances
     */
    setWalletBalances(state, snapshot) {
        state.wbal = snapshot
    },

    /**
     * Set Stale
     */
    setStale(state, value) {
        state.stale = !!value
    },
}

/* Export module. */
export default {
    namespaced: true,
    state,
    getters,
    actions,
    mutations
}
