// tests/unit/pool-multi6-envelope.spec.js
//
// THE ENVELOPE (design v2 — the float-scriptSig carrier,
// pusd-shielded-pool MULTI6-ENVELOPE-CARRIER-DESIGN.md §3): the NP02 packet
// (carrier.js — the 168-B seven-field note opening over the NP01 ECDH/
// keystream construction) + the payload layer (multi6-envelope.js — the
// 605-B payload, the 608-B push, the 653-B float unlocking) + the program
// bundle resolver (multi6/programs.js). The wire constants mirror the bench
// (envelope-multi6.mjs — bench-verified 2026-12-14: all classes + the
// envelope accepted on the real bch-2026 VM in both modes, the same
// fixtures/proofs; the shape battery 5-rejected/1-opacity-accepted).

import { readFileSync } from 'node:fs'
import { join } from 'node:path'

import { describe, expect, it } from 'vitest'

import {
    deriveDeliveryPoint, encryptNoteMulti6, decryptPacketMulti6,
    M6_PACKET_SIZE, M6_OPENING_SIZE, M6_OPENING_FIELDS,
} from '@/lib/pool/carrier'
import {
    assembleEnvelopePayload, envelopeFloatUnlocking, parseEnvelopeUnlocking,
    ENVELOPE_MAGIC, ENVELOPE_PACKET_COUNT, ENVELOPE_PAYLOAD_LEN, ENVELOPE_PUSH_LEN,
} from '@/lib/pool/multi6-envelope'
import { PROGRAM_DEPLOYED, programBundleForMulti6 } from '@/lib/pool/multi6/programs'
import { MULTI6_ENV_PROGRAM } from '@/lib/pool/multi6/program-env'
import { getPools } from '@/lib/pool/registry'
import { encodeDataPush } from '@bitauth/libauth'
import { noteCommitmentMulti6 } from '@/lib/pool/notes-multi6'

const fx = JSON.parse(readFileSync(join(process.cwd(), 'tests/fixtures/pool/our-multi6.fixtures.json'), 'utf8'))

/* a deterministic note opening (the generator's scenario shape). */
const PUSD = 0x2469acc5afa4b10cb5b5c04afb89c3a3ffd61c5da9c01e26d00951cae2a02544n
const OPENING = {
    catHi: PUSD >> 128n,
    catLo: PUSD & ((1n << 128n) - 1n),
    value: 600n,
    ownerPub: 1234567890123456789012345678901234567890123456789012345678901234n % 21888242871839275222246405745257275088548364400416034343698204186575808495617n,
    rho: 2001n,
    r: 6001n,
    nk: 222n,
}

/* the h unlocking push (the deployed bundle's H redeem push — the same
   bytes buildMulti6Action places at input 6 today). */
const H_UNLOCKING = Uint8Array.from([...encodeDataPush(Uint8Array.from(Buffer.from(PROGRAM_DEPLOYED.hScriptHex, 'hex')))])

