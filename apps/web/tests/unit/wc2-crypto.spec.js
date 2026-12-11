// apps/web/tests/unit/wc2-crypto.spec.js
//
// The WalletConnect v2 crypto core (src/lib/wc2/crypto.js) — hand-rolled on
// the in-tree @noble/* + @scure/base primitives, pinned BYTE-FOR-BYTE against
// the DEPLOYED SDK codec (@walletconnect/utils@2.26.1 + relay-auth@1.1.0,
// fetched 2026-12-11) and the official specs (walletconnect-specs
// docs/specs/clients/core/{crypto-keys,crypto-envelopes,crypto-authentication}.md).

import { chacha20poly1305 } from '@noble/ciphers/chacha.js'
import { hkdf } from '@noble/hashes/hkdf.js'
import { sha256 } from '@noble/hashes/sha2.js'
import { bytesToHex, hexToBytes, randomBytes, utf8ToBytes } from '@noble/hashes/utils.js'
import { x25519, ed25519 } from '@noble/curves/ed25519.js'
import { base58 } from '@scure/base'
import { describe, expect, it } from 'vitest'

import {
    TYPE_0, TYPE_1, TYPE_2,
    decrypt, deserializeEnvelope, deriveSymKey, encrypt, encodeIss, decodeIss,
    generateAuthKeyPair, generateKeyPair, generateRandomBytes32,
    hashKey, hashMessage, serializeEnvelope, signJWT, verifyJWT,
} from '@/lib/wc2/crypto'

/* The official spec's DID-JWT sample (crypto-authentication.md) — used as a
   format oracle below. The iss is DERIVED from the sample payload (never
   hand-typed — base58 strings are transcription traps). */
const SPEC_JWT = 'eyJhbGciOiJFZERTQSIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJkaWQ6a2V5Ono2TWtvZEhad25lVlRTaHRhTGY4SktZa3hwREdwMXZHWm5wR21kQnBYOE0yZXh4SCIsInN1YiI6ImM0NzlmZTVjZzQ2NGU3NzFlNzhiMTkzZDIzOWE2NWI1OGQyNzhjYWExYzM0YmZiMGI1NzE2ZTViYjUxNDkyOGUiLCJhdWQiOiJ3c3M6Ly9yZWxheS53YWxsZXRjb25uZWN0LmNvbSIsImlhdCI6MTY1NjkxMDA5NywiZXhwIjoxNjU2OTk2NDk3fQ.bAKl1swvwqqV_FgwvD4Bx3Yp987B9gTpZctyBviA-EkAuWc8iI8SyokOjkv9GJESgid4U8Tf2foCgrQp2qrxBA'
const SPEC_PAYLOAD = JSON.parse(new TextDecoder().decode(new Uint8Array(Buffer.from(SPEC_JWT.split('.')[1], 'base64url'))))
const SPEC_ISS = SPEC_PAYLOAD.iss

/* base64 → bytes (no Buffer/Uint8Array type surprises). */
const b64Bytes = (str) => new Uint8Array(Buffer.from(str, 'base64'))

describe('lib/wc2/crypto — envelope codec (pinned to the deployed SDK)', () => {
    const SYM_KEY = bytesToHex(randomBytes(32))
    const MESSAGE = '{"jsonrpc":"2.0","method":"wc_sessionPropose"}'

    it('type 0 envelope: ASCII type byte + 12-byte IV + chacha20poly1305 seal', () => {
        const iv = randomBytes(12)
        const sealed = chacha20poly1305(hexToBytes(SYM_KEY), iv).encrypt(utf8ToBytes(MESSAGE))
        const encoded = serializeEnvelope({ type: TYPE_0, sealed, iv })

        /* Base64 decodes to: '0' (ASCII 0x30), the IV, then ct+tag. */
        const bytes = b64Bytes(encoded)
        expect(bytes[0]).toBe(0x30)
        expect(bytes.slice(1, 13)).toEqual(iv)
        expect(bytes.slice(13)).toEqual(sealed)
    })

    it('type 0 round-trips through encrypt/decrypt', () => {
        const encoded = encrypt({ type: TYPE_0, message: MESSAGE, symKey: SYM_KEY })
        expect(deserializeEnvelope(encoded).type).toBe(TYPE_0)
        expect(decrypt({ symKey: SYM_KEY, encoded })).toBe(MESSAGE)
    })

    it('type 1 envelope: ASCII type byte + 32-byte sender pubkey + IV + seal', () => {
        const sender = generateKeyPair()
        const iv = randomBytes(12)
        const sealed = chacha20poly1305(hexToBytes(SYM_KEY), iv).encrypt(utf8ToBytes(MESSAGE))
        const encoded = serializeEnvelope({ type: TYPE_1, sealed, iv, senderPublicKey: hexToBytes(sender.publicKey) })

        const bytes = b64Bytes(encoded)
        expect(bytes[0]).toBe(0x31)
        expect(bytes.slice(1, 33)).toEqual(hexToBytes(sender.publicKey))
        expect(bytes.slice(33, 45)).toEqual(iv)
        expect(bytes.slice(45)).toEqual(sealed)
    })

    it('type 1 round-trips when the receiver derives the symKey from the sender pubkey', () => {
        const sender = generateKeyPair()
        const receiver = generateKeyPair()

        /* The receiver derives the session symKey from the sender's public
           key (x25519 DH + HKDF) — the spec crypto-keys.md secret path. */
        const symKey = deriveSymKey(receiver.privateKey, sender.publicKey)
        const encoded = encrypt({ type: TYPE_1, message: MESSAGE, symKey, senderPublicKey: sender.publicKey })
        expect(decrypt({ symKey, encoded })).toBe(MESSAGE)
    })

    it('type 1 without a sender public key is rejected', () => {
        expect(() => encrypt({ type: TYPE_1, message: MESSAGE, symKey: SYM_KEY })).toThrow('missing sender public key')
    })

    it('type 2 envelope: ASCII type byte + PLAINTEXT utf8 (unencrypted passthrough)', () => {
        const encoded = encrypt({ type: TYPE_2, message: MESSAGE })
        expect(encoded).toBe(encrypt({ type: TYPE_2, message: MESSAGE }))
        expect(decrypt({ symKey: SYM_KEY, encoded })).toBe(MESSAGE)

        const bytes = b64Bytes(encoded)
        expect(bytes[0]).toBe(0x32)
        expect(new TextDecoder().decode(bytes.slice(1))).toBe(MESSAGE)
    })

    it('a wrong symKey fails to decrypt (chacha20poly1305 auth)', () => {
        const encoded = encrypt({ type: TYPE_0, message: MESSAGE, symKey: SYM_KEY })
        const wrongKey = bytesToHex(randomBytes(32))
        expect(() => decrypt({ symKey: wrongKey, encoded })).toThrow('failed to decrypt')
    })
})

