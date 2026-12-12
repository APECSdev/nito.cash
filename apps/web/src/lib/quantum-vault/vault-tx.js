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
import { buildVaultOutputLock, buildPrevout0, buildEscapeUnlockScript, buildHybridUnlockScript } from './script.js'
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