describe('the NP02 packet (carrier.js)', () => {
    it('packs the seven opening fields into the 168-B plaintext layout', () => {
        /* the field table: catHi 16 ‖ catLo 16 ‖ value 8 ‖ ownerPub 32 ‖ rho 32 ‖ r 32 ‖ nk 32 */
        expect(M6_OPENING_FIELDS).toEqual([
            ['catHi', 16], ['catLo', 16], ['value', 8], ['ownerPub', 32],
            ['rho', 32], ['r', 32], ['nk', 32],
        ])
        expect(M6_OPENING_FIELDS.reduce((a, [, n]) => a + n, 0)).toBe(M6_OPENING_SIZE)
        expect(M6_PACKET_SIZE).toBe(200)
    })

    it('round-trips: encrypt to a delivery point, decrypt with the spend key', async () => {
        const sk = 987654321n
        const dp = await deriveDeliveryPoint(sk)

        /* the opening's ownerPub must be the dp's x-coordinate (the sender
           contract — ownerPubFromDeliveryPoint). */
        const packet = await encryptNoteMulti6(OPENING, dp)

        expect(packet.length).toBe(M6_PACKET_SIZE)

        const cm = await noteCommitmentMulti6(OPENING.catHi, OPENING.catLo, OPENING.value, OPENING.ownerPub, OPENING.rho, OPENING.r)
        const opening = await decryptPacketMulti6(packet, sk, [cm])

        expect(opening).not.toBeNull()
        expect(opening.value).toBe(OPENING.value)
        expect(opening.ownerPub).toBe(OPENING.ownerPub)
        expect(opening.rho).toBe(OPENING.rho)
        expect(opening.r).toBe(OPENING.r)
        expect(opening.nk).toBe(OPENING.nk)
        expect(opening.catHi).toBe(OPENING.catHi)
        expect(opening.catLo).toBe(OPENING.catLo)
        expect(opening.cm).toBe(cm)
        expect(opening.leafIndex).toBe(0)
    })

    it('rejects a wrong spend key (the cm matches no leaf)', async () => {
        const dp = await deriveDeliveryPoint(987654321n)
        const packet = await encryptNoteMulti6(OPENING, dp)
        const cm = await noteCommitmentMulti6(OPENING.catHi, OPENING.catLo, OPENING.value, OPENING.ownerPub, OPENING.rho, OPENING.r)

        expect(await decryptPacketMulti6(packet, 111n, [cm])).toBeNull()
    })

    it('rejects a tampered ciphertext byte (the cm recompute — no MAC needed)', async () => {
        const sk = 987654321n
        const dp = await deriveDeliveryPoint(sk)
        const packet = await encryptNoteMulti6(OPENING, dp)
        const cm = await noteCommitmentMulti6(OPENING.catHi, OPENING.catLo, OPENING.value, OPENING.ownerPub, OPENING.rho, OPENING.r)

        const tampered = Uint8Array.from(packet)
        tampered[40] ^= 0xff

        expect(await decryptPacketMulti6(tampered, sk, [cm])).toBeNull()
    })

    it('rejects an opening whose cm is NOT a known pool leaf', async () => {
        const sk = 987654321n
        const dp = await deriveDeliveryPoint(sk)
        const packet = await encryptNoteMulti6(OPENING, dp)

        expect(await decryptPacketMulti6(packet, sk, [12345n])).toBeNull()
        expect(await decryptPacketMulti6(packet, sk, [])).toBeNull()
    })

    it('rejects malformed packets (size / off-curve epk) without throwing', async () => {
        expect(await decryptPacketMulti6(null, 1n, [])).toBeNull()
        expect(await decryptPacketMulti6(new Uint8Array(8), 1n, [])).toBeNull()

        /* 32 bytes of garbage where the epk goes — off-curve → null. */
        const bad = new Uint8Array(M6_PACKET_SIZE)
        bad.fill(0xff, 0, 32)

        expect(await decryptPacketMulti6(bad, 1n, [])).toBeNull()
    })

    it('carries the multi6 VK fixtures untouched (the NP02 layer is crypto-only — no fixture dependency)', () => {
        expect(Object.keys(fx)).toEqual(['vk', 'fixtures'])
        expect(Object.keys(fx.fixtures).sort()).toEqual(['committed', 'dense', 'max', 'proof1', 'zero'])
    })
})

