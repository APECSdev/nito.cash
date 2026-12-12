/**
 * apps/web/src/lib/quantum-vault/slhdsa128s.js
 *
 * SLH-DSA-SHA2-128s (NIST FIPS 205) — key generation, signing, verification.
 *
 * CLEAN-ROOM implementation (owner's order 2026-12-11): authored from the FIPS 205
 * standard text itself (public domain, NIST) — Algorithms 1-24 + Section 11.2.1 (the
 * SHA2 security-category-1 instantiation) + Table 1/3 (address member functions) +
 * Table 2 (parameter sets). NOT vendored from the pq-vault repository, which ships
 * without a LICENSE.
 *
 * Pinning (the proof of correctness, in tests/unit/quantum-vault-slhdsa.spec.js):
 *   - the official NIST ACVP `SLH-DSA-keyGen-FIPS205` tcId=1 known-answer vector
 *     (seed48 → pk/sk byte-exact, deterministic hedged SigGen sig-hash pin);
 *   - the LIVE mainnet signatures of the upstream reference deployment
 *     (tests/fixtures/quantum-vault/) — a correct
 *     independent implementation must verify real on-chain signatures.
 *
 * Parameters (FIPS 205 Table 2, SLH-DSA-SHA2-128s):
 *   n=16  h=63  d=7  h'=9  a=12  k=14  lg_w=4  m=30
 *   w=16  len1=32  len2=3  len=35  pk=32 B  sig=7,856 B
 *
 * Instantiation (FIPS 205 §11.2.1 — SHA2, security category 1):
 *   F = H = T_l = Trunc_n(SHA-256(PK.seed ‖ toByte(0, 64-n) ‖ ADRS_c ‖ M))
 *   PRF          = Trunc_n(SHA-256(PK.seed ‖ toByte(0, 64-n) ‖ ADRS_c ‖ SK.seed))
 *   PRF_msg      = Trunc_n(HMAC-SHA-256(SK.prf, opt_rand ‖ M))
 *   H_msg(R, PK.seed, PK.root, M)
 *                = MGF1-SHA-256(R ‖ PK.seed ‖ SHA-256(R ‖ PK.seed ‖ PK.root ‖ M), m)
 * ADRS_c (Figure 18) = ADRS[3] ‖ ADRS[8:16] ‖ ADRS[19] ‖ ADRS[20:32]  (22 B).
 *
 * Addressing note: the full 32-byte ADRS is held internally and the 22-byte compressed
 * form is derived at hash time. toByte/toInt are big-endian (FIPS 205 Algorithms 2-3).
 * The hypertree index (idx_tree < 2^54) exceeds JS Number's exact range, so tree
 * addresses are handled as BigInt end-to-end.
 */

import { sha256, hmacSha256 } from '@bitauth/libauth'
import { sha256 as nobleSha256 } from '@noble/hashes/sha2.js'

/* ── Parameters (FIPS 205 Table 2) ─────────────────────────────────────────── */

export const SLHDSA_N = 16 // n
export const SLHDSA_H = 63 // h
export const SLHDSA_D = 7 // d
export const SLHDSA_HP = 9 // h' = h / d
export const SLHDSA_A = 12 // a (FORS tree height)
export const SLHDSA_K = 14 // k (number of FORS trees)
export const SLHDSA_LG_W = 4 // lg_w
export const SLHDSA_M = 30 // m (message digest bytes)

export const SLHDSA_W = 16 // w = 2^lg_w
export const SLHDSA_LEN1 = 32 // len1 = ceil(8n / lg_w)
export const SLHDSA_LEN2 = 3 // len2 (precomputed, FIPS 205 §3.2)
export const SLHDSA_LEN = 35 // len = len1 + len2

export const SLHDSA_PUBKEY_SIZE = 32 // PK.seed || PK.root
export const SLHDSA_SECKEY_SIZE = 64 // SK.seed || SK.prf || PK.seed || PK.root
export const SLHDSA_SEED_SIZE = 48 // SK.seed || SK.prf || PK.seed
export const SLHDSA_SIG_SIZE = 7856 // (1 + k(1+a) + h + d*len) * n

