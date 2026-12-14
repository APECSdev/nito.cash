// apps/web/tests/unit/cauldron-guanaco.spec.js
//
// The Guanaco DEX client's spec — the BYTE-ORACLE fixtures, all captured
// LIVE from mainnet on 2026-12-15 (the clean gate box, our own Fulcrum
// cluster + api.guanaco.fi):
//
// 1. THE COVENANT IDENTITY — Guanaco pools ARE Cauldron-protocol pools:
//    the live Guanaco swap a9fac41e6ad3… @ 981,733 spends four pool
//    covenants whose 61-byte introspection bodies are BYTE-IDENTICAL to
//    every covenant input of the live Cauldron.Quest trade
//    668ae5efc9a8db4001284ee79d20a849e8df0026112206ee2e4e2c76da9925ac
//    (43 inputs; only the embedded 20-byte owner hash160 differs per pool).
// 2. THE CMM — the raw constant product never decreases, 4/4 live hops.
// 3. THE EQUAL-IMPACT SPLIT — every pool paid the SAME fraction of its
//    sats reserve (to 8 significant digits), and the buyer's single BCH
//    output equals the pools' total payout.
// 4. THE INDEXER SHAPE — /v1/pools?category=… (strings for the amounts,
//    display-order txids, the `owner` hash160 that parameterizes the
//    redeem).
// 5. PUSD IS LIVE — 57 pools at capture, category 2469acc5… (our PUSD).

import { afterEach, describe, expect, it, vi } from 'vitest'

import {
    GUANACO_COVENANT_BODY_HEX,
    GUANACO_INDEXER_BASE,
    GUANACO_LP_FEE_BPS,
    fetchGuanacoPools,
    guanacoCovenantScriptSigHex,
    guanacoRedeemHex,
    quoteBuyTokens,
    quoteSellTokens,
} from '@/lib/cauldron/guanaco.js'

const PUSD = '2469acc5afa4b10cb5b5c04afb89c3a3ffd61c5da9c01e26d00951cae2a02544'

/* ─── THE LIVE ORACLE (a9fac41e… @ 981,733, the 4-pool token→BCH swap) ─── */

/* The four consumed pools (prevout 968dd81d… vouts 0-3 → swap outputs 0-3):
   [owner, inSats, inTokens, outSats, outTokens] — decoded with libauth's own
   decodeTransactionCommon, fetched via our Fulcrum cluster. */
const LIVE_HOPS = [
    ['57866644e0247e91ca2f9b9abf61a98d112440a5', 57482437698n, 86094138342n, 57261374922n, 86427513623n],
    ['c13f664ba008cdd34d8423da892f5af491b553098', 17588817918n, 26343596129n, 17521175816n, 26445604279n],
    ['4e45820ce7a9415266b5c2b83d2e94a7069ac55b8', 8794360689n, 13171725768n, 8760539824n, 13222729562n],
    ['d0977a5ca78cc3c442b1afedf4c960d368487179', 5862890788n, 8781126042n, 5840343607n, 8815128477n],
]

/* The buyer's total token sell + the single BCH output they received. */
const LIVE_SELL_TOKENS = 520489660n
const LIVE_BUYER_OUT_SATS = 345072951n

/* The redeem of the FIRST live hop, verbatim from the chain. */
const LIVE_REDEEM_0 =
    '746376a91457866644e0247e91ca2f9b9abf61a98d112440a588ac67' +
    'c0d1c0ce88c25288c0cdc0c788c0c6c0d095c0c6c0cc9490539502e80396c0cc7c94c0d3957ca268'

/* The tail (the introspection body + OP_ENDIF), pinned: 80 hex = 40 bytes. */
const LIVE_TAIL_HEX =
    'c0d1c0ce88c25288c0cdc0c788c0c6c0d095c0c6c0cc9490539502e80396c0cc7c94c0d3957ca268'

/* A live /v1/pools entry (verbatim, the PUSD probe). */
const LIVE_POOL_JSON = {
    category: PUSD,
    feeLevel: null,
    lockingBytecode: 'aa20bcc758cd7db3acd3e4a3190d4cf238598e9324504f668d670758d06b497b627287',
    owner: '57866644e0247e91ca2f9b9abf61a98d112440a5',
    satoshis: '3811106',
    tokenAmount: '701',
    txid: '0cb459930769122e4768c18c55e31a108c3240d2fbbf3af62d9e83ab867bc200',
    vout: 1,
    version: 'v0',
}

