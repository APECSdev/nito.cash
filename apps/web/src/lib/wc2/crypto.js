// src/lib/wc2/crypto.js
//
// WalletConnect v2 protocol crypto core — hand-rolled, ZERO new packages
// (owner order 2026-12-11). Every primitive comes from packages already in
// the tree: @noble/ciphers (chacha20poly1305), @noble/hashes (sha256, hkdf),
// @noble/curves (x25519, ed25519), @scure/base (base58btc/base64url).
//
// The codec is pinned BYTE-FOR-BYTE against the DEPLOYED SDK line (what the
// wallets actually speak), not just the spec prose:
//   • @walletconnect/utils@2.26.1 dist (fetched 2026-12-11) — envelope
//     serialization, key derivation, and type bytes;
//   • @walletconnect/relay-auth@1.1.0 dist (fetched 2026-12-11) — the DID-JWT
//     auth codec;
//   • github.com/WalletConnect/walletconnect-specs (docs/specs/clients/core/)
//     — crypto-keys.md (Ed25519 auth, Curve25519/X25519 encryption + HKDF,
//     ChaCha20-Poly1305, SHA-256 topics), crypto-envelopes.md (type 0/1/2
//     envelopes), crypto-authentication.md (DID-JWT, EdDSA, did:key).
//
// Envelope wire format (utils 2.26.1 `serializeEnvelope`):
//   type 0: [typeByte '0'][iv 12B][sealed ct+tag]        → base64
//   type 1: [typeByte '1'][senderPub 32B][iv 12B][sealed] → base64
//   type 2: [typeByte '2'][plaintext utf8]                → base64 (UNENCRYPTED)
// NOTE: the type byte is the ASCII DIGIT of the type number ('0' = 0x30),
// NOT the raw integer — pinned from the SDK (`encodeTypeByte` = utf8 of the
// decimal string; `decodeTypeByte` = Number(utf8)).
//
// Key derivation (utils 2.26.1 `deriveSymKey`):
//   symKey = HKDF-SHA256(x25519(priv, pub), salt=undefined, info=undefined, 32)
// Topic from key: sha256(key) hex — pairings/session topics are hashes of
// their symmetric keys (spec crypto-keys.md).
//
// DID-JWT auth (relay-auth 1.1.0): header {alg:'EdDSA', typ:'JWT'}; payload
// {iss: did:key, sub, aud, iat, exp}; signature = Ed25519 over the utf8 bytes
// of `${base64url(header)}.${base64url(payload)}`; segments joined by '.'.
// did:key = 'did:key:z' + base58btc(0xed 0x01 ‖ publicKey) — the 'K36'
// multicodec prefix is the base58btc encoding of [0xed, 0x01] (verified).

import { chacha20poly1305 } from '@noble/ciphers/chacha.js'
import { hkdf } from '@noble/hashes/hkdf.js'
import { sha256 } from '@noble/hashes/sha2.js'
import { bytesToHex, hexToBytes, randomBytes, utf8ToBytes } from '@noble/hashes/utils.js'
import { x25519, ed25519 } from '@noble/curves/ed25519.js'
import { base58 } from '@scure/base'

/* Envelope types (utils 2.26.1 TYPE_0/TYPE_1/TYPE_2). */
export const TYPE_0 = 0
export const TYPE_1 = 1
export const TYPE_2 = 2

/* Wire encodings the SDK accepts for envelope strings. */
export const ENCODING_BASE64 = 'base64'
export const ENCODING_BASE64URL = 'base64url'

/* Envelope field lengths (bytes). */
const IV_LENGTH = 12
const KEY_LENGTH = 32

/**
 * base64url (no padding) helpers — the JWT segment encoding.
 */
const b64urlEncode = (bytes) => Buffer.from(bytes).toString('base64url')
const b64urlDecode = (str) => new Uint8Array(Buffer.from(str, 'base64url'))

/**
 * base64 helpers for envelope payloads (default encoding).
 */
const b64Encode = (bytes) => Buffer.from(bytes).toString('base64')
const b64Decode = (str) => new Uint8Array(Buffer.from(str, 'base64'))

/**
 * Generate a fresh X25519 keypair (hex-encoded like the SDK keys).
 */
export function generateKeyPair() {
    const privateKey = x25519.utils.randomSecretKey()
    const publicKey = x25519.getPublicKey(privateKey)
    return { privateKey: bytesToHex(privateKey), publicKey: bytesToHex(publicKey) }
}

/**
 * 32 random bytes, hex — the SDK's generateRandomBytes32 (pairing symKeys).
 */
export function generateRandomBytes32() {
    return bytesToHex(randomBytes(KEY_LENGTH))
}

/**
 * Derive the symmetric key from an X25519 DH secret via HKDF-SHA256 —
 * byte-identical to utils 2.26.1 deriveSymKey (salt/info undefined, 32 bytes).
 */
