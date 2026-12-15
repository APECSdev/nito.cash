// apps/web/src/lib/quantum-vault/vault-tx.js
//
// The PQAI vault transaction builders — vault CREATE/FUND, the hybrid
// WITHDRAW, and the pure-PQ Q-DAY ESCAPE — authored clean-room from the
// pqcash paper (bitcoincashresearch.org/t/2745 rev 3.1, "Universal Hybrid"
// sections + the plug-in contract) with every signing convention pinned
// byte-exact against the live mainnet oracle (tests/fixtures/quantum-vault/:
// fund efe37f6a…, hybrid spend aebd17ed…, escape 265b690d…).
//
// THE SIGNING MODEL (all three facts verified against the live spends):
// - The hybrid leg signs with sighash type 0x61 = SIGHASH_ALL|FORKID|SIGHASH_UTXOS
//   (the 0x20 = CHIP-2021-01 UTXOS flag; the paper: hybrid_prefix forwards the
//   trailing ht byte to OP_CHECKSIGVERIFY unmasked, and the on-chain default
//   is 0x61 — the compound_sig's final byte).
// - mid = SHA256(sighash_preimage) with scriptCode = the FULL 317-B router
//   (P2SH): generateSigningSerializationBCH({inputIndex, sourceOutputs,
//   transaction}, {coveredBytecode: router, signingSerializationType: 0x61}).
// - ONE 64-B Schnorr signature then satisfies BOTH opcodes, because
//   OP_CHECKSIGVERIFY digests hash256(preimage) while the compound CDS leg
//   digests SHA256(mid) = SHA256(SHA256(preimage)) = hash256(preimage) — the
//   SAME digest. The SLH-DSA leg signs that same digest (verified: the live
//   SLH signature verifies with message = SHA256(mid)).
// - The compound wire format (on-chain pinned): compound_sig = 0x40 ‖ schnorr64 ‖
//   slhdsa7856 ‖ ht, compound_pk = secp33 ‖ pq_tag ‖ slhdsa_pk32 (66 B).
//
// THE ESCAPE MODEL: the esc_sig is SLH-DSA over the 'HYB-MIG\x02' digest
// DIRECTLY (no sighash, zero OP_CHECKSIG anywhere on the path); the digest
// folds the prevout SOURCE outputs — never any unlocking bytecode — so it is
// stable across the two-pass assembly (no circularity).
//
// The two-pass placeholder pattern is byte-size-exact for BOTH spends: every
// signature in the wire is fixed-length (Schnorr 64, SLH-DSA 7,856, the
// digest 32), so the fee computed over the placeholder equals the final fee.
//
// Transaction shape (the live oracle's): version 2, locktime 0, sequence
// 0xffffffff. Outputs are caller-supplied ({ satoshis, lockingBytecode }) —
// the on-chain re-vault pattern (pay change back to the same vault lock) is
// just an output to vaultLock.

import {
  createVirtualMachineBch2026,
  encodeTransactionBCH,
  generateSigningSerializationBCH,
  hash256,
  instantiateSecp256k1,
  instantiateSha256,
  sha256,
} from '@bitauth/libauth'
import { randomBytes } from '@noble/hashes/utils.js'
import {
  buildVaultOutputLock,
  buildPrevout0,
  buildEscapeUnlockScript,
  buildHybridUnlockScript,
  buildCsCdsSpendScript,
  buildPrevoutB,
  buildRouterB,
  buildSighashBuilderSpendScript,
  buildV5EscapeUnlockScript,
  buildV5HybridUnlockScript,
  CS_CDS_SIGHASH,
  V5_FILLER_BYTES,
  v5EscapeBranchHash,
  v5MainBranchHash,
  v5ParamBRoot,
} from './script.js'
import { buildHybMigDigest } from './hyb-mig.js'
import { SLHDSA_SECKEY_SIZE, SLHDSA_SIG_SIZE, slhSign } from './slhdsa128s.js'

/* The on-chain constants (pinned from aebd17ed…). */
export const PQ_SIGHASH_TYPE = 0x61 // SIGHASH_ALL | SIGHASH_FORKID | SIGHASH_UTXOS
export const PQ_TX_VERSION = 2
export const PQ_TX_LOCKTIME = 0
export const PQ_SEQUENCE = 0xffffffff

/* ── lazily-instantiated (WASM) crypto singletons ────────────────────────── */

let _sha256Instance = null
let _secp256k1 = null

const cryptoInstances = async () => {
  if (!_sha256Instance) _sha256Instance = await instantiateSha256()
  if (!_secp256k1) _secp256k1 = await instantiateSecp256k1()
  return { sha256: _sha256Instance, secp256k1: _secp256k1 }
}

const cat = (...parts) => {
  const total = parts.reduce((a, p) => a + p.length, 0)
  const out = new Uint8Array(total)
  let off = 0
  for (const p of parts) { out.set(p, off); off += p.length }
  return out
}

/* ── keys -> vault script parameters ─────────────────────────────────────── */

/**
 * Derive the full vault script parameter set from the three public keys.
 * The compound pk binds BOTH the classical and the PQ main leg into ONE
 * hash-pinned push; the escape key stays HIDDEN on the hybrid path (only its
 * HASH256 is in the script — revealed the day it is used).
 *
 * @param {Uint8Array} secpPublicKey - 33-B compressed secp256k1 key (the classical leg).
 * @param {Uint8Array} slhPublicKey - 32-B SLH-DSA-SHA2-128s key (the PQ main leg).
 * @param {Uint8Array} escSlhPublicKey - 32-B SLH-DSA key (the pure-PQ escape leg).
 * @returns {{ router, vaultLock, compoundPk, compoundPkHash, escPkHash, lockingType }}
 */
