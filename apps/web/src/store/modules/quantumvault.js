// apps/web/src/store/modules/quantumvault.js
//
// The Quantum Vault session store — the wallet-integrated product surface for
// the post-quantum savings vault (the Schnorr + SLH-DSA-128s hybrid with the
// hidden Q-Day escape, scheme 100').
//
// SESSION-ONLY (the ledger/metamask class): the whole module sits in the root
// store's persist.omit. The keys RE-DERIVE deterministically from the
// wallet's master entropy (profile.ms) at every boot — nothing key-shaped
// ever persists, and no phantom "connected vault" can resurrect across a
// reload. The derivation is LAZY: init() runs when the vault panel mounts
// (2 SLH keygens are the one heavy step), not at app boot.
//
// The actions (each gated by the pre-broadcast BCH_2026_05 VM check BEFORE
// the Fulcrum broadcast — the standing acceptance discipline):
//   init            — derive the keyset + script params for the active
//                     network (re-derives on network/seed change)
//   scanVaultUtxos  — the vault lock's scripthash UTXO scan + balance
//   createVault      — fund a vault output from the wallet's plain (tokenless)
//                     UTXOs, the sendCrypto input-selection seam
//   withdraw         — the hybrid spend (secp AND SLH legs; the remainder
//                     re-vaults — the on-chain spend's own pattern)
//   escape           — the pure-PQ Q-Day sweep (SLH only, 0 SigChecks)
//
// The vault fees are the LIVE-measured mainnet constants (the byte-oracle:
// the 9,765-B hybrid unlock in its 10,036-B 1-in/3-out shape costs 11,542
// sats ≈ 1.15 sat/B; the 9,785-B escape 11,519) — v1 spends use exactly the
// oracle shapes, one vault UTXO per action, largest first.

import { instantiateSha256 } from '@bitauth/libauth'

import {
    addressToLockingBytecode,
    encodeTransactionToHex,
    estimateByteCount,
    derivePath,
} from '@/lib/bch/crypto.js'
import { getCluster } from '@/lib/bch/provider.js'
import { deriveQuantumVaultKeys } from '@/lib/quantum-vault/derivation.js'
import {
    buildVaultEscapeTx,
    buildVaultFundTx,
    buildVaultWithdrawTx,
    verifyVaultSpend,
} from '@/lib/quantum-vault/vault-tx.js'

/* The live-measured vault spend fees (see the module header). */
export const QV_WITHDRAW_FEE = 11542
export const QV_ESCAPE_FEE = 11519

/* The standard BCH dust threshold (a vault output below this is unspendable). */
const DUST = 546

/* Electrum scripthash: SINGLE sha256 of the locking bytecode, byte-reversed
   (the blank-vending precedent — the pool's machine-locking scans). */
const vaultScripthash = async (lockingBytecode) => {
    const sha256 = await instantiateSha256()
    const hash = sha256.hash(lockingBytecode)
    return [...hash].reverse().map((b) => b.toString(16).padStart(2, '0')).join('')
}

const state = () => ({
    /* RAM-ONLY: the full derived keyset (see deriveQuantumVaultKeys). */
    keys: null,
    /* The public script parameters (router/vaultLock/compoundPk/…). */
    params: null,
    /* The network + seed fingerprint the keys were derived for. */
    network: null,
    seedFingerprint: null,
    /* The vault's chain state (the scripthash scan). */
    utxos: [],
    totalSats: 0,
    /* In-flight + result bookkeeping for the UI. */
    busy: false,
    lastTxid: null,
})

const mutations = {
    SET_KEYS(state, keys) {
        state.keys = keys
        state.params = {
            router: keys.router,
            vaultLock: keys.vaultLock,
            compoundPk: keys.compoundPk,
            compoundPkHash: keys.compoundPkHash,
            escPkHash: keys.escPkHash,
            lockingType: keys.lockingType,
        }
        state.network = keys.network
        state.seedFingerprint = keys.seedFingerprint
    },
    SET_UTXOS(state, utxos) {
        /* Display-order utxos: [{ txid, vout, satoshis, height }] + the total. */
        state.utxos = utxos
        state.totalSats = utxos.reduce((total, utxo) => total + utxo.satoshis, 0)
    },
    SET_BUSY(state, busy) {
        state.busy = busy
    },
    SET_LAST_TXID(state, txid) {
        state.lastTxid = txid
    },
    RESET(state) {
        state.keys = null
        state.params = null
        state.network = null
        state.seedFingerprint = null
        state.utxos = []
        state.totalSats = 0
        state.busy = false
        state.lastTxid = null
    },
}