/* Digest slice lengths for SLH-DSA-SHA2-128s (FIPS 205 Algorithms 19-20):
 * md = ceil(k*a/8) = 21 B; idx_tree = ceil((h-h')/8) = 7 B; idx_leaf = ceil(h'/8) = 2 B. */
const MD_BYTES = 21
const IDX_TREE_BYTES = 7
const IDX_LEAF_BYTES = 2
const IDX_TREE_MASK = (1n << 54n) - 1n // 2^(h-h') - 1
const IDX_LEAF_MASK = (1 << 9) - 1 // 2^h' - 1

/* ── ADRS types (FIPS 205 §4.3) ────────────────────────────────────────────── */

const TYPE_WOTS_HASH = 0
const TYPE_WOTS_PK = 1
const TYPE_TREE = 2
const TYPE_FORS_TREE = 3
const TYPE_FORS_ROOTS = 4
const TYPE_WOTS_PRF = 5
const TYPE_FORS_PRF = 6

/* ── Byte helpers (FIPS 205 Algorithms 2-3: toInt / toByte, big-endian) ───── */

function writeBE(buf, offset, value, len) {
  let v = BigInt(value)
  for (let i = len - 1; i >= 0; i--) {
    buf[offset + i] = Number(v & 0xffn)
    v >>= 8n
  }
}

function readBE(buf, offset, len) {
  let v = 0n
  for (let i = 0; i < len; i++) v = (v << 8n) | BigInt(buf[offset + i])
  return v
}

function toByte(value, len) {
  const out = new Uint8Array(len)
  writeBE(out, 0, value, len)
  return out
}

/* base_2b (FIPS 205 Algorithm 4): the base-2^b representation of the first
 * out_len*b bits of X, big-endian bit order within each byte. */
function base2b(bytes, b, outLen) {
  const out = new Array(outLen)
  let inIdx = 0
  let bits = 0
  let total = 0
  for (let o = 0; o < outLen; o++) {
    while (bits < b) {
      total = (total << 8) + bytes[inIdx++]
      bits += 8
    }
    bits -= b
    out[o] = (total >>> bits) & ((1 << b) - 1)
  }
  return out
}

function concatBytes(arrays) {
  let total = 0
  for (const a of arrays) total += a.length
  const out = new Uint8Array(total)
  let o = 0
  for (const a of arrays) {
    out.set(a, o)
    o += a.length
  }
  return out
}

/* ── ADRS: the 32-byte address (FIPS 205 §4.3, Table 1) ──────────────────────
 * [0:4]=layer  [4:16]=tree  [16:20]=type  [20:24]=keyPair
 * [24:28]=chain | treeHeight  [28:32]=hash | treeIndex
 * setTypeAndClear(Y): type <- Y, final 12 bytes <- 0. */

class Adrs {
  constructor() {
    this.b = new Uint8Array(32)
  }

  clone() {
    const a = new Adrs()
    a.b.set(this.b)
    return a
  }

  setLayerAddress(l) {
    writeBE(this.b, 0, l, 4)
  }

  setTreeAddress(t) {
    writeBE(this.b, 4, t, 12)
  }

  setTypeAndClear(y) {
    writeBE(this.b, 16, y, 4)
    this.b.fill(0, 20, 32)
  }

  setKeyPairAddress(i) {
    writeBE(this.b, 20, i, 4)
  }

  getKeyPairAddress() {
    return Number(readBE(this.b, 20, 4))
  }

  setChainAddress(i) {
    writeBE(this.b, 24, i, 4)
  }

  setTreeHeight(i) {
    writeBE(this.b, 24, i, 4)
  }

  setHashAddress(i) {
    writeBE(this.b, 28, i, 4)
  }

  setTreeIndex(i) {
    writeBE(this.b, 28, i, 4)
  }

  getTreeIndex() {
    return Number(readBE(this.b, 28, 4))
  }

