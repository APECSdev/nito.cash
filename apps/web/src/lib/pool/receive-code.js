/**
 * File: src/lib/pool/receive-code.js
 *
 * The HUSH SHIELDED RECEIVING ADDRESS codec (v1 — shielded-only).
 *
 * WHY THIS EXISTS: the raw delivery point (a 32-byte BabyJub public key —
 * lib/pool/carrier.js deriveDeliveryPoint) was previously displayed + pasted
 * as 64 hex characters with NO checksum. A mistyped character that still
 * lands on the curve produces a note addressed to a key nobody holds —
 * the E-class transfer confirms on-chain and the recipient can NEVER decrypt
 * it (there is no mailbox: the envelope rides the action tx itself). A
 * checksummed format kills the entire transcription-error class.
 *
 * THE FORMAT (owner-ruled 2026-12-15):
 *   · bech32m (BIP-350) — the checksum-hardened variant of bech32; a new
 *     format has no legacy, so there is no reason to start on the weaker
 *     BIP-173 constant. bech32m strings NEVER validate as bech32 and
 *     vice versa, so old/new format confusion fails loudly at the checksum.
 *   · Human-readable part: "hush" (mainnet) / "hushtest" (chipnet) — the
 *     network is TAGGED into the address (the Zcash convention: zs1… vs
 *     ztestsapling1…, u1… vs utest1…). The delivery-point BYTES are
 *     network-agnostic (notes.js deriveSpendKey takes no network), so the
 *     tag guards the HUMAN: a chipnet code pasted while on mainnet fails
 *     with a named-network error instead of silently scanning the wrong
 *     chain for a note that IS there.
 *   · Version byte 0x01 — the payload's FIRST byte is a format generation
 *     tag (the segwit witness-version / ZIP-316 typecode pattern). v2 (the
 *     unified address bundling the transparent P2PKH receiver that covers
 *     BCH + CashTokens together with this shielded receiver) ships as a NEW
 *     version value under the SAME "hush" HRP — additive, no shared code
 *     ever breaks, and old decoders fail LOUDLY on unknown versions
 *     ("unsupported address version") instead of silently misreading new
 *     receiver bytes as a delivery point (the silent-loss class this
 *     format exists to kill).
 *   · TLV payload: [version][type][len][…bytes…]. v1 carries exactly one
 *     item: type 0x02 (shielded delivery point), length 0x20 (32 bytes).
 *     (Type 0x01 is reserved for the v2 unified transparent P2PKH leg.)
 *
 * HEX IS TERMINATED (owner's order 2026-12-15): the E-class send field
 * accepts ONLY this format. The display shows ONLY this format. The core
 * (carrier.js, the envelope, the store seam) stays byte-based — encoding
 * lives at the UI boundary only.
 */

/* The bech32 character set (BIP-173/350 — shared with CashAddress). */
const CHARSET = 'qpzry9x8gf2tvdw0s3jn54khce6mua7l'
const CHARSET_SET = new Set(CHARSET)

/* The bech32m checksum constant (BIP-350). bech32 uses 1; the two formats
   are mutually exclusive by construction. */
const BECH32M_CONST = 0x2bc830a3
const GENERATOR = [0x3b6a57b2, 0x26508e6d, 0x1ea119fa, 0x3d4233dd, 0x2a1462b3]

/* The human-readable parts, per network (the network TAG). */
export const HUSH_HRPS = {
    mainnet: 'hush',
    chipnet: 'hushtest',
}

/* The v1 format generation. */
export const RECEIVE_CODE_VERSION = 0x01

/* TLV receiver types (0x01 is reserved for the v2 unified transparent
   P2PKH receiver — the leg that covers BCH + CashTokens). */
const RECEIVER_TYPE_SHIELDED_DP = 0x02
const RECEIVER_LEN_SHIELDED_DP = 32

/**
 * The bech32m polymod (BIP-350).
 */
function polymod(values) {
    let chk = 1
    for (const value of values) {
        const top = chk >> 25
        chk = ((chk & 0x1ffffff) << 5) ^ value
        for (let i = 0; i < 5; i += 1) {
            if ((top >> i) & 1) chk ^= GENERATOR[i]
        }
    }
    return chk
}

function hrpExpand(hrp) {
    const high = []
    const low = []
    for (const char of hrp) {
        high.push(char.charCodeAt(0) >> 5)
        low.push(char.charCodeAt(0) & 31)
    }
    return high.concat([0], low)
}

function createChecksum(hrp, data) {
    const values = hrpExpand(hrp).concat(data, [0, 0, 0, 0, 0, 0])
    const mod = polymod(values) ^ BECH32M_CONST
    const checksum = []
    for (let i = 0; i < 6; i += 1) {
        checksum.push((mod >> (5 * (5 - i))) & 31)
    }
    return checksum
}

function verifyChecksum(hrp, data) {
    return polymod(hrpExpand(hrp).concat(data)) === BECH32M_CONST
}

/* ---- convertbits (the canonical BIP-350 strict form) ---- */

function toGroups(bytes) {
    const groups = []
    let accumulator = 0
    let bits = 0
    for (const byte of bytes) {
        accumulator = (accumulator << 8) | byte
        bits += 8
        while (bits >= 5) {
            bits -= 5
            groups.push((accumulator >> bits) & 31)
        }
    }
    if (bits > 0) {
        groups.push((accumulator << (5 - bits)) & 31)
    }
    return groups
}

function fromGroups(groups, byteLength) {
    const bytes = []
    let accumulator = 0
    let bits = 0
    for (const group of groups) {
        accumulator = (accumulator << 5) | group
        bits += 5
        while (bits >= 8) {
            bits -= 8
            bytes.push((accumulator >> bits) & 0xff)
        }
    }
    /* STRICT: no partial byte may remain, and any padding bits must be zero
       (canonical encodings only — malleable-length payloads are rejected). */
    if (bits > 0) {
        if ((accumulator & ((1 << bits) - 1)) !== 0) return null
    }
    if (byteLength !== undefined && bytes.length !== byteLength) return null
    return new Uint8Array(bytes)
}

