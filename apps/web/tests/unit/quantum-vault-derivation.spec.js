// apps/web/tests/unit/quantum-vault-derivation.spec.js
//
// The Quantum Vault HD derivation pins — the hardened-only m/20561' scheme-100'
// chain: the path construction, the hardened assertion, the 48-B PQ leaf seed
// (privateKey ‖ chainCode[0..16]), the network/leg isolation, the BIP-32
// cross-check (scure HDKey vs libauth — two independent implementations of
// the same standard must agree byte-for-byte), the full keyset wiring (key
// lengths + deriveVaultParams), and THE ESCAPE-PRIVACY INVARIANT (the hidden
// escape public key NEVER enters the router — only its HASH256 does).

import { describe, expect, it } from 'vitest'
import { deriveHdPath, deriveHdPrivateNodeFromSeed, hash256 } from '@bitauth/libauth'
import { mnemonicFromEntropy, seedFromMnemonic } from '@/lib/bch/crypto.js'
import { slhKeygenSeeded } from '@/lib/quantum-vault/slhdsa128s.js'
import {
    assertHardenedOnly,
    deriveQuantumVaultKeys,
    deriveVaultLegNodes,
    pqLeafSeed48,
    QV_COIN_TYPES,
    QV_PURPOSE,
    QV_SCHEME,
    vaultDerivationPath,
} from '@/lib/quantum-vault/derivation.js'

/* A fixed 256-bit test entropy (24-word class) — deterministic keys. */
const ENTROPY_HEX = '11'.repeat(32)

const toHex = (bytes) => Buffer.from(bytes).toString('hex')

describe('quantum vault — the scheme-100\' derivation path', () => {
    it('builds m/20561\'/coin\'/account\'/100\'/change\'/index\' for each network', () => {
        expect(QV_PURPOSE).toBe(20561)
        expect(QV_SCHEME).toBe(100)
        expect(QV_COIN_TYPES).toEqual({ mainnet: 145, chipnet: 1 })

        expect(vaultDerivationPath({ network: 'mainnet' })).toBe("m/20561'/145'/0'/100'/0'/0'")
        expect(vaultDerivationPath({ network: 'chipnet' })).toBe("m/20561'/1'/0'/100'/0'/0'")
        expect(vaultDerivationPath({ network: 'mainnet', account: 3, index: 7 })).toBe("m/20561'/145'/3'/100'/0'/7'")
        /* An unknown network falls back to the mainnet coin type. */
        expect(vaultDerivationPath({ network: 'unknown-net' })).toBe("m/20561'/145'/0'/100'/0'/0'")
    })

    it('asserts hardened-only at every level (the PQ separation guarantee)', () => {
        expect(assertHardenedOnly("m/20561'/145'/0'/100'/0'/0'")).toBe(true)
        expect(() => assertHardenedOnly("m/20561'/145'/0/100'/0'/0'")).toThrow(/hardened-only/)
        expect(() => assertHardenedOnly("20561'/145'/0'/100'/0'/0'")).toThrow(/master/)
    })
})

