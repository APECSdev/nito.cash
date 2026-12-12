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

- Their repo (REFERENCE + the 2026-12-12 public MIT grant on record — see §9; still do
  not vendor while the LICENSE file is pending, and no need regardless — our port is
  clean-room): `/Workspace/apecsdev/pq-vault`
  (dev host) + `~/apps/pq-vault` (VM, the 61/61 clone with the 2 timeout patches).
- FIPS 205: re-fetch per §4. CHIP-2026-06 + the upstream pqcash spec
  (github.com/A60AB5450353F40E/pqcash) + the bitcoincashresearch thread (topic 2745) are
  the tranche-2 reading list, not yet fetched this session.
- Our committed oracle: `apps/web/tests/fixtures/pqvault/` (PROVENANCE.md documents every
  pull + pin).
- The probe used during development: `apps/web/.pq-probe.mjs` (untracked scratch, the
  `.a-*.mjs` convention).

---

# COMPLETION ADDENDUM — 2026-12-12 — THE QUANTUM VAULT IS CHIPNET-LIVE (all six tranches shipped; the acceptance passed)

The original document above is kept verbatim (the 2026-12-11d record: the binding
decisions, the trust anchor, the byte-oracle, tranche 1). Everything it planned is now
DONE. The live state lives in AGENTS.md ("CURRENT MISSION (2026-12-12b)"); this addendum
records the completion against the original plan.

## The tranche ledger (every commit CI-green on master)

