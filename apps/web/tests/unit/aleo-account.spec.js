// apps/web/tests/unit/aleo-account.spec.js
//
// The REAL-SDK golden spec for the Aleo account derivation — the only spec
// that loads the official @provablehq SnarkVM wasm (via the package's node
// entry; ~22 MB, ONE load per run — the derivation, formats and
// determinism are format-critical, exactly like the pool's oracle-pinned
// crypto specs).
//
// GOLDEN VECTORS: captured from the LIVE mainnet SDK build 0.13.2 on the
// apecsdev VM (2026-12-11) — entropy 'ab'×32 derives a FIXED account; any
// change in the derivation preimage, the SDK seed constructor or the
// bech32m encoding breaks these strings.

import { describe, expect, it } from 'vitest'

import {
    ALEO_API_URL,
    ALEO_NETWORKS,
    ALEO_PRIORITY_FEE_MICRO,
    ALEO_SCANNER_URL,
    USDCX_DECIMALS,
    USDCX_PROGRAM,
    deriveAleoAccount,
    formatUsdcx,
    getAleoNetwork,
    isAleoAddress,
    parseUsdcx,
} from '@/lib/aleo/account.js'

/* The golden vectors (the live SDK, mainnet build, captured 2026-12-11). */
const GOLDEN_PK = 'APrivateKey1zkp64g9WHCy1SetTVqfCQsRhUh6d2VnAgQA3eNu92NvdZd9'
const GOLDEN_VK = 'AViewKey1gVe8njfGhnqGmEoGvy2JVd8pP6SrnQn4gLeWxLzF4CQB'
const GOLDEN_ADDRESS = 'aleo1ja4vpq9q4wjws3tkwdwxcd0hvudyaake978lr5lg99lfzv3d5g8qwg9e9v'

const ENTROPY_A = 'ab'.repeat(32)
const ENTROPY_B = 'cd'.repeat(32)

describe('lib/aleo/account — derivation (the REAL SnarkVM SDK)', () => {
    it('derives the golden account from the fixed entropy (format oracle)', async () => {
        const account = await deriveAleoAccount(ENTROPY_A)

        expect(account.privateKey).toBe(GOLDEN_PK)
        expect(account.viewKey).toBe(GOLDEN_VK)
        expect(account.address).toBe(GOLDEN_ADDRESS)
    }, 60000)

    it('is deterministic (the same entropy re-derives the same account)', async () => {
        const first = await deriveAleoAccount(ENTROPY_A)
        const second = await deriveAleoAccount(ENTROPY_A)

        expect(second.privateKey).toBe(first.privateKey)
        expect(second.viewKey).toBe(first.viewKey)
        expect(second.address).toBe(first.address)
    }, 60000)

    it('is entropy-unique (a different seed derives a different account)', async () => {
        const a = await deriveAleoAccount(ENTROPY_A)
        const b = await deriveAleoAccount(ENTROPY_B)

        expect(b.privateKey).not.toBe(a.privateKey)
        expect(b.address).not.toBe(a.address)
    }, 60000)

    it('emits the canonical Aleo key/address forms', async () => {
        const account = await deriveAleoAccount(ENTROPY_A)

        expect(account.privateKey.startsWith('APrivateKey1')).toBe(true)
        expect(account.viewKey.startsWith('AViewKey1')).toBe(true)
        expect(isAleoAddress(account.address)).toBe(true)
    }, 60000)

    it('rejects a missing entropy', async () => {
        await expect(deriveAleoAccount('')).rejects.toThrow('entropy is required')
        await expect(deriveAleoAccount(null)).rejects.toThrow('entropy is required')
    })
})

