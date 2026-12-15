// apps/web/src/store/modules/cauldron.js
//
// THE CAULDRON DEX ENGINE's session store — the three-leg BCH abstraction
// (the owner's 2026-12-12 orders; the full dossier:
// docs/CAULDRON-ENGINE-HANDOFF-2026-12-12.md):
//   LEG 1 (gas):     stable -> BCH whenever the wallet needs fees/fuel.
//   LEG 2 (receipt): ALL non-stablecoin receipts auto-swap into the
//                    stablecoin, DEFAULT ON (the Settings disable is for
//                    advanced users only) — wired into openConn's
//                    blockchain.address.subscribe notification path.
//   LEG 3 (send):    swap stable -> BCH when the user sends BCH they
//                    do not hold.
//
// THE STABLE-TARGET WHITELIST IS PUSD-ONLY (the STORE-layer enforcement —
// the lib is deliberately asset-agnostic): every swap this module builds
// trades against the ONE category constant below (the REAL mainnet
// ParyonUSD — pool/registry.js:115,1153, verified by a live 2026-12-12
// probe: 53 pools / ~476.5 BCH TVL / $0.99944 at peg / BCMR decimals 2). MUSD v0/v1 are FORBIDDEN (v1 was hacked; both runs
// ended per their own on-chain BCMRs) and MUSDv2 is not live — no second
// stablecoin is integrated in v1 (the owner's ruling).
//
// THE MASTER GATE: CAULDRON_ENGINE_ENABLED — flipped TRUE in the release
// commit AFTER the T-D mainnet micro-acceptance PASSED (2026-12-15, all
// four legs + the payout confirmed: LEG 2 a16b0155 @981,738 · LEG 1
// 48a190f3 @981,741 · LEG 3 280f27fb @981,742 · the payout e1da40ba
// @981,742 — the full record in docs/CAULDRON-ENGINE-HANDOFF-2026-12-12.md
// §11). NO production path ever flips it at runtime. state.engineEnabled
// mirrors the constant, and the mutation exists for the enabled-path
// specs (the registry-flag test pattern).
//
// SESSION-ONLY STATE (the metamask/aleo/ledger/quantumvault class): the
// whole `cauldron` key rides the persist.omit list — the swap history is
// display-only and one notification away; nothing here adds information
// across boots.
//
// MAINNET-ONLY in v1: the Cauldron pools + the Router are mainnet
// services (no testnet/chipnet deployment exists — verified across the
// Riften docs + the live indexer 2026-12-12). Every leg gates on the
// active network.
//
// SIGNING (the lib seam, src/lib/cauldron/swap.js): the wallet's funding
// inputs are signed with the account HD key (Schnorr + sighash 0x61
// SIGHASH_UTXOS, the vault-tx pattern); performSwap takes ONE keypair, so
// v1 selects ALL funding from ONE address (the receipt leg's trigger
// address; the send/gas legs' biggest-PUSD address). Multi-address
// multi-key funding is the v2 seam.
//
// THE GAS SEAM FOR OTHER MODULES: `cauldron/ensureGas({ requiredSats })`
// is the public action other workstreams dispatch when they need BCH the
// wallet does not hold (the Quantum Vault's deposit is the first mainnet
// caller; future pool ops once mainnet pool building is live). This module
// does NOT wire those callers — their owners do (never stage another
// team's files).

/* Import libauth (the P2PKH locking-bytecode encoder for the funding wire). */
import { binToHex } from '@bitauth/libauth'

/* Import the Fulcrum provider (UTXO lookups + the broadcast seam). */
import { getCluster } from '@/lib/bch/provider.js'

/* Import local key/address cryptography (HD derivation for the funding key). */
import {
    addressToLockingBytecode,
    derivePath,
    toPrivateKeyBytes,
    toPublicKeyBytes,
} from '@/lib/bch/crypto.js'

/* Import the Cauldron engine lib (quote + the verify-before-sign swap). */
import { performSwap, quoteSwap } from '@/lib/cauldron/swap.js'
import { fetchGuanacoPools } from '@/lib/cauldron/guanaco.js'
import {
    buildGuanacoSwap,
    performGuanacoSwap,
    selectGuanacoRoute,
    solveSellForArrival,
} from '@/lib/cauldron/guanaco-build.js'

/* Import the PUSD display formatter (the 2-decimal stablecoin edge). */
import { formatPusd } from '@/lib/pusd.js'

/* THE MASTER GATE (see the header). */
export const CAULDRON_ENGINE_ENABLED = true

/* THE stablecoin the engine trades (PUSD-only — see the header). */
export const CAULDRON_STABLE_CATEGORY = '2469acc5afa4b10cb5b5c04afb89c3a3ffd61c5da9c01e26d00951cae2a02544'
export const CAULDRON_STABLE_SYMBOL = 'PUSD'

