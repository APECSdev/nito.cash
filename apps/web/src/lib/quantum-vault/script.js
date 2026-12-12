// apps/web/src/lib/quantum-vault/script.js
//
// The PQAI vault script builders — the rev3.1 "Universal Hybrid + Q-Day Escape"
// P2SH wrapper (scheme 100'), authored CLEAN-ROOM from the published pqcash
// paper (bitcoincashresearch.org/t/2745, rev 3.1) + FIPS 205, pinned BYTE-EXACT
// against the committed mainnet byte-oracle (apps/web/tests/fixtures/quantum-vault/).
// The four canonical modules below are PUBLIC ON-CHAIN artifacts — universal
// constants with the same SHA-256 across every UTXO and contract per the
// paper's Canonical Module Registry — extracted from the oracle fixtures, NOT
// vendored source (the pqcash/pq-vault repos ship without a license).
//
// The wrapper (paper structure, verified against the on-chain bytes):
//   prevout_0 (317 B) = a 12-B self-pinning preamble (P2SH32 `aa20` default /
//   P2SH20 `a914` — binds the signed redeemScript to the exact UTXO locking
//   bytecode via OP_ACTIVEBYTECODE) + a strict-{0,1} branch router that closes
//   BCH's non-MINIMALIF gap in 3 bytes (OP_DUP OP_SIZE OP_EQUALVERIFY — the
//   only byte strings equal to their own length are "" and 0x01):
//     <1> hybrid branch: non-malleable filler check (OP_0 <F> OP_NUM2BIN),
//       SHA256 pin + OP_DEFINE of the lazy 'HYB-CDS' verifier body, HASH256 pin
//       of the 66-B compound pk, the 1-B PQ tag (OP_8 = 0x08 SLH-DSA-128s),
//       the 56-B hybrid_prefix inline (OP_CHECKSIGVERIFY the strict 64-B Schnorr
//       over the full redeemScript + OP_CHECKDATASIGVERIFY the same signature
//       over mid + emit M = SHA256(mid)), then OP_INVOKE 'HYB-CDS' -> [valid].
//     <0> escape branch: filler check, SHA256 pin + OP_TUCK OP_DEFINE OP_INVOKE
//       of 'ESC-BLD' (the 118-B 'HYB-MIG\x02' full-TX commitment builder, zero
//       OP_CHECKSIG), <3> OP_PICK OP_EQUALVERIFY the computed digest against
//       the pushed esc_msg_hash, SHA256 pin + OP_DEFINE of 'ESC-CDS', HASH256
//       pin of the 32-B escape pk, OP_INVOKE 'ESC-CDS' -> [valid].
//   Both PQ legs are strict-NULLFAIL (an empty signature soft-fails to <0>, any
//   non-empty invalid signature aborts); the escape key (a hidden second
//   SLH-DSA keypair) is never revealed on normal spends.
//
// Empirical wire facts (pinned by the spec against the live mainnet txs):
//   hybrid unlock  [compound_sig, mid, compound_pk, main_cds_body, (filler), <1>]
//   escape unlock  [esc_sig, esc_msg_hash, esc_pk, esc_cds_body, escape_builder, (filler), <0>]
//   compound_pk    secp_pk(33) || 0x08 || slhdsa_pk(32)  (66 B)
//   compound_sig   0x40 || schnorr64 || slhdsa7856 || ht(1)   (ht = the sighash byte)
//   hybrid PQ msg  M = SHA256(mid); escape PQ msg = the builder digest AS-IS.

import {
  hash160,
  hash256,
  sha256,
} from '@bitauth/libauth'

// ---------------------------------------------------------------------------
// Opcode table (byte values disassembled from the on-chain oracle bytes).
// ---------------------------------------------------------------------------
const OP_ACTIVEBYTECODE = 0xc1
const OP_CAT = 0x7e
const OP_CHECKDATASIGVERIFY = 0xbb
const OP_CHECKSIGVERIFY = 0xad
const OP_DEFINE = 0x89
const OP_DUP = 0x76
const OP_ELSE = 0x67
const OP_ENDIF = 0x68
const OP_EQUALVERIFY = 0x88
const OP_HASH160 = 0xa9
const OP_HASH256 = 0xaa
const OP_IF = 0x63
const OP_INPUTINDEX = 0xc0
const OP_INVOKE = 0x8a
const OP_NUM2BIN = 0x80
const OP_NUMEQUALVERIFY = 0x9d
const OP_PICK = 0x79
const OP_SHA256 = 0xa8
const OP_SIZE = 0x82
const OP_TUCK = 0x7d
const OP_UTXOBYTECODE = 0xc7
const OP_0 = 0x00
const OP_1 = 0x51
const OP_3 = 0x53

