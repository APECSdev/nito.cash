/**
 * apps/web/tests/unit/quantum-vault-slhdsa.spec.js
 *
 * The pin spec for the CLEAN-ROOM SLH-DSA-SHA2-128s signer
 * (src/lib/quantum-vault/slhdsa128s.js — authored from NIST FIPS 205, NOT vendored
 * from the unlicensed pq-vault repository).
 *
 * Three independent oracles:
 *   1. the OFFICIAL NIST ACVP `SLH-DSA-keyGen-FIPS205` tcId=1 known-answer
 *      vector (keygen byte-exact + the deterministic hedged SigGen pin);
 *   2. the LIVE mainnet signatures of the upstream reference deployment
 *      (tests/fixtures/quantum-vault/) — real
 *      on-chain signatures under keys we do NOT hold: a correct independent
 *      implementation must verify them (hybrid branch: msg = SHA256(mid);
 *      escape branch: msg = the 'HYB-MIG' digest directly);
 *   3. self round-trips, the FIPS 205 deterministic/hedged variants, and
 *      tamper rejection.
 *
 * Signing is inherently multi-second (the naive first-block-per-call hash
 * path; measured ~15 s/sign on the dev host) — every signing test carries an
 * explicit timeout (the DISCOVERY-suite precedent).
 */

import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { createHash } from 'node:crypto'
import { describe, expect, it } from 'vitest'
import { sha256 as libauthSha256 } from '@bitauth/libauth'
import { sha256 as nobleSha256 } from '@noble/hashes/sha2.js'
import {
  SLHDSA_A,
  SLHDSA_D,
  SLHDSA_H,
  SLHDSA_HP,
  SLHDSA_K,
  SLHDSA_LEN,
  SLHDSA_LEN1,
  SLHDSA_LEN2,
  SLHDSA_M,
  SLHDSA_N,
  SLHDSA_PUBKEY_SIZE,
  SLHDSA_SECKEY_SIZE,
  SLHDSA_SEED_SIZE,
  SLHDSA_SIG_SIZE,
  SLHDSA_W,
  slhKeygenSeeded,
  slhSign,
  slhVerify,
} from '@/lib/quantum-vault/slhdsa128s'

const hex = (h) => new Uint8Array(h.match(/../g).map((x) => parseInt(x, 16)))
const toHex = (b) => Array.from(b).map((x) => x.toString(16).padStart(2, '0')).join('')
const sha256Of = (b) => new Uint8Array(createHash('sha256').update(b).digest())
const sha256Hex = (b) => createHash('sha256').update(b).digest('hex')

const oracle = (name) =>
  readFileSync(join(process.cwd(), `tests/fixtures/quantum-vault/oracle/${name}`), 'utf8').trim()

/* Official NIST ACVP-Server `SLH-DSA-keyGen-FIPS205` tcId=1
 * (SLH-DSA-SHA2-128s, FIPS 205 Section 11.2 22-byte ADRS_c). */
const ACVP_SEED48 = hex(
  '173D04C938C1C36BF289C3C022D04B14' + // SK.seed
    '63AE23C41AA546DA589774AC20B745C4' + // SK.prf
    '0D794777914C99766827F0F09CA972BE' // PK.seed
)
const ACVP_PK_HEX = '0d794777914c99766827f0f09ca972be0162c10219d422adba1359e6aa65299c'
const ACVP_MSG32 = hex('0102030405060708090a0b0c0d0e0f101112131415161718191a1b1c1d1e1f20')
const ACVP_ADDRND = hex('aabbccddeeff00112233445566778899')
/* SHA256 of the official deterministic hedged signature over ACVP_MSG32 with
 * ACVP_ADDRND (cross-verified live byte-for-byte against @noble/post-quantum
 * by the upstream reference suite; pinned here as the SigGen known answer). */
const ACVP_SIG_SHA256 = 'e65c96de7b0be6b1a5ba5023c3673cc2dca5101e7e2c212bc37747564fd11b92'

/* The live upstream mainnet oracle components (see
 * tests/fixtures/quantum-vault/PROVENANCE.md — public chain data, blockchair pull
 * 2026-12-11, every pin verified on-chain). */
