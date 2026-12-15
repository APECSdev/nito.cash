// apps/web/src/lib/cauldron/guanaco.js
//
// THE GUANACO DEX CLIENT — the second swap provider (the owner's ruling,
// forum 2796/6 → the SWAP PROVIDER section in Settings, `f.dx`).
//
// GUANACO IS THE CAULDRON PROTOCOL (proven on-chain, 2026-12-15, the
// byte-oracle on the clean gate box):
// - The Guanaco indexer itself labels every pool `"protocol": "cauldron"`.
// - A live Guanaco swap (a9fac41e… @ 981,733, mainnet) spends pool covenants
//   with BARE 69-B redeem pushes (`0x44 ‖ redeem`) — the exact Cauldron
//   signature-free shape.
// - The 68-B redeem = `OP_DEPTH OP_IF OP_DUP OP_HASH160 <owner 20B>
//   OP_EQUALVERIFY OP_CHECKSIG OP_ELSE <introspection body 61B> OP_ENDIF` —
//   the introspection body is BYTE-IDENTICAL to Cauldron.Quest's live trade
//   668ae5ef… (all four Guanaco pool inputs vs Cauldron's 41 covenant
//   inputs): ONLY the embedded 20-byte owner hash differs, per pool.
// - The pool math IS the CMM: the raw constant product NEVER decreases —
//   machine-verified 4/4 on the live Guanaco swap (each hop's
//   outS×outT ≥ inS×inT, with the uniform LP-fee accrual).
// - The live route shape: ONE trade SPLITS across multiple pools at EQUAL
//   price impact (every pool pays the same fraction of its sats reserve —
//   the "optimal pricing" multi-tier routing Guanaco advertises).
//
// VERIFIED LIVE 2026-12-15 (api.guanaco.fi, host curl):
// - base https://api.guanaco.fi  (no auth, JSON, GET-only).
// - /v1/pools?category=<64-hex> -> {pools: [{category, feeLevel, lockingBytecode,
//   owner, satoshis: "…", tokenAmount: "…", txid, vout, version}], total, …}
//   (the live PUSD probe: 57 pools, 484.36 BCH TVL — parity with Cauldron's
//   ~476.5, NOT deeper — biggest pool 271.40 BCH / 4.95M base units = 56% of
//   the TVL; the owner-caught arithmetic correction, 2026-12-15).
// - PUSD IS LISTED (category 2469acc5… = our mainnet PUSD, confirmed via
//   guanaco.fi/api/tokens' BCMR catalog: "ParyonUSD").
// - ℹ️ the electrum caveat: their /v1/pools txid is DISPLAY order (verified
//   against our own Fulcrum fetch of the pool's prevout tx 968dd81d…).
//
// Everything here fails CLOSED: any HTTP error, non-JSON body or unexpected
// shape throws — the callers surface, never guess.

/* The live Guanaco indexer base (verified 2026-12-15). */
export const GUANACO_INDEXER_BASE = 'https://api.guanaco.fi'

/* Fetch injection seam (the specs stub it; the app uses the global). */
const _fetch = (...args) => fetch(...args)

/*
 * THE COVENANT (byte-identical to Cauldron's; owner-parameterized).
 *
 * The introspection tail — the 39-byte covenant body + OP_ENDIF — pinned
 * from the LIVE Guanaco swap a9fac41e… vin[0]'s redeem, and byte-identical
 * to every covenant input of the live Cauldron.Quest trade 668ae5ef…
 * (41 inputs, proven 2026-12-15):
 */
export const GUANACO_COVENANT_BODY_HEX =
    'c0d1c0ce88c25288c0cdc0c788c0c6c0d095c0c6c0cc9490539502e80396c0cc7c94c0d3957ca268'

/**
 * The 68-B redeem for a pool's owner hash (the ONLY per-pool parameter).
 * @param {string} ownerHex - the 40-hex (20-byte) owner hash160, DISPLAY order
 *        (the `owner` field of the /v1/pools entry).
 * @returns {string} the 136-hex (68-B) redeem script.
 */
export function guanacoRedeemHex(ownerHex) {
    if (!/^[0-9a-f]{40}$/.test(ownerHex)) {
        throw new Error('guanaco: owner must be 40-hex (20-byte hash160)')
    }

    /* OP_DEPTH OP_IF OP_DUP OP_HASH160 <owner> OP_EQUALVERIFY OP_CHECKSIG
       OP_ELSE <body> OP_ENDIF — the Cauldron two-branch family. (The tail
       constant carries the body + the trailing OP_ENDIF together.) */
    return `746376a914${ownerHex}88ac67${GUANACO_COVENANT_BODY_HEX}`
}