describe('quantum vault — the BIP-32 leg nodes (the fast path)', () => {
    it('treats the ACCOUNT index as the vault multiplier — each index a distinct vault (v2 re-key)', () => {
        /* Same seed, next account = a FRESH vault: every key + both PQ seeds
           differ, and the derivation stays deterministic per index (the
           re-key rotation derives the same next vault every time). */
        const zero = deriveVaultLegNodes({ entropyHex: ENTROPY_HEX, network: 'mainnet', account: 0 })
        const one = deriveVaultLegNodes({ entropyHex: ENTROPY_HEX, network: 'mainnet', account: 1 })
        const oneAgain = deriveVaultLegNodes({ entropyHex: ENTROPY_HEX, network: 'mainnet', account: 1 })

        expect(zero.path).toBe("m/20561'/145'/0'/100'/0'/0'")
        expect(one.path).toBe("m/20561'/145'/1'/100'/0'/0'")
        expect(one.secp.privateKey).not.toEqual(zero.secp.privateKey)
        expect(one.slhSeed48).not.toEqual(zero.slhSeed48)
        expect(one.escSeed48).not.toEqual(zero.escSeed48)
        /* Deterministic: index 1 twice = the same vault (the rotation is
           resumable — a failed sweep finds the same next lock on re-run). */
        expect(one.secp.privateKey).toEqual(oneAgain.secp.privateKey)
        expect(one.slhSeed48).toEqual(oneAgain.slhSeed48)
        expect(one.escSeed48).toEqual(oneAgain.escSeed48)
    })

    it('is deterministic for the same entropy + network', () => {
        const first = deriveVaultLegNodes({ entropyHex: ENTROPY_HEX, network: 'mainnet' })
        const second = deriveVaultLegNodes({ entropyHex: ENTROPY_HEX, network: 'mainnet' })

        expect(toHex(first.secp.privateKey)).toBe(toHex(second.secp.privateKey))
        expect(toHex(first.slhSeed48)).toBe(toHex(second.slhSeed48))
        expect(toHex(first.escSeed48)).toBe(toHex(second.escSeed48))
        expect(first.path).toBe("m/20561'/145'/0'/100'/0'/0'")
    })

    it('isolates networks and legs (mainnet vs chipnet; secp vs the two PQ legs)', () => {
        const mainnet = deriveVaultLegNodes({ entropyHex: ENTROPY_HEX, network: 'mainnet' })
        const chipnet = deriveVaultLegNodes({ entropyHex: ENTROPY_HEX, network: 'chipnet' })

        /* Network isolation: different coin types -> different keys everywhere. */
        expect(toHex(mainnet.secp.privateKey)).not.toBe(toHex(chipnet.secp.privateKey))
        expect(toHex(mainnet.slhSeed48)).not.toBe(toHex(chipnet.slhSeed48))

        /* Leg isolation: the three legs of the SAME vault are disjoint. */
        expect(mainnet.secp.privateKey.length).toBe(32)
        expect(mainnet.secp.publicKey.length).toBe(33)
        expect(toHex(mainnet.slhSeed48)).not.toBe(toHex(mainnet.escSeed48))
        /* The secp private key is NOT part of the PQ seeds (32-B prefix differs). */
        expect(toHex(mainnet.slhSeed48)).not.toBe(toHex(mainnet.secp.privateKey) + toHex(mainnet.secp.privateKey).slice(0, 32))
    })

    it('constructs seed48 = privateKey(32) ‖ chainCode[0..16] (never zero-padded)', () => {
        const legs = deriveVaultLegNodes({ entropyHex: ENTROPY_HEX, network: 'mainnet' })

        expect(pqLeafSeed48({ privateKey: legs.secp.privateKey, chainCode: new Uint8Array(32).fill(0xab) }))
            .toEqual(Uint8Array.from([...legs.secp.privateKey, ...new Uint8Array(16).fill(0xab)]))
        expect(() => pqLeafSeed48({ privateKey: new Uint8Array(31), chainCode: new Uint8Array(32) })).toThrow(/32-B/)
        expect(() => pqLeafSeed48({ privateKey: new Uint8Array(32), chainCode: new Uint8Array(31) })).toThrow(/32-B/)
    })

    it('agrees byte-for-byte with libauth\'s independent BIP-32 implementation', () => {
        /* The same BIP-39 seed through libauth's deriveHdPrivateNodeFromSeed +
           deriveHdPath must produce the SAME leg private key as scure's HDKey. */
        const seed = seedFromMnemonic(mnemonicFromEntropy(ENTROPY_HEX))
        const node = deriveHdPrivateNodeFromSeed(seed)
        if (typeof node === 'string') throw new Error(node)

        const legPath = "m/20561'/145'/0'/100'/0'/0'/1'"
        const libauthLeg = deriveHdPath(node, legPath)
        if (typeof libauthLeg === 'string') throw new Error(libauthLeg)

        const scureLeg = deriveVaultLegNodes({ entropyHex: ENTROPY_HEX, network: 'mainnet' })
        expect(toHex(libauthLeg.privateKey)).toBe(toHex(scureLeg.slhSeed48.slice(0, 32)))
    })

    it('requires the wallet master entropy', () => {
        expect(() => deriveVaultLegNodes({ entropyHex: null, network: 'mainnet' })).toThrow(/master entropy/)
    })
})

describe('quantum vault — the full keyset (the one heavy derivation)', () => {
    it(
        'derives the secp + both SLH legs + the script params, and hides the escape key',
        () => {
            const keys = deriveQuantumVaultKeys({ entropyHex: ENTROPY_HEX, network: 'mainnet' })

            /* The key shapes. */
            expect(keys.secpPrivateKey.length).toBe(32)
            expect(keys.secpPublicKey.length).toBe(33)
            expect(keys.slhSecretKey.length).toBe(64)
            expect(keys.slhPublicKey.length).toBe(32)
            expect(keys.escSlhSecretKey.length).toBe(64)
            expect(keys.escSlhPublicKey.length).toBe(32)

            /* The SLH public keys are the keygen of the BIP-32 leaf seeds. */
            const legs = deriveVaultLegNodes({ entropyHex: ENTROPY_HEX, network: 'mainnet' })
            expect(toHex(keys.slhPublicKey)).toBe(toHex(slhKeygenSeeded(legs.slhSeed48).publicKey))
            expect(toHex(keys.escSlhPublicKey)).toBe(toHex(slhKeygenSeeded(legs.escSeed48).publicKey))

            /* The script params: the P2SH20 product default. */
            expect(keys.lockingType).toBe('p2sh20')
            expect(keys.router.length).toBe(317)
            expect(keys.vaultLock.length).toBe(23)
            expect(keys.compoundPk.length).toBe(66)
            /* The compound pk binds secp33 ‖ tag ‖ slh32. */
            expect(toHex(keys.compoundPk.slice(0, 33))).toBe(toHex(keys.secpPublicKey))
            expect(keys.compoundPk[33]).toBe(0x08)
            expect(toHex(keys.compoundPk.slice(34))).toBe(toHex(keys.slhPublicKey))

            /* THE ESCAPE-PRIVACY INVARIANT: the escape public key NEVER enters
               the router bytes — only its HASH256 commitment does. */
            const routerHex = toHex(keys.router)
            expect(routerHex).not.toContain(toHex(keys.escSlhPublicKey))
            expect(routerHex).toContain(toHex(hash256(keys.escSlhPublicKey)))

            /* The v5 (rev-5.0) template params ride the SAME keyset —
               only the script parameters differ (the shared-keyset
               property: no second SLH keygen pass at scan/spend time). */
            expect(keys.v5.template).toBe('v5')
            expect(keys.v5.routerB.length).toBe(69)
            expect(keys.v5.prevoutB.length).toBe(62)
            expect(keys.v5.vaultLock.length).toBe(23)
            expect(keys.v5.vaultLock).not.toEqual(keys.vaultLock)
            expect(toHex(keys.v5.compoundPk)).toBe(toHex(keys.compoundPk))
            /* The escape-privacy invariant holds on the v5 shell too (only
               the branch-hash commitment enters router_b). */
            const routerBHex = toHex(keys.v5.routerB)
            expect(routerBHex).not.toContain(toHex(keys.escSlhPublicKey))
        },
        120000
    )
})
