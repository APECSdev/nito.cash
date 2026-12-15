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
//   scanVaultUtxos  — the vault lock's scripthash UTXO scan + balance (v2:
//                     include_tokens — token-bearing vault UTXOs are tracked
//                     as HOLDINGS, never counted as spendable BCH)
//   createVault      — fund a vault output from the wallet's plain (tokenless)
//                     UTXOs, the sendCrypto input-selection seam; v2: the
//                     optional tokenCategoryHex moves ALL the wallet's
//                     fungible units of that category INTO the vault (the
//                     deposit output carries the token; NFT-carrying UTXOs
//                     are census-counted + refused — never burned)
//   withdraw         — the hybrid spend (secp AND SLH legs; the remainder
//                     re-vaults — the on-chain spend's own pattern). v2: the
//                     TOKEN EXIT PATH — a holdings-target withdrawal spends
//                     the named token-bearing vault UTXO through the same
//                     two-lock spend, re-emitting its full token payload on
//                     the re-vaulted remainder (VM-PROVEN: the BIP143
//                     sighash covers the token prefix; no full-tx digest
//                     recomputation — the hybrid branch is token-agnostic).
//                     The plain BCH withdrawal stays TOKENLESS-ONLY.
//   escape           — the pure-PQ Q-Day sweep (SLH only, 0 SigChecks) —
//                     TEMPLATE-SPLIT: on rev-3.0 the escape is BCH ONLY,
//                     honestly (the pinned 'HYB-MIG' commitment builder is
//                     TOKEN-BLIND — a holdings target is REFUSED with the
//                     honest pointer to the hybrid withdrawal, never a
//                     silent burn); on v5 (rev-5.0) the Mode-1 escape is
//                     TOKEN-AWARE (the ephemeral-key path) — a holdings
//                     target sweeps satoshis AND payload WHOLE.
//   rekey            — v2: the post-escape hygiene flow. Derives the vault
//                     at the NEXT account index (a fresh keyset + lock, the
//                     same 24-word seed) and sweeps EVERY UTXO + token
//                     holding out of the current vault into the new lock
//                     (one two-lock withdrawal per vault UTXO — the payloads
//                     ride), then switches the panel to the new vault.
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
    buildVaultEscapeTxV5,
    buildVaultFundTx,
    buildVaultWithdrawTx,
    buildVaultWithdrawTxV5,
    verifyVaultSpend,
    tokenFromFulcrum,
} from '@/lib/quantum-vault/vault-tx.js'

/* The live-measured vault spend fees (see the module header). */
export const QV_WITHDRAW_FEE = 11542
export const QV_ESCAPE_FEE = 11519

/* The vault template flag — the finance-rail discipline: 'v5' (rev-5.0)
   IS THE PRODUCT DEFAULT since the chipnet acceptance passed (2026-12-17:
   the full v5 lifecycle on-chain through the panel — deposit, hybrid
   withdraw, the Mode-1 BCH escape, and THE TOKEN-AWARE Q-DAY ESCAPE, all
   confirmed; the first v5-class spend c7f42a9a… settled at chipnet block
   375,379). The rev-3.0 rail stays fully spendable: the session BOUNDS to
   whichever template's lock actually holds the account index's funds (the
   scan probe below) — a pre-flip rev-3.0 vault never orphans. This flag
   changed exactly once (rev3 → v5, the one-constant release commit) and is
   never runtime flippable. */
export const QV_TEMPLATE = 'v5'

/* The v5 fees — the byte-oracle over the v5 wire shapes at the same 1.15
   sat/B rate the rev-3.0 constants were live-measured at: the 9,780-B
   hybrid unlock in its 9,895-B 1-in/2-out tx = 11,380; the 9,644-B Mode-1
   escape in its 9,727-B 1-in/1-out tx = 11,187. Refined to the live
   measurement at the flag-flip commit (the chipnet acceptance broadcasts). */
export const QV_V5_WITHDRAW_FEE = 11380
export const QV_V5_ESCAPE_FEE = 11187

/* The standard BCH dust threshold (a vault output below this is unspendable). */
const DUST = 546

/* A token-carrying output's carrier minimum (the m6 landmine: 546 is below
   the token dust threshold — token outputs need >= 1,000 sats). */
const TOKEN_DUST = 1000