const hybridCompoundSig = hex(oracle('hybrid-push0-7922B.hex')) // 0x40 || schnorr64 || slhdsa7856 || 0x61
const hybridMid = hex(oracle('hybrid-push1-32B.hex'))
const hybridCompoundPk = hex(oracle('hybrid-push2-66B.hex')) // secp33 || 0x08 || slhdsa32
const escapeSig = hex(oracle('escape-push0-7856B.hex'))
const escapeMsgHash = hex(oracle('escape-push1-32B.hex')) // the 'HYB-MIG' full-TX digest
const escapePk = hex(oracle('escape-push2-32B.hex'))

describe('slhdsa128s — FIPS 205 parameter constants (SLH-DSA-SHA2-128s, Table 2)', () => {
  it('exports the exact standard parameter set', () => {
    expect([SLHDSA_N, SLHDSA_H, SLHDSA_D, SLHDSA_HP, SLHDSA_A, SLHDSA_K]).toEqual([16, 63, 7, 9, 12, 14])
    expect([SLHDSA_W, SLHDSA_LEN1, SLHDSA_LEN2, SLHDSA_LEN, SLHDSA_M]).toEqual([16, 32, 3, 35, 30])
    expect(SLHDSA_PUBKEY_SIZE).toBe(32)
    expect(SLHDSA_SECKEY_SIZE).toBe(64)
    expect(SLHDSA_SEED_SIZE).toBe(48)
    expect(SLHDSA_SIG_SIZE).toBe(7856)
  })

  it('rejects malformed seeds and secret keys', () => {
    const sk64 = hex(
      '173d04c938c1c36bf289c3c022d04b1463ae23c41aa546da589774ac20b745c4' + ACVP_PK_HEX
    )
    expect(() => slhKeygenSeeded(new Uint8Array(47))).toThrow(/48 bytes/)
    expect(() => slhSign(new Uint8Array(63), ACVP_MSG32)).toThrow(/64 bytes/)
    expect(() => slhSign(sk64, ACVP_MSG32, { ctx: new Uint8Array(256) })).toThrow(/255/)
  })
})

describe('slhdsa128s — the NIST ACVP tcId=1 known answers', () => {
  /* Stashed by the SigGen KAT test (tests run sequentially within a file) and
   * reused by the variants test — every SLH-DSA sign is multi-second, so the
   * suite minimizes total signing calls under full-suite load. */
  let hedgedKatSig

  it(
    'reproduces the official ACVP keyGen vector byte-exactly',
    () => {
      const kp = slhKeygenSeeded(ACVP_SEED48)
      expect(toHex(kp.publicKey)).toBe(ACVP_PK_HEX)
      // SK = SK.seed || SK.prf || PK.seed || PK.root (FIPS 205 §9.1 Figure 15).
      expect(toHex(kp.secretKey)).toBe(
        '173d04c938c1c36bf289c3c022d04b1463ae23c41aa546da589774ac20b745c4' + ACVP_PK_HEX
      )
    },
    120000
  )

  it(
    'reproduces the official deterministic hedged SigGen known answer and round-trips',
    () => {
      const kp = slhKeygenSeeded(ACVP_SEED48)
      const sig = slhSign(kp.secretKey, ACVP_MSG32, { addrnd: ACVP_ADDRND })
      hedgedKatSig = sig
      expect(sig.length).toBe(SLHDSA_SIG_SIZE)
      expect(sha256Hex(sig)).toBe(ACVP_SIG_SHA256)
      expect(slhVerify(kp.publicKey, sig, ACVP_MSG32)).toBe(true)
    },
    240000
  )

  it(
    'signs the deterministic variant reproducibly and diverges from the hedged one',
    () => {
      const kp = slhKeygenSeeded(ACVP_SEED48)
      const a = slhSign(kp.secretKey, ACVP_MSG32)
      const b = slhSign(kp.secretKey, ACVP_MSG32)
      expect(toHex(a)).toBe(toHex(b)) // opt_rand <- PK.seed: identical signatures
      expect(toHex(a)).not.toBe(toHex(hedgedKatSig)) // different randomizer R
      expect(slhVerify(kp.publicKey, a, ACVP_MSG32)).toBe(true)
    },
    420000
  )

  it(
    'binds the pure-mode context string into the signature (Algorithm 22 framing)',
    () => {
      const kp = slhKeygenSeeded(ACVP_SEED48)
      const ctx = new Uint8Array([0x61, 0x62, 0x63]) // "abc"
      const sigCtx = slhSign(kp.secretKey, ACVP_MSG32, { addrnd: ACVP_ADDRND, ctx })
      expect(sigCtx.length).toBe(SLHDSA_SIG_SIZE)
      expect(slhVerify(kp.publicKey, sigCtx, ACVP_MSG32, { ctx })).toBe(true)
      expect(slhVerify(kp.publicKey, sigCtx, ACVP_MSG32)).toBe(false) // empty-ctx must NOT verify it
      expect(sha256Hex(sigCtx)).not.toBe(ACVP_SIG_SHA256) // ctx changes M'
    },
    240000
  )
})

