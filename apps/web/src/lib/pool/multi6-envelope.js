// src/lib/pool/multi6-envelope.js
//
// The MULTI-ASSET pool's NOTE ENVELOPE — the client mirror of the bench's
// envelope-multi6.mjs (design v2: the float-scriptSig carrier —
// pusd-shielded-pool MULTI6-ENVELOPE-CARRIER-DESIGN.md §3).
//
// THE PROBLEM THIS SOLVES (the owner's ruling, 2026-12-14 — "the ONLY path
// we will pursue"): the multi6 E-class transfers strand the recipient's note
// openings in the wallet's m6Outbox (an out-of-band store field the recipient
// never receives on their own device), and EVERY note the wallet creates is
// unrecoverable from the seed alone (the note secrets never touch the chain).
// A wallet restore = total note loss.
//
// THE DESIGN: every action's THREE out-note openings ride the action tx's
// BCH-FLOAT input 6 unlocking (present in EVERY class, ~42 B used of the
// 10,000-B cap) as ONE opaque push:
//     float unlocking = pushData(pk) ‖ pushData(H-redeem)   [the redeem LAST]
//     pk   = 0x4d ‖ u16LE(605) ‖ payload                    [608 B pushdata2]
//     payload = ENV_MAGIC(4) ‖ ENV_VER(1) ‖ packets(3 × 200 B)
//     packet  = epk(32) ‖ ct(168)                           [carrier.js NP02 —
//              the ECDH/keystream construction over the 7-field note opening]
// The covenant NEVER hashes the content (bytes [8..608) — the opacity
// window; tampering within it dies at trial-decryption, client-side); the
// hook pins the push header, magic, version, the EXACT total size + the
// redeem tail (pool-hook-multi6-env.mjs M-env — bench-verified 2026-12-14).
//
// DELIVERY IS ATOMIC: the payment confirming IS the delivery — the packets
// are bytes of the payment tx itself, so a seed-only restore re-scans the
// chain, trial-decrypts every packet, and recovers EVERY note meant for the
// wallet (sent AND received) with no second tx, no mailbox, no relay.
//
// The H-redeem (the env variant) gains a 6-byte self-selector so the SAME
// redeem serves the float (input 6 — drops the packet push before its
// checks) and the token holdings (input 7 — unchanged behavior).

import { encodeDataPush } from '@bitauth/libauth'

import { M6_PACKET_SIZE } from './carrier.js'

/* ---- Wire format constants (frozen with the design; mirror of the bench) ---- */

/* Magic header: 'NE02' (Nito Envelope v2 — the multi6 float-scriptSig carrier). */
export const ENVELOPE_MAGIC = Uint8Array.of(0x4e, 0x45, 0x30, 0x32)
export const ENVELOPE_VER = 0x01

/* Every action creates exactly THREE out-notes (cm0, cm1, cm2) — one packet each. */
export const ENVELOPE_PACKET_COUNT = 3
export const ENVELOPE_CONTENT_LEN = M6_PACKET_SIZE * ENVELOPE_PACKET_COUNT             /* 600 */
export const ENVELOPE_PAYLOAD_LEN = ENVELOPE_MAGIC.length + 1 + ENVELOPE_CONTENT_LEN   /* 605 */
export const ENVELOPE_PUSH_LEN = 3 + ENVELOPE_PAYLOAD_LEN                              /* 608: 0x4d ‖ u16LE ‖ payload */

/* The push encoder (libauth's encodeDataPush emits OP_PUSHDATA2 for sizes > 520 —
   exactly the 0x4d ‖ u16LE(605) form the hook pins). */
const push = (b) => encodeDataPush(Uint8Array.from(b))

/**
 * Assemble the envelope payload from exactly three packets.
 *
 * @param {Uint8Array[]} packets — three 200-byte packets (carrier.js
 *   encryptNoteMulti6 — or any content; the covenant never reads it).
 * @returns {Uint8Array} the 605-byte payload (magic ‖ ver ‖ packets).
 * @throws on a wrong count or packet size.
 */
