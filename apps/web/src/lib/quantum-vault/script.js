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
import { SLHDSA_SIG_SIZE } from './slhdsa128s.js'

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

// ---------------------------------------------------------------------------
// THE v5 TEMPLATE (upstream revision 5.0) — the 3-layer port under the public
// MIT grant (@mainnet_pat, 2026-12-12: "assume it is mit, will add later";
// the rev5.0 spec readme itself now declares MIT No Attribution, Last Edit
// 2026-12-14). Authored from the rev5.0 spec repo (tag rev5.0, commit 824e181
// — cloned at /Workspace/apecsdev/pqcash on this host) with every canonical
// module pinned SHA-256-exact against the upstream registry (verified by
// running their check verifier against our pinned libauth; see
// docs/PQVAULT-V5-MODULE-MAP.md §2 for the full anchor table + recipe).
//
// The 3-layer architecture (v5):
//   Layer 1 — prevout_b, the immutable 62-B P2SH shell: OP_DEPTH OP_1SUB
//     OP_IF (leader path: SHA256 pin of the router + <0> OP_DEFINE <0>
//     OP_INVOKE) OP_ELSE (follower path: the 2-iteration OP_BEGIN…OP_UNTIL
//     nSequence mutual-exclusion loop — followers are a fast-follow, NOT in
//     the v1 scope). NO self-pin preamble: the 69-B outpoint-pinned CDS
//     payload below replaces it.
//   Layer 2 — router_b, 69 B, branchless: commits to the 2-leaf Merkle root
//     SHA256(main_bh ‖ esc_bh) where bh = SHA256(SHA256(cds_body) ‖ SHA256(pk));
//     authenticates the PQ sig over the fixed 69-B payload
//     SHA256(spend_script) ‖ curr_txhash ‖ LE5(curr_vout) strictly BEFORE
//     invoking the spend_script (Fn <2>); trailing <1> for CLEANSTACK.
//   Layer 3 — the spend_script, chosen at spend time:
//     Mode 1 cs_cds_sighash (12 B, Fn <3>): BIP-143 with scriptCode = the
//       CONSTANT 12-B module, SIGHASH_UTXOS + CashTokens — TOKEN-AWARE on
//       every leg incl. the pure-PQ escape via a throwaway ephemeral secp
//       pair (the PQ sig is the only real authorization; Theorem 1).
//     Mode 2 sighash_builder (270 B, 'PQV-SH\x05\x00'): zero OP_CHECKSIG,
//       the secp256k1-deprecation-proof fallback (BCH-shaped for tokens:
//       the signer enforces the introspection refusal rule).
//
// Unlock wire shapes (bottom → top; the v5 compound_sig has NO trailing ht
// byte — the 0x40 length prefix IS the OP_SPLIT index):
//   hybrid  [secp_tx_sig, filler, compound_sig, compound_pk, spend_script,
//            <1>, esc_bh, hybrid_cds, router_b, prevout_b]
//   escape  [secp_tx_sig (Mode 1 only), filler, esc_sig, esc_pk, spend_script,
//            <0>, main_bh, slhdsa_cds, router_b, prevout_b]
// ---------------------------------------------------------------------------

/* v5 opcodes (bch-2026; values decoded from the upstream's compiled bytes). */
const OP_BEGIN = 0x65
const OP_UNTIL = 0x66
const OP_VERIFY = 0x69
const OP_EQUAL = 0x87
const OP_FROMALTSTACK = 0x6c
const OP_TOALTSTACK = 0x6b
const OP_DEPTH = 0x74
const OP_1SUB = 0x8c
const OP_ROT = 0x7b
const OP_ROLL = 0x7a
const OP_SWAP = 0x7c
const OP_MOD = 0x97
const OP_NUMEQUAL = 0x9c
const OP_RSHIFTNUM = 0x8e
const OP_INPUTSEQUENCENUMBER = 0xcb
const OP_OUTPOINTTXHASH = 0xc8
const OP_OUTPOINTINDEX = 0xc9
const OP_2 = 0x52
const OP_4 = 0x54
const OP_5 = 0x55
const OP_10 = 0x5a
const OP_16 = 0x60