describe('the envelope payload layer (multi6-envelope.js)', () => {
    /* deterministic 200-B packets (the bench's dummyPackets pattern). */
    const dummyPackets = (tag) => Array.from({ length: ENVELOPE_PACKET_COUNT }, (_, i) => {
        const p = new Uint8Array(M6_PACKET_SIZE)
        p[0] = tag
        p[1] = i
        p.fill(tag, 32, 64)
        for (let j = 64; j < M6_PACKET_SIZE; j += 1) p[j] = (tag + i + j) & 0xff
        return p
    })

    it('freezes the wire constants (mirror of the bench — the hook pins these)', () => {
        expect(Array.from(ENVELOPE_MAGIC)).toEqual([0x4e, 0x45, 0x30, 0x32])   /* 'NE02' */
        expect(ENVELOPE_PACKET_COUNT).toBe(3)
        expect(ENVELOPE_PAYLOAD_LEN).toBe(605)
        expect(ENVELOPE_PUSH_LEN).toBe(608)
    })

    it('assembles the 605-B payload: magic ‖ ver ‖ the three packets', () => {
        const packets = dummyPackets(0xb0)
        const payload = assembleEnvelopePayload(packets)

        expect(payload.length).toBe(ENVELOPE_PAYLOAD_LEN)
        expect(Array.from(payload.slice(0, 4))).toEqual([0x4e, 0x45, 0x30, 0x32])
        expect(payload[4]).toBe(0x01)
        expect(Array.from(payload.slice(5, 5 + M6_PACKET_SIZE))).toEqual(Array.from(packets[0]))
        expect(Array.from(payload.slice(5 + M6_PACKET_SIZE, 5 + 2 * M6_PACKET_SIZE))).toEqual(Array.from(packets[1]))
        expect(Array.from(payload.slice(5 + 2 * M6_PACKET_SIZE))).toEqual(Array.from(packets[2]))
    })

    it('validates the count + the packet sizes (throws, never silently truncates)', () => {
        expect(() => assembleEnvelopePayload(dummyPackets(1).slice(0, 2))).toThrow(/exactly 3/)
        expect(() => assembleEnvelopePayload([new Uint8Array(8), new Uint8Array(8), new Uint8Array(8)])).toThrow(/200 B/)
    })

    it('builds the 653-B float unlocking: the 608-B pushdata2 ‖ the H redeem push', () => {
        const packets = dummyPackets(0xb1)
        const unlocking = envelopeFloatUnlocking(packets, H_UNLOCKING)

        expect(unlocking.length).toBe(ENVELOPE_PUSH_LEN + H_UNLOCKING.length)
        /* the pushdata2 header: 0x4d ‖ u16LE(605) */
        expect(unlocking[0]).toBe(0x4d)
        expect(unlocking[1]).toBe(605 & 0xff)
        expect(unlocking[2]).toBe(605 >> 8)
        /* the redeem push rides LAST (the convention) */
        expect(Array.from(unlocking.slice(ENVELOPE_PUSH_LEN))).toEqual(Array.from(H_UNLOCKING))
    })

    it('parses its own unlocking round-trip (the scan side)', () => {
        const packets = dummyPackets(0xb2)
        const unlocking = envelopeFloatUnlocking(packets, H_UNLOCKING)
        const parsed = parseEnvelopeUnlocking(unlocking, H_UNLOCKING)

        expect(parsed).not.toBeNull()
        expect(parsed.packets).toHaveLength(3)
        for (let i = 0; i < 3; i += 1) {
            expect(Array.from(parsed.packets[i])).toEqual(Array.from(packets[i]))
        }
    })

    it('rejects every shape break the covenant pins (null, never a throw)', () => {
        const packets = dummyPackets(0xb3)
        const good = envelopeFloatUnlocking(packets, H_UNLOCKING)

        /* size */
        expect(parseEnvelopeUnlocking(good.slice(0, 100), H_UNLOCKING)).toBeNull()
        /* header */
        const badHeader = Uint8Array.from(good)
        badHeader[0] = 0x4c
        expect(parseEnvelopeUnlocking(badHeader, H_UNLOCKING)).toBeNull()
        /* magic */
        const badMagic = Uint8Array.from(good)
        badMagic[3] ^= 1
        expect(parseEnvelopeUnlocking(badMagic, H_UNLOCKING)).toBeNull()
        /* version */
        const badVer = Uint8Array.from(good)
        badVer[7] ^= 1
        expect(parseEnvelopeUnlocking(badVer, H_UNLOCKING)).toBeNull()
        /* the redeem tail (the hook's byte-compare) */
        const badTail = Uint8Array.from(good)
        badTail[badTail.length - 1] ^= 1
        expect(parseEnvelopeUnlocking(badTail, H_UNLOCKING)).toBeNull()
        /* the deployed pool's bare-redeem float (no push) is NOT an envelope */
        expect(parseEnvelopeUnlocking(H_UNLOCKING, H_UNLOCKING)).toBeNull()
    })

    it('content opacity: any bytes in the window parse fine (the covenant never reads them)', () => {
        const packets = dummyPackets(0xb4)
        const unlocking = envelopeFloatUnlocking(packets, H_UNLOCKING)
        const mutated = Uint8Array.from(unlocking)
        mutated[100] ^= 0xff

        const parsed = parseEnvelopeUnlocking(mutated, H_UNLOCKING)

        expect(parsed).not.toBeNull()
        /* unlocking[100] sits inside packet 0 at offset 100 − 8 (the payload header) */
        expect(parsed.packets[0][92]).toBe(mutated[100])
    })
})

