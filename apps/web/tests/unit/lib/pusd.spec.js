/* lib/pusd.spec.js — the PUSD display-units edge (2 decimals).
 *
 * PUSD is a 2-decimal stablecoin: the wallet's pool + token balances are RAW
 * base units (BigInt, 1 PUSD = 100 base) end-to-end; formatPusd/parsePusd are
 * the ONLY conversion at the display/input edge. This spec pins the scale
 * (the old UI rendered raw base units under a "PUSD" label — wrong ×100). */
import { describe, expect, it } from 'vitest'

import { PUSD_DECIMALS, PUSD_BASE, formatPusd, parsePusd } from '@/lib/pusd'

describe('lib/pusd (PUSD display units)', () => {
    it('pins the 2-decimal scale', () => {
        expect(PUSD_DECIMALS).toBe(2)
        expect(PUSD_BASE).toBe(100n)
    })

    describe('formatPusd (raw base units → display)', () => {
        it('scales to exactly 2 decimals', () => {
            expect(formatPusd(0n)).toBe('0.00')
            expect(formatPusd(95n)).toBe('0.95')
            expect(formatPusd(100n)).toBe('1.00')
            expect(formatPusd(40n)).toBe('0.40')
            expect(formatPusd(2n)).toBe('0.02')
        })

        it('accepts the number/string shapes the store carries', () => {
            /* getShieldedBalance is a BigInt; notes carry decimal strings. */
            expect(formatPusd(125n)).toBe('1.25')
            expect(formatPusd('1234')).toBe('12.34')
            expect(formatPusd(5)).toBe('0.05')
        })

        it('groups the whole part with locale separators', () => {
            expect(formatPusd(99999999999n)).toBe('999,999,999.99')
            expect(formatPusd(100000n)).toBe('1,000.00')
        })
    })

    describe('parsePusd (user input → raw base units)', () => {
        it('accepts 0-2 decimal places and whole numbers', () => {
            expect(parsePusd('1')).toBe(100n)
            expect(parsePusd('1.00')).toBe(100n)
            expect(parsePusd('0.95')).toBe(95n)
            expect(parsePusd('1.5')).toBe(150n)
            expect(parsePusd('12.50')).toBe(1250n)
        })

        it('tolerates locale thousands separators and whitespace', () => {
            expect(parsePusd('1,000.00')).toBe(100000n)
            expect(parsePusd(' 0.95 ')).toBe(95n)
        })

        it('rejects >2 decimals, garbage, negatives and zero', () => {
            expect(parsePusd('12.345')).toBeNull()
            expect(parsePusd('abc')).toBeNull()
            expect(parsePusd('1.2.3')).toBeNull()
            expect(parsePusd('-1')).toBeNull()
            expect(parsePusd('0')).toBeNull()
            expect(parsePusd('0.00')).toBeNull()
            expect(parsePusd('')).toBeNull()
            expect(parsePusd(null)).toBeNull()
        })

        it('round-trips with formatPusd', () => {
            for (const base of [2n, 40n, 95n, 1250n, 99999999999n]) {
                expect(parsePusd(formatPusd(base).replace(/,/g, ''))).toBe(base)
            }
        })
    })
})