/* The canonical v5 modules (compiled from the upstream template, hash-pinned
   below — public on-chain constants, same SHA-256 across every v5 vault). */
const CS_CDS_SIGHASH_HEX = '53798201409d527a7e78adbb'
const HYBRID_CDS_PREFIX_V5_HEX = '537a82637b01217f517f6b7c6b7b88517f7c760140887f82697b7b786cbb6c67777b7b68'
const SLHDSA_INIT_V5_HEX = '017704534c480f89077e7c7ea8607f75027c5e787e7604534c480e895d650178780150937e53797e7b7e7d7803534c487c7e898c7391667c037801007c7e7c7e03534c4889307b6b007b7b6c65607f6b7b76518e6b5297637c687e7c8b5279787e6c7d5480bc7e537a7ea8607f756c8291667577777704534c4810894c797602e0817c65517f7c765499817c5f8481937b937c829166758f7cbc01007e815c8d935379517e53797e0058807e6b537a01007e537a7e030000007e007b0123547a657c8c7d548d7f7c6b5479527951807e030000007e7c537a76548e6b609703534c487c7e8a7b7e6c7b6c7891666d75776c7c7ea8607f7504534c481189'
const SLHDSA_CDS_CORE_V5_HEX = '7b82766302b01e9d7c8201209d607f766b527a607f02600b7f6b6b52797e767b7e0200007e537a7ea87e0054807ea8011e7f757c000130807e7c01157f577f0201ff84bc01007e817c073fffffffffffff84bc01007e817bbc01007e81537901007e52795880bc7e53795480bc6e547c7e7e0058807e7b537e7b7e030000007e6c7b6b007c00547a029c00656e8e7652798d537a7c947b7b53795c8d93547a02d0007f6b607f577901007e53795480bc7e527a7ea8607f755779527a537a537a04534c48108a547a7c7e6c547a8b547a547a5c9452795e9c666d6d776c7c7ea8607f7500656c02c0027f6b0230027f6b5579527951807e54795880bc7e766b55795480bc527a547a04534c48118a6c5258807e6c557a537a04534c48108a7c8b527a76598e7d598d947c7276579c66757777776c756c8851676d6d0068'
const SIGHASH_BUILDER_HEX = '0b02f6037f7c01007ea87c7e53892001007e01217f7578c65880517e5279d058807e7c7e78cfa87e6c6c0149936b6b54891e01007e01217f7578cc5880517e5279d358807e7c7e78d2a87e6c0149936b5589c30129956b510120806b52012080c3658c76c878c955807e78cb55807e6c7c7e8202f603a063538a686b76ce8263548a677576c659806878c7a87e7b7c7e8202f603a063538a687c7391666cc3012a9558807e517ea87c6c58807e517ea87ec40129956b53012080c4658c76d18263558a677576cc59806878cda87e7b7c7e8202f603a063538a687c7391666c58807e517ea87e085051562d53480500c255807ec555807ec054807ec354807ec454807ec0c87ec0c955807e7c7ea8'

/** Mode 1 — the constant 12-B O(1) sighash gadget (Fn <3>, scriptCode pin). */
export const CS_CDS_SIGHASH = hexToBin(CS_CDS_SIGHASH_HEX)
/** The 36-B zero-OP_CHECKSIG (4 -> 3) hybrid CDS adapter. */
export const HYBRID_CDS_PREFIX_V5 = hexToBin(HYBRID_CDS_PREFIX_V5_HEX)
/** The 253-B stack-neutral 'SLH' registrar (v5's optimized form). */
export const SLHDSA_INIT_V5 = hexToBin(SLHDSA_INIT_V5_HEX)
/** The 317-B reusable strict-NULLFAIL SLH-DSA verifier core (v5's form). */
export const SLHDSA_CDS_CORE_V5 = hexToBin(SLHDSA_CDS_CORE_V5_HEX)
/** The 570-B 1-shot plug-in: slhdsa_init ‖ slhdsa_cds_core. */
export const SLHDSA_CDS_V5 = hexToBin(SLHDSA_INIT_V5_HEX + SLHDSA_CDS_CORE_V5_HEX)
/** The 607-B hybrid main-leg plug-in: OP_8 (the minimal <0x08> tag push) ‖
 * hybrid_cds_prefix ‖ slhdsa_cds — the first byte is the 1-byte OP_8 opcode
 * (0x58), exactly as the upstream template compiles `<0x08>`. */