/** Reserved 7-byte function IDs (the paper's Function Registry). */
const FN_HYB_CDS = [0x48, 0x59, 0x42, 0x2d, 0x43, 0x44, 0x53] // 'HYB-CDS'
const FN_ESC_BLD = [0x45, 0x53, 0x43, 0x2d, 0x42, 0x4c, 0x44] // 'ESC-BLD'
const FN_ESC_CDS = [0x45, 0x53, 0x43, 0x2d, 0x43, 0x44, 0x53] // 'ESC-CDS'

// ---------------------------------------------------------------------------
// Canonical modules — public on-chain constants (the paper's registry), with
// their universal SHA-256 pins. Extracted from the committed byte-oracle.
// ---------------------------------------------------------------------------
const hexToBin = (hex) => Uint8Array.from(hex.match(/../g).map((b) => parseInt(b, 16)))
const toHex = (bytes) => Buffer.from(bytes).toString('hex')
const sha256Hex = (bytes) => toHex(sha256.hash(bytes))

const HYBRID_PREFIX_HEX = '6b7b82637c01217f517f7c6c886b7c517f7c01408801407f828c76697f7c6b787c7e5279ad52798201209d527abba86c7c6c676c757b7b68'
const SLHDSA_INIT_HEX = '017704534c480f89077e7c7ea8607f75027c5e787e7604534c480e895d650178780150937e53797e7b7e7d7803534c487c7e898c7391667c037801007c7e7c7e04534c48008942537a7c537a537a537a51657c607f6b537a76518e7d518d947c6b537a7b7b637c687e6c5479537951807e785480bc7e7b7ea8607f756c537a8b765579a0666d77777704534c4810894c8f7602e0816b60658c7d7f765499817c5f8481936c936b7c739166756c8f548d5280bc7ebc01007e815379517e53797e0058807e6b537a01007e537a7e030000007e007200028c00655279788e7652798d547a7c947b7b547a607f6b5679557951807e030000007e7c7b03534c487c51807e8a547a7c7e6c537a547a8b547a54947801239c666d6d776c7c7ea8607f7504534c481189'
const SLHDSA_CDS_CORE_HEX = '7b82766302b01e9d7c8201209d607f766b527a607f02600b7f6b6b52797e767b7e0200007e537a7ea87e0054807ea8011e7f757c000130807e7c01157f577f0201ff84bc01007e817c073fffffffffffff84bc01007e817bbc01007e81537901007e52795880bc7e53795480bc6e547c7e7e0058807e7b537e7b7e030000007e6c7b6b007c00547a029c00656e8e7652798d537a7c947b7b53795c8d93547a02d0007f6b607f577901007e53795480bc7e527a7ea8607f755779527a537a537a5c04534c48108a547a7c7e6c547a8b547a547a5c9452795e9c666d6d776c7c7ea8607f7500656c02c0027f6b0230027f6b5579527951807e54795880bc7e766b55795480bc527a547a04534c48118a6c5258807e6c557a537a5904534c48108a7c8b527a76598e7d598d947c7276579c66757777776c756c8851676d6d0068'
const ESCAPE_BUILDER_HEX = '00c3658c7c78c87e78c955807e78c658807e78cb55807e78d058807e78c7a87e78cea87e78cfa87ea87c73916600c4658c7c78cc58807e78d358807e78cda87e78d1a87e78d2a87ea87c7391667e084859422d4d494702c255807ec555807ec054807ec354807ec454807ec0c87ec0c955807e7c7ea8'

/** The 56-B scheme-agnostic (4 -> 3) CS + CDS Schnorr prefix. */
export const HYBRID_PREFIX = hexToBin(HYBRID_PREFIX_HEX)
/** The 294-B stack-neutral (0 -> 0) registrar for the 'SLH'||0x00..0x11 helpers. */
export const SLHDSA_INIT = hexToBin(SLHDSA_INIT_HEX)
/** The 319-B reusable (3 -> 1) strict-NULLFAIL SLH-DSA verifier core. */
export const SLHDSA_CDS_CORE = hexToBin(SLHDSA_CDS_CORE_HEX)
/** The 613-B 1-shot plug-in: slhdsa_init || slhdsa_cds_core. */
export const SLHDSA_CDS_BODY = hexToBin(SLHDSA_INIT_HEX + SLHDSA_CDS_CORE_HEX)
/** The 118-B pure (0 -> 1) 'HYB-MIG\x02' full-TX commitment builder. */
export const ESCAPE_BUILDER = hexToBin(ESCAPE_BUILDER_HEX)