/* The byte overhead of a FUNGIBLE token prefix on an output — MEASURED on
   chipnet (the v2 acceptance): a token-carrying 1-in/2-out funding tx runs
   ~62 B larger than the tokenless estimateByteCount shape, and a 42-B
   margin was REJECTED by min-relay ("min relay fee not met", code 66 — the
   m6 lesson live again: the fee must cover the SIGNED size). 80 covers the
   measured overhead with margin. */
const TOKEN_PREFIX_FEE_BYTES = 80

/* Electrum scripthash: SINGLE sha256 of the locking bytecode, byte-reversed
   (the blank-vending precedent — the pool's machine-locking scans). */
const vaultScripthash = async (lockingBytecode) => {
    const sha256 = await instantiateSha256()
    const hash = sha256.hash(lockingBytecode)
    return [...hash].reverse().map((b) => b.toString(16).padStart(2, '0')).join('')
}

/* The public script params of a keyset's template: the rev-3.0 top level
   (router/vaultLock/…) or the v5 set under keys.v5 (routerB/prevoutB/…).
   The SAME keyset feeds BOTH — only the on-chain script differs. */
const paramsForTemplate = (keys, template) => {
    if (template === 'v5') {
        return keys.v5
    }
    return {
        router: keys.router,
        vaultLock: keys.vaultLock,
        compoundPk: keys.compoundPk,
        compoundPkHash: keys.compoundPkHash,
        escPkHash: keys.escPkHash,
        lockingType: keys.lockingType,
    }
}

const state = () => ({
    /* RAM-ONLY: the full derived keyset (see deriveQuantumVaultKeys — carries
       BOTH templates' script params under `v5`; the top level is rev-3.0). */
    keys: null,
    /* The public script parameters (router/vaultLock/compoundPk/…) of the
       ACTIVE template (the flag's, or the scan-probed binding). */
    params: null,
    /* The session's template binding: 'rev3' | 'v5' — the flag's default,
       rebound by the scan probe when the OTHER template's lock holds the
       index's funds (the migration seam). */
    template: null,
    /* The network + seed fingerprint the keys were derived for, + the
       vault's account index (v2: the m/20561'/coin'/ACCOUNT'/100' multiplier
       — each index is a distinct vault; re-key walks it forward). */
    network: null,
    seedFingerprint: null,
    accountIndex: 0,
    /* The vault's chain state (the scripthash scan). utxos = the TOKENLESS
       spendable BCH; holdings = the token-bearing vault UTXOs (v2). */
    utxos: [],
    totalSats: 0,
    holdings: [],
    /* In-flight + result bookkeeping for the UI. */
    busy: false,
    lastTxid: null,
})