export const HYBRID_CDS_V5 = hexToBin('58' + HYBRID_CDS_PREFIX_V5_HEX + SLHDSA_INIT_V5_HEX + SLHDSA_CDS_CORE_V5_HEX)
/** Mode 2 — the 270-B zero-OP_CHECKSIG 'PQV-SH\x05\x00' full-TX builder. */
export const SIGHASH_BUILDER = hexToBin(SIGHASH_BUILDER_HEX)

/** The upstream rev5.0 registry pins for the embedded v5 modules. */
export const MODULE_SHA256_V5 = {
  cs_cds_sighash: '64d013573f8e8b80992a4976d398f6e91119d128e22bad29d5b54b647b65d097',
  hybrid_cds_prefix: 'fdf19b761ebb5a29a1edff6e1d40a9c5024cfb21232dd0c3c317ed8a23c8bbb2',
  slhdsa_init: 'ef8bbab580a66adcab9895077ae96d2d56347ec4681f2d07e607307b47d959b8',
  slhdsa_cds_core: '09403295963bc086e4a873e239773bca8f43ec4158d9772c11a01f5fd3e2bf0c',
  slhdsa_cds: 'e184f0a42cfd1f1068a1af900fda0119bd558be5f5ee48b750adee0a218e4518',
  hybrid_cds: '0aabbbe6bd23699d02c7654f0be9f73134e01612bc413b3271f82695a7da55ed',
  sighash_builder: '248f0deb8fec9fbf8c8fac8fe5027d62eaf523ea844e74b832124c5fb653ac67',
}

/**
 * Verify every embedded v5 module against the upstream rev5.0 registry pins
 * (the same defense-in-depth as `checkModuleIntegrity`). Returns `true` or
 * throws with the mismatching pin.
 */
export const checkModuleIntegrityV5 = () => {
  const checks = [
    ['cs_cds_sighash', CS_CDS_SIGHASH],
    ['hybrid_cds_prefix', HYBRID_CDS_PREFIX_V5],
    ['slhdsa_init', SLHDSA_INIT_V5],
    ['slhdsa_cds_core', SLHDSA_CDS_CORE_V5],
    ['slhdsa_cds', SLHDSA_CDS_V5],
    ['hybrid_cds', HYBRID_CDS_V5],
    ['sighash_builder', SIGHASH_BUILDER],
  ]
  for (const [name, bytes] of checks) {
    const digest = sha256Hex(bytes)
    if (digest !== MODULE_SHA256_V5[name]) {
      throw new Error(`quantum-vault v5 module integrity failure: ${name} sha256 ${digest}`)
    }
  }
  return true
}

/* The immutable 62-B shell's fixed bytes (identical for every v5 vault). */
export const V5_SHELL_PREFIX_HEX = '748c6376a820'
export const V5_SHELL_SUFFIX_HEX = '880089008a67c06576c76bcb01188e60975a9c666c6c8768'
export const V5_SHELL_SIZE = 62
export const V5_ROUTER_B_SIZE = 69
export const REV3_REDEEM_SIZE = 317

/* The default spend-time VM-budget filler (the upstream default for both
   Profile-B Mode-1 legs: >3.5-sigma hash headroom at 850 B). Caps (upstream):
   Profile-B hybrid + Mode 2 sighash_builder F <= 916; L = 10,000 exact needs
   F = 1,052 (B escape). F is spend-time only — never committed at rest. */