describe('lib/aleo/account — the pure edges + the verified-live constants', () => {
    it('validates the aleo1 address shape (and rejects lookalikes)', () => {
        expect(isAleoAddress(GOLDEN_ADDRESS)).toBe(true)

        /* 63 chars: 'aleo1' + 58 bech32m chars. */
        expect(GOLDEN_ADDRESS.length).toBe(63)

        /* Lookalikes rejected. */
        expect(isAleoAddress('aleo1' + 'a'.repeat(57))).toBe(false)
        expect(isAleoAddress('bitcoincash:qpt2lckk5ck5x7rwcnl6ucj6z0h9njm0pvy5nudg50')).toBe(false)
        expect(isAleoAddress(undefined)).toBe(false)
        expect(isAleoAddress(123)).toBe(false)
    })

    it('formats micro-USDCx as a 2-decimal display string', () => {
        expect(formatUsdcx(0)).toBe('0.00')
        expect(formatUsdcx('2500500')).toBe('2.50') /* 2.5005 USDCx */
        expect(formatUsdcx(123456789)).toBe('123.45') /* floored at cents */
        expect(formatUsdcx('1000000')).toBe('1.00')
        expect(formatUsdcx(null)).toBe('0.00')
    })

    it('parses a USDCx amount input into micro base units (parseUsdcx ↔ formatUsdcx)', () => {
        /* The round-trip edges: 2-decimal inputs scale ×10^6. */
        expect(parseUsdcx('12')).toBe(12_000_000n)
        expect(parseUsdcx('12.5')).toBe(12_500_000n)
        expect(parseUsdcx('12.50')).toBe(12_500_000n)
        expect(parseUsdcx('0.01')).toBe(10_000n) /* one cent */
        expect(parseUsdcx(' 3.25 ')).toBe(3_250_000n) /* trimmed */

        /* The display round-trip: format(parse(x)) preserves the cents. */
        expect(formatUsdcx(parseUsdcx('123.45'))).toBe('123.45')

        /* Rejects: garbage, >2 decimals, zero, negative, non-strings. */
        expect(() => parseUsdcx('12.505')).toThrow('up to 2 decimals')
        expect(() => parseUsdcx('abc')).toThrow('up to 2 decimals')
        expect(() => parseUsdcx('')).toThrow('amount is required')
        expect(() => parseUsdcx(null)).toThrow('amount is required')
        expect(() => parseUsdcx('0')).toThrow('greater than zero')
        expect(() => parseUsdcx('0.00')).toThrow('greater than zero')
        expect(() => parseUsdcx('-1')).toThrow('up to 2 decimals')
    })

    it('carries the per-weight priority-fee default (the §13.17 landmine constant)', () => {
        /* Aleo's priority fee multiplies by the transaction WEIGHT — the
        funded acceptance's broadcast rejection (a naive 50,000 ≈ 9 credits)
        pinned the rule. The default is per-weight-sized: 3,000 micro. */
        expect(ALEO_PRIORITY_FEE_MICRO).toBe('3000')
        expect(Number(ALEO_PRIORITY_FEE_MICRO)).toBeLessThan(5000)
    })

    it('carries the verified-live Aleo/USDCx constants', () => {
        /* All three verified live 2026-12-11 (the explorer answered 200;
           the scanner /pubkey answered 200; the program is deployed with
           token_info.decimals = 6). THE SCANNER URL (audit A7, 2026-12-14):
           the UPSTREAM (edge.provable.com/api/scanner) serves NO
           access-control-allow-origin — measured with the Origin set — so
           every BROWSER call failed (production included); the app now
           points at OUR CORS-open proxy on prover.nito.cash (the Worker's
           /scanner/* route forwards to the upstream byte-for-byte). */
        expect(ALEO_API_URL).toBe('https://api.explorer.provable.com/v1/mainnet')
        expect(ALEO_SCANNER_URL).toBe('https://prover.nito.cash/scanner')
        expect(USDCX_PROGRAM).toBe('usdcx_stablecoin.aleo')
        expect(USDCX_DECIMALS).toBe(6)
    })

    it('carries BOTH verified-live networks (mainnet + testnet — the chipnet pattern)', async () => {
        /* The testnet facts, verified live 2026-12-11: the test program IS
           deployed (test_usdcx_stablecoin.aleo, decimals 6, supply
           ~836K test units), the testnet scanner gateway answered 200, and
           Circle's xReserve lists Aleo Testnet + Ethereum Sepolia as its
           testnet bridge domains. */
        expect(ALEO_NETWORKS.testnet.program).toBe('test_usdcx_stablecoin.aleo')
        expect(ALEO_NETWORKS.testnet.api).toBe('https://api.explorer.provable.com/v1/testnet')
        expect(ALEO_NETWORKS.testnet.sdk).toBe('@provablehq/sdk/testnet.js')

        /* The same seed derives the SAME account through EITHER network's
           SDK build (Aleo keys are network-agnostic — verified live against
           both builds). */
        const viaMainnet = await deriveAleoAccount(ENTROPY_A, 0, 'mainnet')
        const viaTestnet = await deriveAleoAccount(ENTROPY_A, 0, 'testnet')

        expect(viaTestnet.address).toBe(viaMainnet.address)
        expect(viaTestnet.privateKey).toBe(viaMainnet.privateKey)
    }, 60000)

    it('resolves unknown network keys to the value-producing default', () => {
        expect(getAleoNetwork('testnet').key).toBe('testnet')
        expect(getAleoNetwork('nonsense').key).toBe('mainnet')
        expect(getAleoNetwork(undefined).key).toBe('mainnet')
    })
})