/**
 * Generic bech32m checksum verification (any HRP) — exported for the
 * BIP-350 official test vectors (this is NOT the receive-code validator;
 * decodeReceiveCode is the strict, format-aware entry point).
 */
export function verifyBech32m(code) {
    if (typeof code !== 'string') return false

    const hasLower = /[a-z]/.test(code)
    const hasUpper = /[A-Z]/.test(code)
    if (hasLower && hasUpper) return false
    const lowered = code.toLowerCase()

    const separator = lowered.lastIndexOf('1')
    if (separator < 1 || separator > 83) return false

    const hrp = lowered.slice(0, separator)
    const dataPart = lowered.slice(separator + 1)
    /* The data part is at least the 6 checksum characters (BIP-350). */
    if (dataPart.length < 6) return false

    /* HRP characters must be printable US-ASCII (33-126) — the BIP-350
       "HRP character out of range" vectors (0x20/0x7F/0x80 prefixes). */
    for (const char of hrp) {
        const code = char.charCodeAt(0)
        if (code < 33 || code > 126) return false
    }

    const groups = []
    for (const char of dataPart) {
        if (!CHARSET_SET.has(char)) return false
        groups.push(CHARSET.indexOf(char))
    }

    return verifyChecksum(hrp, groups)
}

/**
 * Encode a shielded receiving address (v1) from a 32-byte delivery point.
 *
 * @param {Uint8Array|number[]} deliveryPoint 32-byte packed BabyJub point.
 * @param {string} network 'mainnet' | 'chipnet'.
 * @returns {string} the hush1… / hushtest1… code.
 */
export function encodeReceiveCode(deliveryPoint, network) {
    const hrp = HUSH_HRPS[network]
    if (!hrp) throw new Error(`receive-code: unknown network "${network}"`)

    if (!(deliveryPoint instanceof Uint8Array) && !Array.isArray(deliveryPoint)) {
        throw new Error('receive-code: delivery point must be a byte array')
    }
    if (deliveryPoint.length !== RECEIVER_LEN_SHIELDED_DP) {
        throw new Error(`receive-code: delivery point must be ${RECEIVER_LEN_SHIELDED_DP} bytes (got ${deliveryPoint.length})`)
    }

    /* v1 payload: version | TLV [type 0x02, len 0x20] | the 32-byte dp. */
    const payload = new Uint8Array(3 + RECEIVER_LEN_SHIELDED_DP)
    payload[0] = RECEIVE_CODE_VERSION
    payload[1] = RECEIVER_TYPE_SHIELDED_DP
    payload[2] = RECEIVER_LEN_SHIELDED_DP
    payload.set(deliveryPoint, 3)

    const groups = toGroups(payload).concat(createChecksum(hrp, toGroups(payload)))
    let code = `${hrp}1`
    for (const group of groups) code += CHARSET[group]
    return code
}

/**
 * Decode a shielded receiving address. STRICT: bech32m checksum, known HRP,
 * known version, exact v1 TLV shape, canonical length. Any failure throws
 * with a human-actionable reason — the E-class send form surfaces it.
 *
 * @param {string} code the pasted string.
 * @returns {{ network: string, version: number, deliveryPoint: Uint8Array }}
 */
export function decodeReceiveCode(code) {
    if (typeof code !== 'string') throw new Error('receive-code: not a string')

    const trimmed = code.trim()
    if (trimmed.length === 0) throw new Error('receive-code: empty address')

    /* bech32 is case-insensitive but MIXED case is invalid (BIP-350). */
    const hasLower = /[a-z]/.test(trimmed)
    const hasUpper = /[A-Z]/.test(trimmed)
    if (hasLower && hasUpper) throw new Error('receive-code: mixed-case address')
    const lowered = trimmed.toLowerCase()

    const separator = lowered.lastIndexOf('1')
    if (separator < 1 || separator > 83) throw new Error('receive-code: malformed address (no separator)')

    const hrp = lowered.slice(0, separator)
    const dataPart = lowered.slice(separator + 1)
    if (dataPart.length < 7) throw new Error('receive-code: malformed address (too short)')

    const network = Object.keys(HUSH_HRPS).find((n) => HUSH_HRPS[n] === hrp)
    if (!network) throw new Error(`receive-code: unknown address prefix "${hrp}1"`)

    const groups = []
    for (const char of dataPart) {
        if (!CHARSET_SET.has(char)) throw new Error(`receive-code: invalid character "${char}"`)
        groups.push(CHARSET.indexOf(char))
    }

    if (!verifyChecksum(hrp, groups)) throw new Error('receive-code: invalid address (failed its checksum — check for typos)')

    /* v1: 35 payload bytes (version + TLV header + the 32-byte dp) encoded
       in exactly 56 groups + the 6 checksum groups. */
    const payload = fromGroups(groups.slice(0, groups.length - 6), 3 + RECEIVER_LEN_SHIELDED_DP)
    if (!payload) throw new Error('receive-code: malformed address (bad length)')

    if (payload[0] !== RECEIVE_CODE_VERSION) {
        throw new Error(`receive-code: unsupported address version ${payload[0]} (update Nito Cash)`)
    }
    if (payload[1] !== RECEIVER_TYPE_SHIELDED_DP || payload[2] !== RECEIVER_LEN_SHIELDED_DP) {
        throw new Error('receive-code: malformed address (bad receiver)')
    }

    return { network, version: payload[0], deliveryPoint: payload.slice(3) }
}