describe('lib/wc2/crypto — keys, derivation, topics', () => {
    it('generateRandomBytes32 yields 32 bytes of hex', () => {
        const key = generateRandomBytes32()
        expect(key).toMatch(/^[0-9a-f]{64}$/)
    })

    it('deriveSymKey = HKDF-SHA256(x25519 secret, salt=undefined, info=undefined, 32) — the SDK recipe', () => {
        const priv = x25519.utils.randomSecretKey()
        const pub = x25519.getPublicKey(priv)

        const expected = bytesToHex(hkdf(sha256, x25519.getSharedSecret(priv, pub), undefined, undefined, 32))
        expect(deriveSymKey(bytesToHex(priv), bytesToHex(pub))).toBe(expected)
    })

    it('hashKey (topics) = sha256 of the symmetric key', () => {
        const key = generateRandomBytes32()
        expect(hashKey(key)).toBe(bytesToHex(sha256(hexToBytes(key))))
    })

    it('hashMessage = sha256 of the utf8 message', () => {
        expect(hashMessage('abc')).toBe(bytesToHex(sha256(utf8ToBytes('abc'))))
    })
})

describe('lib/wc2/crypto — DID-JWT auth (pinned to relay-auth 1.1.0)', () => {
    it('generateAuthKeyPair: secretKey = priv(32) ‖ pub(32), publicKey = pub(32)', () => {
        const keyPair = generateAuthKeyPair()
        expect(keyPair.publicKey).toHaveLength(32)
        expect(keyPair.secretKey).toHaveLength(64)
        expect(ed25519.getPublicKey(keyPair.secretKey.slice(0, 32))).toEqual(keyPair.publicKey)
    })

    it('encodeIss produces a did:key:z… with the K36 (0xed 0x01) multicodec prefix', () => {
        const keyPair = generateAuthKeyPair()
        const iss = encodeIss(keyPair.publicKey)

        expect(iss.startsWith('did:key:z')).toBe(true)

        const decoded = base58.decode(iss.slice('did:key:z'.length))
        expect(Array.from(decoded.slice(0, 2))).toEqual([0xed, 0x01])
        expect(decoded.slice(2)).toEqual(keyPair.publicKey)
    })

    it('decodeIss round-trips encodeIss and validates the multicodec', () => {
        const keyPair = generateAuthKeyPair()
        expect(decodeIss(encodeIss(keyPair.publicKey))).toEqual(keyPair.publicKey)

        expect(() => decodeIss('did:web:z6Mkexample')).toThrow('method "key"')
        expect(() => decodeIss('did:key:not-a-z-key')).toThrow('multicodec')
    })

    it('decodeIss recovers the official spec sample did:key (a format oracle)', () => {
        const publicKey = decodeIss(SPEC_ISS)
        expect(publicKey).toHaveLength(32)
        /* The full multicodec payload decodes to 2 prefix bytes + the key. */
        expect(base58.decode(SPEC_ISS.slice('did:key:z'.length))).toHaveLength(34)
    })

    it('signJWT → verifyJWT round-trips; the official spec sample JWT decodes to EdDSA/JWT', () => {
        const keyPair = generateAuthKeyPair()
        const jwt = signJWT('test-sub', 'wss://relay.walletconnect.com', 86400, keyPair, 1700000000)

        expect(jwt.split('.')).toHaveLength(3)
        expect(verifyJWT(jwt)).toBe(true)

        /* The spec sample (crypto-authentication.md) — header/payload shape.
           (Only the first two segments are JSON — the third is the signature.) */
        const [header, payload] = SPEC_JWT.split('.').slice(0, 2).map((seg) =>
            JSON.parse(new TextDecoder().decode(new Uint8Array(Buffer.from(seg, 'base64url')))))
        expect(header).toEqual({ alg: 'EdDSA', typ: 'JWT' })
        expect(payload.iss).toBe(SPEC_ISS)
        expect(payload.aud).toBe('wss://relay.walletconnect.com')
        expect(typeof payload.iat).toBe('number')
        expect(payload.exp).toBe(payload.iat + 86400)
    })

    it('a tampered JWT fails verification', () => {
        const keyPair = generateAuthKeyPair()
        const jwt = signJWT('test-sub', 'wss://relay.walletconnect.com', 86400, keyPair)

        const [h, p, s] = jwt.split('.')
        const tampered = `${h}.${Buffer.from(JSON.stringify({
            ...JSON.parse(new TextDecoder().decode(new Uint8Array(Buffer.from(p, 'base64url')))),
            sub: 'evil',
        })).toString('base64url')}.${s}`
        expect(verifyJWT(tampered)).toBe(false)
    })
})