describe('the program bundles (multi6/programs.js)', () => {
    it('resolves the deployed default for every non-env pool (the live pool unchanged)', () => {
        expect(programBundleForMulti6(null)).toBe(PROGRAM_DEPLOYED)
        expect(programBundleForMulti6({ id: 'chipnet-multi6' })).toBe(PROGRAM_DEPLOYED)
        expect(PROGRAM_DEPLOYED.envelope).toBe(false)
        expect(PROGRAM_DEPLOYED.categoryDisplay).toBe('7593befdbbd0afa5b8711d4169e1d41a00986ab59ee881d4590a79e56d9c021b')
    })

    it('resolves the GENERATED env bundle for the envelope pool (the deployed chipnet constants, category-pinned)', async () => {
        /* flipped by the 2026-12-15 chipnet deploy: program-env.js is now
           generated (category a7c68a3c…) — the bundle must carry EXACTLY
           the deployed pins (the record + the registry agree). */
        expect(MULTI6_ENV_PROGRAM.ready).toBe(true)
        const bundle = programBundleForMulti6({ program: 'multi6-env' })
        expect(bundle.envelope).toBe(true)
        expect(bundle.categoryDisplay).toBe('a7c68a3ced4e78bb62a847b1a26099e4b596f64f7b25574a8be6338b7c24c26b')
        expect(bundle.categoryOnchain).toBe('6bc2247c8b33e68b4a57257b4ff696b5e49960a2b147a862bb784eed3c8ac6a7')
        /* the generated blob pins the deployed program: 7,671 B + the sha256
           f8601793… cross-pinned against the record + the state file */
        expect(bundle.programBlobHex.length).toBe(15342)
        const { binToHex, hexToBin, instantiateSha256 } = await import('@bitauth/libauth')
        const sha = await instantiateSha256()
        expect(binToHex(sha.hash(hexToBin(bundle.programBlobHex)))).toBe('f8601793e83066b3ad1df938191c2d424dd06b5909592cf77c2fd6bcb7feaed8')
        expect(bundle.programRHex.length).toBe(340)
        /* the env H script is the 44-B self-selector variant (the deployed
           gen's H is 38 B) — the packet push seam */
        expect(bundle.hScriptHex.length).toBe(88)
        expect(bundle.programLockingHex).toBe('aa205cdda864d104d0512d0598aeced1a631be9dbc05e3ec392d05b8c9302e9de89087')
        expect(bundle.hLockingHex).toBe('aa20ef09ddba767ed167e50252c314d4fff046bfb15123336043f84864581126e0a087')
    })

    it('the registry entry + the generated bundle agree (the deployed pool is the envelope pool)', () => {
        const pool = getPools('chipnet').find((p) => p.id === 'chipnet-multi6-env')
        expect(pool.program).toBe('multi6-env')
        expect(pool.envelope).toBe(true)
        expect(pool.assetCategory).toBe(MULTI6_ENV_PROGRAM.categoryDisplay)
        expect(pool.lockingBytecode).toBe(MULTI6_ENV_PROGRAM.programLockingHex)
        expect(pool.categoryOnChain).toBe(MULTI6_ENV_PROGRAM.categoryOnchain)
        /* the registry gate: LIVE since the 2026-12-15 eight-leg acceptance
           (the five-class matrix + breceive + the destructive-restore + bcheck
           all green on chain — blocks 372,651-372,665) */
        expect(pool.walletProverCompatible).toBe(true)
    })


})