export function deriveSymKey(privateKeyHex, publicKeyHex) {
    const sharedSecret = x25519.getSharedSecret(hexToBytes(privateKeyHex), hexToBytes(publicKeyHex))
    return bytesToHex(hkdf(sha256, sharedSecret, undefined, undefined, KEY_LENGTH))
}

/**
 * sha256 of a key (hex) → hex topic. Pairing and session topics are hashes
 * of their symmetric keys (spec crypto-keys.md: "Sha-256 used for hashing
 * keys into topics").
 */
export function hashKey(keyHex) {
    return bytesToHex(sha256(hexToBytes(keyHex)))
}

/**
 * sha256 of a utf8 message → hex (the SDK's hashMessage).
 */
export function hashMessage(message) {
    return bytesToHex(sha256(utf8ToBytes(message)))
}

/**
 * The envelope type byte = the ASCII digit of the type number.
 */
function encodeTypeByte(type) {
    return utf8ToBytes(`${type}`)
}

function decodeTypeByte(byte) {
    return Number(new TextDecoder().decode(byte))
}

/**
 * Serialize the envelope parts per type (utils 2.26.1 serializeEnvelope).
 */
export function serializeEnvelope({ type, sealed, iv, senderPublicKey, encoding = ENCODING_BASE64 }) {
    if (type === TYPE_2) {
        return b64Encode(concatBytes(encodeTypeByte(type), sealed))
    }
    if (type === TYPE_1) {
        if (typeof senderPublicKey === 'undefined') {
            throw new Error('wc2: missing sender public key for type 1 envelope')
        }
        return b64Encode(concatBytes(encodeTypeByte(type), senderPublicKey, iv, sealed))
    }
    return b64Encode(concatBytes(encodeTypeByte(type), iv, sealed))
}

/**
 * Deserialize an envelope string into its typed parts (utils 2.26.1
 * deserializeEnvelope). Returns { type, iv?, senderPublicKey?, sealed }.
 */
export function deserializeEnvelope(encoded, encoding = ENCODING_BASE64) {
    const bytes = encoding === ENCODING_BASE64URL ? b64urlDecode(encoded) : b64Decode(encoded)
    const type = decodeTypeByte(bytes.slice(0, 1))

    if (type === TYPE_2) {
        return { type, sealed: bytes.slice(1) }
    }
    if (type === TYPE_1) {
        const senderPublicKey = bytes.slice(1, 1 + KEY_LENGTH)
        const iv = bytes.slice(1 + KEY_LENGTH, 1 + KEY_LENGTH + IV_LENGTH)
        const sealed = bytes.slice(1 + KEY_LENGTH + IV_LENGTH)
        return { type, senderPublicKey, iv, sealed }
    }
    const iv = bytes.slice(1, 1 + IV_LENGTH)
    const sealed = bytes.slice(1 + IV_LENGTH)
    return { type, iv, sealed }
}

/**
 * Concatenate byte arrays.
 */
function concatBytes(...arrays) {
    const length = arrays.reduce((total, a) => total + a.length, 0)
    const out = new Uint8Array(length)
    let offset = 0
    for (const a of arrays) {
        out.set(a, offset)
        offset += a.length
    }
    return out
}

/**
 * Encrypt a utf8 message into an envelope string (utils 2.26.1 encrypt).
 *
 *   type 0 — symmetric: { symKey, message, iv? }
 *   type 1 — X25519 sender-pk envelope: { symKey, message, senderPublicKey, iv? }
 *   type 2 — PLAINTEXT passthrough: { message } (no encryption)
 */
export function encrypt({ type = TYPE_0, message, symKey, senderPublicKey, iv, encoding = ENCODING_BASE64 }) {
    const typeByte = encodeTypeByte(type)
    const ivBytes = typeof iv !== 'undefined' ? hexToBytes(iv) : randomBytes(IV_LENGTH)
    /* Type 2 rides unencrypted — no symmetric key is involved. */
    const keyBytes = type === TYPE_2 ? undefined : hexToBytes(symKey)
    const senderPublicKeyBytes = typeof senderPublicKey !== 'undefined' ? hexToBytes(senderPublicKey) : undefined

    if (type === TYPE_1 && typeof senderPublicKeyBytes === 'undefined') {
        throw new Error('wc2: missing sender public key for type 1 envelope')
    }

    /* Type 2 rides unencrypted (the SDK's encodeTypeTwoEnvelope). */
    const sealed = type === TYPE_2
        ? utf8ToBytes(message)
        : chacha20poly1305(keyBytes, ivBytes).encrypt(utf8ToBytes(message))


    return serializeEnvelope({ type, sealed, iv: ivBytes, senderPublicKey: senderPublicKeyBytes, encoding })
}

/**
 * Decrypt an envelope string back to the utf8 message (utils 2.26.1 decrypt).
 * Throws 'wc2: failed to decrypt' on any auth failure.
 */