const actions = {
    /**
     * Derive the vault keyset for the active network (LAZY — called by the
     * vault panel's mount, not at app boot: the 2 SLH keygens are the heavy
     * step). Re-derives when the network or the wallet seed changes.
     */
    async init({ state, commit, dispatch, rootState, rootGetters }, { force = false } = {}) {
        const entropyHex = rootState.profile.ms
        if (!entropyHex) {
            const error = new Error('Restore or create a wallet before using the Quantum Vault.')
            dispatch('displayError', error, { root: true })
            throw error
        }
        const network = rootGetters['profile/getNetwork'] || 'mainnet'
        const seedFingerprint = entropyHex.slice(0, 16)

        /* Warm cache: same seed + same network = the same deterministic keys. */
        if (!force && state.keys && state.network === network && state.seedFingerprint === seedFingerprint) {
            return state.keys
        }

        commit('SET_BUSY', true)
        try {
            const keys = deriveQuantumVaultKeys({ entropyHex, network })
            commit('SET_KEYS', { ...keys, seedFingerprint })
            return keys
        } catch (error) {
            dispatch('displayError', error, { root: true })
            throw error
        } finally {
            commit('SET_BUSY', false)
        }
    },

    /**
     * Scan the vault lock's UTXOs (the scripthash listunspent — the vault
     * lock is raw bytecode, not a CashAddress). Token-bearing vault UTXOs are
     * NOT vault balance (the v1 vault holds BCH only; token-aware vault
     * spends are future work).
     */
    async scanVaultUtxos({ state, commit, dispatch, rootGetters }) {
        if (!state.params) {
            await dispatch('init')
        }
        const cluster = await getCluster(rootGetters['profile/getNetwork'])
        const scripthash = await vaultScripthash(state.params.vaultLock)

        /* Electrum's scripthash listunspent — normalize the raw Fulcrum
           field names (tx_hash/tx_pos/value — the multi6 landmine) and
           filter to the tokenless UTXOs. */
        const raw = await cluster.request('blockchain.scripthash.listunspent', scripthash)
        const utxos = (Array.isArray(raw) ? raw : [])
            .filter((utxo) => !utxo.token_data)
            .map((utxo) => ({
                txid: utxo.tx_hash,
                vout: utxo.tx_pos,
                satoshis: utxo.value,
                height: utxo.height,
            }))
        commit('SET_UTXOS', utxos)
        return utxos
    },

    /**
     * CREATE/DEPOSIT — fund a vault output from the wallet's own plain
     * (tokenless) UTXOs, the sendCrypto input-selection seam (largest
     * coverage loop, 1 sat/B via estimateByteCount, change back to the
     * wallet's change address).
     */
    async createVault({ state, commit, dispatch, rootGetters }, { satoshis }) {
        if (!state.params) {
            await dispatch('init')
        }
        if (!Number.isInteger(satoshis) || satoshis < DUST) {
            const error = new Error(`Vault deposits must be at least ${DUST} satoshis.`)
            dispatch('displayError', error, { root: true })
            throw error
        }

        commit('SET_BUSY', true)
        try {
            const cluster = await getCluster(rootGetters['profile/getNetwork'])
            const hdNode = rootGetters['wallets/getHDNode']
            const accounts = rootGetters['wallets/getAddresses']('BCH')
            const derivationPath = rootGetters['wallets/getDerivationPath']('BCH')
            const accountBase = derivationPath.split('/').slice(0, 4).join('/')

            /* Gather the wallet's tokenless UTXOs (the sendCrypto loop):
               one listunspent per address, plain sats only. */
            const availableInputs = []
            for (const account of accounts) {
                const utxos = await cluster.getUtxos(account.address)
                for (const utxo of utxos || []) {
                    if (utxo.token_data) continue
                    const path = account.branch === 1
                        ? `${accountBase}/1/${account.index}`
                        : `${derivationPath}/${account.index}`
                    const node = derivePath(hdNode, path)
                    availableInputs.push({
                        txid: utxo.tx_hash,
                        vout: utxo.tx_pos,
                        satoshis: utxo.value,
                        lockingBytecode: addressToLockingBytecode(account.address),
                        privateKey: node.privateKey,
                        publicKey: node.publicKey,
                    })
                }
            }

            /* Select until the deposit + fee is covered (1 sat/B, assuming
               the change output — the sendCrypto re-validation loop). */
            const vaultLock = state.params.vaultLock
            let fee = estimateByteCount(1, 2)
            let inputsTotal = 0
            const added = []
            for (const input of availableInputs) {
                if (inputsTotal >= satoshis + fee) break
                added.push(input)
                inputsTotal += input.satoshis
                fee = estimateByteCount(added.length, 2)
            }
            if (added.length === 0 || inputsTotal < satoshis + fee) {
                throw new Error('Insufficient balance: your account cannot cover the vault deposit and the network fee.')
            }

            /* The outputs: the vault deposit + the wallet change. */
            const outputs = [{ satoshis, lockingBytecode: vaultLock }]
            const change = inputsTotal - satoshis - fee
            if (change >= DUST) {
                outputs.push({
                    satoshis: change,
                    lockingBytecode: addressToLockingBytecode(rootGetters['wallets/getChangeAddress']('BCH')),
                })
            }

            /* Build + sign + THE GATE (every input) + broadcast. */
            const { transaction, sourceOutputs } = await buildVaultFundTx({ fundingUtxos: added, outputs })
            for (let i = 0; i < transaction.inputs.length; i++) {
                const gate = verifyVaultSpend(transaction, sourceOutputs, i, true)
                if (gate !== true) {
                    throw new Error(`Quantum Vault: the funding transaction failed the pre-broadcast VM gate (input ${i}): ${gate}`)
                }
            }
            const rawTx = encodeTransactionToHex(transaction)
            const txid = await cluster.broadcast(rawTx)

            commit('SET_LAST_TXID', txid)
            dispatch('displayNotification', 'Quantum Vault funded!', { root: true })
            await dispatch('scanVaultUtxos')
            return txid
        } catch (error) {
            dispatch('displayError', error, { root: true })
            throw error
        } finally {
            commit('SET_BUSY', false)
        }
    },

    /**
     * WITHDRAW — the hybrid spend (the wallet's Schnorr AND the vault's
     * SLH-DSA leg). One vault UTXO per action (largest first); the remainder
     * re-vaults to the same lock (the on-chain spend's own pattern).
     */
    async withdraw({ state, commit, dispatch, rootGetters }, { satoshis, recipientAddress }) {
        if (!state.keys) {
            await dispatch('init')
        }
        if (!Number.isInteger(satoshis) || satoshis < DUST) {
            const error = new Error(`Withdrawals must be at least ${DUST} satoshis.`)
            dispatch('displayError', error, { root: true })
            throw error
        }
        let recipientLock = null
        try {
            recipientLock = addressToLockingBytecode(recipientAddress)
        } catch (err) {
            recipientLock = null
        }
        if (!recipientLock) {
            const error = new Error('Invalid recipient address.')
            dispatch('displayError', error, { root: true })
            throw error
        }

        commit('SET_BUSY', true)
        try {
            if (state.utxos.length === 0) {
                await dispatch('scanVaultUtxos')
            }
            /* The largest vault UTXO (one per action — the live spend's shape). */
            const vaultUtxo = [...state.utxos].sort((a, b) => b.satoshis - a.satoshis)[0]
            if (!vaultUtxo) {
                throw new Error('The Quantum Vault holds no spendable UTXOs.')
            }

            /* The live shape: payout + the re-vaulted remainder, fee 11,542. */
            const remainder = vaultUtxo.satoshis - satoshis - QV_WITHDRAW_FEE
            if (remainder < DUST) {
                throw new Error(`Withdrawal leaves less than ${DUST} sats in the vault — withdraw a smaller amount (or escape the full balance).`)
            }
            const outputs = [
                { satoshis, lockingBytecode: recipientLock },
                { satoshis: remainder, lockingBytecode: state.params.vaultLock },
            ]

            const { transaction, sourceOutputs } = await buildVaultWithdrawTx({
                vaultUtxo: { ...vaultUtxo, lockingBytecode: state.params.vaultLock },
                router: state.params.router,
                secpPrivateKey: state.keys.secpPrivateKey,
                secpPublicKey: state.keys.secpPublicKey,
                slhSecretKey: state.keys.slhSecretKey,
                slhPublicKey: state.keys.slhPublicKey,
                outputs,
            })

            /* THE GATE before the broadcast (the standing discipline). */
            const gate = verifyVaultSpend(transaction, sourceOutputs, 0, true)
            if (gate !== true) {
                throw new Error(`Quantum Vault: the withdrawal failed the pre-broadcast VM gate: ${gate}`)
            }

            const cluster = await getCluster(rootGetters['profile/getNetwork'])
            const txid = await cluster.broadcast(encodeTransactionToHex(transaction))
            commit('SET_LAST_TXID', txid)
            dispatch('displayNotification', 'Quantum Vault withdrawal sent!', { root: true })
            await dispatch('scanVaultUtxos')
            return txid
        } catch (error) {
            dispatch('displayError', error, { root: true })
            throw error
        } finally {
            commit('SET_BUSY', false)
        }
    },

    /**
     * ESCAPE — the pure-PQ Q-Day sweep (SLH-DSA only, zero OP_CHECKSIG).
     * Sweeps the vault's largest UTXO to the recipient (the emergency path —
     * the escape key is revealed when used; repeat per UTXO if several).
     */
    async escape({ state, commit, dispatch, rootGetters }, { recipientAddress }) {
        if (!state.keys) {
            await dispatch('init')
        }
        let recipientLock = null
        try {
            recipientLock = addressToLockingBytecode(recipientAddress)
        } catch (err) {
            recipientLock = null
        }
        if (!recipientLock) {
            const error = new Error('Invalid recipient address.')
            dispatch('displayError', error, { root: true })
            throw error
        }

        commit('SET_BUSY', true)
        try {
            if (state.utxos.length === 0) {
                await dispatch('scanVaultUtxos')
            }
            const vaultUtxo = [...state.utxos].sort((a, b) => b.satoshis - a.satoshis)[0]
            if (!vaultUtxo) {
                throw new Error('The Quantum Vault holds no spendable UTXOs.')
            }

            /* The live escape's shape: the full balance minus the fee. */
            const payout = vaultUtxo.satoshis - QV_ESCAPE_FEE
            if (payout < DUST) {
                throw new Error('The vault balance cannot cover the escape fee.')
            }
            const outputs = [{ satoshis: payout, lockingBytecode: recipientLock }]

            const { transaction, sourceOutputs } = await buildVaultEscapeTx({
                vaultUtxo: { ...vaultUtxo, lockingBytecode: state.params.vaultLock },
                router: state.params.router,
                escSlhSecretKey: state.keys.escSlhSecretKey,
                escSlhPublicKey: state.keys.escSlhPublicKey,
                outputs,
            })

            const gate = verifyVaultSpend(transaction, sourceOutputs, 0, true)
            if (gate !== true) {
                throw new Error(`Quantum Vault: the escape failed the pre-broadcast VM gate: ${gate}`)
            }

            const cluster = await getCluster(rootGetters['profile/getNetwork'])
            const txid = await cluster.broadcast(encodeTransactionToHex(transaction))
            commit('SET_LAST_TXID', txid)
            dispatch('displayNotification', 'Quantum Vault escape broadcast (the PQ key is now revealed).', { root: true })
            await dispatch('scanVaultUtxos')
            return txid
        } catch (error) {
            dispatch('displayError', error, { root: true })
            throw error
        } finally {
            commit('SET_BUSY', false)
        }
    },

    /**
     * Clear the session (logout / wallet destroy — the resetPool pattern).
     */
    reset({ commit }) {
        commit('RESET')
    },
}

const getters = {
    /* The vault's BCH balance (sats). */
    vaultBalance: (state) => state.totalSats,
    /* True when the vault is ready to spend (keys + params derived). */
    ready: (state) => !!state.keys && !!state.params,
}

export default {
    namespaced: true,
    state,
    getters,
    actions,
    mutations,
}