/* THE RECEIPT DUST GUARD (LEG 2): incoming BCH below this stays BCH —
 * a swap fee would eat a dishonest fraction of it. Smaller receipts
 * accumulate and merge into the next trigger above the threshold (the
 * funding selection always gathers ALL plain-BCH coins at the address). */
export const CAULDRON_MIN_AUTO_SWAP_SATS = 10000n

/* THE SLIPPAGE FLOOR (LEG 2): min_output = 97% of the quoted expectation
 * (300 bps — the Router's own max_fee_bps default). */
export const CAULDRON_SLIPPAGE_BPS = 300n

/* The stable→BCH buy pad: the Router NETS the miner fee from the bought
 * BCH when the funding carries no spare BCH (measured live, T-D: the
 * router's own fields declare it — expected_output 10000 / miner_fee_sats
 * 452 / delivered 9548), so a bare shortfall request would arrive
 * miner-fee-short and the send would fail downstream. Pad the request; the
 * surplus returns as change. 1000 covers the measured 452 with margin
 * (the verify gate still pins the actual fee to the reported value + the
 * sat/B ceiling — a fee-inflating skim fails closed there). */
export const CAULDRON_SWAP_FEE_PAD_SATS = 1000n

/* Normalize a Fulcrum (Electrum 1.5, include_tokens) UTXO list into the
 * engine's coin shape. NOTE the recorded landmines: `tx_hash` is DISPLAY
 * order (it feeds libauth outpoints with NO reversal), and `value` is a
 * JS number of satoshis (BigInt-converted here).
 * The token_data shape (the repo's pinned Fulcrum form —
 * src/lib/hardware/types.js:167-169): { category, amount,
 * nft?: { capability, commitment } }. */
const normalizeUtxos = (_rawUtxos) => (_rawUtxos || [])
    .filter((_utxo) => _utxo && _utxo.tx_hash !== undefined && _utxo.tx_pos !== undefined)
    .map((_utxo) => ({
        txid: _utxo.tx_hash,
        vout: _utxo.tx_pos,
        satoshis: BigInt(_utxo.value),
        token: (_utxo.token_data && _utxo.token_data.category)
            ? {
                category: _utxo.token_data.category,
                amount: BigInt(_utxo.token_data.amount || 0),
                nft: _utxo.token_data.nft || null,
            }
            : null,
    }))

/* Plain-BCH (tokenless) coins — LEG 2's funding (the receipt swap sells
 * the BCH that landed, plus any smaller BCH already sitting there). */
const tokenlessCoins = (_coins) => _coins.filter((_coin) => !_coin.token)

/* The sellable stablecoin coins: fungible, non-NFT-carrying UTXOs of the
 * whitelisted category. NFT-carrying outputs are NEVER offered in v1 (a
 * commitment-carrying output must not ride a router re-emission). */
const stableCoins = (_coins) => _coins.filter((_coin) => (
    _coin.token
    && _coin.token.category === CAULDRON_STABLE_CATEGORY
    && _coin.token.amount > 0n
    && !_coin.token.nft
))

/* The lib's funding wire (swap.js performSwap): satoshis BigInt + the raw
 * P2PKH locking bytecode hex of OUR address + the token data for the
 * sold-token coins. */
const toWireFunding = (_coins, _address) => {
    /* Cache the locking bytecode hex (one derivation per call is wasteful
       when every coin sits at the SAME address — the v1 one-key rule). */
    const lockingBytecodeHex = binToHex(addressToLockingBytecode(_address))

    return _coins.map((_coin) => ({
        txid: _coin.txid,
        vout: _coin.vout,
        satoshis: _coin.satoshis,
        lockingBytecodeHex,
        ...(_coin.token ? { token: { category: _coin.token.category, amount: _coin.token.amount } } : {}),
    }))
}

/* Resolve the signing key for ONE of the wallet's OWN addresses (the
 * sendCrypto path convention, mirrored EXACTLY):
 *   branch 0: `${getDerivationPath('BCH')}/${index}`  = m/44'/145'/0'/0/N
 *   branch 1: `${accountBase}/1/${index}`              = m/44'/145'/0'/1/N
 * Returns null for an address that is NOT ours (fail-closed — the caller
 * aborts; a public action must never sign for a foreign address). */