export const deriveVaultParams = ({
  secpPublicKey,
  slhPublicKey,
  escSlhPublicKey,
  pqTag = 0x08,
  lockingType = 'p2sh20',
  mainFillerBytes,
  escFillerBytes,
}) => {
  if (secpPublicKey?.length !== 33) throw new Error(`secpPublicKey must be 33 bytes, got ${secpPublicKey?.length}`)
  if (slhPublicKey?.length !== 32) throw new Error(`slhPublicKey must be 32 bytes, got ${slhPublicKey?.length}`)
  if (escSlhPublicKey?.length !== 32) throw new Error(`escSlhPublicKey must be 32 bytes, got ${escSlhPublicKey?.length}`)

  const compoundPk = cat(secpPublicKey, Uint8Array.of(pqTag), slhPublicKey)
  const compoundPkHash = hash256(compoundPk)
  const escPkHash = hash256(escSlhPublicKey)

  const router = buildPrevout0({
    lockingType,
    compoundPkHash,
    escPkHash,
    pqTag,
    ...(mainFillerBytes !== undefined ? { mainFillerBytes } : {}),
    ...(escFillerBytes !== undefined ? { escFillerBytes } : {}),
  })
  const vaultLock = buildVaultOutputLock(router, lockingType)
  return { router, vaultLock, compoundPk, compoundPkHash, escPkHash, lockingType }
}

/* ── the hybrid sighash (P2SH: scriptCode = the router) ─────────────────── */

/**
 * The hybrid leg's sighash preimage + mid + digest.
 * mid = SHA256(preimage); digest = hash256(preimage) = SHA256(mid) — the one
 * digest all three signature checks bind to.
 */
export const buildVaultSighash = async ({
  transaction,
  sourceOutputs,
  inputIndex = 0,
  router,
  sighashType = PQ_SIGHASH_TYPE,
}) => {
  const { sha256: sha256Wasm } = await cryptoInstances()
  const preimage = generateSigningSerializationBCH(
    { inputIndex, sourceOutputs, transaction },
    { coveredBytecode: router, signingSerializationType: Uint8Array.of(sighashType) },
    sha256Wasm
  )
  const mid = sha256.hash(preimage)
  const digest = hash256(preimage, sha256Wasm)
  return { preimage, mid, digest }
}

/* ── transaction assembly helpers ────────────────────────────────────────── */

const assembleTx = ({ inputs, outputs, version = PQ_TX_VERSION, locktime = PQ_TX_LOCKTIME }) => ({
  version,
  locktime,
  inputs,
  outputs,
})

const vaultInput = (vaultUtxo, unlockingBytecode) => ({
  outpointIndex: vaultUtxo.vout,
  outpointTransactionHash: vaultUtxo.txidBytes ?? hexToBinU8(vaultUtxo.txid),
  sequenceNumber: PQ_SEQUENCE,
  unlockingBytecode,
})

const rawOutputs = (outputs) => outputs.map((output) => {
  if (output.lockingBytecode === undefined) throw new Error('vault-tx: every output needs a lockingBytecode')
  return {
    lockingBytecode: output.lockingBytecode,
    valueSatoshis: BigInt(output.satoshis),
    ...(output.token ? { token: output.token } : {}),
  }
})

const vaultSource = (vaultUtxo) => ({
  lockingBytecode: vaultUtxo.lockingBytecode,
  valueSatoshis: BigInt(vaultUtxo.satoshis),
  ...(vaultUtxo.token ? { token: vaultUtxo.token } : {}),
})

/* Fulcrum token_data → the libauth token shape.
 *
 * The live-verified Fulcrum form (chipnet probe, the tPUSD mint key):
 *   token_data: { amount: "0" | "130000", category: "<32-B hex, DISPLAY order>",
 *                nft?: { capability: "none"|"mutable"|"minting", commitment: "<hex, '' = empty>" } }
 * The libauth form (the shape build.js/bls-action.js already feed
 * encodeTransaction — verified against the live pool txs):
 *   token: { category: Uint8Array(32), amount: bigint,
 *            nft?: { capability, commitment: Uint8Array } }
 * THE CATEGORY ORDER LANDMINE (the pool notes): libauth takes the category
 * in DISPLAY order — Fulcrum's hex is already display order, so it goes
 * through hexToBin UNCHANGED (never the LE on-chain form). Fungible-only
 * UTXOs carry NO nft key at all. */
export const tokenFromFulcrum = (tokenData) => {
  if (!tokenData || typeof tokenData.category !== 'string'
    || tokenData.category.length !== 64 || !/^[0-9a-fA-F]+$/.test(tokenData.category)) {
    throw new Error(`vault-tx: malformed token_data: ${JSON.stringify(tokenData)}`)
  }
  const token = {
    category: hexToBinU8(tokenData.category),
    amount: BigInt(tokenData.amount ?? 0),
  }
  if (tokenData.nft) {
    const capability = tokenData.nft.capability
    if (capability !== 'none' && capability !== 'mutable' && capability !== 'minting') {
      throw new Error(`vault-tx: unknown token capability: ${capability}`)
    }
    token.nft = {
      capability,
      commitment: tokenData.nft.commitment ? hexToBinU8(tokenData.nft.commitment) : new Uint8Array(0),
    }
  }
  return token
}

function hexToBinU8(hex) {
  const out = new Uint8Array(hex.length / 2)
  for (let i = 0; i < out.length; i++) out[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16)
  return out
}

/* ── the hybrid WITHDRAW (secp256k1 AND SLH-DSA) ─────────────────────────── */

/**
 * Build + fully sign a hybrid vault spend.
 *
 * Two passes, byte-size-exact: (1) assemble with placeholder sigs (fixed
 * lengths — the fee is final), (2) sighash over the placeholder tx — BIP143
 * replaces the current input's unlocking bytecode with the scriptCode, so the
 * placeholder does not contaminate the preimage — then sign + reassemble.
 *
 * @param {object} vaultUtxo - { txid (display-order hex), vout, satoshis, lockingBytecode }
 * @param {Uint8Array} router - the vault's 317-B prevout_0.
 * @param {Uint8Array} secpPrivateKey / secpPublicKey - the classical leg.
 * @param {Uint8Array} slhSecretKey - the PQ main leg (64 B).
 * @param {Uint8Array} slhPublicKey - the PQ main leg pk (32 B) — builds the compound pk.
 * @param {Array} outputs - [{ satoshis, lockingBytecode }] (the caller sizes
 *   the fee: fee = vaultUtxo.satoshis - Σ outputs).
 */