  /* ADRS_c (FIPS 205 Figure 18): ADRS[3] ‖ ADRS[8:16] ‖ ADRS[19] ‖ ADRS[20:32] —
   * layer(1) ‖ tree(8) ‖ type(1) ‖ the 12-byte keyPair/chain|height/hash|index union. */
  compressed() {
    const c = new Uint8Array(22)
    c[0] = this.b[3]
    c.set(this.b.subarray(8, 16), 1)
    c[9] = this.b[19]
    c.set(this.b.subarray(20, 32), 10)
    return c
  }
}

/* ── §11.2.1 hash instantiations (SLH-DSA-SHA2-128s) ──────────────────────── */

const ZEROS_48 = new Uint8Array(48) // toByte(0, 64 - n), n = 16

/* The 2-SHA-256 midstate (v2 signing speedup, MEASURED before shipping):
 * every F/H/PRF preimage begins with the 80 bytes PK.seed ‖ 0*48 — the first 64
 * form a complete SHA-256 block that is CONSTANT for the whole key, so its
 * compression state is computed once per key (the remaining 16 zero bytes stay
 * in the incremental hash's pending buffer); each call then costs exactly ONE
 * compression — the 38-byte tail ADRS_c ‖ M plus final padding — instead of two.
 *
 * THE BACKEND LANDMINE (measured live, 2026-12-12): this only wins when the hash
 * state stays in JS memory. libauth's sha256 is a WASM instance — its
 * init/update/final API marshals the ~108-B raw state across the wasm boundary
 * on EVERY call (update + final = 3 crossings), which costs MORE than the saved
 * compression: the wasm-midstate variant measured ~10% SLOWER end-to-end
 * (namecheap idle box, interleaved A/B: 7,451 ms one-shot vs 8,192 ms wasm-
 * midstate median). noble's pure-JS sha256 (create/clone/update/digest, an
 * existing direct dep — notes-multi6.js already imports it) keeps the midstate
 * in JS: 7,750 ms one-shot vs 6,388 ms noble-midstate median = 1.21x. Output is
 * byte-identical (the compression function is deterministic) — pinned by the
 * ACVP + live-oracle specs plus the incremental-equivalence spec. */
let noblePrefixRef = null
let noblePrefixHash = null

function noblePrefix(pkSeed) {
  if (noblePrefixRef === null || noblePrefixRef.length !== pkSeed.length
    || !noblePrefixRef.every((b, i) => b === pkSeed[i])) {
    noblePrefixRef = pkSeed.slice()
    noblePrefixHash = nobleSha256.create().update(concatBytes([pkSeed, ZEROS_48]))
  }
  return noblePrefixHash
}

/* F = H = T_len = Trunc_n(SHA-256(PK.seed ‖ 0*48 ‖ ADRS_c ‖ M))  (§11.2.1) */
function hashF(pkSeed, adrs, message) {
  const h = noblePrefix(pkSeed).clone()
  h.update(adrs.compressed())
  h.update(message)
  return h.digest().subarray(0, SLHDSA_N)
}

/* PRF = Trunc_n(SHA-256(PK.seed ‖ 0*48 ‖ ADRS_c ‖ SK.seed))  (§11.2.1) */
function prf(pkSeed, skSeed, adrs) {
  const h = noblePrefix(pkSeed).clone()
  h.update(adrs.compressed())
  h.update(skSeed)
  return h.digest().subarray(0, SLHDSA_N)
}

/* PRF_msg = Trunc_n(HMAC-SHA-256(SK.prf, opt_rand ‖ M))  (§11.2.1) */
function prfMsg(skPrf, optRand, message) {
  return hmacSha256(skPrf, concatBytes([optRand, message])).subarray(0, SLHDSA_N)
}

/* H_msg = MGF1-SHA-256(R ‖ PK.seed ‖ SHA-256(R ‖ PK.seed ‖ PK.root ‖ M), m)
 * (§11.2.1; MGF1 per RFC 8017 B.2.1 — for m = 30 a single SHA-256 block suffices). */
function hMsg(r, pkSeed, pkRoot, message) {
  const inner = sha256.hash(concatBytes([r, pkSeed, pkRoot, message]))
  const seed = concatBytes([r, pkSeed, inner])
  const t = sha256.hash(concatBytes([seed, new Uint8Array(4)]))
  return t.subarray(0, SLHDSA_M)
}