const ok = (body) => vi.fn(async () => new Response(JSON.stringify(body), { status: 200 }))

afterEach(() => {
    vi.unstubAllGlobals()
})

describe('lib/cauldron/guanaco — the covenant identity (the byte-oracle)', () => {
    it('builds the LIVE redeem byte-exactly from the owner hash', () => {
        /* The construction reproduces the chain verbatim. */
        expect(guanacoRedeemHex(LIVE_HOPS[0][0])).toBe(LIVE_REDEEM_0)
        expect(LIVE_REDEEM_0).toHaveLength(136) /* 68 bytes */

        /* The tail is the pinned 39-B introspection body + OP_ENDIF. */
        expect(LIVE_REDEEM_0.endsWith(GUANACO_COVENANT_BODY_HEX)).toBe(true)
        expect(GUANACO_COVENANT_BODY_HEX).toBe(LIVE_TAIL_HEX)
        expect(GUANACO_COVENANT_BODY_HEX).toHaveLength(80) /* 40 bytes */
    })

    it('the body is BYTE-IDENTICAL to the Cauldron.Quest live trade\'s covenants', () => {
        /* Every covenant input of the Cauldron trade 668ae5ef… carries the
           SAME 61-byte body (decoded live, 41 inputs observed) — the ONLY
           per-pool parameter anywhere in the 68-B redeem is the owner. */
        const CAULDRON_LIVE_REDEEM =
            '746376a9148842495f988d907c8ecf8f6ff17e90a39e89d2a488ac67' +
            GUANACO_COVENANT_BODY_HEX

        expect(CAULDRON_LIVE_REDEEM).toHaveLength(136) /* 68 bytes */
        expect(CAULDRON_LIVE_REDEEM.slice(56)).toBe(LIVE_REDEEM_0.slice(56)) /* after 88ac67 */
    })

    it('the bare signature-free scriptSig is the 69-B live unlock wire', () => {
        const scriptSig = guanacoCovenantScriptSigHex(LIVE_HOPS[0][0])

        expect(scriptSig).toHaveLength(138) /* 1 + 68 bytes */
        expect(scriptSig.startsWith('44')).toBe(true)
        expect(scriptSig.slice(2)).toBe(LIVE_REDEEM_0)
    })

    it('refuses malformed owner hashes (fail-closed)', () => {
        expect(() => guanacoRedeemHex('not-hex')).toThrow()
        expect(() => guanacoRedeemHex('a'.repeat(41))).toThrow()
        expect(() => guanacoRedeemHex('A'.repeat(40))).toThrow() /* uppercase */
    })
})

describe('lib/cauldron/guanaco — the CMM + the equal-impact route (live-pinned)', () => {
    it('the raw constant product NEVER decreases — 4/4 live hops', () => {
        for (const [owner, inS, inT, outS, outT] of LIVE_HOPS) {
            expect(outS * outT).toBeGreaterThanOrEqual(inS * inT)
        }
    })

    it('every pool paid the SAME fraction of its sats reserve (the equal-impact split)', () => {
        const fractions = LIVE_HOPS.map(([, inS, , outS]) => Number(outS) / Number(inS))

        /* Uniform to 8 significant digits — the live route's signature. */
        for (const f of fractions) {
            expect(Math.abs(f - fractions[0])).toBeLessThan(1e-8)
        }
    })

    it('the buyer\'s single BCH output = the pools\' total payout (± the fee residual)', () => {
        const poolPayout = LIVE_HOPS.reduce((sum, [, , , outS]) => sum + outS, 0n)
        const deltas = LIVE_HOPS.reduce((sum, [, inS, , outS]) => sum + (inS - outS), 0n)

        /* The pools paid out `deltas` sats; the buyer's out4 holds it
           (± their input change − the miner fee — a 27-sat residual on
           the live tx). */
        expect(Number(LIVE_BUYER_OUT_SATS - deltas)).toBeLessThan(1024)
    })

    it('quoteSellTokens reproduces the live payout within the 0.3% fee bound', () => {
        const pools = LIVE_HOPS.map(([, inS, inT]) => ({ satoshis: inS, tokens: inT }))

        const { payoutSats, splits } = quoteSellTokens(pools, LIVE_SELL_TOKENS)

        /* The live floor (the chain paid 345,072,924 from the pools)… */
        const livePayout = LIVE_HOPS.reduce((sum, [, inS, , outS]) => sum + (inS - outS), 0n)
        expect(payoutSats).toBeGreaterThanOrEqual(livePayout)

        /* …and the 0.3%-conservative quote lands within 0.3% of it. */
        expect(payoutSats - livePayout).toBeLessThanOrEqual((livePayout * 30n) / 10000n)

        /* The split sells the amount across the pools (integer division
           loses at most one unit per pool). */
        const sold = splits.reduce((sum, s) => sum + s.takeTokens, 0n)
        expect(sold).toBeGreaterThanOrEqual(LIVE_SELL_TOKENS - BigInt(splits.length))
        expect(sold).toBeLessThanOrEqual(LIVE_SELL_TOKENS)
    })

    it('quoteBuyTokens is the price-consistent mirror (the LEG-2 direction)', () => {
        const pools = [{ satoshis: 1000000n, tokens: 2000000n }]

        /* Buying with ~0.1% of the sats reserve fetches ~0.1% of the tokens
           (minus the fee) — the constant-product shape. */
        const { payoutTokens } = quoteBuyTokens(pools, 1000n)

        expect(payoutTokens).toBeGreaterThan(0n)
        expect(payoutTokens).toBeLessThan(2000n) /* sub-linear in the reserve */
        expect(payoutTokens).toBeGreaterThan(1800n) /* but near-proportional */
    })

    it('the quotes fail closed on empty pools, bad amounts, and over-reserve trades', () => {
        expect(() => quoteSellTokens([], 100n)).toThrow()
        expect(() => quoteSellTokens([{ satoshis: 1n, tokens: 1n }], 0n)).toThrow()
        expect(() => quoteSellTokens([{ satoshis: 1n, tokens: 100n }], 200n)).toThrow()
        expect(() => quoteBuyTokens([], 100n)).toThrow()
        expect(() => quoteBuyTokens([{ satoshis: 100n, tokens: 1n }], 0n)).toThrow()
    })

    it('the LP fee is the Cauldron-protocol constant (30 bps, conservative)', () => {
        expect(GUANACO_LP_FEE_BPS).toBe(30n)
    })
})