export const buildVaultWithdrawTx = async ({
  vaultUtxo,
  router,
  secpPrivateKey,
  secpPublicKey,
  slhSecretKey,
  slhPublicKey,
  pqTag = 0x08,
  outputs,
  sighashType = PQ_SIGHASH_TYPE,
  fillerBytes = 800,
  slhOptions,
  slhSignature, // optional precomputed SLH-DSA sig over SHA256(mid) — lets the
                // caller run the PQ sign separately (e.g. off the UI thread)
  version = PQ_TX_VERSION,
  locktime = PQ_TX_LOCKTIME,
}) => {
  if (secpPrivateKey?.length !== 32) throw new Error(`secpPrivateKey must be 32 bytes, got ${secpPrivateKey?.length}`)
  if (slhSecretKey?.length !== SLHDSA_SECKEY_SIZE) {
    throw new Error(`slhSecretKey must be ${SLHDSA_SECKEY_SIZE} bytes, got ${slhSecretKey?.length}`)
  }

  const compoundPk = cat(secpPublicKey, Uint8Array.of(pqTag), slhPublicKey)

  // pass 1: the placeholder (exact final wire size — every sig is fixed-length)
  const placeholderSig = new Uint8Array(1 + 64 + SLHDSA_SIG_SIZE + 1)
  const placeholderUnlock = buildHybridUnlockScript({
    compoundSig: placeholderSig,
    mid: new Uint8Array(32),
    compoundPk,
    fillerBytes,
    router,
  })
  const transaction = assembleTx({
    inputs: [vaultInput(vaultUtxo, placeholderUnlock)],
    outputs: rawOutputs(outputs),
    version,
    locktime,
  })
  const sourceOutputs = [vaultSource(vaultUtxo)]

  // pass 2: the sighash (covered by scriptCode — placeholder-independent)
  const { mid, digest } = await buildVaultSighash({ transaction, sourceOutputs, inputIndex: 0, router, sighashType })

  // the classical leg: one 64-B Schnorr over the digest (satisfies BOTH
  // OP_CHECKSIGVERIFY and the compound's OP_CHECKDATASIGVERIFY leg — the
  // CDS message SHA256(mid) IS the sighash digest).
  const { secp256k1 } = await cryptoInstances()
  const schnorrSig = secp256k1.signMessageHashSchnorr(secpPrivateKey, digest)
  if (typeof schnorrSig === 'string') throw new Error(`Schnorr signing failed: ${schnorrSig}`)

  // the PQ leg: SLH-DSA over SHA256(mid) — the same digest. (A precomputed
  // signature takes precedence — the caller must have signed SHA256(mid).)
  const slhSig = slhSignature ?? slhSign(slhSecretKey, sha256.hash(mid), slhOptions)
  if (slhSig?.length !== SLHDSA_SIG_SIZE) {
    throw new Error(`slhSignature must be ${SLHDSA_SIG_SIZE} bytes, got ${slhSig?.length}`)
  }

  const compoundSig = cat(Uint8Array.of(0x40), schnorrSig, slhSig, Uint8Array.of(sighashType))
  const unlockScript = buildHybridUnlockScript({ compoundSig, mid, compoundPk, fillerBytes, router })
  transaction.inputs[0].unlockingBytecode = unlockScript

  return { transaction, sourceOutputs, mid, digest, compoundSig, unlockScript }
}

/* ── the Q-DAY ESCAPE (pure PQ, zero OP_CHECKSIG) ────────────────────────── */

/**
 * Build + fully sign a pure-PQ escape spend.
 *
 * The esc_msg_hash ('HYB-MIG\x02' digest) folds the prevout SOURCE outputs
 * only — never any unlocking bytecode — so pass 1's placeholder cannot
 * contaminate it and the digest is stable across the reassembly.
 *
 * @param {object} vaultUtxo - { txid (display-order hex), vout, satoshis, lockingBytecode }
 * @param {Uint8Array} router - the vault's 317-B prevout_0.
 * @param {Uint8Array} escSlhSecretKey / escSlhPublicKey - the escape leg.
 */
export const buildVaultEscapeTx = async ({
  vaultUtxo,
  router,
  escSlhSecretKey,
  escSlhPublicKey,
  outputs,
  fillerBytes = 800,
  slhOptions,
  escSignature, // optional precomputed SLH-DSA sig over the HYB-MIG digest
  version = PQ_TX_VERSION,
  locktime = PQ_TX_LOCKTIME,
}) => {
  if (escSlhSecretKey?.length !== SLHDSA_SECKEY_SIZE) {
    throw new Error(`escSlhSecretKey must be ${SLHDSA_SECKEY_SIZE} bytes, got ${escSlhSecretKey?.length}`)
  }

  // pass 1: placeholder unlock (fixed lengths — the fee is final)
  const placeholderUnlock = buildEscapeUnlockScript({
    escSig: new Uint8Array(SLHDSA_SIG_SIZE),
    escMsgHash: new Uint8Array(32),
    escPk: escSlhPublicKey,
    fillerBytes,
    router,
  })
  const transaction = assembleTx({
    inputs: [vaultInput(vaultUtxo, placeholderUnlock)],
    outputs: rawOutputs(outputs),
    version,
    locktime,
  })
  const sourceOutputs = [vaultSource(vaultUtxo)]

  // the 'HYB-MIG\x02' digest over the assembled tx (unlock-independent).
  const escMsgHash = buildHybMigDigest(transaction, sourceOutputs, 0)

  // the PQ escape leg: SLH-DSA over the digest DIRECTLY (on-chain verified).
  const escSig = escSignature ?? slhSign(escSlhSecretKey, escMsgHash, slhOptions)
  if (escSig?.length !== SLHDSA_SIG_SIZE) {
    throw new Error(`escSignature must be ${SLHDSA_SIG_SIZE} bytes, got ${escSig?.length}`)
  }

  const unlockScript = buildEscapeUnlockScript({ escSig, escMsgHash, escPk: escSlhPublicKey, fillerBytes, router })
  transaction.inputs[0].unlockingBytecode = unlockScript

  return { transaction, sourceOutputs, escMsgHash, escSig, unlockScript }
}