/* ── WOTS+ (FIPS 205 Algorithms 5-8) ──────────────────────────────────────── */

/* Algorithm 5: chain(X, i, s, PK.seed, ADRS) — iterate F s times from index i. */
function chain(x, start, steps, pkSeed, adrs) {
  let tmp = x
  for (let j = start; j < start + steps; j++) {
    adrs.setHashAddress(j)
    tmp = hashF(pkSeed, adrs, tmp)
  }
  return tmp
}

/* Algorithm 6: wots_pkGen(SK.seed, PK.seed, ADRS). */
function wotsPkGen(skSeed, pkSeed, adrs) {
  const skAdrs = adrs.clone()
  skAdrs.setTypeAndClear(TYPE_WOTS_PRF)
  skAdrs.setKeyPairAddress(adrs.getKeyPairAddress())
  const tmp = new Array(SLHDSA_LEN)
  for (let i = 0; i < SLHDSA_LEN; i++) {
    skAdrs.setChainAddress(i)
    const sk = prf(pkSeed, skSeed, skAdrs)
    adrs.setChainAddress(i)
    tmp[i] = chain(sk, 0, SLHDSA_W - 1, pkSeed, adrs)
  }
  const wotspkAdrs = adrs.clone()
  wotspkAdrs.setTypeAndClear(TYPE_WOTS_PK)
  wotspkAdrs.setKeyPairAddress(adrs.getKeyPairAddress())
  return hashF(pkSeed, wotspkAdrs, concatBytes(tmp))
}

/* The msg + checksum limbs shared by Algorithms 7 and 8 (their lines 1-7). */
function wotsMsgChecksum(message) {
  const msg = base2b(message, SLHDSA_LG_W, SLHDSA_LEN1)
  let csum = 0
  for (let i = 0; i < SLHDSA_LEN1; i++) csum += SLHDSA_W - 1 - msg[i]
  // csum <- csum << ((8 - ((len2 * lg_w) mod 8)) mod 8)  — 4 for lg_w = 4, len2 = 3.
  csum <<= (8 - ((SLHDSA_LEN2 * SLHDSA_LG_W) % 8)) % 8
  return msg.concat(base2b(toByte(csum, Math.ceil((SLHDSA_LEN2 * SLHDSA_LG_W) / 8)), SLHDSA_LG_W, SLHDSA_LEN2))
}

/* Algorithm 7: wots_sign(M, SK.seed, PK.seed, ADRS). */
function wotsSign(message, skSeed, pkSeed, adrs) {
  const msg = wotsMsgChecksum(message)
  const skAdrs = adrs.clone()
  skAdrs.setTypeAndClear(TYPE_WOTS_PRF)
  skAdrs.setKeyPairAddress(adrs.getKeyPairAddress())
  const sig = new Array(SLHDSA_LEN)
  for (let i = 0; i < SLHDSA_LEN; i++) {
    skAdrs.setChainAddress(i)
    const sk = prf(pkSeed, skSeed, skAdrs)
    adrs.setChainAddress(i)
    sig[i] = chain(sk, 0, msg[i], pkSeed, adrs)
  }
  return sig
}

/* Algorithm 8: wots_pkFromSig(sig, M, PK.seed, ADRS). */
function wotsPkFromSig(sig, message, pkSeed, adrs) {
  const msg = wotsMsgChecksum(message)
  const tmp = new Array(SLHDSA_LEN)
  for (let i = 0; i < SLHDSA_LEN; i++) {
    adrs.setChainAddress(i)
    tmp[i] = chain(sig[i], msg[i], SLHDSA_W - 1 - msg[i], pkSeed, adrs)
  }
  const wotspkAdrs = adrs.clone()
  wotspkAdrs.setTypeAndClear(TYPE_WOTS_PK)
  wotspkAdrs.setKeyPairAddress(adrs.getKeyPairAddress())
  return hashF(pkSeed, wotspkAdrs, concatBytes(tmp))
}

