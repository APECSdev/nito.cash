// tests/unit/lib/pool-registry-integrity.spec.js
//
// The registry-integrity gate: every pool's on-chain (little-endian) category
// fields MUST be the exact byte-reverse of their display (natural-order)
// twins. The first mainnet v4h run was built on a HAND-MANGLED categoryOnChain
// — the program embeds the category bytes, so a corrupted LE form produced a
// DIFFERENT program and every program-locked input failed the P2SH32 hash
// check (measured live: in0-in4 FAIL, the H inputs ACCEPT). The
// per-pool reproduction specs derive their own constants and so never read —
// and never validated — the registry's copy. This spec closes that gap.

import { describe, expect, it } from 'vitest'
import { getPools } from '@/lib/pool/registry'

const reverseHex = (hex) => {
    if (typeof hex !== 'string' || !/^[0-9a-fA-F]{64}$/.test(hex)) return null
    return hex.match(/.{2}/g).reverse().join('')
}

describe('lib/pool/registry — the on-chain category integrity gate', () => {
    for (const network of ['mainnet', 'chipnet']) {
        it(`${network}: every categoryOnChain is the byte-reverse of its assetCategory`, () => {
            for (const pool of getPools(network)) {
                if (!pool.assetCategory || !pool.categoryOnChain) continue

                expect(reverseHex(pool.assetCategory)).toBe(pool.categoryOnChain)
            }
        })

        it(`${network}: every assetCategoryOnChain (when present) is the byte-reverse of heldCategory`, () => {
            for (const pool of getPools(network)) {
                if (!pool.heldCategory || !pool.assetCategoryOnChain) continue

                expect(reverseHex(pool.heldCategory)).toBe(pool.assetCategoryOnChain)
            }
        })

        it(`${network}: the v4h pool pins the deployed program record exactly`, () => {
            const v4h = getPools(network).find((p) => p.variant === 'v4h')

            if (!v4h) return

            /* The program record's pins are load-bearing (the store builds
               THE program from these); any drift = the P2SH mismatch class. */
            expect(v4h.program.walkPins).toHaveLength(2)
            expect(v4h.program.progLockingHash).toMatch(/^[0-9a-f]{64}$/)
            expect(v4h.program.hLockingHex).toMatch(/^aa20[0-9a-f]{64}87$/)
            expect(v4h.lockingBytecode).toMatch(/^aa20[0-9a-f]{64}87$/)
        })
    }
})