/* ── vault CREATE / DEPOSIT (a plain P2PKH spend to the vault lock) ──────── */

/**
 * Build + sign a funding transaction paying to the vault lock. This is an
 * ordinary P2PKH spend (the standard app send path applies; this builder
 * exists because the vault lock is raw bytecode, not a CashAddress).
 *
 * @param {Array} fundingUtxos - [{ txid, vout, satoshis, lockingBytecode,
 *   privateKey, publicKey }] — plain P2PKH UTXOs.
 * @param {Array} outputs - [{ satoshis, lockingBytecode }] — typically the
 *   vault output + a P2PKH change; the caller sizes the fee.
 */
export const buildVaultFundTx = async ({
  fundingUtxos,
  outputs,
  version = PQ_TX_VERSION,
  locktime = PQ_TX_LOCKTIME,
}) => {
  const { sha256: sha256Wasm, secp256k1 } = await cryptoInstances()

  const transaction = assembleTx({
    inputs: fundingUtxos.map((utxo) => ({
      outpointIndex: utxo.vout,
      outpointTransactionHash: utxo.txidBytes ?? hexToBinU8(utxo.txid),
      sequenceNumber: PQ_SEQUENCE,
      unlockingBytecode: new Uint8Array(0),
    })),
    outputs: rawOutputs(outputs),
    version,
    locktime,
  })
  /* THE TOKEN SIGHASH LANDMINE (the pool notes): a token-bearing funding
   * input's sourceOutput MUST carry the token prefix or the input fails
   * NULLFAIL at broadcast — the BIP143 preimage covers it. */
  const sourceOutputs = fundingUtxos.map((utxo) => ({
    lockingBytecode: utxo.lockingBytecode,
    valueSatoshis: BigInt(utxo.satoshis),
    ...(utxo.token ? { token: utxo.token } : {}),
  }))

  // sign each input: standard SIGHASH_ALL|FORKID (0x41) P2PKH Schnorr.
  const signingSerializationType = Uint8Array.of(0x41)
  fundingUtxos.forEach((utxo, inputIndex) => {
    const preimage = generateSigningSerializationBCH(
      { inputIndex, sourceOutputs, transaction },
      { coveredBytecode: utxo.lockingBytecode, signingSerializationType },
      sha256Wasm
    )
    const digest = hash256(preimage, sha256Wasm)
    const signature = secp256k1.signMessageHashSchnorr(utxo.privateKey, digest)
    if (typeof signature === 'string') throw new Error(`Schnorr signing failed: ${signature}`)
    const bitcoinEncodedSignature = Uint8Array.from([...signature, ...signingSerializationType])
    const push = (bytes) => cat(Uint8Array.of(bytes.length), bytes) // (< 253 → 1-B length prefix)
    transaction.inputs[inputIndex].unlockingBytecode = cat(push(bitcoinEncodedSignature), push(utxo.publicKey))
  })

  return { transaction, sourceOutputs }
}

/* ── the pre-broadcast VM gate + the txid ────────────────────────────────── */

/**
 * The pre-broadcast gate (the standing acceptance discipline): verify a
 * fully-signed vault spend on the BCH_2026_05 virtual machine BEFORE
 * broadcast. Returns `true` or a libauth error string.
 */
export const verifyVaultSpend = (transaction, sourceOutputs, inputIndex = 0, standard = true) =>
  createVirtualMachineBch2026(standard).verify({ transaction, sourceOutputs, inputIndex })

/**
 * The transaction id (display-order hex) of a signed transaction.
 */
export const vaultTxId = (transaction) => {
  const encoded = encodeTransactionBCH(transaction)
  const hash = hash256(encoded)
  const out = new Uint8Array(hash.length)
  for (let i = 0; i < hash.length; i++) out[i] = hash[hash.length - 1 - i]
  return Array.from(out).map((b) => b.toString(16).padStart(2, '0')).join('')
}

/* ═══════════════════════════════════════════════════════════════════════════
 * THE v5 TEMPLATE (upstream revision 5.0) — the rev-3.0 builders above stay
 * untouched for every existing vault; everything below is the additive v5
 * port (the blueprint: docs/PQVAULT-V5-MODULE-MAP.md §4-5).
 *
 * THE v5 SIGNING MODEL (the module map, pinned against the upstream oracle):
 * - Mode 1 (cs_cds_sighash): mid = SHA256(BIP-143 preimage with scriptCode =
 *   the CONSTANT 12-B module, ht = 0x61). The 64-B secp_tx_sig is Schnorr over
 *   SHA256(mid) = hash256(preimage) — the digest the on-chain OP_CHECKSIG
 *   recomputes with that scriptCode. The PQ legs sign the RAW 69-B
 *   outpoint-pinned payload SHA256(spend_script) ‖ curr_txhash ‖ LE5(curr_vout)
 *   (the SLH-DSA message is NEVER pre-hashed in v5 — FIPS 205 H_msg does its
 *   own hashing; the secp CDS leg inside compound_sig signs SHA256(payload)).
 * - Mode 1 ESCAPE (THE TOKEN HEADLINE): the secp leg is a THROWAWAY pair
 *   (P_eph, q = 1) generated per spend and DISCARDED — the PQ signature over
 *   SHA256(mid) is the only real authorization (the upstream Theorem 1: the
 *   CS+CDS binding holds even with d_eph public), while OP_CHECKSIG still
 *   COMPUTES the token-aware SIGHASH_UTXOS digest.
 * - Mode 2 (sighash_builder): zero OP_CHECKSIG — the 'PQV-SH\x05\x00'
 *   SHA256-S16 commitment is mirrored off-chain and pinned on-chain. BCH-only
 *   in v1 (the honest refusal — the introspection-refusal rule is a signer
 *   obligation; we refuse token legs outright, never a silent burn).
 * - Every spend is two-pass placeholder-exact (all sigs fixed-length → the
 *   fee over pass 1 equals the final fee; BIP-143 replaces the current
 *   input's unlock with the scriptCode, so placeholders never contaminate).
 * ═══════════════════════════════════════════════════════════════════════ */