export const V5_FILLER_BYTES = 850

/**
 * The v5 mini-Merkle leaf: bh = SHA256(SHA256(cds_body) ‖ SHA256(pk)) —
 * fixed-size regardless of key or plug-in length.
 */
export const v5BranchHash = (cdsBody, pk) =>
  sha256.hash(cat(sha256.hash(cdsBody), sha256.hash(pk)))

/** The hybrid main branch hash (cds_body = hybrid_cds, pk = the 66-B compound). */
export const v5MainBranchHash = (compoundPk) => v5BranchHash(HYBRID_CDS_V5, compoundPk)

/** The hidden escape branch hash (cds_body = slhdsa_cds, pk = the 32-B esc pk). */
export const v5EscapeBranchHash = (escPk) => v5BranchHash(SLHDSA_CDS_V5, escPk)

/** The router_b commitment: param_b_root = SHA256(main_bh ‖ esc_bh). */
export const v5ParamBRoot = (mainBh, escBh) => sha256.hash(cat(mainBh, escBh))

/**
 * Build router_b — the 69-B branchless Profile-B Layer-2 router:
 * `(Schnorr AND PQ_1) OR PQ_2` behind the 2-leaf Merkle root, the fixed
 * 69-B outpoint-pinned CDS payload authenticated strictly before `<2>`
 * spend_script invocation, trailing `<1>` for CLEANSTACK. Zero altstack.
 *
 * @param {Uint8Array} paramBRoot - the 32-B Merkle root (see v5ParamBRoot).
 */
export const buildRouterB = (paramBRoot) => {
  if (paramBRoot?.length !== 32) throw new Error(`paramBRoot must be 32 bytes, got ${paramBRoot?.length}`)
  return cat(
    // OP_DUP <1> OP_DEFINE OP_SHA256  (Fn <1> = the branch CDS body pin)
    Uint8Array.of(OP_DUP, OP_1, OP_DEFINE, OP_SHA256),
    // <4> OP_PICK OP_SHA256 OP_CAT OP_SHA256  (bh = SHA256(SHA256(cds) ‖ SHA256(pk)))
    Uint8Array.of(OP_4, OP_PICK, OP_SHA256, OP_CAT, OP_SHA256),
    // OP_ROT OP_DUP OP_SIZE OP_EQUALVERIFY OP_ROLL — the strict {0,1} branchless swap
    Uint8Array.of(OP_ROT, OP_DUP, OP_SIZE, OP_EQUALVERIFY, OP_ROLL),
    // OP_CAT OP_SHA256 <param_b_root> OP_EQUALVERIFY — the 2-leaf Merkle pin
    Uint8Array.of(OP_CAT, OP_SHA256),
    pushBytes(paramBRoot),
    Uint8Array.of(OP_EQUALVERIFY),
    // OP_DUP <2> OP_DEFINE OP_SHA256  (Fn <2> = the spend_script pin)
    Uint8Array.of(OP_DUP, OP_2, OP_DEFINE, OP_SHA256),
    // the fixed 69-B payload: SHA256(spend_script) ‖ curr_txhash ‖ LE5(curr_vout)
    Uint8Array.of(OP_INPUTINDEX, OP_OUTPOINTTXHASH, OP_CAT),
    Uint8Array.of(OP_INPUTINDEX, OP_OUTPOINTINDEX, OP_5, OP_NUM2BIN, OP_CAT),
    // OP_SWAP <1> OP_INVOKE OP_VERIFY — CDS-authenticate BEFORE spending
    Uint8Array.of(OP_SWAP, OP_1, OP_INVOKE, OP_VERIFY),
    // <2> OP_INVOKE <1> — run the signed spend_script; CLEANSTACK
    Uint8Array.of(OP_2, OP_INVOKE),
    Uint8Array.of(OP_1)
  )
}