/* ── XMSS (FIPS 205 Algorithms 9-11) ──────────────────────────────────────── */

/* Algorithm 9: xmss_node(SK.seed, i, z, PK.seed, ADRS). */
function xmssNode(skSeed, i, z, pkSeed, adrs) {
  if (z === 0) {
    adrs.setTypeAndClear(TYPE_WOTS_HASH)
    adrs.setKeyPairAddress(i)
    return wotsPkGen(skSeed, pkSeed, adrs)
  }
  const lnode = xmssNode(skSeed, 2 * i, z - 1, pkSeed, adrs)
  const rnode = xmssNode(skSeed, 2 * i + 1, z - 1, pkSeed, adrs)
  adrs.setTypeAndClear(TYPE_TREE)
  adrs.setTreeHeight(z)
  adrs.setTreeIndex(i)
  return hashF(pkSeed, adrs, concatBytes([lnode, rnode]))
}

/* Algorithm 10: xmss_sign(M, SK.seed, idx, PK.seed, ADRS). */
function xmssSign(message, skSeed, idx, pkSeed, adrs) {
  const auth = new Array(SLHDSA_HP)
  for (let j = 0; j < SLHDSA_HP; j++) {
    auth[j] = xmssNode(skSeed, Math.floor(idx / 2 ** j) ^ 1, j, pkSeed, adrs)
  }
  adrs.setTypeAndClear(TYPE_WOTS_HASH)
  adrs.setKeyPairAddress(idx)
  const sig = wotsSign(message, skSeed, pkSeed, adrs)
  return { wots: sig, auth }
}

/* Algorithm 11: xmss_pkFromSig(idx, SIG_XMSS, M, PK.seed, ADRS). */
function xmssPkFromSig(idx, sigXmss, message, pkSeed, adrs) {
  adrs.setTypeAndClear(TYPE_WOTS_HASH)
  adrs.setKeyPairAddress(idx)
  let node = wotsPkFromSig(sigXmss.wots, message, pkSeed, adrs)
  adrs.setTypeAndClear(TYPE_TREE)
  adrs.setTreeIndex(idx)
  for (let k = 0; k < SLHDSA_HP; k++) {
    adrs.setTreeHeight(k + 1)
    if (Math.floor(idx / 2 ** k) % 2 === 0) {
      adrs.setTreeIndex(adrs.getTreeIndex() / 2)
      node = hashF(pkSeed, adrs, concatBytes([node, sigXmss.auth[k]]))
    } else {
      adrs.setTreeIndex((adrs.getTreeIndex() - 1) / 2)
      node = hashF(pkSeed, adrs, concatBytes([sigXmss.auth[k], node]))
    }
  }
  return node
}

/* ── Hypertree (FIPS 205 Algorithms 12-13) ─────────────────────────────────── */

const XMSS_SIG_N = (SLHDSA_HP + SLHDSA_LEN) * SLHDSA_N
const HT_SIG_N = (SLHDSA_H + SLHDSA_D * SLHDSA_LEN) * SLHDSA_N

/* Algorithm 12: ht_sign(M, SK.seed, PK.seed, idx_tree, idx_leaf).
 * idx_tree may be up to 2^54 - 1 — BigInt throughout, per the FIPS 205 note that
 * implementations shall not lose precision (Section 3.1, floating-point rule). */
function htSign(message, skSeed, pkSeed, idxTree, idxLeaf) {
  const adrs = new Adrs()
  adrs.setTreeAddress(idxTree)
  let sigTmp = xmssSign(message, skSeed, idxLeaf, pkSeed, adrs)
  let out = [sigTmp]
  let root = xmssPkFromSig(idxLeaf, sigTmp, message, pkSeed, adrs)
  for (let j = 1; j < SLHDSA_D; j++) {
    const leaf = Number(idxTree & 511n) // idx_tree mod 2^h'
    idxTree >>= 9n // drop the h' least significant bits
    adrs.setLayerAddress(j)
    adrs.setTreeAddress(idxTree)
    sigTmp = xmssSign(root, skSeed, leaf, pkSeed, adrs)
    out.push(sigTmp)
    if (j < SLHDSA_D - 1) {
      root = xmssPkFromSig(leaf, sigTmp, root, pkSeed, adrs)
    }
  }
  return out
}