/** BCH OP_NUM2BIN sign-magnitude little-endian, BigInt-capable, padded to
 * exactly `len` bytes (the positive-value form: identical to unsigned LE for
 * the 32-bit wire fields and satoshi amounts — the upstream's encoding). */
const v5Num2Bin = (value, len) => {
  const out = new Uint8Array(len)
  let v = BigInt(value)
  if (v === 0n) return out
  if (v < 0n) throw new Error(`vault-tx v5: negative values are never encoded here: ${value}`)
  for (let i = 0; i < len; i++) {
    out[i] = Number(v & 0xffn)
    v >>= 8n
  }
  if (v !== 0n) throw new Error(`vault-tx v5: value ${value} overflows ${len} bytes`)
  if (out[len - 1] & 0x80) throw new Error(`vault-tx v5: value ${value} needs a sign pad byte at ${len} bytes`)
  return out
}

/**
 * Derive the full v5 vault parameter set from the three public keys — the
 * Profile-B instantiation: the 69-B router_b over the 2-leaf Merkle root of
 * (hybrid_cds, compound_pk) + (slhdsa_cds, esc_pk), the 62-B shell, and the
 * P2SH20 (product default) / P2SH32 lock.
 *
 * @returns {{ template: 'v5', routerB, prevoutB, vaultLock, compoundPk,
 *   mainBranchHash, escBranchHash, paramBRoot, lockingType }}
 */
export const deriveVaultParamsV5 = ({
  secpPublicKey,
  slhPublicKey,
  escSlhPublicKey,
  pqTag = 0x08,
  lockingType = 'p2sh20',
}) => {
  if (secpPublicKey?.length !== 33) throw new Error(`secpPublicKey must be 33 bytes, got ${secpPublicKey?.length}`)
  if (slhPublicKey?.length !== 32) throw new Error(`slhPublicKey must be 32 bytes, got ${slhPublicKey?.length}`)
  if (escSlhPublicKey?.length !== 32) throw new Error(`escSlhPublicKey must be 32 bytes, got ${escSlhPublicKey?.length}`)

  const compoundPk = cat(secpPublicKey, Uint8Array.of(pqTag), slhPublicKey)
  const mainBranchHash = v5MainBranchHash(compoundPk)
  const escBranchHash = v5EscapeBranchHash(escSlhPublicKey)
  const paramBRoot = v5ParamBRoot(mainBranchHash, escBranchHash)
  const routerB = buildRouterB(paramBRoot)
  const prevoutB = buildPrevoutB(routerB)
  const vaultLock = buildVaultOutputLock(prevoutB, lockingType)
  return { template: 'v5', routerB, prevoutB, vaultLock, compoundPk, mainBranchHash, escBranchHash, paramBRoot, lockingType }
}

/**
 * The Mode-1 mid: SHA256(BIP-143 preimage with scriptCode = the constant 12-B
 * cs_cds_sighash, ht). `digest` = SHA256(mid) = hash256(preimage) — the
 * Schnorr message the on-chain OP_CHECKSIGVERIFY recomputes under that
 * scriptCode. SIGHASH_UTXOS (0x61's 0x20 bit) makes every leg token-aware.
 */
export const buildV5CsCdsMid = async ({ transaction, sourceOutputs, inputIndex = 0, sighashType = PQ_SIGHASH_TYPE }) => {
  const { sha256: sha256Wasm } = await cryptoInstances()
  const preimage = generateSigningSerializationBCH(
    { inputIndex, sourceOutputs, transaction },
    { coveredBytecode: CS_CDS_SIGHASH, signingSerializationType: Uint8Array.of(sighashType) },
    sha256Wasm
  )
  const mid = sha256.hash(preimage)
  const digest = hash256(preimage, sha256Wasm)
  return { preimage, mid, digest }
}

/**
 * The fixed 69-B Layer-2 CDS payload every v5 PQ leg signs (the RAW message —
 * never pre-hashed): SHA256(spend_script) ‖ curr_txhash (display) ‖ LE5(curr_vout).
 */
export const buildV5SignedMsg = (spendScript, transaction, inputIndex = 0) => {
  const curr = transaction.inputs[inputIndex]
  const msg = cat(
    sha256.hash(spendScript),
    Uint8Array.from(curr.outpointTransactionHash).reverse(), // display order
    v5Num2Bin(curr.outpointIndex, 5)
  )
  if (msg.length !== 69) throw new Error(`vault-tx v5: signed message must be 69 bytes, got ${msg.length}`)
  return msg
}

/* ── Mode 2: the 'PQV-SH\x05\x00' SHA256-S16 commitment (the off-chain mirror) ──
 *
 * Ported from the upstream oracle (their test's s16Hash + digest composer,
 * VM-verified end-to-end incl. the CashTokens + sign-bit boundary vectors).
 * Token category byte order: the VM introspection pushes the category
 * REVERSED relative to libauth's token.category field (probed live on our
 * pinned libauth 3.1.0-next.8, 2026-12-17 — matches the upstream mirror). */
const PQV_SH_TAG = Uint8Array.of(0x50, 0x51, 0x56, 0x2d, 0x53, 0x48, 0x05, 0x00) // 'PQV-SH\x05\x00'

/** SHA256-S16: state starts as LE32(ivNum); each record appends; whenever
 * len(state) > 1,014 flush as SHA256(state[0..1014] ‖ 0x00) ‖ state[1014..];
 * finalize SHA256(state ‖ LE8(payload_len) ‖ 0x01) — payload_len EXCLUDES the 32-B IV. */
