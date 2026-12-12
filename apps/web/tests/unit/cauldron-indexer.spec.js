// apps/web/tests/unit/cauldron-indexer.spec.js
//
// The indexer REST client's spec — the LIVE response shapes (captured
// 2026-12-12 from indexer.cauldron.quest: the 53-pool PUSD probe, the
// ParyonUSD BCMR metadata, the 5396-sats price) + the fail-closed paths.

import { afterEach, describe, expect, it, vi } from 'vitest'

import { fetchActivePools, fetchPriceCurrent, fetchTokenMetadata } from '@/lib/cauldron/indexer.js'

const PUSD = '2469acc5afa4b10cb5b5c04afb89c3a3ffd61c5da9c01e26d00951cae2a02544'

const ok = (body) => vi.fn(async () => new Response(JSON.stringify(body), { status: 200 }))

afterEach(() => {
    vi.unstubAllGlobals()
})

describe('lib/cauldron/indexer — the live shapes', () => {
    it('fetchActivePools returns the pool list (the 53-pool PUSD probe)', async () => {
        vi.stubGlobal('fetch', ok({
            active: [
                {
                    owner_p2pkh_addr: 'bitcoincash:zq6pplnukpuw4r2kuplzzdcenatnv9yvw5wcxekjvc',
                    owner_pkh: '3410fe7cb078ea8d56e07e2137199f5736148c75',
                    sats: 7394296,
                    token_id: PUSD,
                    tokens: 1371,
                    tx_pos: 11,
                    txid: '39c823b4c8701a7ffd7f81fd8959dd21392b0ad459061a75c39cbf50ddb920bf',
                },
            ],
        }))

        const pools = await fetchActivePools(PUSD)
        expect(pools).toHaveLength(1)
        expect(pools[0].sats).toBe(7394296)
        expect(pools[0].tokens).toBe(1371)
    })

    it('fetchTokenMetadata returns the BCMR + USD price entries (the ParyonUSD probe)', async () => {
        vi.stubGlobal('fetch', ok([
            {
                display_symbol: 'PUSD',
                display_name: 'ParyonUSD',
                price_now_usd: 0.999435873311,
                tvl_sats: 47651916348,
                bcmr: {
                    name: 'ParyonUSD',
                    token: { category: PUSD, decimals: 2, symbol: 'PUSD' },
                    uris: { web: 'https://paryonusd.com' },
                },
            },
        ]))

        const [meta] = await fetchTokenMetadata([PUSD])
        expect(meta.display_symbol).toBe('PUSD')
        expect(meta.bcmr.token.decimals).toBe(2)
        expect(meta.price_now_usd).toBeCloseTo(0.9994, 3)
    })

    it('fetchPriceCurrent returns the sats-per-base-unit price (the 5396 probe)', async () => {
        vi.stubGlobal('fetch', ok({ price: 5396.230620978682 }))
        expect(await fetchPriceCurrent(PUSD)).toBe(5396.230620978682)
    })
})

describe('lib/cauldron/indexer — fail-closed on every malformed path', () => {
    it('throws on HTTP errors', async () => {
        vi.stubGlobal('fetch', vi.fn(async () => new Response('nope', { status: 503 })))
        await expect(fetchActivePools(PUSD)).rejects.toThrow(/HTTP 503/)
    })

    it('throws on non-JSON bodies', async () => {
        vi.stubGlobal('fetch', vi.fn(async () => new Response('<html>no</html>', { status: 200 })))
        await expect(fetchPriceCurrent(PUSD)).rejects.toThrow(/non-JSON/)
    })

    it('throws on unexpected shapes', async () => {
        vi.stubGlobal('fetch', ok({ wrong: true }))
        await expect(fetchActivePools(PUSD)).rejects.toThrow(/shape error/)
        await expect(fetchPriceCurrent(PUSD)).rejects.toThrow(/shape error/)

        vi.stubGlobal('fetch', ok({ wrong: true }))
        await expect(fetchTokenMetadata([PUSD])).rejects.toThrow(/shape error/)
    })

    it('throws on malformed category ids', async () => {
        vi.stubGlobal('fetch', ok({ active: [] }))
        await expect(fetchActivePools('not-hex')).rejects.toThrow(/64-char hex/)
        await expect(fetchTokenMetadata(['zz'])).rejects.toThrow(/64-char hex/)
        await expect(fetchPriceCurrent('24')).rejects.toThrow(/64-char hex/)
    })
})
