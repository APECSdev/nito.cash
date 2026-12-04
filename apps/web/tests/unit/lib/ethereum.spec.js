// apps/web/tests/unit/lib/ethereum.spec.js
//
// The PURE display/format edge for the MetaMask (EIP-1193) integration:
// hex-wei → ETH string, hex chain id → chain name, address → short form.

import { describe, expect, it } from 'vitest'

import { chainName, formatEth, shortAddress } from '@/lib/ethereum.js'

describe('lib/ethereum formatEth (hex wei → ETH display string)', () => {
    it('formats zero and absent values as "0"', () => {
        expect(formatEth('0x0')).toBe('0')
        expect(formatEth(null)).toBe('0')
        expect(formatEth(undefined)).toBe('0')
        expect(formatEth('')).toBe('0')
    })

    it('formats whole ETH amounts with locale grouping', () => {
        expect(formatEth('0xde0b6b3a7640000')).toBe('1')                       // 1 ETH
        expect(formatEth('0x56bc75e2d63100000')).toBe('100')                 // 100 ETH
        expect(formatEth('0x2c68af0bb140000')).toBe('0.2')                     // 0.2 ETH
    })

    it('trims trailing fraction zeros', () => {
        expect(formatEth('0x2386f26fc10000')).toBe('0.01')                      // 0.010000 → 0.01
        expect(formatEth('0x6f05b59d3b20000')).toBe('0.5')                     // 0.500000 → 0.5
    })

    it('keeps up to 6 fraction digits', () => {
        expect(formatEth('0x1b69a93f1640000')).toBe('0.123456')               // 0.123456 ETH
        expect(formatEth('0xe8d4a51000')).toBe('0.000001')                      // 1e12 wei
    })

    it('uses exact BigInt math where Number() would lose precision', () => {
        /* 123,456,789.000001 ETH — the wei value (~1.23e23) is far beyond
           double precision (Number is exact only to 2^53 ≈ 9e15), so a
           Number()-based conversion corrupts the .000001 tail; the BigInt
           path keeps it intact at 6 digits. */
        const wei = 123456789000001n * (10n ** 12n)
        expect(formatEth(`0x${wei.toString(16)}`)).toBe('123,456,789.000001')
    })

    it('groups the integer part with commas', () => {
        const wei = 1234567n * (10n ** 18n)
        expect(formatEth(`0x${wei.toString(16)}`)).toBe('1,234,567')
    })
})

describe('lib/ethereum chainName (hex chain id → chain name)', () => {
    it('maps the major EVM chains', () => {
        expect(chainName('0x1')).toBe('Ethereum Mainnet')
        expect(chainName('0x89')).toBe('Polygon Mainnet')
        expect(chainName('0x38')).toBe('BNB Smart Chain')
        expect(chainName('0xa')).toBe('Optimism')
        expect(chainName('0xa4b1')).toBe('Arbitrum One')
        expect(chainName('0x2105')).toBe('Base')
        expect(chainName('0xaa36a7')).toBe('Sepolia Testnet')
    })

    it('is case-insensitive and falls back for unknown chains', () => {
        expect(chainName('0X1')).toBe('Ethereum Mainnet')
        expect(chainName('0x999')).toBe('Unknown chain (0x999)')
    })

    it('returns null for an absent chain id', () => {
        expect(chainName(null)).toBeNull()
        expect(chainName(undefined)).toBeNull()
    })
})

describe('lib/ethereum shortAddress', () => {
    it('shortens an EIP-55 address to head…tail', () => {
        expect(shortAddress('0xAb5801a7D398351b12bE3991C4d66Acc028f1bA2'))
            .toBe('0xAb58…1bA2')
    })

    it('returns null for an absent address', () => {
        expect(shortAddress(null)).toBeNull()
        expect(shortAddress('')).toBeNull()
    })
})
