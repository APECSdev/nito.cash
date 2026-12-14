/* Import libraries. */
// import telr from '../../api/telr'

/* Import modules (getters). */
import getFlags from './profile/getters/getFlags'
import getFiatCurrency from './profile/getters/getFiatCurrency'
import getLocale from './profile/getters/getLocale'
import getMasterIV from './profile/getters/getMasterIV'
import getMasterSeed from './profile/getters/getMasterSeed'
import getNetwork from './profile/getters/getNetwork'

/* Import modules (actions). */
import destroyProfile from './profile/actions/destroyProfile'
import initProfile from './profile/actions/initProfile'
import updateCurrency from './profile/actions/updateCurrency'
import updateMasterIV from './profile/actions/updateMasterIV'
import updateMasterSeed from './profile/actions/updateMasterSeed'
import updateNetwork from './profile/actions/updateNetwork'

/* Import modules (mutations). */
import setEmptyProfile from './profile/mutations/setEmptyProfile'
import setFiatCurrency from './profile/mutations/setFiatCurrency'
import setFlags from './profile/mutations/setFlags'
import setLocale from './profile/mutations/setLocale'
import setMasterIV from './profile/mutations/setMasterIV'
import setMasterSeed from './profile/mutations/setMasterSeed'
import setNetwork from './profile/mutations/setNetwork'

/* Initialize state. */
const state = {
    /**
     * Flags
     *
     * 1. Unconfirmed transactions (ut)
     */
    f: null,

    /**
     * Locale
     *
     * Controls the localization language.
     * (default is english)
     */
    l: null,

    /**
     * Fiat Currency
     *
     * The user's selected fiat currency (market prices + balance displays).
     * (default is USD — see getFiatCurrency)
     */
    fc: null,

    /**
     * Master Initialization Vector
     *
     * A 16-byte seed, which can be generated randomly, or by importing
     * from an existing wallet.
     */
    miv: null,

    /**
     * Master Seed
     *
     * The wallet's master entropy: 16 bytes (12-word phrase, the default)
     * or 32 bytes (24-word phrase, the setup option). Generated randomly
     * (initProfile / Setup's strength picker) or imported from an existing
     * wallet (Restore accepts 12/15/18/21/24-word BIP39 phrases).
     */
    ms: null,

    /**
     * Network
     *
     * The active BCH network ('mainnet' | 'chipnet').
     * (default is mainnet)
     */
    net: null,
}

/* Getters. */
const getters = {
    getFlags,
    getFiatCurrency,
    getLocale,
    getMasterIV,
    getMasterSeed,
    getNetwork,
}

/* Actions. */
const actions = {
    destroyProfile,
    initProfile,
    updateCurrency,
    updateMasterIV,
    updateMasterSeed,
    updateNetwork,
}

/* Mutations. */
const mutations = {
    setEmptyProfile,
    setFiatCurrency,
    setFlags,
    setLocale,
    setMasterIV, // WARNING: This is a high risk attack vector.
    setMasterSeed, // WARNING: This is the highest risk attack vector.
    setNetwork,
}

/* Export. */
export default {
    namespaced: true,
    state,
    getters,
    actions,
    mutations
}
