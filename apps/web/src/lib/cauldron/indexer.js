// apps/web/src/lib/cauldron/indexer.js
//
// The Cauldron indexer REST client — the read-only display surface for the
// Cauldron DEX (docs.riftenlabs.com/cauldron/API/): active pools, token
// metadata (BCMR + USD prices) and current prices.
//
// VERIFIED LIVE 2026-12-12 (host curl, IPv4):
// - base  https://indexer.cauldron.quest  (no auth, JSON, GET-only).
// - /cauldron/pool/active?token=<64-hex>  -> {"active":[{sats,token_id,tokens,tx_pos,txid,owner_pkh,…}]}
//   (the live PUSD probe returned 53 pools / ~476.5 BCH TVL).
// - /cauldron/tokens/list_cached_by_ids?ids=<csv> -> [{token_id,display_symbol,bcmr{token{category,decimals,symbol}},price_now_usd,…}]
// - /cauldron/price/<token>/current -> {"price":<sats per base unit>}  (PUSD 5396 ≈ $1.00 at peg).
//
// ⚠️ LANDMINE (measured live 2026-12-12): the indexer's `txid` fields MIX
// byte-order conventions PER ENDPOINT — pool/active returns DISPLAY order
// (668ae5ef… verified against blockchair), while tx/latest returns the
// INTERNAL (hash256-as-is) form (its trade #2 "txid" b52f792b… is the
// internal form of display txid 5a8f91d9…). NEVER join indexer txids
// against explorer/fulcrum txids without normalizing (hash256 of the raw
// tx, reversed = display). Anything txid-critical goes through the Router
// (source_outputs are index-aligned) or our own Fulcrum cluster instead.
//
// Everything here fails CLOSED: any HTTP error, non-JSON body or unexpected
// shape throws — the callers surface, never guess.

/* The live indexer base (verified 2026-12-12). */
export const CAULDRON_INDEXER_BASE = 'https://indexer.cauldron.quest'

/* Fetch injection seam (the specs stub it; the app uses the global). */
const _fetch = (...args) => fetch(...args)

/**
 * GET a JSON endpoint, fail-closed on any transport/shape error.
 * @returns {Promise<any>} the parsed JSON body.
 */
async function getJson(path) {
    const response = await _fetch(`${CAULDRON_INDEXER_BASE}${path}`)
    if (!response.ok) {
        throw new Error(`cauldron indexer: HTTP ${response.status} for ${path}`)
    }
    let body
    try {
        body = await response.json()
    } catch (error) {
        throw new Error(`cauldron indexer: non-JSON body for ${path}`)
    }
    if (body === null || typeof body !== 'object') {
        throw new Error(`cauldron indexer: unexpected body for ${path}`)
    }
    return body
}

/**
 * The active Cauldron pools (UTXOs) for a token category.
 * @param {string} tokenHex - the 64-hex CashToken category, DISPLAY order.
 * @returns {Promise<Array<{sats:number,token_id:string,tokens:number,tx_pos:number,txid:string,owner_pkh:string,owner_p2pkh_addr:string}>>}
 *          the pool list, newest state per pool (may be empty).
 */
export async function fetchActivePools(tokenHex) {
    if (!/^[0-9a-f]{64}$/.test(tokenHex)) {
        throw new Error('cauldron indexer: token must be 64-char hex')
    }
    const body = await getJson(`/cauldron/pool/active?token=${tokenHex}`)
    if (!Array.isArray(body.active)) {
        throw new Error('cauldron indexer: pool/active shape error (no .active array)')
    }
    return body.active
}

/**
 * The cached token metadata (BCMR + USD prices) for category ids.
 * @param {string[]} ids - 64-hex categories (DISPLAY order).
 * @returns {Promise<Array>} the raw metadata entries (display_symbol, bcmr.token.{category,decimals,symbol}, price_now_usd, tvl_sats, …).
 */
export async function fetchTokenMetadata(ids) {
    const joined = ids.join(',')
    if (!ids.every((id) => /^[0-9a-f]{64}$/.test(id)) || !joined) {
        throw new Error('cauldron indexer: ids must be 64-char hex categories')
    }
    const body = await getJson(`/cauldron/tokens/list_cached_by_ids?ids=${joined}`)
    if (!Array.isArray(body)) {
        throw new Error('cauldron indexer: tokens/list_cached_by_ids shape error (not an array)')
    }
    return body
}

/**
 * The current price of a token in SATS PER BASE UNIT (the live PUSD probe
 * read 5396 sats ≈ $1.00 at 2 decimals; cross-checked against the token
 * metadata's price_now_usd × the implied BCH rate).
 * @param {string} tokenHex - the 64-hex category, DISPLAY order.
 * @returns {Promise<number>} the sats-per-base-unit price.
 */
export async function fetchPriceCurrent(tokenHex) {
    if (!/^[0-9a-f]{64}$/.test(tokenHex)) {
        throw new Error('cauldron indexer: token must be 64-char hex')
    }
    const body = await getJson(`/cauldron/price/${tokenHex}/current`)
    if (typeof body.price !== 'number' || !Number.isFinite(body.price) || body.price <= 0) {
        throw new Error('cauldron indexer: price/current shape error (no .price)')
    }
    return body.price
}