/* Algorithm 13: ht_verify(M, SIG_HT, PK.seed, idx_tree, idx_leaf, PK.root). */
function htVerify(message, sigHt, pkSeed, idxTree, idxLeaf, pkRoot) {
  const adrs = new Adrs()
  adrs.setTreeAddress(idxTree)
  let node = xmssPkFromSig(idxLeaf, sigHt[0], message, pkSeed, adrs)
  for (let j = 1; j < SLHDSA_D; j++) {
    const leaf = Number(idxTree & 511n)
    idxTree >>= 9n
    adrs.setLayerAddress(j)
    adrs.setTreeAddress(idxTree)
    node = xmssPkFromSig(leaf, sigHt[j], node, pkSeed, adrs)
  }
  const pkRootBytes = pkRoot
  for (let i = 0; i < SLHDSA_N; i++) {
    if (node[i] !== pkRootBytes[i]) return false
  }
  return true
}

/* ── FORS (FIPS 205 Algorithms 14-17) ──────────────────────────────────────── */

/* Algorithm 14: fors_skGen(SK.seed, PK.seed, ADRS, idx). */
function forsSkGen(skSeed, pkSeed, adrs, idx) {
  const skAdrs = adrs.clone()
  skAdrs.setTypeAndClear(TYPE_FORS_PRF)
  skAdrs.setKeyPairAddress(adrs.getKeyPairAddress())
  skAdrs.setTreeIndex(idx)
  return prf(pkSeed, skSeed, skAdrs)
}

/* Algorithm 15: fors_node(SK.seed, i, z, PK.seed, ADRS). */
function forsNode(skSeed, i, z, pkSeed, adrs) {
  if (z === 0) {
    const sk = forsSkGen(skSeed, pkSeed, adrs, i)
    adrs.setTreeHeight(0)
    adrs.setTreeIndex(i)
    return hashF(pkSeed, adrs, sk)
  }
  const lnode = forsNode(skSeed, 2 * i, z - 1, pkSeed, adrs)
  const rnode = forsNode(skSeed, 2 * i + 1, z - 1, pkSeed, adrs)
  adrs.setTreeHeight(z)
  adrs.setTreeIndex(i)
  return hashF(pkSeed, adrs, concatBytes([lnode, rnode]))
}

/* Algorithm 16: fors_sign(md, SK.seed, PK.seed, ADRS). */
function forsSign(md, skSeed, pkSeed, adrs) {
  const indices = base2b(md, SLHDSA_A, SLHDSA_K)
  const parts = []
  for (let i = 0; i < SLHDSA_K; i++) {
    parts.push(forsSkGen(skSeed, pkSeed, adrs, i * 2 ** SLHDSA_A + indices[i]))
    for (let j = 0; j < SLHDSA_A; j++) {
      const s = Math.floor(indices[i] / 2 ** j) ^ 1
      parts.push(forsNode(skSeed, i * 2 ** (SLHDSA_A - j) + s, j, pkSeed, adrs))
    }
  }
  return parts
}

/* Algorithm 17: fors_pkFromSig(SIG_FORS, md, PK.seed, ADRS). */
function forsPkFromSig(sigFors, md, pkSeed, adrs) {
  const indices = base2b(md, SLHDSA_A, SLHDSA_K)
  const roots = new Array(SLHDSA_K)
  let o = 0
  for (let i = 0; i < SLHDSA_K; i++) {
    const sk = sigFors[o++]
    adrs.setTreeHeight(0)
    adrs.setTreeIndex(i * 2 ** SLHDSA_A + indices[i])
    let node = hashF(pkSeed, adrs, sk)
    for (let j = 0; j < SLHDSA_A; j++) {
      const auth = sigFors[o++]
      adrs.setTreeHeight(j + 1)
      if (Math.floor(indices[i] / 2 ** j) % 2 === 0) {
        adrs.setTreeIndex(adrs.getTreeIndex() / 2)
        node = hashF(pkSeed, adrs, concatBytes([node, auth]))
      } else {
        adrs.setTreeIndex((adrs.getTreeIndex() - 1) / 2)
        node = hashF(pkSeed, adrs, concatBytes([auth, node]))
      }
    }
    roots[i] = node
  }
  const forspkAdrs = adrs.clone()
  forspkAdrs.setTypeAndClear(TYPE_FORS_ROOTS)
  forspkAdrs.setKeyPairAddress(adrs.getKeyPairAddress())
  return hashF(pkSeed, forspkAdrs, concatBytes(roots))
}