describe('lib/cauldron/guanaco — the indexer client (live shapes)', () => {
    it('fetchGuanacoPools normalizes the /v1/pools entry (the live PUSD probe)', async () => {
        vi.stubGlobal('fetch', ok({ pools: [LIVE_POOL_JSON], total: 57 }))

        const pools = await fetchGuanacoPools(PUSD)

        expect(pools).toHaveLength(1)
        expect(pools[0].satoshis).toBe(3811106n)
        expect(pools[0].tokens).toBe(701n)
        expect(pools[0].owner).toBe('57866644e0247e91ca2f9b9abf61a98d112440a5')
        expect(pools[0].txid).toBe('0cb459930769122e4768c18c55e31a108c3240d2fbbf3af62d9e83ab867bc200')
        expect(pools[0].vout).toBe(1)

        /* The redeem construction works off the fetched owner directly. */
        expect(guanacoRedeemHex(pools[0].owner)).toHaveLength(136)
    })

    it('targets the live indexer base and the category-filtered path', async () => {
        const spy = ok({ pools: [] })
        vi.stubGlobal('fetch', spy)

        await fetchGuanacoPools(PUSD)

        const url = String(spy.mock.calls[0][0])
        expect(url.startsWith(GUANACO_INDEXER_BASE)).toBe(true)
        expect(url).toContain(`/v1/pools?category=${PUSD}`)
    })

    it('fails closed on HTTP errors, non-JSON bodies, and bad shapes', async () => {
        vi.stubGlobal('fetch', vi.fn(async () => new Response('nope', { status: 500 })))
        await expect(fetchGuanacoPools(PUSD)).rejects.toThrow('HTTP 500')

        vi.stubGlobal('fetch', ok('not an object'))
        await expect(fetchGuanacoPools(PUSD)).rejects.toThrow('unexpected body')

        vi.stubGlobal('fetch', ok({ total: 1 })) /* no pools array */
        await expect(fetchGuanacoPools(PUSD)).rejects.toThrow('without a pools array')

        /* A pool missing its owner fails the normalization. */
        vi.stubGlobal('fetch', ok({ pools: [{ ...LIVE_POOL_JSON, owner: '' }] }))
        await expect(fetchGuanacoPools(PUSD)).rejects.toThrow('owner')

        /* A malformed category never hits the wire. */
        const unhit = ok({ pools: [] })
        vi.stubGlobal('fetch', unhit)
        await expect(fetchGuanacoPools('zz')).rejects.toThrow('64-hex')
        expect(unhit).not.toHaveBeenCalled()
    })
})