/**
 * Build prevout_b — the immutable 62-B v5 outer shell (the P2SH redeemScript):
 * leader path SHA256-pins router_b (Fn <0> MAST) and the follower path runs
 * the 2-iteration nSequence mutual-exclusion loop (nibbles 27..24 == 0xA;
 * followers are a fast-follow — v1 emits single-input spends at 0xffffffff).
 *
 * @param {Uint8Array} routerB - the vault's 69-B router_b bytes.
 */
export const buildPrevoutB = (routerB) => {
  if (routerB?.length !== V5_ROUTER_B_SIZE) {
    throw new Error(`routerB must be ${V5_ROUTER_B_SIZE} bytes, got ${routerB?.length}`)
  }
  return cat(
    // OP_DEPTH OP_1SUB OP_IF OP_DUP OP_SHA256 <SHA256(router_b) (32B)>
    Uint8Array.of(OP_DEPTH, OP_1SUB, OP_IF, OP_DUP, OP_SHA256),
    pushBytes(sha256.hash(routerB)),
    // OP_EQUALVERIFY <0> OP_DEFINE <0> OP_INVOKE — the MASTed leader router
    Uint8Array.of(OP_EQUALVERIFY, OP_0, OP_DEFINE, OP_0, OP_INVOKE),
    // OP_ELSE OP_INPUTINDEX — the follower path (nSequence nibble 6 == 0xA)
    Uint8Array.of(OP_ELSE, OP_INPUTINDEX, OP_BEGIN),
    // OP_DUP OP_UTXOBYTECODE OP_TOALTSTACK OP_INPUTSEQUENCENUMBER <24> OP_RSHIFTNUM
    Uint8Array.of(OP_DUP, OP_UTXOBYTECODE, OP_TOALTSTACK, OP_INPUTSEQUENCENUMBER),
    pushScriptNum(24),
    // <16> OP_MOD <10> OP_NUMEQUAL OP_UNTIL — self != 0xA and leader == 0xA
    Uint8Array.of(OP_RSHIFTNUM, OP_16, OP_MOD, OP_10, OP_NUMEQUAL, OP_UNTIL),
    // OP_FROMALTSTACK OP_FROMALTSTACK OP_EQUAL OP_ENDIF
    Uint8Array.of(OP_FROMALTSTACK, OP_FROMALTSTACK, OP_EQUAL, OP_ENDIF)
  )
}

/** The non-malleable spend-time filler check: `<0> <F> OP_NUM2BIN OP_EQUALVERIFY`. */
const v5FillerCheck = (fillerBytes) => fillerBytes > 0
  ? cat(Uint8Array.of(OP_0), pushScriptNum(fillerBytes), Uint8Array.of(OP_NUM2BIN, OP_EQUALVERIFY))
  : new Uint8Array(0)

/**
 * Build the Mode-1 spend_script (cs_cds_sighash): the O(1) token-aware sighash
 * gadget — `filler_check ‖ mid ‖ ht ‖ secp_pk ‖ cs_cds_sighash ‖ <3> OP_DEFINE
 * <3> OP_INVOKE` (92 B at F=850).
 *
 * - `mid` = SHA256(BIP143 preimage with scriptCode = cs_cds_sighash, ht).
 * - `secpPk` — the REAL secp pk (hybrid) or the fresh throwaway P_eph (escape).
 * - `ht` — 0x61 (SIGHASH_ALL|FORKID|SIGHASH_UTXOS) keeps every leg token-aware.
 *
 * @param {object} params
 * - `mid` (32 B), `ht` (1 B sighash byte), `secpPk` (33 B), `fillerBytes`.
 */