const signingKeysFor = ({ rootGetters, hdNode }, _address) => {
    /* Set (wallet) addresses. */
    const addresses = rootGetters['wallets/getAddresses']('BCH') || []

    /* Find (matching) account entry. */
    const entry = addresses.find((_account) => _account.address === _address)

    /* Validate (matching) entry. */
    if (!entry) {
        return null
    }

    /* Set the branch-0 base path. */
    const baseDerivationPath = rootGetters['wallets/getDerivationPath']('BCH')

    /* Set the account base (m/44'/145'/0' — slice(0, 4), the
       getAddresses/sendCrypto convention). */
    const accountBase = baseDerivationPath.split('/').slice(0, 4).join('/')

    /* Set the (full) derivation path (branch-aware). */
    const path = entry.branch === 1
        ? `${accountBase}/1/${entry.index}`
        : `${baseDerivationPath}/${entry.index}`

    /* Derive the (child) HD node. */
    const childNode = derivePath(hdNode, path)

    /* Return the (signing) keys. */
    return {
        path,
        privateKeyBytes: toPrivateKeyBytes(childNode),
        publicKeyBytes: toPublicKeyBytes(childNode),
    }
}

/* BigInt-coerce a sats-like value (number | bigint | string). */
const toSats = (_value) => {
    if (typeof _value === 'bigint') {
        return _value
    }
    return BigInt(Math.round(Number(_value) || 0))
}

/* Format a sats amount for a notification (BCH, 8 decimals). */
const formatBch = (_sats) => (Number(_sats) / 1e8).toFixed(8)

/* Initialize state (the FUNCTION form — the quantumvault precedent —
   so every store instance gets a FRESH `swaps` array; the object form
   shares nested arrays across instances, the pre-pinia relic).
   NOTE: `swaps` is display-only SESSION history (the whole module is
   in the persist.omit list). */
const state = () => ({
    /* The master gate's live mirror (initialized from the shipped
       constant; re-synced by initCauldron; NEVER written by production
       flows — see the header). */
    engineEnabled: CAULDRON_ENGINE_ENABLED,

    /* Whether initCauldron ran this session. */
    ready: false,

    /* Whether a swap is in flight (the single-flight guard: a second
       trigger while one runs is skipped — the next trigger sweeps the
       remaining coins). */
    busy: false,

    /* The last engine error (display + diagnostics). */
    lastError: null,

    /* This session's engine-performed swap records (LEG 2/3/1 history). */
    swaps: [],
})

/* Getters. */
const getters = {
    /* Whether the engine is enabled (the master gate's live mirror). */
    isEngineEnabled: (_state) => _state.engineEnabled === true,

    /* Whether the module has initialized this session. */
    isCauldronReady: (_state) => _state.ready === true,

    /* Whether a swap is in flight. */
    isCauldronBusy: (_state) => _state.busy === true,

    /* The session swap history (newest last). */
    getCauldronSwaps: (_state) => _state.swaps,

    /* The last engine error. */
    getCauldronLastError: (_state) => _state.lastError,

    /* The engine's stable target (the whitelist — PUSD-only in v1). */
    getStableCategory: () => CAULDRON_STABLE_CATEGORY,

    /* The engine's stable symbol. */
    getStableSymbol: () => CAULDRON_STABLE_SYMBOL,

    /**
     * THE AUTO-SWAP FLAG (LEG 2's user setting — DEFAULT ON; the disable
     * in Settings is for ADVANCED USERS ONLY). The `as` profile flag:
     *   null | undefined | true  -> ENABLED (the default)
     *   false                   -> disabled by the user
     * Read ONLY — the Settings UI (the T-C tranche) writes it.
     */
    canAutoSwap: (_state, _getters, _rootState, rootGetters) => {
        /* Set (profile) flags. */
        const flags = rootGetters['profile/getFlags']

        return _state.engineEnabled === true
            && (!flags || flags.as !== false)
            && _getters.cauldronProviderEnabled
    },

    /**
     * THE PROVIDER TOGGLES (the owner's ruling, 2026-12-15): BOTH DEXs are
     * available by default; the user may switch either one OFF in
     * Settings — the choice is theirs (the per-DEX kill-switches). The
     * profile flag: `f.dxOn = { cauldron: bool, guanaco: bool }` — a
     * missing key means ENABLED; only an explicit `false` disables (the
     * `as` flag's idiom).
     *
     * G2 SHIPPED (2026-12-16): the legs dispatch across the enabled
     * providers by the static preference order (activeDexProvider —
     * Cauldron first, the Guanaco client-side rail when Cauldron is
     * toggled off, both-OFF = provider-disabled). No failover in v1.
     */
    cauldronProviderEnabled: (_state, _getters, _rootState, rootGetters) => {
        const flags = rootGetters['profile/getFlags']

        return !flags || !flags.dxOn || flags.dxOn.cauldron !== false
    },

    /**
     * THE GUANACO TOGGLE — the same idiom (a missing key = ENABLED). The
     * G2 client-side rail: live since the 2026-12-15 acceptance (both
     * directions confirmed — d7253464… + 79f9f513…). No failover in v1:
     * a static preference dispatch, the kill-switches govern.
     */
    guanacoProviderEnabled: (_state, _getters, _rootState, rootGetters) => {
        const flags = rootGetters['profile/getFlags']

        return !flags || !flags.dxOn || flags.dxOn.guanaco !== false
    },

    /** ANY provider enabled (the legs' gate — both OFF = disabled). */
    dexProviderEnabled: (_state, _getters) =>
        _getters.cauldronProviderEnabled || _getters.guanacoProviderEnabled,

    /**
     * THE DISPATCH — the static preference order (no failover in v1, the
     * owner's ruling): Cauldron first (the router rail), Guanaco when
     * Cauldron is toggled off. null = both OFF.
     */
    activeDexProvider: (_state, _getters) => {
        if (_getters.cauldronProviderEnabled) return 'cauldron'
        if (_getters.guanacoProviderEnabled) return 'guanaco'
        return null
    },
}