/* ── SLH-DSA internal functions (FIPS 205 Algorithms 18-20) ───────────────── */

/* Algorithm 18: slh_keygen_internal(SK.seed, SK.prf, PK.seed).
 * The 48-byte seed layout matches the FIPS 205 §9.1 key structure (and the NIST
 * ACVP keyGen vectors): SK.seed ‖ SK.prf ‖ PK.seed. */
export function slhKeygenSeeded(seed48) {
  if (seed48.length !== SLHDSA_SEED_SIZE) {
    throw new Error(`SLH-DSA seed must be ${SLHDSA_SEED_SIZE} bytes, got ${seed48.length}`)
  }
  const skSeed = seed48.subarray(0, 16)
  const skPrf = seed48.subarray(16, 32)
  const pkSeed = seed48.subarray(32, 48)
  const adrs = new Adrs()
  adrs.setLayerAddress(SLHDSA_D - 1)
  const pkRoot = xmssNode(skSeed, 0, SLHDSA_HP, pkSeed, adrs)
  const publicKey = new Uint8Array(SLHDSA_PUBKEY_SIZE)
  publicKey.set(pkSeed, 0)
  publicKey.set(pkRoot, 16)
  const secretKey = new Uint8Array(SLHDSA_SECKEY_SIZE)
  secretKey.set(skSeed, 0)
  secretKey.set(skPrf, 16)
  secretKey.set(publicKey, 32)
  return { secretKey, publicKey }
}

/* Algorithm 19: slh_sign_internal(M, SK, addrnd) — the hedged variant when
 * addrnd is provided, the deterministic variant (opt_rand <- PK.seed) when
 * addrnd is null. */
function slhSignInternal(message, secretKey, addrnd) {
  const skSeed = secretKey.subarray(0, 16)
  const skPrf = secretKey.subarray(16, 32)
  const pkSeed = secretKey.subarray(32, 48)
  const pkRoot = secretKey.subarray(48, 64)
  const adrs = new Adrs()
  const optRand = addrnd === null || addrnd === undefined ? pkSeed : addrnd
  const r = prfMsg(skPrf, optRand, message)
  const digest = hMsg(r, pkSeed, pkRoot, message)
  const md = digest.subarray(0, MD_BYTES)
  const tmpIdxTree = readBE(digest, MD_BYTES, IDX_TREE_BYTES)
  const tmpIdxLeaf = readBE(digest, MD_BYTES + IDX_TREE_BYTES, IDX_LEAF_BYTES)
  const idxTree = tmpIdxTree & IDX_TREE_MASK
  const idxLeaf = Number(tmpIdxLeaf & BigInt(IDX_LEAF_MASK))
  adrs.setTreeAddress(idxTree)
  adrs.setTypeAndClear(TYPE_FORS_TREE)
  adrs.setKeyPairAddress(idxLeaf)
  const sigFors = forsSign(md, skSeed, pkSeed, adrs)
  const pkFors = forsPkFromSig(sigFors, md, pkSeed, adrs)
  const sigHt = htSign(pkFors, skSeed, pkSeed, idxTree, idxLeaf)
  return { r, sigFors, sigHt }
}