export const buildCsCdsSpendScript = ({
  mid,
  ht = 0x61,
  secpPk,
  fillerBytes = V5_FILLER_BYTES,
}) => {
  if (mid?.length !== 32) throw new Error(`mid must be 32 bytes, got ${mid?.length}`)
  if (secpPk?.length !== 33) throw new Error(`secpPk must be 33 bytes, got ${secpPk?.length}`)
  if (!Number.isInteger(ht) || ht < 0 || ht > 255) throw new Error(`ht must be a byte, got ${ht}`)
  return cat(
    v5FillerCheck(fillerBytes),
    pushBytes(mid),
    pushBytes(Uint8Array.of(ht)),
    pushBytes(secpPk),
    pushBytes(CS_CDS_SIGHASH),
    Uint8Array.of(OP_3, OP_DEFINE, OP_3, OP_INVOKE)
  )
}

/**
 * Build the Mode-2 spend_script (sighash_builder): the zero-OP_CHECKSIG
 * fallback — `filler_check ‖ sighash_builder ‖ <digest> OP_EQUALVERIFY`
 * (310 B at F = 850). The 270-B builder rides INLINE as executable bytecode
 * (NOT a data push — it IS the script; unlike Mode 1's cs_cds_sighash there is
 * no OP_DEFINE/OP_INVOKE wrapper: the builder executes in place).
 *
 * - `digest` = the 'PQV-SH\x05\x00' SHA256-S16 commitment (see vault-tx.js).
 * - The signer MUST enforce the CashTokens introspection refusal rule off-chain.
 */
export const buildSighashBuilderSpendScript = ({
  digest,
  fillerBytes = V5_FILLER_BYTES,
}) => {
  if (digest?.length !== 32) throw new Error(`digest must be 32 bytes, got ${digest?.length}`)
  return cat(
    v5FillerCheck(fillerBytes),
    SIGHASH_BUILDER,
    pushBytes(digest),
    Uint8Array.of(OP_EQUALVERIFY)
  )
}

/**
 * The v5 hybrid (<1>) unlocking scriptSig, bottom → top:
 * `[secp_tx_sig, filler, compound_sig, compound_pk, spend_script, <1>,
 * esc_bh, hybrid_cds, router_b, prevout_b]` — 9,780 B at F=850 (the
 * upstream-pinned Profile-B Mode-1 wire shape).
 *
 * - `secpTxSig` — 64-B Schnorr over SHA256(mid) (satisfies BOTH the CS and
 *   the CDS check inside cs_cds_sighash) — Mode 1 only; pass null/undefined
 *   for the Mode-2 (sighash_builder) hybrid, which runs zero OP_CHECKSIG.
 * - `compoundSig` — 0x40 ‖ Schnorr(64 B over SHA256(signed_msg)) ‖ SLH-DSA
 *   (7,856 B over the raw 69-B signed_msg) — NO trailing ht byte in v5.
 * - `spendScript` — buildCsCdsSpendScript output (Mode 1) or the Mode-2 form.
 * - `escBranchHash` — the sibling (sel = 1 leaf) = v5EscapeBranchHash(esc_pk).
 */
export const buildV5HybridUnlockScript = ({
  secpTxSig,
  compoundSig,
  compoundPk,
  spendScript,
  escBranchHash,
  routerB,
  prevoutB,
  fillerBytes = V5_FILLER_BYTES,
}) => {
  if (secpTxSig !== null && secpTxSig !== undefined && secpTxSig?.length !== 64) {
    throw new Error(`secpTxSig must be 64 bytes, got ${secpTxSig?.length}`)
  }
  if (compoundSig?.length !== 1 + 64 + SLHDSA_SIG_SIZE || compoundSig[0] !== 0x40) {
    throw new Error(`compoundSig must be 0x40 ‖ 64-B Schnorr ‖ ${SLHDSA_SIG_SIZE}-B SLH-DSA (${1 + 64 + SLHDSA_SIG_SIZE} bytes), got ${compoundSig?.length}`)
  }
  if (compoundPk?.length !== 66) throw new Error(`compoundPk must be 66 bytes, got ${compoundPk?.length}`)
  if (routerB?.length !== V5_ROUTER_B_SIZE) throw new Error(`routerB must be ${V5_ROUTER_B_SIZE} bytes`)
  if (prevoutB?.length !== V5_SHELL_SIZE) throw new Error(`prevoutB must be ${V5_SHELL_SIZE} bytes`)
  return cat(
    ...(secpTxSig ? [pushBytes(secpTxSig)] : []),
    ...(fillerBytes > 0 ? [pushBytes(new Uint8Array(fillerBytes))] : []),
    pushBytes(compoundSig),
    pushBytes(compoundPk),
    pushBytes(spendScript),
    Uint8Array.of(OP_1),
    pushBytes(escBranchHash),
    pushBytes(HYBRID_CDS_V5),
    pushBytes(routerB),
    pushBytes(prevoutB)
  )
}