/** Registry SHA-256 pins (the paper's Canonical Module Registry). */
export const MODULE_SHA256 = {
  hybrid_prefix: '17ebc58c78af740a5226a809a2b882c8f021cfbd31e7dffd74283b5a4e0d002a',
  slhdsa_init: '76894a2a1b554bc360ed5c1a100cd988e52538217196af13b5775f6fbe6f0ee7',
  slhdsa_cds_core: 'd4236ef48ad5dd6694202fe5dbbc0b330607b11dbc5e8915a7aef8bb46071663',
  slhdsa_cds_body: '8ecc835c00c712cdccd365813294507f90388f3a255c30a486b23dd2f44b5b37',
  escape_builder: '6c7e005a07012b0720fe2e08c1a928c0f50fc493c1e20fdba286e17bb76931ba',
  verifier_body: '2f90d80d4f4a6c42c112c73e73c9521b40cd0aacb52d8dbf10f813c998bf1b24',
}

/**
 * Verify every embedded module against the registry pins (defense in depth —
 * a corrupted constant can never build a spendable-looking script).
 * Returns `true` or throws with the mismatching pin.
 */
export const checkModuleIntegrity = () => {
  const checks = [
    ['hybrid_prefix', HYBRID_PREFIX],
    ['slhdsa_init', SLHDSA_INIT],
    ['slhdsa_cds_core', SLHDSA_CDS_CORE],
    ['slhdsa_cds_body', SLHDSA_CDS_BODY],
    ['escape_builder', ESCAPE_BUILDER],
  ]
  for (const [name, bytes] of checks) {
    const digest = sha256Hex(bytes)
    if (digest !== MODULE_SHA256[name]) {
      throw new Error(`quantum-vault module integrity failure: ${{ name }} sha256 ${digest}`)
    }
  }
  return true
}

// ---------------------------------------------------------------------------
// Push encoders (the on-chain wire forms: minimal push selection).
// ---------------------------------------------------------------------------
const pushBytes = (bytes) => {
  const n = bytes.length
  if (n === 0) return Uint8Array.of(OP_0)
  if (n <= 75) return Uint8Array.of(n, ...bytes)
  if (n <= 255) return Uint8Array.of(0x4c, n, ...bytes) // OP_PUSHDATA1
  if (n <= 65535) return Uint8Array.of(0x4d, n & 0xff, n >> 8, ...bytes) // OP_PUSHDATA2
  return Uint8Array.of(0x4e, n & 0xff, (n >> 8) & 0xff, (n >> 16) & 0xff, (n >>> 24) & 0xff, ...bytes)
}
// Minimal ScriptNum encoding (BCH sign-magnitude little-endian): 800 -> 0x2003.
const scriptNumber = (n) => {
  if (n === 0) return new Uint8Array(0)
  const bytes = []
  let v = n
  while (v > 0) { bytes.push(v & 0xff); v = Math.floor(v / 256) }
  // a set sign bit in the most-significant byte needs an explicit 0x00 pad
  if (bytes[bytes.length - 1] & 0x80) bytes.push(0x00)
  return Uint8Array.from(bytes)
}
const pushScriptNum = (n) => pushBytes(scriptNumber(n))
const cat = (...parts) => {
  const total = parts.reduce((a, p) => a + p.length, 0)
  const out = new Uint8Array(total)
  let off = 0
  for (const p of parts) { out.set(p, off); off += p.length }
  return out
}

// ---------------------------------------------------------------------------
// prevout_0 — the 317-B Universal Hybrid + Q-Day Escape router.
// ---------------------------------------------------------------------------

/**
 * The 12-B self-pinning preamble: `<aa20|a914> OP_ACTIVEBYTECODE OP_HASH256|OP_HASH160
 * <87> OP_CAT OP_CAT OP_INPUTINDEX OP_UTXOBYTECODE OP_EQUALVERIFY` — re-derives
 * the expected UTXO locking bytecode from the ACTIVE redeemScript and asserts
 * it against the input's actual lock (binds the signed scriptCode to the exact
 * UTXO; also Double-Spend-Proof-ready self-pinning per the paper).
 */