const s16Hash = (ivNum, chunks) => {
  let state = v5Num2Bin(ivNum, 32)
  let len = 0n
  for (const data of chunks) {
    len += BigInt(data.length)
    let off = 0
    while (data.length - off > 1014 - state.length) {
      const space = 1014 - state.length
      state = cat(state, data.subarray(off, off + space), Uint8Array.of(0x00))
      state = sha256.hash(state)
      off += space
    }
    state = cat(state, data.subarray(off))
  }
  return sha256.hash(cat(state, v5Num2Bin(len, 8), Uint8Array.of(0x01)))
}

/** One S16 stream record for an output-like object (source output or tx
 * output): 41-B BCH-only `LE8(val) ‖ 0x00 ‖ SHA256(bc)` or 114-B token-bearing
 * `LE8(val) ‖ 0x01 ‖ LE8(tamt) ‖ pad33(cat) ‖ SHA256(comm) ‖ SHA256(bc)`. */
const s16TxOutRecord = (out) => {
  if (!out.token) {
    return cat(v5Num2Bin(out.valueSatoshis, 8), Uint8Array.of(0x00), sha256.hash(out.lockingBytecode))
  }
  const capByte = out.token.nft?.capability === 'mutable'
    ? 0x01
    : out.token.nft?.capability === 'minting'
      ? 0x02
      : 0x00
  // pad33(category): append 0x00 then keep the first 33 bytes — the category
  // in the VM's push order (reversed vs libauth's field).
  const pad33Cat = cat(Uint8Array.from(out.token.category).reverse(), Uint8Array.of(capByte)).subarray(0, 33)
  const comm = out.token.nft?.commitment ?? new Uint8Array(0)
  return cat(
    v5Num2Bin(out.valueSatoshis, 8),
    Uint8Array.of(0x01),
    v5Num2Bin(out.token.amount ?? 0n, 8),
    pad33Cat,
    sha256.hash(comm),
    sha256.hash(out.lockingBytecode)
  )
}

/**
 * The Mode-2 'PQV-SH\x05\x00' full-transaction commitment digest (163-B
 * preimage under SHA-256): three SHA256-S16 streams over the input wire
 * records (42 B each), the prevout records, and the output records — all
 * folded high-index-first — bound to the current input's outpoint.
 */
export const buildPqvShDigest = (transaction, sourceOutputs, inputIndex = 0) => {
  const { inputs, outputs } = transaction
  if (inputs.length !== sourceOutputs.length) {
    throw new Error(`vault-tx v5: ${inputs.length} inputs but ${sourceOutputs.length} source outputs`)
  }
  const inRecs = []
  const prevRecs = []
  for (let i = inputs.length - 1; i >= 0; i--) {
    inRecs.push(cat(
      Uint8Array.from(inputs[i].outpointTransactionHash).reverse(),
      v5Num2Bin(inputs[i].outpointIndex, 5),
      v5Num2Bin(inputs[i].sequenceNumber >>> 0, 5)
    ))
    prevRecs.push(s16TxOutRecord(sourceOutputs[i]))
  }
  const outRecs = []
  for (let j = outputs.length - 1; j >= 0; j--) outRecs.push(s16TxOutRecord(outputs[j]))
  const curr = inputs[inputIndex]
  return sha256.hash(cat(
    PQV_SH_TAG,
    v5Num2Bin(transaction.version, 5),
    v5Num2Bin(transaction.locktime >>> 0, 5),
    v5Num2Bin(inputIndex, 4),
    v5Num2Bin(inputs.length, 4),
    v5Num2Bin(outputs.length, 4),
    Uint8Array.from(curr.outpointTransactionHash).reverse(),
    v5Num2Bin(curr.outpointIndex, 5),
    s16Hash(1, inRecs),
    s16Hash(2, prevRecs),
    s16Hash(3, outRecs)
  ))
}

/* ── the Mode-1 hybrid WITHDRAW (secp256k1 AND SLH-DSA, token-aware) ─────── */

/**
 * Build + fully sign a v5 Profile-B hybrid spend (Mode 1, cs_cds_sighash).
 * Two passes, byte-size-exact (every signature fixed-length — the fee over
 * the placeholder equals the final fee; the preimage never sees the unlock).
 *
 * @param {object} vaultUtxo - { txid (display-order hex) | txidBytes, vout,
 *   satoshis, lockingBytecode, token? } — the v5 vault UTXO to spend.
 * @param {Uint8Array} routerB / prevoutB - the vault's v5 scripts
 *   (deriveVaultParamsV5).
 * @param {Uint8Array} secpPrivateKey / secpPublicKey - the classical leg.
 * @param {Uint8Array} slhSecretKey / slhPublicKey - the PQ main leg.
 * @param {Uint8Array} escSlhPublicKey | escBranchHash - the hidden escape
 *   key (its branch hash is the Merkle sibling on the hybrid path).
 * @param {Array} outputs - [{ satoshis, lockingBytecode }] (caller sizes the fee).
 * @param {Uint8Array} [slhSignature] - precomputed SLH-DSA sig over the RAW
 *   69-B signed message (the off-thread option — must sign signedMsg, NOT a hash).
 */