/* Actions. */
const actions = {
    /**
     * Initialize Cauldron (the session-module init — dispatched at App
     * boot like metamask/ledger). A PURE LOCAL gate sync: no sockets, no
     * network, no keys — the Router connects lazily at the first swap,
     * so a non-Cauldron user downloads NOTHING.
     */
    initCauldron: ({ commit, rootGetters }) => {
        /* Re-sync the gate from the shipped constant (a test-injected
           flip resets on init — the production default is the ONLY
           writer). */
        commit('setEngineEnabled', CAULDRON_ENGINE_ENABLED === true)

        /* Mark (module) ready. */
        commit('setReady', true)

        console.info( // eslint-disable-line no-console
            `Cauldron engine: ${CAULDRON_ENGINE_ENABLED ? 'ENABLED' : 'code-disabled (pre-acceptance)'}`
            + ` on ${rootGetters['profile/getNetwork']}.`
        )

        /* Return (the module's) status. */
        return {
            enabled: CAULDRON_ENGINE_ENABLED === true,
            ready: true,
        }
    },

    /**
     * LEG 2 — THE RECEIPT AUTO-SWAP. Fired by openConn's
     * blockchain.address.subscribe notification path when a payment
     * lands at a watched address; swaps the address's plain-BCH coins
     * into the stablecoin through the verified engine (quote -> 3%
     * slippage floor -> build -> verify-before-sign -> OUR Fulcrum
     * broadcast). Every gate fail-closes with a reason (the action is
     * fire-and-forget at the seam; the result object exists for the
     * specs + diagnostics).
     *
     * @param {object} input
     * @param {string} input.address    - the wallet address that received.
     * @param {number} [input.satoshi] - the summed incoming value (from
     *        openConn) — INFORMATIONAL; the funding decision is
     *        UTXO-based (authoritative).
     */
    maybeSwapReceipt: async ({ state, commit, dispatch, rootGetters }, _input) => {
        /* Set (input) address. */
        const address = _input && _input.address

        /* THE GATES (fail-closed, each with its reason). */
        if (state.engineEnabled !== true) {
            return { performed: false, reason: 'engine-disabled' }
        }
        if (rootGetters['profile/getNetwork'] !== 'mainnet') {
            return { performed: false, reason: 'network' }
        }

        /* THE AUTO-SWAP FLAG — DEFAULT ON: `as === false` is the ONLY
           disabled state (a null flags object means the profile never
           touched Settings — enabled, the owner's default-ON ruling). */
        const flags = rootGetters['profile/getFlags']
        if (flags && flags.as === false) {
            return { performed: false, reason: 'user-disabled' }
        }

        /* THE PROVIDER TOGGLES — at least ONE DEX must be enabled (the
           static preference dispatch picks the rail; both OFF honestly
           no-ops with the named reason). */
        if (!rootGetters['cauldron/dexProviderEnabled']) {
            return { performed: false, reason: 'provider-disabled' }
        }
        if (state.busy) {
            return { performed: false, reason: 'busy' }
        }
        if (!address) {
            return { performed: false, reason: 'no-address' }
        }

        /* Initialize the HD node. */
        const hdNode = rootGetters['wallets/getHDNode']

        /* Validate (seedless) guard. */
        if (!hdNode) {
            return { performed: false, reason: 'no-keys' }
        }

        /* Resolve the (signing) keys — fail-closed for foreign addresses. */
        const keys = signingKeysFor({ rootGetters, hdNode }, address)
        if (!keys) {
            return { performed: false, reason: 'not-our-address' }
        }

        /* Initialize the Fulcrum cluster. */
        const cluster = await getCluster(rootGetters['profile/getNetwork'])

        /* Gather the address's plain-BCH coins (the receipt + any
           smaller BCH accumulated below the threshold on prior
           triggers). */
        const coins = tokenlessCoins(
            normalizeUtxos(await cluster.getUtxosWithTokens(address))
        )

        /* Sum (tokenless) satoshis. */
        const totalSats = coins.reduce(
            (_total, _coin) => _total + _coin.satoshis, 0n
        )

        /* THE DUST GUARD — below the threshold the swap fee eats a
           dishonest fraction; the BCH stays (and merges into the next
           trigger above the threshold). */
        if (totalSats < CAULDRON_MIN_AUTO_SWAP_SATS) {
            return { performed: false, reason: 'dust', totalSats }
        }

        /* Mark (engine) busy — the single-flight guard. */
        commit('setBusy', true)

        try {
            /* THE PROVIDER DISPATCH — the static preference order: the
               Cauldron Router rail, or the Guanaco client-side rail when
               Cauldron is toggled off (no failover in v1 — one rail per
               swap, the kill-switches govern). */
            const provider = rootGetters['cauldron/activeDexProvider']

            let result
            if (provider === 'guanaco') {
                /* The Guanaco rail: the live pools → the feeLevel-null
                   route → the SATS-DRIVEN build (LEG 2's whole-receipt
                   shape). The build doubles as the quote (pure local
                   math — the minOutput floor comes off it, then the
                   perform re-builds + THE GATE + sign + broadcast). */
                const pools = selectGuanacoRoute(
                    await fetchGuanacoPools(CAULDRON_STABLE_CATEGORY),
                    totalSats
                )
                const wire = toWireFunding(coins, address)

                /* The quote (the full local build — payoutTokens). */
                const quoted = buildGuanacoSwap({
                    pools,
                    sell: 'bch',
                    buy: CAULDRON_STABLE_CATEGORY,
                    amount: totalSats,
                    side: 'sell',
                    funding: wire,
                    receiveAddr: address,
                    changeAddr: address,
                })
                const minOutput = quoted.quote.payoutTokens
                    * (10000n - CAULDRON_SLIPPAGE_BPS) / 10000n

                result = await performGuanacoSwap({
                    pools,
                    sell: 'bch',
                    buy: CAULDRON_STABLE_CATEGORY,
                    amount: totalSats,
                    side: 'sell',
                    minOutput,
                    funding: wire,
                    receiveAddr: address,
                    changeAddr: address,
                    privateKeyBytes: keys.privateKeyBytes,
                    publicKeyBytes: keys.publicKeyBytes,
                    broadcast: (_rawTxHex) => cluster.broadcast(_rawTxHex),
                })
            } else {
                /* The Cauldron Router rail (v1's default). */
                /* Quote the receipt swap (sell BCH -> buy the stable). */
                const quote = await quoteSwap({
                    sell: 'bch',
                    buy: CAULDRON_STABLE_CATEGORY,
                    amount: totalSats,
                    side: 'sell',
                })

                /* Set the 3% slippage floor (the quoted expectation). */
                const minOutput = BigInt(quote.output_amount) * (10000n - CAULDRON_SLIPPAGE_BPS) / 10000n

                /* Perform the swap (build -> VERIFY -> sign -> broadcast). */
                result = await performSwap({
                    sell: 'bch',
                    buy: CAULDRON_STABLE_CATEGORY,
                    amount: totalSats,
                    side: 'sell',
                    minOutput,
                    funding: toWireFunding(coins, address),
                    /* The stable + its change BOTH land at the receiving
                       address — the tokens stay at an address the wallet
                       demonstrably watches + displays, and the (fee-sized)
                       BCH change stays below the dust guard (no re-swap
                       loop). */
                    receiveAddr: address,
                    changeAddr: address,
                    privateKeyBytes: keys.privateKeyBytes,
                    publicKeyBytes: keys.publicKeyBytes,
                    broadcast: (_rawTxHex) => cluster.broadcast(_rawTxHex),
                })
            }

            /* Record the swap (session history). */
            commit('addSwap', {
                leg: 'receipt',
                txid: result.txid,
                inSats: totalSats,
                outStableBase: result.ourTokenAmount,
                minerFeeSats: result.minerFeeSats,
                routerFeeSats: result.routerFeeSats,
                timestamp: Date.now(),
            })

            /* Clear (last) error. */
            commit('setLastError', null)

            /* Notify the user (the existing receive-path toast pattern). */
            dispatch(
                'displayNotification',
                `Auto-swapped ${formatBch(totalSats)} BCH -> ${formatPusd(result.ourTokenAmount)} ${CAULDRON_STABLE_SYMBOL} via ${provider === 'guanaco' ? 'Guanaco' : 'Cauldron'}.`,
                { root: true }
            )

            /* Return (swap) result. */
            return { performed: true, ...result }
        } catch (_error) {
            console.error(_error) // eslint-disable-line no-console

            /* Set (last) error. */
            commit('setLastError', String((_error && _error.message) || _error))

            /* Warn the user — HONEST: nothing was broadcast on a failed
               path (verify-before-sign + the broadcast seam), so the BCH
               is unchanged. */
            dispatch(
                'displayError',
                new Error('Cauldron auto-swap failed — your BCH is unchanged.'),
                { root: true }
            )

            /* Return (failure) result. */
            return { performed: false, reason: 'error', error: String((_error && _error.message) || _error) }
        } finally {
            /* Release (engine) busy. */
            commit('setBusy', false)
        }
    },

    /**
     * LEG 3 — THE SEND-SHORTFALL QUOTE (read-only; no funds move). For a
     * send needing `neededSats` with `availableSats` spendable, quotes the
     * stable->BCH top-up that would cover the shortfall (the T-C Send UI
     * renders it behind its own confirm affordance).
     */
    quoteSendAssist: async ({ state, rootGetters }, _input) => {
        /* THE GATES. */
        if (state.engineEnabled !== true) {
            return { shortfallSats: 0n, reason: 'engine-disabled' }
        }
        if (rootGetters['profile/getNetwork'] !== 'mainnet') {
            return { shortfallSats: 0n, reason: 'network' }
        }
        if (!rootGetters['cauldron/dexProviderEnabled']) {
            return { shortfallSats: 0n, reason: 'provider-disabled' }
        }

        /* Set (input) amounts. */
        const neededSats = toSats(_input && _input.neededSats)
        const availableSats = toSats(_input && _input.availableSats)

        /* Compute the shortfall. */
        const shortfallSats = neededSats > availableSats
            ? neededSats - availableSats
            : 0n

        /* Validate (already) covered. */
        if (shortfallSats <= 0n) {
            return { shortfallSats: 0n, reason: 'covered' }
        }

        /* THE PROVIDER DISPATCH — the quote mirrors the perform's rail. */
        const provider = rootGetters['cauldron/activeDexProvider']

        /* Quote the top-up (sell the stable -> buy BCH). The amount carries
           the fee pad — the honest cost of delivering the shortfall. */
        if (provider === 'guanaco') {
            /* The Guanaco rail: the shared arrival solve over the live
               route (the build's own math — the quote + the build are one).
               The buffered target mirrors the build's arrival buffer. */
            const pools = selectGuanacoRoute(
                await fetchGuanacoPools(CAULDRON_STABLE_CATEGORY),
                shortfallSats + CAULDRON_SWAP_FEE_PAD_SATS
            )
            const solved = solveSellForArrival(
                pools,
                shortfallSats + CAULDRON_SWAP_FEE_PAD_SATS + 1600n
            )

            /* Return (the shortfall + what it costs in the stable). */
            return {
                shortfallSats,
                neededStableBase: solved.sellTokens,
                quote: {
                    provider: 'guanaco',
                    input_amount: String(solved.sellTokens),
                    output_amount: String(solved.payoutSats),
                },
            }
        }

        const quote = await quoteSwap({
            sell: CAULDRON_STABLE_CATEGORY,
            buy: 'bch',
            amount: shortfallSats + CAULDRON_SWAP_FEE_PAD_SATS,
            side: 'buy',
        })

        /* Return (the shortfall + what it costs in the stable). */
        return {
            shortfallSats,
            neededStableBase: BigInt(quote.input_amount),
            quote,
        }
    },

    /**
     * LEG 3 — PERFORM THE SEND-SHORTFALL SWAP. Swaps the shortfall in
     * BCH from the wallet's PUSD at the ONE address holding the most
     * (the v1 one-key rule); the bought BCH lands at that same wallet
     * address, where the (existing) send flow finds it.
     */
    performSendAssist: async (_context, _input) => swapStableToBch(_context, {
        neededSats: _input && _input.neededSats,
        availableSats: _input && _input.availableSats,
        leg: 'send',
    }),

    /**
     * LEG 1 — THE GAS GUARD. The public seam other modules dispatch when
     * they need BCH the wallet does not hold (the Quantum Vault's
     * deposit; future pool ops). Identical mechanics to the send assist
     * (they share the core) — recorded under the 'gas' leg.
     */
    ensureGas: async (_context, _input) => swapStableToBch(_context, {
        neededSats: _input && _input.requiredSats,
        availableSats: 0n,
        leg: 'gas',
    }),
}