export function decrypt({ symKey, encoded, encoding = ENCODING_BASE64 }) {
    const { type, sealed, iv, senderPublicKey } = deserializeEnvelope(encoded, encoding)

    if (type === TYPE_2) {
        return new TextDecoder().decode(sealed)
    }

    if (type === TYPE_1 && typeof senderPublicKey === 'undefined') {
        throw new Error('wc2: missing sender public key for type 1 envelope')
    }

    const keyBytes = hexToBytes(symKey)
    let message
    try {
        message = chacha20poly1305(keyBytes, iv).decrypt(sealed)
    } catch (err) {
        throw new Error('wc2: failed to decrypt')
    }
    return new TextDecoder().decode(message)
}

/* ------------------------------------------------------------------ *
 * DID-JWT authentication (relay-auth 1.1.0)                          *
 * ------------------------------------------------------------------ */

const JWT_IRIDIUM_ALG = 'EdDSA'
const JWT_IRIDIUM_TYP = 'JWT'
const MULTICODEC_ED25519_PREFIX = new Uint8Array([0xed, 0x01])
const DID_PREFIX = 'did'
const DID_METHOD = 'key'
const DID_DELIMITER = ':'
const MULTICODEC_ED25519_BASE = 'z'
const KEY_PAIR_SEED_LENGTH = 32

/**
 * Generate an Ed25519 auth keypair (relay-auth 1.1.0 generateKeyPair):
 * secretKey = priv(32) ‖ pub(32), publicKey = pub(32).
 */
export function generateAuthKeyPair() {
    const secretKey = ed25519.utils.randomSecretKey()
    const publicKey = ed25519.getPublicKey(secretKey)
    return { secretKey: concatBytes(secretKey, publicKey), publicKey }
}

/**
 * Encode a public key as a did:key — 'did:key:z' + base58btc(0xed 0x01 ‖ pub).
 */
export function encodeIss(publicKey) {
    return [DID_PREFIX, DID_METHOD, MULTICODEC_ED25519_BASE
        + base58.encode(concatBytes(MULTICODEC_ED25519_PREFIX, publicKey))].join(DID_DELIMITER)
}

/**
 * Decode a did:key back to the raw Ed25519 public key (32 bytes).
 * (relay-auth 1.1.0 decodeIss — validates the 'K36' multicodec prefix.)
 */
export function decodeIss(issuer) {
    const [prefix, method, encodedKey] = issuer.split(DID_DELIMITER)
    if (prefix !== DID_PREFIX || method !== DID_METHOD) {
        throw new Error('wc2: issuer must be a DID with method "key"')
    }
    if (encodedKey.slice(0, 1) !== MULTICODEC_ED25519_BASE) {
        throw new Error('wc2: issuer must be a key in multicodec format')
    }
    const bytes = base58.decode(encodedKey.slice(1))
    const prefixBytes = base58.decode('K36')
    if (base58.encode(bytes.slice(0, 2)) !== base58.encode(prefixBytes)) {
        throw new Error('wc2: issuer must be a public key with type "Ed25519"')
    }
    const publicKey = bytes.slice(2)
    if (publicKey.length !== KEY_PAIR_SEED_LENGTH) {
        throw new Error('wc2: issuer must be a public key with length 32 bytes')
    }
    return publicKey
}

/**
 * Sign a DID-JWT (relay-auth 1.1.0 signJWT): EdDSA over
 * `${base64url(header)}.${base64url(payload)}`.
 */
export function signJWT(sub, aud, ttl, keyPair, iat = Math.floor(Date.now() / 1000)) {
    const header = { alg: JWT_IRIDIUM_ALG, typ: JWT_IRIDIUM_TYP }
    const payload = {
        iss: encodeIss(keyPair.publicKey),
        sub,
        aud,
        iat,
        exp: iat + ttl,
    }

    const data = utf8ToBytes(`${b64urlEncode(JSON.stringify(header))}.${b64urlEncode(JSON.stringify(payload))}`)
    const signature = ed25519.sign(data, keyPair.secretKey.slice(0, KEY_PAIR_SEED_LENGTH))

    return [
        b64urlEncode(JSON.stringify(header)),
        b64urlEncode(JSON.stringify(payload)),
        b64urlEncode(signature),
    ].join('.')
}

/**
 * Verify a DID-JWT: header must be EdDSA/JWT; the signature must verify under
 * the iss did:key public key (relay-auth 1.1.0 verifyJWT).
 */
export function verifyJWT(jwt) {
    const [encodedHeader, encodedPayload, encodedSignature] = jwt.split('.')

    const header = JSON.parse(new TextDecoder().decode(b64urlDecode(encodedHeader)))
    const payload = JSON.parse(new TextDecoder().decode(b64urlDecode(encodedPayload)))

    if (header.alg !== JWT_IRIDIUM_ALG || header.typ !== JWT_IRIDIUM_TYP) {
        throw new Error('wc2: JWT must use EdDSA algorithm')
    }

    const publicKey = decodeIss(payload.iss)
    const data = utf8ToBytes(`${encodedHeader}.${encodedPayload}`)
    const signature = b64urlDecode(encodedSignature)

    return ed25519.verify(signature, data, publicKey)
}