describe('slhdsa128s — the live upstream mainnet oracle (real on-chain signatures)', () => {
  it(
    'verifies the real mainnet HYBRID spend signature (msg = SHA256(mid))',
    () => {
      const slhSig = hybridCompoundSig.subarray(65, 7921) // strip 0x40 || schnorr64 (trailing 0x61 follows)
      expect(slhSig.length).toBe(SLHDSA_SIG_SIZE)
      const vaultPk = hybridCompoundPk.subarray(34, 66) // strip secp33 || 0x08
      expect(vaultPk.length).toBe(SLHDSA_PUBKEY_SIZE)
      expect(slhVerify(vaultPk, slhSig, sha256Of(hybridMid))).toBe(true)
      // The mid itself is NOT the SLH-DSA message — branch <1> feeds SHA256(mid).
      expect(slhVerify(vaultPk, slhSig, hybridMid)).toBe(false)
    },
    60000
  )

  it(
    'verifies the real mainnet Q-DAY ESCAPE signature (msg = the HYB-MIG digest directly)',
    () => {
      expect(escapeSig.length).toBe(SLHDSA_SIG_SIZE)
      expect(escapePk.length).toBe(SLHDSA_PUBKEY_SIZE)
      expect(slhVerify(escapePk, escapeSig, escapeMsgHash)).toBe(true)
      // The escape branch does NOT double-hash: SHA256(digest) must NOT verify.
      expect(slhVerify(escapePk, escapeSig, sha256Of(escapeMsgHash))).toBe(false)
    },
    60000
  )

  it('pins the 2-SHA-256 midstate technique: the 80/38 split is byte-identical to the one-shot hash and the cached prefix state is reuse-stable', () => {
    /* The F/PRF preimage is PK.seed(16) ‖ 0*48 ‖ ADRS_c(22) ‖ M(16) — the first
     * 80 bytes are the key-constant prefix (one complete SHA-256 block + 16
     * buffered zeros), the 38-byte tail varies per call. The signer caches the
     * prefix state (noble create/update once) and clones it per call; this pins
     * that the split == one-shot for random inputs and that the SAME cached
     * object yields identical results across repeated calls (clone isolation). */
    for (let t = 0; t < 20; t++) {
      const pkSeed = new Uint8Array(16)
      const tail = new Uint8Array(38)
      for (let i = 0; i < 16; i++) pkSeed[i] = (Math.random() * 256) | 0
      for (let i = 0; i < 38; i++) tail[i] = (Math.random() * 256) | 0
      const prefix = new Uint8Array(80)
      prefix.set(pkSeed, 0)
      const full = new Uint8Array(118)
      full.set(prefix)
      full.set(tail, 80)
      const oneShot = libauthSha256.hash(full)
      const cached = nobleSha256.create().update(prefix)
      const run = (t2) => {
        const h = cached.clone()
        h.update(t2)
        return h.digest()
      }
      expect(Buffer.from(run(tail))).toEqual(Buffer.from(oneShot))
      /* reuse stability: the same cached state must keep producing identical
       * digests (clone() must not mutate the source). */
      expect(Buffer.from(run(tail))).toEqual(Buffer.from(oneShot))
      expect(Buffer.from(run(tail))).toEqual(Buffer.from(oneShot))
    }
  })

  it('rejects tampered signatures, messages, and public keys', () => {
    const slhSig = hybridCompoundSig.subarray(65, 7921)
    const vaultPk = hybridCompoundPk.subarray(34, 66)
    const tampered = new Uint8Array(slhSig)
    tampered[4000] ^= 0x01
    expect(slhVerify(vaultPk, tampered, sha256Of(hybridMid))).toBe(false)
    expect(slhVerify(vaultPk, slhSig, sha256Of(new Uint8Array(32)))).toBe(false)
    const wrongPk = new Uint8Array(vaultPk)
    wrongPk[16] ^= 0x01
    expect(slhVerify(wrongPk, slhSig, sha256Of(hybridMid))).toBe(false)
    expect(slhVerify(vaultPk, slhSig.subarray(0, 7855), sha256Of(hybridMid))).toBe(false)
  })
})