/* THE SHARED CORE of LEG 1 + LEG 3 (stable -> BCH): select the ONE
 * address holding the most sellable PUSD (the one-key constraint),
 * quote the shortfall, swap, record. */
const swapStableToBch = async ({ state, commit, dispatch, rootGetters }, { neededSats, availableSats = 0n, leg }) => {
    /* THE GATES. */
    if (state.engineEnabled !== true) {
        return { performed: false, reason: 'engine-disabled' }
    }
    if (rootGetters['profile/getNetwork'] !== 'mainnet') {
        return { performed: false, reason: 'network' }
    }

    /* THE PROVIDER TOGGLES — at least ONE DEX enabled (the dispatch in
       the try block picks the rail; both OFF honestly no-ops). */
    if (!rootGetters['cauldron/dexProviderEnabled']) {
        return { performed: false, reason: 'provider-disabled' }
    }
    if (state.busy) {
        return { performed: false, reason: 'busy' }
    }

    /* Compute the shortfall. */
    const shortfallSats = (() => {
        /* Set (needed) sats. */
        const needed = toSats(neededSats)

        /* Set (available) sats. */
        const available = toSats(availableSats)

        /* Return (the) shortfall. */
        return needed > available ? needed - available : 0n
    })()

    /* Validate (already) covered. */
    if (shortfallSats <= 0n) {
        return { performed: false, reason: 'covered' }
    }

    /* Initialize the HD node. */
    const hdNode = rootGetters['wallets/getHDNode']

    /* Validate (seedless) guard. */
    if (!hdNode) {
        return { performed: false, reason: 'no-keys' }
    }

    /* Set (wallet) addresses. */
    const addresses = rootGetters['wallets/getAddresses']('BCH') || []

    /* Validate (wallet) addresses. */
    if (addresses.length === 0) {
        return { performed: false, reason: 'no-addresses' }
    }

    /* Initialize the Fulcrum cluster. */
    const cluster = await getCluster(rootGetters['profile/getNetwork'])

    /* Scan EVERY address (the getTokenBalance pattern: one
       quorum-verified cluster call per address, in parallel). */
    const perAddress = await Promise.all(
        addresses.map(async (_account) => {
            /* Normalize the address's coins. */
            const coins = normalizeUtxos(await cluster.getUtxosWithTokens(_account.address))

            /* Set (the) sellable stable coins (computed once). */
            const stable = stableCoins(coins)

            /* Return (the) per-address scan. */
            return {
                account: _account,
                stable,
                tokenless: tokenlessCoins(coins),
                stableSats: stable.reduce((_total, _coin) => _total + _coin.token.amount, 0n),
            }
        })
    )

    /* Select the address holding the MOST sellable stable (the v1
       one-key rule: performSwap signs with ONE keypair). */
    const best = perAddress.reduce(
        (_best, _entry) => (_entry.stableSats > _best.stableSats ? _entry : _best),
        perAddress[0]
    )

    /* Validate (sellable) holdings. */
    if (!best || best.stableSats === 0n) {
        return { performed: false, reason: 'no-stables' }
    }

    /* Resolve the (signing) keys for the selected address. */
    const keys = signingKeysFor({ rootGetters, hdNode }, best.account.address)
    if (!keys) {
        return { performed: false, reason: 'not-our-address' }
    }

    /* Mark (engine) busy — the single-flight guard. */
    commit('setBusy', true)

    try {
        /* THE PROVIDER DISPATCH — the static preference order (no
           failover in v1). */
        const provider = rootGetters['cauldron/activeDexProvider']

        /* Set (the) stable cost + the swap result, per rail. */
        let neededStableBase
        let result

        if (provider === 'guanaco') {
            /* The Guanaco rail: the live route → THE ARRIVAL SOLVE (the
               builder's own binary search — the quote + the build are one
               math) → performGuanacoSwap (build -> THE GATE -> sign ->
               broadcast). */
            const pools = selectGuanacoRoute(
                await fetchGuanacoPools(CAULDRON_STABLE_CATEGORY),
                shortfallSats + CAULDRON_SWAP_FEE_PAD_SATS
            )

            /* The perform's own solve covers the arrival buffer; the
               holdings check uses the same buffered target. */
            const solved = solveSellForArrival(
                pools,
                shortfallSats + CAULDRON_SWAP_FEE_PAD_SATS + 1600n
            )
            neededStableBase = solved.sellTokens

            /* Validate the single-address holdings cover it (an honest v1
               limitation: the stable must sit at ONE address). */
            if (best.stableSats < neededStableBase) {
                return {
                    performed: false,
                    reason: 'insufficient',
                    neededStableBase,
                    availableStableBase: best.stableSats,
                }
            }

            result = await performGuanacoSwap({
                sell: CAULDRON_STABLE_CATEGORY,
                buy: 'bch',
                amount: shortfallSats + CAULDRON_SWAP_FEE_PAD_SATS,
                side: 'buy',
                funding: toWireFunding([...best.stable, ...best.tokenless], best.account.address),
                /* The bought BCH lands at the wallet's own address — the
                   existing send flow (or the dispatching module's op)
                   finds it there; the stable change returns there. */
                receiveAddr: best.account.address,
                changeAddr: best.account.address,
                privateKeyBytes: keys.privateKeyBytes,
                publicKeyBytes: keys.publicKeyBytes,
                broadcast: (_rawTxHex) => cluster.broadcast(_rawTxHex),
                pools,
            })
        } else {
            /* The Cauldron Router rail (v1's default). Quote the top-up
               (sell the stable -> buy BCH). The amount carries the fee
               pad — the router nets the miner fee from the bought BCH
               (no spare BCH in the funding), so the bare shortfall would
               arrive miner-fee-short. */
            const quote = await quoteSwap({
                sell: CAULDRON_STABLE_CATEGORY,
                buy: 'bch',
                amount: shortfallSats + CAULDRON_SWAP_FEE_PAD_SATS,
                side: 'buy',
            })

            /* Set (the) stable cost. */
            neededStableBase = BigInt(quote.input_amount)

            /* Validate the single-address holdings cover it (an honest v1
               limitation: the stable must sit at ONE address — multi-address
               multi-key funding is the v2 seam). */
            if (best.stableSats < neededStableBase) {
                return {
                    performed: false,
                    reason: 'insufficient',
                    neededStableBase,
                    availableStableBase: best.stableSats,
                }
            }

            /* Perform the swap (build -> VERIFY -> sign -> broadcast). The
               funding offers the stable coins + the address's plain-BCH
               coins (the Router only spends what the route needs; unused
               value returns as change to the same address). */
            result = await performSwap({
                sell: CAULDRON_STABLE_CATEGORY,
                buy: 'bch',
                amount: shortfallSats + CAULDRON_SWAP_FEE_PAD_SATS,
                side: 'buy',
                funding: toWireFunding([...best.stable, ...best.tokenless], best.account.address),
                /* The bought BCH lands at the wallet's own address — the
                   existing send flow (or the dispatching module's op)
                   finds it there; the stable change returns there. */
                receiveAddr: best.account.address,
                changeAddr: best.account.address,
                privateKeyBytes: keys.privateKeyBytes,
                publicKeyBytes: keys.publicKeyBytes,
                broadcast: (_rawTxHex) => cluster.broadcast(_rawTxHex),
            })
        }

        /* Record the swap (session history). */
        commit('addSwap', {
            leg,
            txid: result.txid,
            inStableBase: neededStableBase,
            outSats: result.ourBchSats,
            minerFeeSats: result.minerFeeSats,
            routerFeeSats: result.routerFeeSats,
            timestamp: Date.now(),
        })

        /* Clear (last) error. */
        commit('setLastError', null)

        /* Notify the user (the receive-path toast pattern). */
        dispatch(
            'displayNotification',
            `Swapped ${formatPusd(neededStableBase)} ${CAULDRON_STABLE_SYMBOL} -> ${formatBch(result.ourBchSats)} BCH via ${provider === 'guanaco' ? 'Guanaco' : 'Cauldron'}.`,
            { root: true }
        )

        /* Return (swap) result. */
        return { performed: true, ...result }
    } catch (_error) {
        console.error(_error) // eslint-disable-line no-console

        /* Set (last) error. */
        commit('setLastError', String((_error && _error.message) || _error))

        /* Warn the user — HONEST: nothing was broadcast on a failed
           path (verify-before-sign + the broadcast seam). */
        dispatch(
            'displayError',
            new Error('Cauldron swap failed — your funds are unchanged.'),
            { root: true }
        )

        /* Return (failure) result. */
        return { performed: false, reason: 'error', error: String((_error && _error.message) || _error) }
    } finally {
        /* Release (engine) busy. */
        commit('setBusy', false)
    }
}

/* Mutations. */
const mutations = {
    /**
     * Set (engine) enabled — the master gate's live mirror. Production
     * NEVER writes it (the shipped constant is the only writer, via
     * initCauldron's re-sync); the mutation exists for the
     * enabled-path specs (the registry-flag test pattern).
     */
    setEngineEnabled: (_state, _value) => {
        _state.engineEnabled = _value === true
    },

    /* Set (module) ready. */
    setReady: (_state, _value) => {
        _state.ready = _value === true
    },

    /* Set (engine) busy. */
    setBusy: (_state, _value) => {
        _state.busy = _value === true
    },

    /* Set (last) error. */
    setLastError: (_state, _value) => {
        _state.lastError = _value || null
    },

    /* Add a (session) swap record (display-only history). */
    addSwap: (_state, _record) => {
        _state.swaps.push(_record)
    },
}

/* Export module. */
export default {
    namespaced: true,
    state,
    getters,
    actions,
    mutations,
}