export function assembleEnvelopePayload(packets) {
    if (!Array.isArray(packets) || packets.length !== ENVELOPE_PACKET_COUNT) {
        throw new Error(`multi6-envelope: the envelope carries exactly ${ENVELOPE_PACKET_COUNT} packets`)
    }

    for (const p of packets) {
        if (p.length !== M6_PACKET_SIZE) {
            throw new Error(`multi6-envelope: each packet is ${M6_PACKET_SIZE} B (got ${p.length})`)
        }
    }

    const out = new Uint8Array(ENVELOPE_PAYLOAD_LEN)

    out.set(ENVELOPE_MAGIC, 0)
    out[ENVELOPE_MAGIC.length] = ENVELOPE_VER

    let at = ENVELOPE_MAGIC.length + 1

    for (const p of packets) {
        out.set(p, at)
        at += M6_PACKET_SIZE
    }

    return out
}

/**
 * Build the float input's FULL unlocking bytecode (the builder side).
 *
 * @param {Uint8Array[]} packets — three 200-byte packets.
 * @param {Uint8Array} hUnlocking — the H redeem push (the program bundle's
 *   env H — pushData(H-redeem)); the redeem rides LAST (the convention).
 * @returns {Uint8Array} pushData(payload) ‖ hUnlocking (the exact bytes the
 *   hook's M-env block pins).
 */
export function envelopeFloatUnlocking(packets, hUnlocking) {
    const payload = assembleEnvelopePayload(packets)

    const pkPush = push(payload)

    if (pkPush.length !== ENVELOPE_PUSH_LEN) {
        throw new Error(`multi6-envelope: the pk push encoding changed (${pkPush.length} B — the hook pins ${ENVELOPE_PUSH_LEN})`)
    }

    return Uint8Array.from([...pkPush, ...Uint8Array.from(hUnlocking)])
}

/**
 * Parse the envelope out of a float input's unlocking bytecode (the scan
 * side). Pins the shape the covenant pins: the push header, the magic, the
 * version, the EXACT total size, and (when provided) the redeem-tail bytes.
 *
 * @param {Uint8Array} unlockingBytecode — input 6's unlockingBytecode.
 * @param {Uint8Array} [hUnlocking] — the program bundle's env H redeem push
 *   (byte-compared against the tail when provided).
 * @returns {{ packets: Uint8Array[] } | null} the three 200-byte packets,
 *   or null when the unlocking is not an envelope carrier (never throws —
 *   this runs inside the chain scan; the pre-envelope pools' float
 *   unlockings return null here).
 */
export function parseEnvelopeUnlocking(unlockingBytecode, hUnlocking) {
    if (!unlockingBytecode) return null

    const u = Uint8Array.from(unlockingBytecode)
    const total = ENVELOPE_PUSH_LEN + (hUnlocking ? hUnlocking.length : 0)

    /* The EXACT total size (the hook's M-env presence pin). */
    if (u.length !== total) return null

    /* The push header: 0x4d (OP_PUSHDATA2) ‖ u16LE(605). */
    if (u[0] !== 0x4d || u[1] !== (ENVELOPE_PAYLOAD_LEN & 0xff) || u[2] !== (ENVELOPE_PAYLOAD_LEN >> 8)) return null

    /* The magic + the version. */
    for (let i = 0; i < ENVELOPE_MAGIC.length; i += 1) {
        if (u[3 + i] !== ENVELOPE_MAGIC[i]) return null
    }

    if (u[ENVELOPE_MAGIC.length + 3] !== ENVELOPE_VER) return null

    /* The redeem tail (byte-compare — the hook's tail pin). */
    if (hUnlocking) {
        const tail = u.subarray(ENVELOPE_PUSH_LEN)

        if (tail.length !== hUnlocking.length || !tail.every((b, i) => b === hUnlocking[i])) return null
    }

    /* The three packets (the content window — opaque here; the store's
       trial-decryption does the crypto). */
    const packets = []

    for (let i = 0; i < ENVELOPE_PACKET_COUNT; i += 1) {
        packets.push(u.slice(8 + i * M6_PACKET_SIZE, 8 + (i + 1) * M6_PACKET_SIZE))
    }

    return { packets }
}