export const buildSelfPinPreamble = (lockingType = 'p2sh32') =>
  lockingType === 'p2sh20'
    ? cat(Uint8Array.of(0x02, 0xa9, 0x14), Uint8Array.of(OP_ACTIVEBYTECODE, OP_HASH160),
        Uint8Array.of(0x01, 0x87), Uint8Array.of(OP_CAT, OP_CAT, OP_INPUTINDEX, OP_UTXOBYTECODE, OP_EQUALVERIFY))
    : cat(Uint8Array.of(0x02, 0xaa, 0x20), Uint8Array.of(OP_ACTIVEBYTECODE, OP_HASH256),
        Uint8Array.of(0x01, 0x87), Uint8Array.of(OP_CAT, OP_CAT, OP_INPUTINDEX, OP_UTXOBYTECODE, OP_EQUALVERIFY))

/**
 * Build prevout_0 — the 317-B Universal Hybrid + Q-Day Escape P2SH router.
 *
 * @param params
 * - `lockingType` — 'p2sh32' (default, 128-bit PQ) or 'p2sh20' (sole-owner
 *   legacy compatibility; identical size + VM cost, only the 12-B preamble
 *   and the output-lock hash differ).
 * - `compoundPkHash` — 32-B HASH256 of the 66-B hybrid compound pk
 *   (secp_pk || 0x08 || slhdsa_pk) for this vault.
 * - `escPkHash` — 32-B HASH256 of the 32-B escape SLH-DSA pk (PK.seed||PK.root).
 * - `pqTag` — the 1-B CHIP-2026-06 scheme tag (0x08 = SLH-DSA-SHA2-128s).
 * - `mainCdsBody` / `escCdsBody` — the (3 -> 1) strict-NULLFAIL PQ verifier
 *   bodies (default: the canonical SLH-DSA plug-in, both branches).
 * - `escBuilder` — the (0 -> 1) full-TX commitment builder (default: the
 *   canonical 118-B 'HYB-MIG\x02').
 * - `mainFillerBytes` / `escFillerBytes` — the non-malleable VM-budget filler
 *   sizes (default 800 each; 0 omits the filler checks -> the 305-B blank form).
 */
export const buildPrevout0 = ({
  lockingType = 'p2sh32',
  compoundPkHash,
  escPkHash,
  pqTag = 0x08,
  mainCdsBody = SLHDSA_CDS_BODY,
  escCdsBody = SLHDSA_CDS_BODY,
  escBuilder = ESCAPE_BUILDER,
  mainFillerBytes = 800,
  escFillerBytes = 800,
} = {}) => {
  if (compoundPkHash?.length !== 32) throw new Error('compoundPkHash must be 32 bytes (HASH256 of the 66-B compound pk)')
  if (escPkHash?.length !== 32) throw new Error('escPkHash must be 32 bytes (HASH256 of the 32-B escape pk)')

  // strict {0, 1} selector check: only "" and 0x01 equal their own length.
  const selectorCheck = Uint8Array.of(OP_DUP, OP_SIZE, OP_EQUALVERIFY, OP_IF)

  // <0> <F> OP_NUM2BIN — regenerate the all-zero F-byte filler from zero.
  const fillerCheck = (fillerBytes) => fillerBytes > 0
    ? cat(Uint8Array.of(OP_0), pushScriptNum(fillerBytes), Uint8Array.of(OP_NUM2BIN, OP_EQUALVERIFY))
    : new Uint8Array(0)

  // OP_DUP OP_SHA256 <32> OP_EQUALVERIFY — the canonical-module pin.
  const pinSha256 = (bytes) => cat(Uint8Array.of(OP_DUP, OP_SHA256), pushBytes(sha256.hash(bytes)), Uint8Array.of(OP_EQUALVERIFY))
  // OP_DUP OP_HASH256 <32> OP_EQUALVERIFY — the P2PKH32 key pin.
  const pinHash256 = (hash) => cat(Uint8Array.of(OP_DUP, OP_HASH256), pushBytes(hash), Uint8Array.of(OP_EQUALVERIFY))
  const define = (fnId) => cat(pushBytes(fnId), Uint8Array.of(OP_DEFINE))
  const invoke = (fnId) => cat(pushBytes(fnId), Uint8Array.of(OP_INVOKE))

  // the 1-B PQ tag push: 0x01..0x10 use the OP_N small-int opcodes (1 byte).
  const tagPush = (pqTag >= 1 && pqTag <= 16)
    ? Uint8Array.of(0x50 + pqTag)
    : pushBytes(Uint8Array.of(pqTag))

  return cat(
    buildSelfPinPreamble(lockingType),
    selectorCheck,
    // hybrid branch (<1>): filler, MAST body, compound-pk pin, tag, prefix, invoke
    fillerCheck(mainFillerBytes),
    pinSha256(mainCdsBody),
    define(FN_HYB_CDS),
    pinHash256(compoundPkHash),
    tagPush,
    HYBRID_PREFIX,
    invoke(FN_HYB_CDS),
    Uint8Array.of(OP_ELSE),
    // escape branch (<0>): filler, builder pin + tuck/define/invoke, digest check,
    // MAST body, esc-pk pin, invoke
    fillerCheck(escFillerBytes),
    pinSha256(escBuilder),
    pushBytes(FN_ESC_BLD), Uint8Array.of(OP_TUCK, OP_DEFINE, OP_INVOKE),
    Uint8Array.of(OP_3, OP_PICK, OP_EQUALVERIFY),
    pinSha256(escCdsBody),
    define(FN_ESC_CDS),
    pinHash256(escPkHash),
    invoke(FN_ESC_CDS),
    Uint8Array.of(OP_ENDIF)
  )
}