/**
 * The bare covenant scriptSig (the signature-free spend): one push of the
 * redeem — `0x44 ‖ redeem` (69 B total), the live-observed unlock wire.
 * @param {string} ownerHex - the pool owner hash160 (40-hex).
 * @returns {string} the 138-hex scriptSig.
 */
export function guanacoCovenantScriptSigHex(ownerHex) {
    return `44${guanacoRedeemHex(ownerHex)}`
}

/**
 * GET a JSON endpoint, fail-closed on any transport/shape error.
 * @returns {Promise<any>} the parsed JSON body.
 */
async function getJson(path) {
    const response = await _fetch(`${GUANACO_INDEXER_BASE}${path}`)
    if (!response.ok) {
        throw new Error(`guanaco indexer: HTTP ${response.status} for ${path}`)
    }
    let body
    try {
        body = await response.json()
    } catch (error) {
        throw new Error(`guanaco indexer: non-JSON body for ${path}`)
    }
    if (body === null || typeof body !== 'object') {
        throw new Error(`guanaco indexer: unexpected body for ${path}`)
    }
    return body
}

/**
 * The active Guanaco pools (UTXOs) for a token category.
 * @param {string} categoryHex - the 64-hex CashToken category, DISPLAY order.
 * @returns {Promise<Array<{category:string, feeLevel:(number|null), lockingBytecode:string,
 *            owner:string, satoshis:bigint, tokens:bigint, txid:string, vout:number, version:string}>>}
 *          the live pool UTXOs (may be empty).
 */
export async function fetchGuanacoPools(categoryHex) {
    if (!/^[0-9a-f]{64}$/.test(categoryHex)) {
        throw new Error('guanaco: category must be 64-hex (DISPLAY order)')
    }

    const body = await getJson(`/v1/pools?category=${categoryHex}`)

    if (!Array.isArray(body.pools)) {
        throw new Error('guanaco indexer: /v1/pools without a pools array')
    }

    return body.pools.map((pool) => {
        const satoshis = BigInt(pool.satoshis ?? '')
        const tokens = BigInt(pool.tokenAmount ?? '')

        /* P2SH32 locking = OP_HASH256 ‖ push32 ‖ <32-B hash> ‖ OP_EQUAL
           (aa20…87 — 70 hex chars, the live chain + API shape). */
        if (!/^[0-9a-f]{70}$/.test(pool.lockingBytecode || '')) {
            throw new Error('guanaco indexer: pool without a P2SH32 locking bytecode')
        }
        if (!/^[0-9a-f]{40}$/.test(pool.owner || '')) {
            throw new Error('guanaco indexer: pool without an owner hash160')
        }

        return {
            category: pool.category,
            feeLevel: pool.feeLevel,
            lockingBytecode: pool.lockingBytecode,
            owner: pool.owner,
            satoshis,
            tokens,
            txid: pool.txid,
            vout: pool.vout,
            version: pool.version,
        }
    })
}

/*
 * THE LP FEE — 0.3% on the traded input (the Cauldron-protocol constant;
 * the live Guanaco swap's effective fee measured 0.28–0.32%, consistent
 * with 0.3% after the per-pool split rounding. Guanaco's "custom fee
 * tiers" surface as the pools' `feeLevel` field — the tier table beyond
 * the 0.3% default was the one G2 unknown; THE SHIPPED POLICY (G2,
 * 2026-12-16): routes EXCLUSIVELY through feeLevel-null pools (the live
 * PUSD census: 56 null + ONE tier-1 of 57), fail-closed otherwise, and
 * the verify gate's CMM bound catches any tier drift at spend time. The
 * tier table re-opens when a measured non-null sample exists.)
 */
export const GUANACO_LP_FEE_BPS = 30n

/**
 * Quote a TOKEN→BCH sell across the pools at EQUAL PRICE IMPACT — the
 * live Guanaco route shape (every pool pays the same fraction of its sats
 * reserve; observed exactly on the 4-pool live swap a9fac41e…).
 *
 * The closed form: with total reserves ΣT and a sell of `sellTokens`, the
 * equal-impact fraction q = sellTokens / (ΣT + sellTokens); each pool i
 * receives Δft_i = inT_i × q/(1-q) tokens and pays ΔS_i = inS_i × q sats.
 * The 0.3% LP fee applies to the traded input.
 *
 * @param {Array<{satoshis:bigint, tokens:bigint}>} pools - the live pools.
 * @param {bigint} sellTokens - the fungible amount to sell (raw units).
 * @returns {{q: bigint, payoutSats: bigint, splits: Array<{satoshis:bigint, tokens:bigint, paySats:bigint, takeTokens:bigint}>}}
 */