/* Algorithm 20: slh_verify_internal(M, SIG, PK). */
function slhVerifyInternal(message, sig, publicKey) {
  if (sig.length !== SLHDSA_SIG_SIZE) return false
  const pkSeed = publicKey.subarray(0, 16)
  const pkRoot = publicKey.subarray(16, 32)
  const adrs = new Adrs()
  const r = sig.subarray(0, 16)
  let o = 16
  const sigFors = new Array(SLHDSA_K * (SLHDSA_A + 1))
  for (let i = 0; i < sigFors.length; i++) {
    sigFors[i] = sig.subarray(o, o + 16)
    o += 16
  }
  const sigHt = new Array(SLHDSA_D)
  for (let j = 0; j < SLHDSA_D; j++) {
    sigHt[j] = { wots: new Array(SLHDSA_LEN), auth: new Array(SLHDSA_HP) }
    for (let i = 0; i < SLHDSA_LEN; i++) {
      sigHt[j].wots[i] = sig.subarray(o, o + 16)
      o += 16
    }
    for (let i = 0; i < SLHDSA_HP; i++) {
      sigHt[j].auth[i] = sig.subarray(o, o + 16)
      o += 16
    }
  }
  const digest = hMsg(r, pkSeed, pkRoot, message)
  const md = digest.subarray(0, MD_BYTES)
  const idxTree = readBE(digest, MD_BYTES, IDX_TREE_BYTES) & IDX_TREE_MASK
  const idxLeaf = Number(readBE(digest, MD_BYTES + IDX_TREE_BYTES, IDX_LEAF_BYTES) & BigInt(IDX_LEAF_MASK))
  adrs.setTreeAddress(idxTree)
  adrs.setTypeAndClear(TYPE_FORS_TREE)
  adrs.setKeyPairAddress(idxLeaf)
  const pkFors = forsPkFromSig(sigFors, md, pkSeed, adrs)
  return htVerify(pkFors, sigHt, pkSeed, idxTree, idxLeaf, pkRoot)
}

/* ── Public API (FIPS 205 Algorithms 21-22 + 24, pure version) ───────────── */

/* Pure-mode message prefix (FIPS 205 Algorithm 22 line 8 / Algorithm 24):
 * M' = toByte(0, 1) ‖ toByte(|ctx|, 1) ‖ ctx ‖ M. */
function pureMessage(message, ctx) {
  if (ctx && ctx.length > 255) {
    throw new Error('SLH-DSA context string exceeds 255 bytes')
  }
  return concatBytes([new Uint8Array([0, ctx ? ctx.length : 0]), ctx || new Uint8Array(0), message])
}

/* slh_sign (Algorithm 22, hedged by default): sign a message under a 64-byte
 * SLH-DSA-SHA2-128s secret key. `options.addrnd` supplies the hedging randomness
 * (16 bytes); when omitted, the deterministic variant signs with opt_rand =
 * PK.seed (FIPS 205 §9.2). `options.ctx` is the pure-mode context string
 * (empty by default — the vault always signs with the empty context). */
export function slhSign(secretKey, message, options = {}) {
  if (secretKey.length !== SLHDSA_SECKEY_SIZE) {
    throw new Error(`SLH-DSA secret key must be ${SLHDSA_SECKEY_SIZE} bytes, got ${secretKey.length}`)
  }
  const m = pureMessage(message, options.ctx)
  const { r, sigFors, sigHt } = slhSignInternal(m, secretKey, options.addrnd ?? null)
  const sig = new Uint8Array(SLHDSA_SIG_SIZE)
  let o = 0
  sig.set(r, o)
  o += 16
  for (const part of sigFors) {
    sig.set(part, o)
    o += 16
  }
  for (const layer of sigHt) {
    for (const part of layer.wots) {
      sig.set(part, o)
      o += 16
    }
    for (const part of layer.auth) {
      sig.set(part, o)
      o += 16
    }
  }
  return sig
}

/* slh_verify (Algorithm 24, pure version): verify a 7,856-byte signature over a
 * message under a 32-byte SLH-DSA-SHA2-128s public key. */
export function slhVerify(publicKey, sig, message, options = {}) {
  if (publicKey.length !== SLHDSA_PUBKEY_SIZE) return false
  return slhVerifyInternal(pureMessage(message, options.ctx), sig, publicKey)
}