| Tranche | Commit | What shipped |
| --- | --- | --- |
| byte-oracle | `88d75de` | The three mainnet proof txs pinned as fixtures (the fund `efe37f6a…`, the hybrid spend `aebd17ed…`, the escape `265b690d…` — raw hex + witness extracts in `tests/fixtures/quantum-vault/`) |
| 1 — signer | `51b9ade` | `slhdsa128s.js` — the clean-room FIPS 205 SLH-DSA-SHA2-128s (n=16 h=63 d=7 h'=9 a=12 k=14 lg_w=4 m=30); 3 oracles: NIST ACVP byte-exact, the live mainnet sigs, round-trips |
| docs | `b5a8b9e` | This handoff |
| 2 — scripts | `554551f` | `script.js` (the 317-B router, both unlock wires byte-exact vs the oracle, the 4 canonical modules with SHA-256 registry pins + `checkModuleIntegrity`) + `hyb-mig.js` (the 'HYB-MIG\x02' digest) |
| 3 — tx builders | `70ae9e0` | `vault-tx.js` — the two-pass size-exact signing seam, sighash 0x61, `verifyVaultSpend` (the pre-broadcast BCH-2026 VM gate); the gold lifecycle fund→withdraw→escape verified in-VM |
| the naming order | `840c492` | "Quantum Vault" everywhere (the owner's order); upstream identifiers purged; repo-path citations + PROVENANCE.md attribution only |
| 4 — derivation + store | `ffce5cd` | `derivation.js` (hardened-only m/20561'/coin'/account'/100'/change'/index'/leg'; legs 0' secp / 1' SLH / 2' hidden escape; PQ seed48) + `store/modules/quantumvault.js` (session-only, persist.omit'd; create/withdraw/escape all VM-gated before broadcast) |
| 5 — the UI | `2f4ddba` | Door 01 goes LIVE: `views/Concierge/Desk/QuantumVault.vue` (the real panel; the preview + its spec deleted), the Lobby door card + honest house rules, 8 UI specs + the desk suite |
| 6 — acceptance | `2248723` | `scripts/qv-browser-accept.mjs` (the cross-session driver) + the chipnet acceptance record below |

## The chipnet acceptance — PASSED 2026-12-12 (the full on-chain lifecycle)

Wallet `bchtest:qppnsmftwm34yz3ddf3ntfltz3x0e22vsy4c2dcrqv` (fresh CSPRNG, restored via the
app's own 24-word flow; the record at `/Workspace/apecsdev/.secrets/qv-acceptance-wallet.json`),
self-funded 250,000 sats from the chipnet faucet (`9991cb8f…` @ 370,864):

- **DEPOSIT** `c7a70d4f1de553d20213473f7ab584ed98deae9ddc3ff04a0d828480677a259a` (217 B) @
  370,887 — 100,000 sats into the P2SH20 lock `a914fc7cb083735be65791bee72e3a59eaf95de0df6f87`
  (out0, 23 B), change 149,774 P2PKH (fee 226 ≈ 1.04 sat/B) — decoded from the on-chain tx.
  The fresh boot re-derived + scanned **100,000** ✓.
- **WITHDRAW** `ab3a2455abdf7f0228d38245a1a23b4e50487cd0053b72fcd47fabb2b7c03f40`
  (**9,884 B**) @ 370,889 — the two-lock spend (the wallet's Schnorr AND the 7,856-B
  stateless SLH-DSA signature); 20,000 out, 68,458 re-vaulted (100,000 − 20,000 − 11,542
  exactly). The fresh boot scanned **68,458** ✓.
- **ESCAPE** `ad25d9a06019ae5c002a15be7ea6b9b934cfed52407420b47c961cad250a9417`
  (**9,872 B**) @ 370,890 — the hidden escape key ALONE (zero classical checks); the sweep
  68,458 − 11,519 = 56,939.
- **The ledger closes:** 250,000 in − 23,287 fees (226 + 11,542 + 11,519) = 226,713 held =
  149,774 (change addr) + 20,000 + 56,939 — electrum-verified.

Every action ran as its OWN Chrome session with a graceful close between them (the owner's
cross-session ruling): the session-only vault store re-derived its keys from the persisted
wallet seed + re-scanned the balance at every boot — the RAM-only design proven end-to-end.

## The binding decisions — all honored

1. Clean-room: FIPS 205 + CHIP-2026-06 + their published docs/thread + the on-chain txs;
   nothing vendored; PROVENANCE.md carries the record. ✓
2. Nito-seed-derived keys, RAM-only (the acceptance re-derived from the 24 words at every
   session). ✓
3. P2SH20 product default (chipnet lock `a914fc7c…f6f87` on chain). ✓
4. Chipnet acceptance first, every spend pre-broadcast VM-gated, txids recorded. ✓
5. The surface = Concierge Door 01, in-page, no new route. ✓
6. The product name carries none of the upstream's identifiers (commit `840c492`). ✓

## Remaining

**MAINNET — awaiting the owner's GO.** The profile is mainnet-enabled; the mainnet oracle
txs are our byte-exact pins; the same driver runs mainnet with real sats. Then the v2
queue: CashToken vault holdings, the 2-sha256-midstate signing optimization (sign ~15 s
today), multi-account indexes, vault re-keying.

---

# MAINNET ADDENDUM — 2026-12-12 (late night) — THE OWNER'S GO: THE FULL LIFECYCLE IS CONFIRMED ON MAINNET IN BLOCK 981,367

The chipnet acceptance below passed earlier the same day; the owner said GO on mainnet and
personally funded the acceptance wallet (the funding hunt proved the v4h operator, the APECS
treasury BCH chain, and the x402 receiving wallet all hold 0 spendable mainnet sats).

Wallet `bitcoincash:qr9ayewlsdrehrwm2frkst0yj8w3hhyy4cd5g3g9s9` (fresh CSPRNG; the record at
`/Workspace/apecsdev/.secrets/qv-acceptance-wallet-mainnet.json`), funded 250,000 sats
(tx `fccd338e…`). The same driver, the same cross-session pattern (fresh boot → re-derive →
scan → action → graceful close), the same VM-gated store actions:

| Action | txid | Size | Result |
| --- | --- | --- | --- |
| DEPOSIT | `0481f3bb8aa2afa1e5211d945d295f820465d543a84d3ae615e35fde518e4dda` | 217 B | 100,000 sats into the P2SH20 lock `a914dfc3c2ff9b3e75cf92a7066b432481db55b2127e87` (out0, 23 B); change 149,774 (fee 226 ≈ 1.04 sat/B) |
| WITHDRAW | `18181cd4e6de33cb7ff8c6071b0b6b104f293ebcc8f3f84a09ee9019c8e0b78e` | **9,884 B** | the two-lock spend (Schnorr AND SLH-DSA): 20,000 out, 68,458 re-vaulted; the fresh boot scanned 68,458 |
| ESCAPE | `8aca2a48a6dc2f1bc6af9f5e7d05cf53623ba8cb874232fb2a74e80ba0d7cc32` | **9,872 B** | the hidden escape key ALONE: the sweep 56,939 |

All three confirmed in **block 981,367** (the whole mempool chain settled together). The
ledger closes identically to chipnet, to the sats: 250,000 − 23,287 fees (226 + 11,542 +
11,519) = 226,713 held (149,774 change + 20,000 + 56,939) — and the byte sizes 9,884/9,872
are identical across networks: the builders are byte-deterministic.

**The Quantum Vault is now a production feature on nito.cash.** The v2 queue (next session):
CashToken vault holdings, the 2-sha256-midstate signing optimization, multi-account
indexes, vault re-keying.

---

# v2 ADDENDUM (2026-12-12, later) — THE MIDSTATE SPEEDUP + CASHTOKEN HOLDINGS BOTH SHIPPED; THE ESCAPE'S TOKEN-BLINDNESS MEASURED + DOCUMENTED

## v2 item 1 — the 2-SHA-256-midstate signing speedup (commit 14451ef)
1.19x measured (7,717 -> 6,493 ms median sign on the idle 8-CPU box; noble 2.4.0, the
lockfile's pin). THE LANDMINE that shaped it: libauth's sha256 is a WASM instance — its
init/update/final marshals the ~108-B raw state across the boundary 3x per call, which
costs MORE than the saved compression (the wasm-midstate variant measured ~10% SLOWER);
the win requires the hash state in JS memory — noble's sha2 (an existing direct dep).
Byte-exact: the ACVP tcId=1 + the live mainnet oracles all flow through the midstate path
+ a new spec pin (the 80/38 split == the one-shot hash; clone isolation). The bench
method: never trust a spread-array micro-probe (the first "2.67x" was the bench bug);
interleaved full-sign A/Bs, same process, same load — the namecheap box is the clean-gate
box for timing.

## v2 item 2 — CashToken vault holdings (this commit)
The vault now HOLDS and MOVES tokens, with the latent v1 bug found and closed:

1. **THE LATENT-BURN FIX (measured live):** the SCRIPHASH listunspent returns
   token-bearing UTXOs even WITHOUT include_tokens — stripped of their token_data — so
   the v1 scan counted them as plain spendable BCH, and a v1 withdrawal would have spent
   them without re-emitting the category: a UI-reachable token burn. v2 queries with
   include_tokens and never mixes the classes: tokenless UTXOs = the BCH balance (the
   only withdrawal pool); token-bearing = HOLDINGS (per-category rows + the picker list).
2. **THE TOKEN DEPOSIT:** the optional category field moves ALL the wallet's fungible
   units of that category into the vault (>= 1,000-sat carrier; NFT-carrying UTXOs of the
   category are census-counted + refused — the burn-guard discipline; other categories
   never spent).
3. **THE TOKEN EXIT = THE HYBRID WITHDRAWAL:** the sweep-target picker spends the named
   holding through the same two-lock spend, the full payload RE-VAULTED on the remainder
   (the payout stays plain BCH). VM-proven both modes — the BIP143 sighash covers the
   token prefix, no full-tx digest recomputation: the hybrid branch is token-agnostic.
4. **THE ESCAPE IS TOKEN-BLIND (measured, upstream):** the pinned on-chain 'HYB-MIG'
   commitment builder (the ESC-BLD function the router defines + invokes) ABORTS on
   token-bearing sources — traced via the VM's stateDebug at the digest-pin EQUALVERIFY
   (the function left a dead artifact, the pin failed) — so no escape can authorize a
   token spend. The store refuses a holdings-target escape with the pointer to the
   hybrid withdrawal. Same class of upstream constraint as the Ledger token-send ruling.

**THE ACCEPTANCE (chipnet, all confirmed):** funding d90a4ba7… @ 371674; DEPOSIT
7099e105… @ 371691 (out0 = 40,000 sats [VAULT] + 1,000 tPUSD, decoded on-chain; 254 B,
fee 256); WITHDRAW 8852f98b… @ 371692 (9,921 B, out0 = 20,000 plain; out1 = 8,458 sats
[VAULT] + 1,000 tPUSD re-vaulted — conservation exact: 40,000 − 20,000 − 11,542).

**Fee landmine (the m6 lesson, live again):** a token-carrying output adds ~62 B
MEASURED; a 42-B fee margin was REJECTED ("min relay fee not met", code 66). The store's
TOKEN_PREFIX_FEE_BYTES = 80; the acceptance harness used a measure-then-rebuild fixpoint.

Suite 128 files / 1,267 tests green; coverage 89.94% statements / 91.94% lines.
Remaining v2: multi-account indexes, vault re-keying.

---

# v2 ADDENDUM 2 (2026-12-12, evening) — MULTI-ACCOUNT INDEXES + THE RE-KEY ROTATION (v2 COMPLETE)

The owner's confirmed scope: **re-key-driven rotation only** (no free-form multi-vault
browser). The derivation's ACCOUNT field was already the vault multiplier — the store
now exposes it and consumes it:

1. `init({ accountIndex })` — validated 0..100; the warm cache keys on
   seed+network+index; `state.accountIndex` + the `Vault: #N` record row.
2. **THE RE-KEY ACTION** — derive the vault at the NEXT index (fresh lock, same
   24-word seed), sweep every vault UTXO into the new lock (one two-lock withdrawal
   per UTXO; BCH legs pay the new lock in full; token holdings ride with their sats),
   then switch the session vault + re-scan. Every sweep VM-gated. Resumable on
   failure (the deterministic next lock holds whatever swept; re-run to finish).
   A dust-only vault is refused WITHOUT switching (no stranding behind the panel).
   THE PRODUCT REASON: an escape spend REVEALS the hidden PQ key — re-key restores
   the two-lock posture, funds never touching a transparent address.
3. THE HONEST SKIP: a holding below its own sweep fee stays at the old lock —
   counted + reported (the legacy 8,458-sat remainder is exactly this case).

**THE ACCEPTANCE (chipnet, all confirmed):** faucet 54c77c32… -> send-tpusd
045a4099… @ 371781 (1,000 tPUSD + 40,000 sats). DEPOSIT A 15abaf01… @ 371783
(25,000 plain) + DEPOSIT B 004e3dac… @ 371827 (1,000 tPUSD + 39,750 sats). RE-KEY:
BCH sweep 3ea39330… @ 371828 (13,458 to vault #1) + token sweep d324c01b… @ 371829
(28,208 sats + the 1,000-tPUSD payload to vault #1). Vault #1 = exactly the 2 swept
UTXOs (verified on chain); vault #0 keeps the immovable 8,458-sat holding.

**Harness lessons:** count-based poll loops (an elapsed-based 480-s budget threw at
~45s in vitest+jsdom — root cause unchased, the fix is structural); block-surgery
python edits leave orphan braces — node --check before launch; electrum
client.close is not a function; the stale vitest coverage-dir lock dies to
`rm -rf coverage`; the vault-lock scripthash is DIGEST-reversed.

**Suite: 133 files / 1,336 tests green; coverage 89.73% statements / 91.70% lines.**
The v2 queue is COMPLETE: the midstate speedup, CashToken holdings, multi-account
indexes, the re-key rotation.


---

# 9. THE LICENSING UPDATE + THE FINAL SOURCE REVIEW (2026-12-12, the closing session)

**THE GRANT (verified live via the X syndication API):** @mainnet_pat, Dec 12 11:04 UTC —
"@0xShomari assume it is mit, will add later" (status 2131706668153278464, the parent of
the owner's reply 2131814950792528049). The repo itself STILL carries no LICENSE file
(origin/master = the single "Init" commit, fetched the same day) — the grant is the
public, dated, attributable statement; the artifact is pending. Our posture is unchanged
and does not depend on the grant: clean-room authored, zero vendored code, PROVENANCE.md
attribution.

**THE FINAL SOURCE REVIEW (the design-review obligation, discharged under the grant):**
- **The escape branch is sound** — gated by NOTHING weaker than SLH-DSA. The filler is a
  VM-budget check; the SHA-256/HASH-256 pins bind script-OWNED bytecode (the ESC-BLD
  builder, the ESC-CDS body, the hidden esc-pk hash); the OP_PICK(3) EQUALVERIFY binds
  the builder digest to the signed value; the only secret-dependent check is the FIPS 205
  verification. No locktime hatch, no secp-only path on branch <0>.
- **The sighash framing confirmed** — the pure profile's inline BIP-143 0x61 serializes
  FULL CashTokens (the TOKPREFIX function per input and output); the hybrid carries the
  sighash byte in the witness (our compound-sig tail 0x61).
- **The strict framing** — their core enforces 0x40 || 64-B BCH Schnorr; our compound
  signature is the identical construction. The one-digest insight
  (SHA256(mid) == hash256(preimage)) we derived independently is their audit's Theorem 1.
- **The byte-identity cross-check** — our oracle-derived modules hash EQUAL to their
  source constants: the escape builder 6c7e005a… (118 B), the hybrid prefix 17ebc58c…
  (56 B), the CDS body 8ecc835c… (613 B). The clean-room port and the upstream are
  provably the same contract their audits describe.
- **The one delta** — the token-blind escape (§ the v2 addendum) remains the gap their
  docs do not cover; a courtesy note to the author is owed when the owner wants it sent.

**THE STANDING ORDER (the owner, 2026-12-12): NO MODEL ATTRIBUTION in our docs — the
build tool is never documented.**