// ---------------------------------------------------------------------------
// Unlocking scriptSigs (the wire forms from the paper's byte-breakdown table).
// ---------------------------------------------------------------------------

/**
 * The hybrid (<1>) unlocking scriptSig, bottom-to-top:
 * [compound_sig, mid, compound_pk, main_cds_body, (filler), <1>, redeemScript].
 * `fillerBytes` must equal the router's `mainFillerBytes` (the router
 * re-derives the all-zero filler and compares byte-for-byte).
 */
export const buildHybridUnlockScript = ({
  compoundSig,
  mid,
  compoundPk,
  cdsBody = SLHDSA_CDS_BODY,
  fillerBytes = 800,
  router,
}) => cat(
  pushBytes(compoundSig),
  pushBytes(mid),
  pushBytes(compoundPk),
  pushBytes(cdsBody),
  ...(fillerBytes > 0 ? [pushBytes(new Uint8Array(fillerBytes))] : []),
  Uint8Array.of(OP_1),
  pushBytes(router)
)

/**
 * The escape (<0>) unlocking scriptSig, bottom-to-top:
 * [esc_sig, esc_msg_hash, esc_pk, esc_cds_body, escape_builder, (filler), <0>, redeemScript].
 * `escMsgHash` is the 'HYB-MIG\x02' digest the builder recomputes from the
 * final transaction and the router pins via <3> OP_PICK OP_EQUALVERIFY — the
 * escape signer must compute it AFTER the transaction is fully assembled.
 */
export const buildEscapeUnlockScript = ({
  escSig,
  escMsgHash,
  escPk,
  escCdsBody = SLHDSA_CDS_BODY,
  escBuilder = ESCAPE_BUILDER,
  fillerBytes = 800,
  router,
}) => cat(
  pushBytes(escSig),
  pushBytes(escMsgHash),
  pushBytes(escPk),
  pushBytes(escCdsBody),
  pushBytes(escBuilder),
  ...(fillerBytes > 0 ? [pushBytes(new Uint8Array(fillerBytes))] : []),
  Uint8Array.of(OP_0),
  pushBytes(router)
)

// ---------------------------------------------------------------------------
// The vault output locks (what funders pay to).
// ---------------------------------------------------------------------------

/**
 * The vault's locking bytecode: P2SH32 `aa20 <HASH256(router)> 87` (35 B,
 * default) or P2SH20 `a914 <HASH160(router)> 87` (23 B, sole-owner legacy
 * compatibility). The router's self-pinning preamble asserts this exact form.
 */
export const buildVaultOutputLock = (router, lockingType = 'p2sh32') =>
  lockingType === 'p2sh20'
    ? cat(Uint8Array.of(0xa9, 0x14), hash160(router), Uint8Array.of(0x87))
    : cat(Uint8Array.of(0xaa, 0x20), hash256(router), Uint8Array.of(0x87))

/** Convenience: the live mainnet oracle vault's router params (aebd17ed…'s vault). */
export const ORACLE_VAULT = {
  lockingType: 'p2sh32',
  compoundPkHash: hexToBin('f1323675b185d80d7dbf553a695dbb9c7497314b45ce494425d4924a445994c1'),
  escPkHash: hexToBin('3d7393bd64755aea12cb55eac6f15e038a6b698c12180e1ca880acdb205e71e0'),
  pqTag: 0x08,
}