export function quoteSellTokens(pools, sellTokens) {
    if (!Array.isArray(pools) || pools.length === 0) {
        throw new Error('guanaco: quote needs at least one pool')
    }
    if (sellTokens <= 0n) {
        throw new Error('guanaco: sell amount must be positive')
    }

    const totalTokens = pools.reduce((sum, p) => sum + p.tokens, 0n)
    const totalSats = pools.reduce((sum, p) => sum + p.satoshis, 0n)

    if (totalTokens <= 0n || totalSats <= 0n) {
        throw new Error('guanaco: pools carry no reserves')
    }
    if (sellTokens >= totalTokens) {
        throw new Error('guanaco: sell exceeds the pools\' token reserves')
    }

    /* The fee applies to the traded input (0.3%). */
    const feeFactorNumerator = 10000n - GUANACO_LP_FEE_BPS
    const effectiveSell = sellTokens * feeFactorNumerator / 10000n

    /* The equal-impact fraction (closed form, scaled by 10^18 internally
       for precision — the raw q is a small rational). */
    const SCALE = 10n ** 18n
    const qNum = effectiveSell * SCALE / (totalTokens + effectiveSell)

    /* Per-pool: tokens in, sats out — then the fee haircut on the payout. */
    const splits = pools.map((pool) => {
        /* Δft_i ∝ inT_i (equal impact). */
        const takeTokens = totalTokens === 0n ? 0n : sellTokens * pool.tokens / totalTokens
        /* ΔS_i = inS_i × q (the equal-impact payment). */
        const paySats = pool.satoshis * qNum / SCALE

        return {
            satoshis: pool.satoshis,
            tokens: pool.tokens,
            paySats,
            takeTokens,
        }
    })

    const payoutSats = splits.reduce((sum, s) => sum + s.paySats, 0n)

    return {
        q: qNum,
        payoutSats,
        splits,
    }
}

/**
 * Quote a BCH→TOKEN buy across the pools at equal price impact (the
 * LEG-2 direction: an incoming BCH receipt swaps into the stablecoin).
 *
 * @param {Array<{satoshis:bigint, tokens:bigint}>} pools - the live pools.
 * @param {bigint} buySats - the sats to spend.
 * @returns {{q: bigint, payoutTokens: bigint, splits: Array<{satoshis:bigint, tokens:bigint, paySats:bigint, takeTokens:bigint}>}}
 */
export function quoteBuyTokens(pools, buySats) {
    if (!Array.isArray(pools) || pools.length === 0) {
        throw new Error('guanaco: quote needs at least one pool')
    }
    if (buySats <= 0n) {
        throw new Error('guanaco: buy amount must be positive')
    }

    const totalSats = pools.reduce((sum, p) => sum + p.satoshis, 0n)
    const totalTokens = pools.reduce((sum, p) => sum + p.tokens, 0n)

    if (totalSats <= 0n || totalTokens <= 0n) {
        throw new Error('guanaco: pools carry no reserves')
    }
    if (buySats >= totalSats) {
        throw new Error('guanaco: buy exceeds the pools\' sats reserves')
    }

    /* The equal-impact fraction for a sats-in trade. */
    const SCALE = 10n ** 18n
    const qNum = buySats * SCALE / (totalSats + buySats)

    const feeFactorNumerator = 10000n - GUANACO_LP_FEE_BPS

    const splits = pools.map((pool) => {
        /* ΔS_i ∝ inS_i (equal impact), Δft_i = inT_i × q/(1-q), fee on input. */
        const paySats = buySats * pool.satoshis / totalSats
        /* inT × qNum/(SCALE−qNum) is q/(1-q) scaled; the fee on the input. */
        const takeTokens = pool.tokens * qNum * feeFactorNumerator
            / ((SCALE - qNum) * 10000n)

        return {
            satoshis: pool.satoshis,
            tokens: pool.tokens,
            paySats,
            takeTokens,
        }
    })

    const payoutTokens = splits.reduce((sum, s) => sum + s.takeTokens, 0n)

    return {
        q: qNum,
        payoutTokens,
        splits,
    }
}