const mutations = {
    SET_KEYS(state, keys) {
        state.keys = keys
        state.network = keys.network
        state.seedFingerprint = keys.seedFingerprint
        state.accountIndex = keys.accountIndex ?? 0
        state.template = QV_TEMPLATE
        state.params = paramsForTemplate(keys, QV_TEMPLATE)
    },
    SET_TEMPLATE(state, { template, params }) {
        /* The scan-probe binding (the migration seam): the session adopts
           the template whose lock actually holds the index's funds. */
        state.template = template
        state.params = params
    },
    SET_UTXOS(state, utxos) {
        /* Display-order utxos: [{ txid, vout, satoshis, height }] + the total. */
        state.utxos = utxos
        state.totalSats = utxos.reduce((total, utxo) => total + utxo.satoshis, 0)
    },
    SET_HOLDINGS(state, holdings) {
        /* Token-bearing vault UTXOs: [{ txid, vout, satoshis, height,
           categoryHex (display order), amount (bigint), token (the libauth
           shape — ready for the builders), nft (the Fulcrum nft or null) }]. */
        state.holdings = holdings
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
        state.template = null
        state.network = null
        state.seedFingerprint = null
        state.accountIndex = 0
        state.utxos = []
        state.totalSats = 0
        state.holdings = []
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
    async init({ state, commit, dispatch, rootState, rootGetters }, { force = false, accountIndex = 0 } = {}) {
        const entropyHex = rootState.profile.ms
        if (!entropyHex) {
            const error = new Error('Restore or create a wallet before using the Quantum Vault.')
            dispatch('displayError', error, { root: true })
            throw error
        }
        if (!Number.isInteger(accountIndex) || accountIndex < 0 || accountIndex > 100) {
            const error = new Error('The vault account index must be between 0 and 100.')
            dispatch('displayError', error, { root: true })
            throw error
        }
        const network = rootGetters['profile/getNetwork'] || 'mainnet'
        const seedFingerprint = entropyHex.slice(0, 16)

        /* Warm cache: same seed + same network + same account index = the
           same deterministic vault (re-keying = deriving the NEXT index). */
        if (!force && state.keys && state.network === network
            && state.seedFingerprint === seedFingerprint && state.accountIndex === accountIndex) {
            return state.keys
        }

        commit('SET_BUSY', true)
        try {
            const keys = deriveQuantumVaultKeys({ entropyHex, network, account: accountIndex })
            commit('SET_KEYS', { ...keys, seedFingerprint, accountIndex })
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
     * lock is raw bytecode, not a CashAddress). v2: the query carries
     * include_tokens and the response SPLITS two ways —
     *
     * THE LATENT-BURN FIX (measured live): the SCRIPHASH listunspent returns
     * token-bearing UTXOs EVEN WITHOUT include_tokens (unlike the address
     * form, which hides them) — but STRIPPED of their token_data field. The
     * v1 scan therefore counted them as plain spendable BCH, and a v1
     * withdraw/escape selection would have spent them WITHOUT re-emitting
     * the category — a consensus-legal TOKEN BURN through the UI. v2 never
     * mixes the classes: tokenless UTXOs are the BCH balance (the only
     * withdrawal selection pool); token-bearing UTXOs are HOLDINGS, spent
     * only by the escape sweep (which re-emits the full payload) or a future
     * token-aware withdrawal.
     */
    async scanVaultUtxos({ state, commit, dispatch, rootGetters }) {
        if (!state.params) {
            await dispatch('init')
        }
        const cluster = await getCluster(rootGetters['profile/getNetwork'])

        /* Electrum's scripthash listunspent WITH include_tokens — normalize
           the raw Fulcrum field names (tx_hash/tx_pos/value — the multi6
           landmine) and split by the token_data presence. */
        const scanLock = async (vaultLock) => {
            const scripthash = await vaultScripthash(vaultLock)
            const raw = await cluster.request('blockchain.scripthash.listunspent', scripthash, 'include_tokens')
            const all = Array.isArray(raw) ? raw : []
            const utxos = all
                .filter((utxo) => !utxo.token_data)
                .map((utxo) => ({
                    txid: utxo.tx_hash,
                    vout: utxo.tx_pos,
                    satoshis: utxo.value,
                    height: utxo.height,
                }))
            const holdings = all
                .filter((utxo) => utxo.token_data)
                .map((utxo) => ({
                    txid: utxo.tx_hash,
                    vout: utxo.tx_pos,
                    satoshis: utxo.value,
                    height: utxo.height,
                    categoryHex: utxo.token_data.category,
                    amount: BigInt(utxo.token_data.amount ?? 0),
                    /* The libauth shape — ready for the builders (display-order
                       category, bigint amount, the nft commitment as bytes). */
                    token: tokenFromFulcrum(utxo.token_data),
                    nft: utxo.token_data.nft ?? null,
                }))
            return { utxos, holdings }
        }

        const { utxos, holdings } = await scanLock(state.params.vaultLock)

        /* THE TEMPLATE PROBE (the migration seam): an EMPTY scan at the
           active template's lock probes the OTHER template's lock of the
           SAME keyset (no extra SLH keygens — the params ride in
           state.keys). When the funds live there, the session BOUNDS to
           that template — a rev-3.0 vault stays spendable after the flag
           flips to v5 (and a v5 acceptance vault stays visible before
           it). A funded lock is never orphaned by a template change. */
        if (utxos.length === 0 && holdings.length === 0) {
            const altTemplate = state.template === 'v5' ? 'rev3' : 'v5'
            const altParams = state.keys ? paramsForTemplate(state.keys, altTemplate) : null
            if (altParams?.vaultLock) {
                const altScan = await scanLock(altParams.vaultLock)
                if (altScan.utxos.length > 0 || altScan.holdings.length > 0) {
                    commit('SET_TEMPLATE', { template: altTemplate, params: altParams })
                    commit('SET_UTXOS', altScan.utxos)
                    commit('SET_HOLDINGS', altScan.holdings)
                    return altScan.utxos
                }
            }
        }

        commit('SET_UTXOS', utxos)
        commit('SET_HOLDINGS', holdings)
        return utxos
    },

    /**
     * CREATE/DEPOSIT — fund a vault output from the wallet's own plain
     * (tokenless) UTXOs, the sendCrypto input-selection seam (largest
     * coverage loop, 1 sat/B via estimateByteCount, change back to the
     * wallet's change address).
     *
     * v2 TOKEN DEPOSIT (the holdings acquisition path): when tokenCategoryHex
     * is provided, the deposit moves ALL the wallet's FUNGIBLE units of that
     * category into the vault — the funding inputs include the wallet's
     * token UTXOs (P2PKH spends, the sourceOutputs carry the token prefix)
     * and the vault output carries the aggregated token. NFT-carrying UTXOs
     * of the category are census-counted + REFUSED (they are indivisible
     * entities needing one output each — spending without re-emitting would
     * BURN them; the Ledger burn-guard discipline). A token-carrying output
     * needs >= 1,000 sats (TOKEN_DUST) and the fee estimate carries the
     * token-prefix bytes (min-relay).
     */
    async createVault({ state, commit, dispatch, rootGetters }, { satoshis, tokenCategoryHex } = {}) {
        if (!state.params) {
            await dispatch('init')
        }
        if (!Number.isInteger(satoshis) || satoshis < DUST) {
            const error = new Error(`Vault deposits must be at least ${DUST} satoshis.`)
            dispatch('displayError', error, { root: true })
            throw error
        }
        /* The category parameter is the full 32-byte display-order hex. */
        if (tokenCategoryHex !== undefined && !/^[0-9a-fA-F]{64}$/.test(tokenCategoryHex)) {
            const error = new Error('Token category must be a 32-byte hex string (64 characters).')
            dispatch('displayError', error, { root: true })
            throw error
        }
        if (tokenCategoryHex !== undefined && satoshis < TOKEN_DUST) {
            const error = new Error(`Token-carrying vault deposits must carry at least 1,000 satoshis (a token output's carrier minimum).`)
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

            /* Gather the wallet's UTXOs (the sendCrypto loop): one
               include_tokens listunspent per address. Tokenless UTXOs feed the
               sats pool; when a token deposit was requested, the matching
               category's FUNGIBLE UTXOs join the inputs (their sats count
               toward coverage) and NFT-carrying UTXOs are census-counted for
               the refusal. Other categories are NEVER spent (they stay in
               the wallet untouched). */
            const availableInputs = []
            const tokenInputs = []
            let tokenAmountTotal = 0n
            let nftCensus = 0
            for (const account of accounts) {
                const utxos = await cluster.getUtxosWithTokens(account.address)
                for (const utxo of utxos || []) {
                    const path = account.branch === 1
                        ? `${accountBase}/1/${account.index}`
                        : `${derivationPath}/${account.index}`
                    const node = derivePath(hdNode, path)
                    if (!utxo.token_data) {
                        availableInputs.push({
                            txid: utxo.tx_hash,
                            vout: utxo.tx_pos,
                            satoshis: utxo.value,
                            lockingBytecode: addressToLockingBytecode(account.address),
                            privateKey: node.privateKey,
                            publicKey: node.publicKey,
                        })
                        continue
                    }
                    if (tokenCategoryHex === undefined
                        || utxo.token_data.category.toLowerCase() !== tokenCategoryHex.toLowerCase()) {
                        continue
                    }
                    /* The category matches. NFT-carrying UTXOs are counted +
                       refused (a burn guard — never spent, never silently
                       skipped). */
                    if (utxo.token_data.nft) {
                        nftCensus += 1
                        continue
                    }
                    tokenInputs.push({
                        txid: utxo.tx_hash,
                        vout: utxo.tx_pos,
                        satoshis: utxo.value,
                        lockingBytecode: addressToLockingBytecode(account.address),
                        privateKey: node.privateKey,
                        publicKey: node.publicKey,
                        token: tokenFromFulcrum(utxo.token_data),
                    })
                    tokenAmountTotal += BigInt(utxo.token_data.amount ?? 0)
                }
            }
            if (tokenCategoryHex !== undefined) {
                if (nftCensus > 0) {
                    throw new Error(`Vault token deposits take fungible units only — this wallet holds ${nftCensus} NFT-carrying UTXO(s) of that category (spending without re-emitting each NFT would BURN them). Deposit the fungible units first or move the NFTs out of the funding addresses.`)
                }
                if (tokenInputs.length === 0) {
                    throw new Error('This wallet holds no fungible units of that token category.')
                }
            }

            /* Select until the deposit + fee is covered (1 sat/B, assuming
               the change output — the sendCrypto re-validation loop). The
               token inputs ALWAYS ride along (their sats count toward
               coverage) and the token-carrying output adds its prefix bytes
               to the fee estimate (min-relay — the m6 signed-size lesson). */
            const vaultLock = state.params.vaultLock
            let fee = estimateByteCount(1, 2) + (tokenCategoryHex !== undefined ? TOKEN_PREFIX_FEE_BYTES : 0)
            let inputsTotal = tokenInputs.reduce((total, utxo) => total + utxo.satoshis, 0)
            const added = [...tokenInputs]
            for (const input of availableInputs) {
                if (inputsTotal >= satoshis + fee) break
                added.push(input)
                inputsTotal += input.satoshis
                fee = estimateByteCount(added.length, 2)
            }
            if (added.length === 0 || inputsTotal < satoshis + fee) {
                throw new Error('Insufficient balance: your account cannot cover the vault deposit and the network fee.')
            }

            /* The outputs: the vault deposit (v2: carrying the aggregated
               token when a category deposit was requested) + the wallet
               change. */
            const outputs = [{
                satoshis,
                lockingBytecode: vaultLock,
                ...(tokenCategoryHex !== undefined
                    ? { token: tokenFromFulcrum({ category: tokenCategoryHex, amount: tokenAmountTotal.toString() }) }
                    : {}),
            }]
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
    async withdraw({ state, commit, dispatch, rootGetters }, { satoshis, recipientAddress, holdingTxid, holdingVout, reVaultLock } = {}) {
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
            if (state.utxos.length === 0 || (holdingTxid !== undefined && state.holdings.length === 0)) {
                await dispatch('scanVaultUtxos')
            }

            /* v2: a HOLDINGS-target withdrawal spends the named token-bearing
               UTXO through the same two-lock spend; the default takes the
               largest TOKENLESS UTXO (one per action — the live shape). */
            let vaultUtxo
            let reVaultToken
            if (holdingTxid !== undefined) {
                const holding = state.holdings.find(
                    (h) => h.txid === holdingTxid && h.vout === holdingVout
                )
                if (!holding) {
                    throw new Error('That holding is not in the vault scan (re-scan and pick from the list).')
                }
                vaultUtxo = {
                    txid: holding.txid,
                    vout: holding.vout,
                    satoshis: holding.satoshis,
                    lockingBytecode: state.params.vaultLock,
                    token: holding.token,
                }
                reVaultToken = holding.token
            } else {
                vaultUtxo = [...state.utxos].sort((a, b) => b.satoshis - a.satoshis)[0]
                if (!vaultUtxo) {
                    throw new Error('The Quantum Vault holds no spendable UTXOs.')
                }
                vaultUtxo = { ...vaultUtxo, lockingBytecode: state.params.vaultLock }
            }

            /* The live shape: payout + the re-vaulted remainder — the
               template's fee constant (rev-3.0: live-measured 11,542; v5:
               the byte-oracle 11,380). A holdings target RE-EMITS the full
               token payload on the re-vaulted remainder (never burned; the
               payout stays plain BCH — the token moves WITH the vault, not
               to the recipient). */
            const remainder = vaultUtxo.satoshis - satoshis - (state.template === 'v5' ? QV_V5_WITHDRAW_FEE : QV_WITHDRAW_FEE)
            if (reVaultToken && remainder < TOKEN_DUST) {
                throw new Error(`The re-vaulted remainder would carry the tokens with only ${remainder} sats — a token-carrying output needs at least ${TOKEN_DUST}. Withdraw a smaller amount.`)
            }
            if (!reVaultToken && remainder < DUST) {
                throw new Error(`Withdrawal leaves less than ${DUST} sats in the vault — withdraw a smaller amount (or escape the full balance).`)
            }
            /* reVaultLock (internal — the re-key seam): the re-vault output
               can target the NEXT index's lock instead of this one. */
            const reVaultTarget = reVaultLock ?? state.params.vaultLock
            const outputs = [
                { satoshis, lockingBytecode: recipientLock },
                {
                    satoshis: remainder,
                    lockingBytecode: reVaultTarget,
                    ...(reVaultToken ? { token: reVaultToken } : {}),
                },
            ]

            /* The template dispatch: the v5 wire (9,780-B unlock, the
               router_b/prevout_b shell) or the live rev-3.0 rail. */
            const isV5 = state.template === 'v5'
            const { transaction, sourceOutputs } = isV5
                ? await buildVaultWithdrawTxV5({
                    vaultUtxo: { ...vaultUtxo, lockingBytecode: state.params.vaultLock },
                    routerB: state.params.routerB,
                    prevoutB: state.params.prevoutB,
                    secpPrivateKey: state.keys.secpPrivateKey,
                    secpPublicKey: state.keys.secpPublicKey,
                    slhSecretKey: state.keys.slhSecretKey,
                    slhPublicKey: state.keys.slhPublicKey,
                    escSlhPublicKey: state.keys.escSlhPublicKey,
                    outputs,
                })
                : await buildVaultWithdrawTx({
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
     * Sweeps the vault's largest tokenless UTXO to the recipient (the
     * emergency path — the escape key is revealed when used; repeat per UTXO
     * if several). BCH ONLY — MEASURED: the escape's pinned on-chain 'HYB-MIG'
     * commitment builder (the ESC-BLD function the router defines + invokes to
     * recompute the digest the PQ signature covers) is TOKEN-BLIND — with a
     * token-bearing source the builder aborts and the digest pin fails, so no
     * escape can ever authorize a token spend (an upstream property of the
     * pinned oracle bytes, not a choice). A holdings target is therefore
     * REFUSED with the honest pointer to the hybrid withdrawal — never a
     * silent burn, never a dead end.
     */
    async escape({ state, commit, dispatch, rootGetters }, { recipientAddress, holdingTxid, holdingVout } = {}) {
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
            if (state.utxos.length === 0 || (holdingTxid !== undefined && state.holdings.length === 0)) {
                await dispatch('scanVaultUtxos')
            }

            const isV5 = state.template === 'v5'

            /* The v5 Mode-1 escape is TOKEN-AWARE (the ephemeral-key path —
               the first-ever token-sweeping Q-Day escape): a holdings target
               sweeps satoshis AND payload WHOLE to the recipient. The
               rev-3.0 rail keeps the honest token-blind refusal below. */
            let vaultUtxo
            let payoutToken = null
            if (holdingTxid !== undefined) {
                const holding = state.holdings.find(
                    (h) => h.txid === holdingTxid && h.vout === holdingVout
                )
                if (!holding) {
                    throw new Error('That holding is not in the vault scan (re-scan and pick from the list).')
                }
                if (!isV5) {
                    throw new Error('The Q-Day escape covers plain BCH only — the escape\'s on-chain commitment builder is token-blind (measured: it cannot authorize a token spend). Withdraw token holdings through the hybrid two-lock withdrawal instead (the same vault panel, the Sweep target picker).')
                }
                vaultUtxo = {
                    txid: holding.txid,
                    vout: holding.vout,
                    satoshis: holding.satoshis,
                    lockingBytecode: state.params.vaultLock,
                    token: holding.token,
                }
                payoutToken = holding.token
            } else {
                vaultUtxo = [...state.utxos].sort((a, b) => b.satoshis - a.satoshis)[0]
                if (!vaultUtxo) {
                    throw new Error('The Quantum Vault holds no spendable UTXOs.')
                }
                vaultUtxo = { ...vaultUtxo, lockingBytecode: state.params.vaultLock }
            }

            /* The escape's shape: the full balance minus the template's fee
               constant. A token payout carries its carrier minimum (a
               token-carrying output needs >= 1,000 sats — TOKEN_DUST). */
            const payout = vaultUtxo.satoshis - (isV5 ? QV_V5_ESCAPE_FEE : QV_ESCAPE_FEE)
            if (payout < (payoutToken ? TOKEN_DUST : DUST)) {
                throw new Error('The vault balance cannot cover the escape fee.')
            }
            const outputs = [{
                satoshis: payout,
                lockingBytecode: recipientLock,
                ...(payoutToken ? { token: payoutToken } : {}),
            }]

            const { transaction, sourceOutputs } = isV5
                ? await buildVaultEscapeTxV5({
                    vaultUtxo,
                    routerB: state.params.routerB,
                    prevoutB: state.params.prevoutB,
                    escSlhSecretKey: state.keys.escSlhSecretKey,
                    escSlhPublicKey: state.keys.escSlhPublicKey,
                    secpPublicKey: state.keys.secpPublicKey,
                    slhPublicKey: state.keys.slhPublicKey,
                    outputs,
                })
                : await buildVaultEscapeTx({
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
     * RE-KEY — the post-escape hygiene flow (v2): derive the vault at the
     * NEXT account index (a fresh keyset + lock from the same 24-word seed)
     * and sweep EVERYTHING out of the current vault into the new lock —
     * one two-lock withdrawal per vault UTXO (the BCH legs pay the new lock
     * in full; the token holdings ride with their sats), all VM-gated —
     * then switch this session's vault to the new index.
     *
     * WHY: an escape spend REVEALS the hidden PQ key; a re-key restores the
     * two-lock posture (and rotates any index you no longer trust) without
     * moving funds through a transparent address.
     *
     * TEMPLATE TARGETING (the migration seam): the sweeps spend through the
     * SESSION's template (the lock the funds sit in), but the NEXT index's
     * lock is always derived at QV_TEMPLATE — when the flag flips to v5,
     * an old rev-3.0 vault re-keys INTO a v5 vault (the funds cross the
     * template boundary through the same two-lock rails, never a
     * transparent address).
     *
     * FAILURE = RESUMABLE: a mid-sweep error leaves the already-swept UTXOs
     * at the NEXT index's lock (deterministically derivable — same seed);
     * the panel stays on the old vault, and re-running the re-key sweeps
     * whatever remains. Nothing is ever lost or burned.
     */
    async rekey({ state, commit, dispatch, rootState, rootGetters }) {
        if (!state.keys) {
            await dispatch('init')
        }

        commit('SET_BUSY', true)
        try {
            const cluster = await getCluster(rootGetters['profile/getNetwork'])
            /* The CURRENT vault's full chain state (fresh — never a stale
               scan's list). */
            await dispatch('scanVaultUtxos')
            const bchUtxos = [...state.utxos]
            const holdings = [...state.holdings]
            if (bchUtxos.length === 0 && holdings.length === 0) {
                throw new Error('This vault holds nothing to re-key.')
            }

            /* The NEXT index's vault (the full derivation: 2 SLH keygens).
               The account index is the vault multiplier — same seed, same
               words, a fresh keyset + lock per index (the m/20561' design).
               The new lock is the FLAG template's (the migration seam). */
            const nextIndex = state.accountIndex + 1
            const entropyHex = rootState.profile.ms
            const network = rootGetters['profile/getNetwork'] || 'mainnet'
            const nextKeys = deriveQuantumVaultKeys({ entropyHex, network, account: nextIndex })
            const newLock = paramsForTemplate(nextKeys, QV_TEMPLATE).vaultLock
            const isV5 = state.template === 'v5'
            const sweepFee = isV5 ? QV_V5_WITHDRAW_FEE : QV_WITHDRAW_FEE
            const sweptTxids = []

            /* The BCH legs: one withdrawal per UTXO — the FULL balance minus
               the live fee, paid to the new lock (no re-vault output). */
            for (const utxo of bchUtxos.sort((a, b) => b.satoshis - a.satoshis)) {
                const payout = utxo.satoshis - sweepFee
                if (payout < DUST) {
                    continue /* a dust UTXO cannot cover its own sweep — it stays (the honest skip, counted below). */
                }
                const { transaction, sourceOutputs } = isV5
                    ? await buildVaultWithdrawTxV5({
                        vaultUtxo: { ...utxo, lockingBytecode: state.params.vaultLock },
                        routerB: state.params.routerB,
                        prevoutB: state.params.prevoutB,
                        secpPrivateKey: state.keys.secpPrivateKey,
                        secpPublicKey: state.keys.secpPublicKey,
                        slhSecretKey: state.keys.slhSecretKey,
                        slhPublicKey: state.keys.slhPublicKey,
                        escSlhPublicKey: state.keys.escSlhPublicKey,
                        outputs: [{ satoshis: payout, lockingBytecode: newLock }],
                    })
                    : await buildVaultWithdrawTx({
                        vaultUtxo: { ...utxo, lockingBytecode: state.params.vaultLock },
                        router: state.params.router,
                        secpPrivateKey: state.keys.secpPrivateKey,
                        secpPublicKey: state.keys.secpPublicKey,
                        slhSecretKey: state.keys.slhSecretKey,
                        slhPublicKey: state.keys.slhPublicKey,
                        outputs: [{ satoshis: payout, lockingBytecode: newLock }],
                    })
                const gate = verifyVaultSpend(transaction, sourceOutputs, 0, true)
                if (gate !== true) {
                    throw new Error(`Quantum Vault: the re-key withdrawal failed the pre-broadcast VM gate: ${gate}`)
                }
                const txid = await cluster.broadcast(encodeTransactionToHex(transaction))
                sweptTxids.push(txid)
            }

            /* The token holdings: one withdrawal per holding — sats AND the
               full payload to the new lock (the token exit path, re-vaulted
               at the NEW lock). */
            for (const holding of holdings) {
                const payout = holding.satoshis - sweepFee
                if (payout < TOKEN_DUST) {
                    continue /* the carrier minimum cannot be met — the holding stays (honest, counted). */
                }
                const { transaction, sourceOutputs } = isV5
                    ? await buildVaultWithdrawTxV5({
                        vaultUtxo: {
                            txid: holding.txid,
                            vout: holding.vout,
                            satoshis: holding.satoshis,
                            lockingBytecode: state.params.vaultLock,
                            token: holding.token,
                        },
                        routerB: state.params.routerB,
                        prevoutB: state.params.prevoutB,
                        secpPrivateKey: state.keys.secpPrivateKey,
                        secpPublicKey: state.keys.secpPublicKey,
                        slhSecretKey: state.keys.slhSecretKey,
                        slhPublicKey: state.keys.slhPublicKey,
                        escSlhPublicKey: state.keys.escSlhPublicKey,
                        outputs: [{ satoshis: payout, lockingBytecode: newLock, token: holding.token }],
                    })
                    : await buildVaultWithdrawTx({
                        vaultUtxo: {
                            txid: holding.txid,
                            vout: holding.vout,
                            satoshis: holding.satoshis,
                            lockingBytecode: state.params.vaultLock,
                            token: holding.token,
                        },
                        router: state.params.router,
                        secpPrivateKey: state.keys.secpPrivateKey,
                        secpPublicKey: state.keys.secpPublicKey,
                        slhSecretKey: state.keys.slhSecretKey,
                        slhPublicKey: state.keys.slhPublicKey,
                        outputs: [{ satoshis: payout, lockingBytecode: newLock, token: holding.token }],
                    })
                const gate = verifyVaultSpend(transaction, sourceOutputs, 0, true)
                if (gate !== true) {
                    throw new Error(`Quantum Vault: the re-key holding sweep failed the pre-broadcast VM gate: ${gate}`)
                }
                const txid = await cluster.broadcast(encodeTransactionToHex(transaction))
                sweptTxids.push(txid)
            }

            /* If NOTHING swept (dust-only vault), the vault is UNCHANGED —
               no switch (switching would strand the dust on the old index
               behind a panel that no longer shows it). */
            if (sweptTxids.length === 0) {
                throw new Error('Nothing could be swept — the vault only holds UTXOs smaller than their own sweep fee. The vault is unchanged.')
            }

            /* Switch the session to the new vault + scan it. */
            await dispatch('init', { accountIndex: nextIndex })
            await dispatch('scanVaultUtxos')

            const skipped = (bchUtxos.length + holdings.length) - sweptTxids.length
            commit('SET_LAST_TXID', sweptTxids[sweptTxids.length - 1] ?? null)
            dispatch('displayNotification',
                `Quantum Vault re-keyed to vault #${nextIndex} — ${sweptTxids.length} sweep${sweptTxids.length === 1 ? '' : 's'} broadcast${skipped > 0 ? ` (${skipped} dust UTXO${skipped === 1 ? '' : 's'} stayed behind)` : ''}.`,
                { root: true })
            return { nextIndex, txids: sweptTxids, skipped }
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
    /* The session's template binding ('rev3' | 'v5') — the flag's default
       or the scan-probed one (the panel's copy flips on it). */
    vaultTemplate: (state) => state.template,
    /* True when the vault is ready to spend (keys + params derived). */
    ready: (state) => !!state.keys && !!state.params,
    /* The RAW holdings list (one entry per token-bearing vault UTXO) —
       the escape picker's source. */
    vaultHoldings: (state) => state.holdings,
    /* The holdings GROUPED by category (the panel's display rows):
       [{ categoryHex, amount (bigint), utxoCount, satoshis }]. */
    vaultHoldingsByCategory: (state) => {
        const groups = {}
        for (const holding of state.holdings) {
            const key = holding.categoryHex
            if (!groups[key]) {
                groups[key] = {
                    categoryHex: key,
                    amount: 0n,
                    utxoCount: 0,
                    satoshis: 0,
                }
            }
            groups[key].amount += holding.amount
            groups[key].utxoCount += 1
            groups[key].satoshis += holding.satoshis
        }
        return Object.values(groups)
    },
}

export default {
    namespaced: true,
    state,
    getters,
    actions,
    mutations,
}