export const buildVaultWithdrawTxV5 = async ({
  vaultUtxo,
  routerB,
  prevoutB,
  secpPrivateKey,
  secpPublicKey,
  slhSecretKey,
  slhPublicKey,
  escSlhPublicKey = null,
  escBranchHash = null,
  pqTag = 0x08,
  outputs,
  sighashType = PQ_SIGHASH_TYPE,
  fillerBytes = V5_FILLER_BYTES,
  slhOptions,
  slhSignature,
  version = PQ_TX_VERSION,
  locktime = PQ_TX_LOCKTIME,
}) => {
  if (secpPrivateKey?.length !== 32) throw new Error(`secpPrivateKey must be 32 bytes, got ${secpPrivateKey?.length}`)
  if (slhSecretKey?.length !== SLHDSA_SECKEY_SIZE) {
    throw new Error(`slhSecretKey must be ${SLHDSA_SECKEY_SIZE} bytes, got ${slhSecretKey?.length}`)
  }
  const escBh = escBranchHash ?? (escSlhPublicKey ? v5EscapeBranchHash(escSlhPublicKey) : null)
  if (escBh?.length !== 32) throw new Error('the hybrid withdraw needs the escape branch hash (escSlhPublicKey or escBranchHash)')

  const compoundPk = cat(secpPublicKey, Uint8Array.of(pqTag), slhPublicKey)

  // pass 1: the placeholder unlock — every push below is length-exact, so the
  // fee computed over this shape is the final fee.
  const placeholderUnlock = buildV5HybridUnlockScript({
    secpTxSig: new Uint8Array(64),
    compoundSig: cat(Uint8Array.of(0x40), new Uint8Array(64 + SLHDSA_SIG_SIZE)), // length- AND prefix-exact
    compoundPk,
    spendScript: buildCsCdsSpendScript({ mid: new Uint8Array(32), ht: sighashType, secpPk: secpPublicKey, fillerBytes }),
    escBranchHash: escBh,
    routerB,
    prevoutB,
    fillerBytes,
  })
  const transaction = assembleTx({
    inputs: [vaultInput(vaultUtxo, placeholderUnlock)],
    outputs: rawOutputs(outputs),
    version,
    locktime,
  })
  const sourceOutputs = [vaultSource(vaultUtxo)]

  // pass 2: the real Mode-1 mid + the full signature set.
  const { mid, digest } = await buildV5CsCdsMid({ transaction, sourceOutputs, inputIndex: 0, sighashType })
  const spendScript = buildCsCdsSpendScript({ mid, ht: sighashType, secpPk: secpPublicKey, fillerBytes })
  const signedMsg = buildV5SignedMsg(spendScript, transaction, 0)

  const { secp256k1 } = await cryptoInstances()
  const secpTxSig = secp256k1.signMessageHashSchnorr(secpPrivateKey, digest)
  if (typeof secpTxSig === 'string') throw new Error(`Schnorr signing failed: ${secpTxSig}`)
  const secpCdsSig = secp256k1.signMessageHashSchnorr(secpPrivateKey, sha256.hash(signedMsg))
  if (typeof secpCdsSig === 'string') throw new Error(`Schnorr CDS signing failed: ${secpCdsSig}`)

  // the PQ main leg: SLH-DSA over the RAW 69-B payload (never pre-hashed).
  const slhSig = slhSignature ?? slhSign(slhSecretKey, signedMsg, slhOptions)
  if (slhSig?.length !== SLHDSA_SIG_SIZE) {
    throw new Error(`slhSignature must be ${SLHDSA_SIG_SIZE} bytes, got ${slhSig?.length}`)
  }

  const compoundSig = cat(Uint8Array.of(0x40), secpCdsSig, slhSig)
  const unlockScript = buildV5HybridUnlockScript({
    secpTxSig, compoundSig, compoundPk, spendScript, escBranchHash: escBh, routerB, prevoutB, fillerBytes,
  })
  transaction.inputs[0].unlockingBytecode = unlockScript

  return { transaction, sourceOutputs, mid, digest, signedMsg, spendScript, compoundSig, unlockScript }
}

/* ── the Mode-1 TOKEN-AWARE Q-DAY ESCAPE (the ephemeral P_eph headline) ───── */

/**
 * Build + fully sign a v5 pure-PQ escape (Mode 1, cs_cds_sighash with the
 * throwaway ephemeral pair) — THE token-aware escape: SIGHASH_UTXOS commits
 * the source outputs' token prefixes, so a token-bearing vault UTXO exits
 * WHOLE (the category + amount re-emit on the outputs — no burn, no blind).
 *
 * The ephemeral key is generated here (CSPRNG — the cashshuffle throwaway
 * precedent) and DISCARDED at return; pass `ephPrivateKey` only for
 * deterministic tests/acceptance vectors. The PQ escape signature over the
 * 69-B payload is the ONLY real authorization (Theorem 1 binds the ephemeral
 * OP_CHECKSIG to the PQ-signed mid even with d_eph public).
 *
 * @param {Uint8Array} mainBranchHash | (secpPublicKey, slhPublicKey) - the
 *   hybrid branch hash (the Merkle sibling on the escape path).
 */
export const buildVaultEscapeTxV5 = async ({
  vaultUtxo,
  routerB,
  prevoutB,
  escSlhSecretKey,
  escSlhPublicKey,
  secpPublicKey = null,
  slhPublicKey = null,
  mainBranchHash = null,
  pqTag = 0x08,
  outputs,
  sighashType = PQ_SIGHASH_TYPE,
  fillerBytes = V5_FILLER_BYTES,
  ephPrivateKey = null,
  slhOptions,
  escSignature,
  version = PQ_TX_VERSION,
  locktime = PQ_TX_LOCKTIME,
}) => {
  if (escSlhSecretKey?.length !== SLHDSA_SECKEY_SIZE) {
    throw new Error(`escSlhSecretKey must be ${SLHDSA_SECKEY_SIZE} bytes, got ${escSlhSecretKey?.length}`)
  }
  const mainBh = mainBranchHash
    ?? ((secpPublicKey && slhPublicKey) ? v5MainBranchHash(cat(secpPublicKey, Uint8Array.of(pqTag), slhPublicKey)) : null)
  if (mainBh?.length !== 32) {
    throw new Error('the escape needs the hybrid branch hash (mainBranchHash, or secpPublicKey + slhPublicKey)')
  }

  const { secp256k1 } = await cryptoInstances()
  const ephPriv = ephPrivateKey ?? randomBytes(32) // discarded at return — never persisted, never returned
  const ephPub = secp256k1.derivePublicKeyCompressed(ephPriv)
  if (typeof ephPub === 'string') throw new Error(`ephemeral key derivation failed: ${ephPub}`)

  // pass 1: the placeholder (length-exact — secp_tx_sig 64, esc_sig 7,856,
  // spend_script 92 at F=850: every push fixed).
  const placeholderUnlock = buildV5EscapeUnlockScript({
    secpTxSig: new Uint8Array(64),
    escSig: new Uint8Array(SLHDSA_SIG_SIZE),
    escPk: escSlhPublicKey,
    spendScript: buildCsCdsSpendScript({ mid: new Uint8Array(32), ht: sighashType, secpPk: ephPub, fillerBytes }),
    mainBranchHash: mainBh,
    routerB,
    prevoutB,
    fillerBytes,
  })
  const transaction = assembleTx({
    inputs: [vaultInput(vaultUtxo, placeholderUnlock)],
    outputs: rawOutputs(outputs),
    version,
    locktime,
  })
  const sourceOutputs = [vaultSource(vaultUtxo)]

  // pass 2: the Mode-1 mid under the ephemeral pk, then the signature set.
  const { mid, digest } = await buildV5CsCdsMid({ transaction, sourceOutputs, inputIndex: 0, sighashType })
  const spendScript = buildCsCdsSpendScript({ mid, ht: sighashType, secpPk: ephPub, fillerBytes })
  const signedMsg = buildV5SignedMsg(spendScript, transaction, 0)

  const secpTxSig = secp256k1.signMessageHashSchnorr(ephPriv, digest)
  if (typeof secpTxSig === 'string') throw new Error(`ephemeral Schnorr signing failed: ${secpTxSig}`)
  const escSig = escSignature ?? slhSign(escSlhSecretKey, signedMsg, slhOptions)
  if (escSig?.length !== SLHDSA_SIG_SIZE) {
    throw new Error(`escSignature must be ${SLHDSA_SIG_SIZE} bytes, got ${escSig?.length}`
    )
  }

  const unlockScript = buildV5EscapeUnlockScript({
    secpTxSig, escSig, escPk: escSlhPublicKey, spendScript, mainBranchHash: mainBh, routerB, prevoutB, fillerBytes,
  })
  transaction.inputs[0].unlockingBytecode = unlockScript

  return { transaction, sourceOutputs, mid, digest, signedMsg, spendScript, unlockScript, ephPublicKey: ephPub }
}

