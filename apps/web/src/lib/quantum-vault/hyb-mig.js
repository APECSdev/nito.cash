// apps/web/src/lib/quantum-vault/hyb-mig.js
//
// The 'HYB-MIG\x02' full-transaction commitment digest — the message the
// Q-Day escape's pure-PQ leg signs (and what the on-chain 118-B 'ESC-BLD'
// builder recomputes inside the VM, pinned against the pushed esc_msg_hash via
// <3> OP_PICK OP_EQUALVERIFY). Authored from the pqcash paper's rolling-hash
// definition (bitcoincashresearch.org/t/2745 rev 3.1, "Full-Transaction
// Migration Escape Builder") and pinned byte-exact against the live mainnet
// escape tx's esc_msg_hash fixture (tests/fixtures/quantum-vault/oracle/
// escape-push1-32B.hex).
//
// The digest (a 131-B preimage under SHA-256 — O(1) in input/output count for
// Double-Spend-Proof readiness):
//   in_hash  = fold i = inCnt-1..0: SHA256(acc || txhash[i] || LE5(vout[i]) ||
//              LE8(val[i]) || LE5(seq[i]) || LE8(tamt[i]) || SHA256(bc[i]) ||
//              SHA256(cat[i]) || SHA256(comm[i]))          (acc starts empty)
//   out_hash = fold j = outCnt-1..0: SHA256(acc || LE8(val[j]) || LE8(tamt[j]) ||
//              SHA256(bc[j]) || SHA256(cat[j]) || SHA256(comm[j]))
//   digest   = SHA256('HYB-MIG\x02' || LE5(ver) || LE5(locktime) || LE4(inIdx) ||
//              LE4(inCnt) || LE4(outCnt) || curr_txhash || LE5(curr_vout) ||
//              in_hash || out_hash)
//
// Encodings (verified against the on-chain oracle): LEn = BCH OP_NUM2BIN
// sign-magnitude little-endian padded to EXACTLY n bytes (ver/locktime/vout/
// seq use LE5 — 4-byte sign-magnitude cannot cover unsigned 32-bit values;
// counts/indices use LE4; satoshi/token amounts use LE8); txhash = the
// outpoint txid in DISPLAY order (the introspection ops return it
// byte-reversed relative to libauth's wire decode); tokenless cat/comm are
// empty byte strings (SHA256 of the empty string).
//
// CashTokens caveat (the paper's escape introspection rule): FT-only and
// "FT + empty-commitment immutable NFT" outputs introspect identically — an
// escape signer must split any ambiguous combo across separate outputs.

import { sha256 } from '@bitauth/libauth'

const sha = (bytes) => sha256.hash(bytes)
const cat = (...parts) => {
  const total = parts.reduce((a, p) => a + p.length, 0)
  const out = new Uint8Array(total)
  let off = 0
  for (const p of parts) { out.set(p, off); off += p.length }
  return out
}

/** BCH OP_NUM2BIN sign-magnitude little-endian, padded to exactly `len` bytes. */
const num2bin = (value, len) => {
  const out = new Uint8Array(len)
  let v = value
  let i = 0
  while (v > 0) { out[i++] = v & 0xff; v = Math.floor(v / 256) }
  return out
}

/** The outpoint txid in display order (byte-reversed from libauth's wire order). */
const displayTxHash = (wireHash) => Uint8Array.from(wireHash).reverse()

/** Token introspection fields: [amount(BigInt), category(bytes), commitment(bytes)]. */
const tokenFields = (output) => {
  const token = output.token
  if (!token) return [0n, new Uint8Array(0), new Uint8Array(0)]
  const commitment = token.nft?.commitment ?? new Uint8Array(0)
  return [BigInt(token.amount ?? 0), Uint8Array.from(token.category), Uint8Array.from(commitment)]
}

/**
 * Compute the 'HYB-MIG\x02' full-transaction commitment digest for the
 * escape input at `inputIndex`.
 *
 * @param transaction - the FULLY-ASSEMBLED escape transaction (the digest
 *   covers every byte of it — the signer computes this LAST, after the tx is
 *   final; any later mutation invalidates it).
 * @param sourceOutputs - the prevout (source) outputs for every input, in
 *   input order ({ lockingBytecode, valueSatoshis, token? } — the UTXO fields
 *   the in_hash leg folds: value, locking bytecode, token fields).
 * @param inputIndex - this escape input's index.
 */
export const buildHybMigDigest = (transaction, sourceOutputs, inputIndex = 0) => {
  const inputs = transaction.inputs
  const outputs = transaction.outputs
  if (inputs.length !== sourceOutputs.length) {
    throw new Error(`hyb-mig: ${inputs.length} inputs but ${sourceOutputs.length} source outputs`)
  }

  // in_hash — every input's prevout (value, bytecode, token fields), folded
  // high-index-first (the script's rolling order).
  let acc = new Uint8Array(0)
  for (let i = inputs.length - 1; i >= 0; i--) {
    const input = inputs[i]
    const source = sourceOutputs[i]
    const [tamt, tcat, tcomm] = tokenFields(source)
    acc = sha(cat(
      acc,
      displayTxHash(input.outpointTransactionHash),
      num2bin(input.outpointIndex, 5),
      num2bin(Number(source.valueSatoshis), 8),
      num2bin(input.sequenceNumber, 5),
      num2bin(Number(tamt), 8),
      sha(source.lockingBytecode),
      sha(tcat),
      sha(tcomm)
    ))
  }
  const inHash = acc

  // out_hash — every output's (value, bytecode, token fields), high-index-first.
  acc = new Uint8Array(0)
  for (let j = outputs.length - 1; j >= 0; j--) {
    const output = outputs[j]
    const [tamt, tcat, tcomm] = tokenFields(output)
    acc = sha(cat(
      acc,
      num2bin(Number(output.valueSatoshis), 8),
      num2bin(Number(tamt), 8),
      sha(output.lockingBytecode),
      sha(tcat),
      sha(tcomm)
    ))
  }
  const outHash = acc

  // the 131-B top-level preimage.
  const current = inputs[inputIndex]
  return sha(cat(
    Uint8Array.of(0x48, 0x59, 0x42, 0x2d, 0x4d, 0x49, 0x47, 0x02), // 'HYB-MIG\x02'
    num2bin(transaction.version, 5),
    num2bin(transaction.locktime, 5),
    num2bin(inputIndex, 4),
    num2bin(inputs.length, 4),
    num2bin(outputs.length, 4),
    displayTxHash(current.outpointTransactionHash),
    num2bin(current.outpointIndex, 5),
    inHash,
    outHash
  ))
}
