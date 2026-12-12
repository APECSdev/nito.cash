# SESSION HANDOFF — 2026-12-11d — THE PQAI VAULT: clean-room decided, trust anchor green, the byte-oracle committed, tranche 1 (the signer) shipped

Read this FIRST next PQ-vault session. The mission record lives in AGENTS.md ("CURRENT
MISSION (2026-12-11d)"). This doc carries the deep recipes + the verification record.

> **RENAME 2026-12-12 (the owner's order): the product is "QUANTUM VAULT" — none of the
> upstream's identifiers, internal paths included.** The paths below predate the rename:
> read `src/lib/pqvault/` as `src/lib/quantum-vault/` and `tests/fixtures/pqvault/` as
> `tests/fixtures/quantum-vault/` (the specs are now quantum-vault-*.spec.js). This is a
> DATED historical record — kept verbatim; AGENTS.md carries the live paths.

## 1. The binding decisions (the owner, this session)

1. **CLEAN-ROOM** — implement from FIPS 205 + CHIP-2026-06 + their published docs/thread +
   the on-chain mainnet txs. **The pq-vault LICENSE is CONFIRMED ABSENT** (GitHub API
   `license: None`; the only LICENSE file in the tree covers their vendored FN-DSA dep).
   Their code is reference-only. The owner's X ask to Pat is live
   (x.com/0xShomari/status/2131475080463176019); clean-room proceeds regardless — a license
   grant would only ever ADD the option to vendor, never the obligation.
2. **Nito-seed-derived keys** — the m/20561'/… hardened legs from the Nito wallet master
   seed (RAM-only; one backup covers the vault).
3. **P2SH20** (P2SH32 shares the keys; only the 12-B preamble differs).
4. **Chipnet acceptance first** (create → deposit → withdraw → escape, pre-broadcast VM
   gate, our Fulcrum cluster, txids recorded); mainnet only on the owner GO.
5. **The surface = Concierge Door 01** (option A): the Quantumroot preview slot becomes the
   REAL vault service rendered in-page (`activeService` swap in Lobby.vue — the CashShuffle
   door-03 pattern; NO new route, no nav entries).
6. The X post: the owner's own words, live at the link in §1.1.

## 2. The trust anchor — pq-vault's suite, 61/61 on the VM

- Clone: `~/apps/pq-vault` on the VM, commit `497c307` "Init" (pushed 2026-12-09, v0.2.0);
  a reference clone also lives at `/Workspace/apecsdev/pq-vault` on the dev host.
- `npm install` (needs `PATH=$HOME/bin:$PATH` — npm's `#!/usr/bin/env node` shim misses
  `~/bin` in non-interactive ssh).
- First run 51/61 → 59/61 (CLI `--testTimeout=600000`) → **61/61** after patching the two
  HARDCODED per-test budgets in the VM clone (CLI flags cannot override per-test `it()`
  args): `src/lib/__tests__/composite-vault.test.ts:1238` `30_000 → 600_000`, and
  `src/lib/__tests__/vault.test.ts:2049` `60_000 → 600_000`. These are verification-only
  edits in THEIR repo, deliberately uncommitted.
- Rerun recipe: `cd ~/apps/pq-vault && PATH=$HOME/bin:$PATH npm test -- --testTimeout=600000`
  (~3 min on a quiet box; the heavy VM tests are SLH-DSA keygen/sign/verify + full
  BCH_2026_05 spends).
- What the green run proves for US: their cryptographic core (ACVP KAT + noble
  cross-checks + the pure SLH-DSA VM spend + the 317-B router with the live-mainnet lock +
  the hardened-only m/20561' derivation + the multi-UTXO escape) all behaves as published
  on OUR libauth version — the same `@bitauth/libauth` `3.1.0-next.8` we ship.

## 3. The byte-oracle — commit 88d75de (CI-green)

`apps/web/tests/fixtures/pqvault/` — the four canonical mainnet txs + every extracted
component + `PROVENANCE.md`. Pulled 2026-12-11 via **blockchair**
(`/bitcoin-cash/raw/transaction/{txid}` — the ONLY working public raw-tx API from this
network; bch.imaginary.cash + the esplora-REST explorers do not serve txs here).

| Role | Txid | Block | Size |
| --- | --- | --- | --- |
| Vault funding (CREATE) | `efe37f6a1cd9b6d415e7c06c1671c41aae0b11a997d30406febc9f1f240649df` | 980,918 | 370 B |
| Hybrid spend (branch `<1>`) | `aebd17ed98e54d0175371052c1798bf49a47f300d8d4ae5be00a6949c5987732` | 980,918 | 10,036 B |
| Q-Day escape (branch `<0>`) | `265b690d764ea3ce0a16fd1600335a160d45468b3359b1f982993cdf03e44535` | 980,918 | 10,016 B |
| Pure SLH-DSA CashTokens spend | `6302dd40acf9af4ead81d75f8042e878c9670d0bc65c6b5930f5e78e3321cf86` | 980,263 | 9,497 B |

The three hybrid-lifecycle txs all confirmed in ONE block; the escape spends the hybrid
tx's own out1 (38,458 sats back to the same `aa20c1a354f0…` lock) — the two-branch lineage
is live chain state, not a claim.

On-chain pin verifications (all byte-exact vs the published constants):

| Component | Size | Digest |
| --- | --- | --- |
| Router redeem | 317 B | HASH256 `c1a354f0d3dfc1dd16d82042158a667799756fee2e1d059111f6a46f0ae02d83` |
| Router preamble (on-chain variant) | 12 B | `02aa20c1aa01877e7ec0c788` (P2SH32) — ours: `02a914c1a901877e7ec0c788` (P2SH20) |
| slhdsa_cds_body | 613 B | SHA256 `8ecc835c00c712cdccd365813294507f90388f3a255c30a486b23dd2f44b5b37` |
| escape_builder | 118 B | SHA256 `6c7e005a07012b0720fe2e08c1a928c0f50fc493c1e20fdba286e17bb76931ba` |
| filler | 800 B | all-zero |
| compound sig (hybrid) | 7,922 B | `0x40 ‖ schnorr64 ‖ slhdsa7856 ‖ 0x61` |
| compound pk | 66 B | `secp33 ‖ 0x08 ‖ slhdsa32` |
| pure-v2 redeem | 1,412 B | SHA256 `3f1049f745fa0f8df3c237168d8a7ff39ce4f21f6951a1accc286a51b851f8d9` |

Measured lifecycle economics: fund 100,000 → hybrid spend (50,000 out, 38,458 back to the
vault, **fee 11,542**) → escape (**fee 11,519**, vault emptied) — ≈ 1.15 sat/B, the same
P2PKH (`76a914bfe9ed4e…`) receiving every withdrawal.

## 4. Tranche 1 — the clean-room signer, commit 51b9ade (CI-green)

`apps/web/src/lib/pqvault/slhdsa128s.js` — SLH-DSA-SHA2-128s keygen/sign/verify authored
from the FIPS 205 text (public domain; the PDF→text extraction is the authoring source —
re-fetch any time: `curl -sL https://nvlpubs.nist.gov/nistpubs/FIPS/NIST.FIPS.205.pdf |
pdftotext -layout -`; the extracted text at /tmp is volatile, do not rely on it).

The pins (all green, `tests/unit/pqvault-slhdsa.spec.js` 9/9):
- NIST ACVP `SLH-DSA-keyGen-FIPS205` tcId=1: keygen pk/sk byte-exact; the deterministic
  hedged SigGen signature byte-exact (sha256 `e65c96de…`).
- **The live mainnet signatures verify**: hybrid msg = **SHA256(mid)**; escape msg = the
  `'HYB-MIG'` digest **directly** (NOT double-hashed). Empirical protocol fact: the same
  613-B verifier body, two framings — branch `<1>` applies OP_SHA256(mid) before the SLH
  leg (the CS+CDS Theorem-1 chain), branch `<0>` feeds the builder output as-is.
- Round-trips, deterministic/hedged variants, pure-mode ctx binding, tamper rejection.

Timing (dev host, naive hash path): **keygen 1.8 s | sign 14.7 s | verify 13 ms**. The 2×
optimization (precomputed SHA-256 midstate of the constant first block
`PK.seed ‖ 0x48`, via libauth `instantiateSha256`) is deliberately deferred — correctness
first; revisit if the browser acceptance shows pain.

## 5. The escape-branch review (the obligation we accepted — status)

Source-read verdict (their `composite-script.ts` `buildUniversalHybridEscapeRedeemScript` +
on-chain bytes): branch `<0>` is gated by EXACTLY — the `<0>` selector pin, the
canonical-body SHA256 pin (no substituted verifier possible), the canonical 118-B builder
SHA256 pin, `esc_msg_hash == builder(tx)`, `HASH256(esc_pk) == ESC_PK_HASH`, then the
strict-NULLFAIL SLH-DSA-128s verify. **Nothing weaker than the SLH-DSA check gates the
escape.** The escape key (leg 2') is a SEPARATE hidden SLH-DSA key, revealed only at
escape time; normal spends never expose it (address-reuse safe). Escape spends carry
0 SigChecks. Tranche 2's byte-parity specs will harden this from "read" to
"reproduced-bytes + VM-gated".

## 6. Landmines (new this session)

1. **vitest `coverage.reportOnFailure` defaults false** — a failed test silently skips the
   ENTIRE coverage report (two full-suite runs wrote nothing). Green first, coverage second.
2. CLI `--testTimeout` cannot override per-test `it(..., n)` budgets — edit the spec.
3. FIPS 205 ADRS_c field order: `layer(1) ‖ tree(8) ‖ type(1) ‖ union(12)`. A swapped
   type/tree order self-round-trips but fails NIST — the ACVP KAT is the detector.
4. BigInt everywhere the hypertree index flows (idx_tree < 2^54 > Number.MAX_SAFE_INTEGER).
5. The shared VM flakes 20s-budget tests under the parallel team's load; CI is the gate.
   (Shipped in 51b9ade: the `pool-multi6-witness` pipeline test now 60s — passes 11/11 in
   isolation.)
6. libauth `hmacSha256(secret, message)` is positional; `sha256.hash(bytes)`.
7. The MGF1 counter for H_msg is 4 zero bytes for m=30 (one SHA-256 block suffices).

## 7. The next tranches (in order)

2. **The script builders** (`src/lib/pqvault/`): the 613-B `slhdsa_cds_body`, the 118-B
   `'HYB-MIG\x02'` escape_builder, the 56-B hybrid_prefix, the WOTS+-chain/FORS/XMSS-in-script
   pieces (FIPS 205 semantics in BCH opcodes) — pinned BYTE-EXACT against the oracle
   fixtures; the 317-B router built with the P2SH20 preamble; then a spec that VM-gates a
   rebuilt spend of the on-chain shape (rebuild the hybrid tx's scriptSig with OUR builder +
   verify on `createVirtualMachineBch2026` both modes — the escape-corner proof).
3. **The tx builder**: vault CREATE (a plain send to the P2SH20 lock), WITHDRAW (the ~9.8 KB
   two-signature unlock; two-pass placeholder signing — Schnorr is fixed-length so the fee
   is byte-identical across passes; the SLH-DSA sig is also fixed-length at 7,856 B, so the
   whole compound sig can be placeholder-sized too), the escape flow, the pre-broadcast VM
   gate, broadcast via our Fulcrum cluster.
4. **Derivation + store**: m/20561'/145'|1'/0'/100'/0'/index'/leg' from the Nito seed
   (libauth `deriveHdPrivateNodeFromSeed` — hardened-only is asserted); legs 0'/1'/2'; the
   PQ leaf seed = `privateKey ‖ chainCode[0..16]` (48 B). Store module RAM-only (the ledger
   session pattern); persist PUBLIC metadata only (address, redeem hash, txids).
5. **The UI**: Door 01's preview content → the real vault service (option A, in-page).
6. **The chipnet acceptance** → then ask the owner for the mainnet GO.

## 8. Reference locations

- Their repo (REFERENCE ONLY — no license, do not vendor): `/Workspace/apecsdev/pq-vault`
  (dev host) + `~/apps/pq-vault` (VM, the 61/61 clone with the 2 timeout patches).
- FIPS 205: re-fetch per §4. CHIP-2026-06 + the upstream pqcash spec
  (github.com/A60AB5450353F40E/pqcash) + the bitcoincashresearch thread (topic 2745) are
  the tranche-2 reading list, not yet fetched this session.
- Our committed oracle: `apps/web/tests/fixtures/pqvault/` (PROVENANCE.md documents every
  pull + pin).
- The probe used during development: `apps/web/.pq-probe.mjs` (untracked scratch, the
  `.a-*.mjs` convention).