/* ── the Mode-2 zero-OP_CHECKSIG escape (the deprecation-proof fallback) ── */

/**
 * Build + fully sign a v5 pure-PQ escape via Mode 2 (sighash_builder,
 * 'PQV-SH\x05\x00', zero OP_CHECKSIG) — the path that survives full
 * secp256k1 deprecation. BCH-ONLY in v1, honestly refused on any token leg
 * (the upstream's introspection-refusal rule is a signer obligation; the
 * conservative whole-refusal never burns silently — the hybrid withdrawal
 * and the Mode-1 escape both move tokens whole).
 *
 * The 'PQV-SH\x05\x00' commitment folds only outpoints/sequences/values/
 * bytecode/token-source fields — never any unlocking bytecode — so the
 * two-pass placeholder is byte-size-exact.
 */
export const buildVaultEscapeTxV5Mode2 = async ({
  vaultUtxo,
  routerB,
  prevoutB,
  escSlhSecretKey,
  escSlhPublicKey,
  secpPublicKey = null,
  slhPublicKey = null,
  mainBranchHash = null,
  pqTag = 0x08,
  outputs,
  fillerBytes = V5_FILLER_BYTES,
  slhOptions,
  escSignature,
  version = PQ_TX_VERSION,
  locktime = PQ_TX_LOCKTIME,
}) => {
  if (escSlhSecretKey?.length !== SLHDSA_SECKEY_SIZE) {
    throw new Error(`escSlhSecretKey must be ${SLHDSA_SECKEY_SIZE} bytes, got ${escSlhSecretKey?.length}`)
  }
  const mainBh = mainBranchHash
    ?? ((secpPublicKey && slhPublicKey) ? v5MainBranchHash(cat(secpPublicKey, Uint8Array.of(pqTag), slhPublicKey)) : null)
  if (mainBh?.length !== 32) {
    throw new Error('the escape needs the hybrid branch hash (mainBranchHash, or secpPublicKey + slhPublicKey)')
  }
  /* THE HONEST TOKEN REFUSAL (the signer-side rule, conservatively whole). */
  if (vaultUtxo.token) {
    throw new Error('the Mode-2 escape is BCH-only (the sighash_builder commitment is token-shaped) — move token holdings through the hybrid withdrawal or the Mode-1 escape')
  }
  for (const out of outputs ?? []) {
    if (out.token) {
      throw new Error('the Mode-2 escape is BCH-only (the sighash_builder commitment is token-shaped) — refuse token outputs')
    }
  }

  // pass 1: the placeholder (esc_sig 7,856 + spend_script 313 at F=850 — fixed).
  const placeholderUnlock = buildV5EscapeUnlockScript({
    escSig: new Uint8Array(SLHDSA_SIG_SIZE),
    escPk: escSlhPublicKey,
    spendScript: buildSighashBuilderSpendScript({ digest: new Uint8Array(32), fillerBytes }),
    mainBranchHash: mainBh,
    routerB,
    prevoutB,
    fillerBytes,
  })
  const transaction = assembleTx({
    inputs: [vaultInput(vaultUtxo, placeholderUnlock)],
    outputs: rawOutputs(outputs),
    version,
    locktime,
  })
  const sourceOutputs = [vaultSource(vaultUtxo)]

  // pass 2: the 'PQV-SH\x05\x00' commitment over the assembled tx, the PQ sig.
  const digest = buildPqvShDigest(transaction, sourceOutputs, 0)
  const spendScript = buildSighashBuilderSpendScript({ digest, fillerBytes })
  const signedMsg = buildV5SignedMsg(spendScript, transaction, 0)
  const escSig = escSignature ?? slhSign(escSlhSecretKey, signedMsg, slhOptions)
  if (escSig?.length !== SLHDSA_SIG_SIZE) {
    throw new Error(`escSignature must be ${SLHDSA_SIG_SIZE} bytes, got ${escSig?.length}`)
  }

  const unlockScript = buildV5EscapeUnlockScript({
    escSig, escPk: escSlhPublicKey, spendScript, mainBranchHash: mainBh, routerB, prevoutB, fillerBytes,
  })
  transaction.inputs[0].unlockingBytecode = unlockScript

  return { transaction, sourceOutputs, digest, signedMsg, spendScript, unlockScript }
}