/**
 * The v5 escape (<0>) unlocking scriptSig, bottom → top:
 * `[(secp_tx_sig), filler, esc_sig, esc_pk, spend_script, <0>, main_bh,
 * slhdsa_cds, router_b, prevout_b]`.
 *
 * - `secpTxSig` — pass the 64-B ephemeral Schnorr for Mode 1 (P_eph, discarded
 *   after signing — classical TXID non-malleability); pass null/undefined for
 *   Mode 2 (zero OP_CHECKSIG).
 * - `escSig` — 7,856-B SLH-DSA over the raw 69-B signed_msg.
 * - `mainBranchHash` — the sibling (sel = 0 leaf) = v5MainBranchHash(compound_pk).
 */
export const buildV5EscapeUnlockScript = ({
  secpTxSig = null,
  escSig,
  escPk,
  spendScript,
  mainBranchHash,
  routerB,
  prevoutB,
  fillerBytes = V5_FILLER_BYTES,
}) => {
  if (secpTxSig !== null && secpTxSig !== undefined && secpTxSig?.length !== 64) {
    throw new Error(`secpTxSig must be 64 bytes, got ${secpTxSig?.length}`)
  }
  if (escSig?.length !== SLHDSA_SIG_SIZE) throw new Error(`escSig must be ${SLHDSA_SIG_SIZE} bytes, got ${escSig?.length}`)
  if (escPk?.length !== 32) throw new Error(`escPk must be 32 bytes, got ${escPk?.length}`)
  if (mainBranchHash?.length !== 32) throw new Error(`mainBranchHash must be 32 bytes, got ${mainBranchHash?.length}`)
  if (routerB?.length !== V5_ROUTER_B_SIZE) throw new Error(`routerB must be ${V5_ROUTER_B_SIZE} bytes`)
  if (prevoutB?.length !== V5_SHELL_SIZE) throw new Error(`prevoutB must be ${V5_SHELL_SIZE} bytes`)
  return cat(
    ...(secpTxSig ? [pushBytes(secpTxSig)] : []),
    ...(fillerBytes > 0 ? [pushBytes(new Uint8Array(fillerBytes))] : []),
    pushBytes(escSig),
    pushBytes(escPk),
    pushBytes(spendScript),
    Uint8Array.of(OP_0),
    pushBytes(mainBranchHash),
    pushBytes(SLHDSA_CDS_V5),
    pushBytes(routerB),
    pushBytes(prevoutB)
  )
}

/**
 * Detect a vault redeemScript's template: 'rev3' (the shipped 317-B
 * prevout_0), 'v5' (the 62-B shell), or null (unknown). The store's spend
 * dispatch and the migration (re-key across the template boundary) key off
 * this — a v5 vault is 62 B with the exact shell prefix; anything 317 B is
 * the legacy template; nothing else is ours.
 */
export const detectVaultTemplate = (redeem) => {
  if (!redeem?.length) return null
  if (redeem.length === REV3_REDEEM_SIZE) return 'rev3'
  if (redeem.length === V5_SHELL_SIZE && toHex(redeem.subarray(0, 6)) === V5_SHELL_PREFIX_HEX) return 'v5'
  return null
}
