# SESSION HANDOFF — 2026-12-14: THE QUANTUM VAULT v5 UPGRADE (rev 3.0 → rev 5.0) + THE FIRST TOKEN-AWARE Q-DAY ESCAPE ON MAINNET

**THE MISSION (the owner's order, 2026-12-14):** port the vault onto the upstream's
**rev 5.0 template**, prove it live (chipnet → mainnet on the owner's GO), and deliver
**REAL PROOF to @bitcoincashautist (bca)** — in their own research thread (topic 2745) —
that their v5 WORKS. The headline goal: **the first token-aware Q-Day escape ever
executed on mainnet** (Mode 1's ephemeral-key path sweeping real CashTokens) — the
first production deployment of rev 5.0 anywhere, and a first-of-its-kind live demo.

**WHY NOW (the owner's three points, all verified):** (1) NO users hold funds in our
rev-3.0 locks yet (only our own acceptance wallets — which stay spendable forever) —
the cheapest migration window that will ever exist; (2) NO production wallet runs
rev 5.0 yet (the spec author's own PQVault app still ships rev 3.0) — a verifiable
first-mover claim; (3) the MIT grant (below) makes the port cheap: we PORT + VERIFY
from their sources, we do not re-derive clean-room.

---

## 1. THE SOURCES (fetch these first — Tranche 0)

- **The rev-5.0 spec release:** `github.com/A60AB5450353F40E/pqcash/releases/tag/rev5.0`
  (mirror: `gitlab.com/0353F40E/pqcash/-/tags/rev5.0`). Historical rev4.1 + rev3.0
  tags archived in the same repo. This is the SPEC repo (the templates + vectors) —
  NOT Pat's app repo.
- **The research thread (the living spec):** `bitcoincashresearch.org/t/.../2745` —
  11 posts. THE KEY ONES: post 1 (the abstract, rev-5.0), post 2 (rev-5.0 headline
  features), post 7 (the PQVault production wallet = rev 3.0), post 9 (rev 4.1's
  3-layer restructure + its 6 mainnet vectors), **post 11 (the rev-5.0 announcement)**
  and its links. Fetch via the Discourse JSON API:
  `curl https://bitcoincashresearch.org/t/2745.json`.
- **THE MIT GRANT (verified live, 2026-12-12):** @mainnet_pat, Dec 12 11:04 UTC —
  "@0xShomari assume it is mit, will add later"
  (x.com/mainnet_pat/status/2131706668153278464, the parent of the owner's reply
  2131814950792528049). The LICENSE FILE IS STILL PENDING in the repo (origin/master =
  the single "Init" commit) — but the grant is public, dated, attributable. Our
  posture: we may now port + verify from their sources; attribution lines stand
  (PROVENANCE.md); nothing vendored before the grant stays an issue.
- **The upstream app repo (reference only, rev-3.0):** `/Workspace/apecsdev/pq-vault`
  (dev host). `src/lib/vault/composite-script.ts` (the rev-3 router + the escape
  branch), `script.ts` (the pure profile + the inline BIP-143 with TOKPREFIX),
  `docs/research/HYBRID_AUDIT.md` (Theorem 1 — the CS+CDS construction).
- **Our shipped implementation (the porting base):**
  `apps/web/src/lib/quantum-vault/{slhdsa128s,script,vault-tx,hyb-mig,derivation}.js`
  + `store/modules/quantumvault.js` + `views/Concierge/Desk/QuantumVault.vue`.

## 2. WHAT v5 IS (the architecture, from post 11 — read in full before building)

A 3-layer restructure. Every layer differs from our rev-3.0 shape:

- **Layer 1 — the immutable 62-B outer shell (`prevout_*`)** — ONE shell for every
  vault (fixed prefix `0x748c6376a820`, suffix `0x880089008a67c06576c76bcb01188e60975a9c666c6c8768`,
  pattern fingerprint `0x7afae434...5ad6`; default P2SH32 or **zero-script-change
  sole-owner P2SH20 — OUR product default is P2SH20, unchanged**). The shell registers
  the leader router at Fn `<0>` with a contiguous `<0>`..`<5>` function table and
  carries the nSequence follower check in a 2-iteration `OP_BEGIN...OP_UNTIL` loop:
  `self[27:24] != 0xA and leader[27:24] == 0xA` (mutual exclusion, max depth 1).
  **Followers:** co-spent same-address UTXOs unlock at 64 B (105 B wire), constant
  5,376 opCost — leaders use nSequence `0xfaffffff`, followers `0x0a00xxxx`/
  `0x0a40xxxx` (BIP 68 / OP_CSV compatible, nSequence is signed by BIP143 under
  every sighash flag).
- **Layer 2 — spend-time signed verification scripts + fixed-size routers** — the
  fixed **69-B outpoint-pinned CDS payload** `SHA256(spend_script) || curr_txhash ||
  LE5(curr_vout)` (authenticated strictly before invoking spend_script; H_msg's inner
  preimage becomes an EXACT 2-block 119-B evaluation). Mini-Merkle leaves
  `bh = SHA256(SHA256(cds_body) || SHA256(pk))` (routers fixed-size regardless of PQ
  key length). **Profiles:** A (105 B, secp OR PQ — not ours), **B (69 B BRANCHLESS —
  OUR SHAPE: `(Schnorr AND PQ_1) OR PQ_2` behind a 2-leaf Merkle root
  `SHA256(main_bh || esc_bh)`, zero OP_IF/OP_ELSE)**, C (62 B, pure-PQ), MMR multisig
  (135/136 B, Appendix D).
- **The CDS plug-ins:** `hybrid_cds_prefix` 41→36 B (`0xfdf19b76...bbb2`),
  `slhdsa_cds` 613→**570 B** (`0xe184f0a4...4518` — via 48-B fn_merkle, 121-B
  backward fn_wots_pk, 0x534c48 d=0 dispatch; ~5.99M avg opCost, −966k vs 4.1,
  same 4,316 avg hash iters), `hybrid_cds` 655→607 B (`0x0aabbbe6...55ed`).
- **Layer 3 — unified spend-time modes:**
  - **Mode 1 — `cs_cds_sighash` (12 B, Fn `<3>`, `0x64d01357...d097`):** O(1) native
    BIP-143 **SIGHASH_UTXOS + CashTokens** with provable 128-bit QROM binding —
    **even on the pure-PQ escape, via a throwaway ephemeral key `P_eph` with q = 1**
    (the private key is literally 1 → the "secp check" gates NOTHING — anyone can
    produce it — but OP_CHECKSIG still COMPUTES the token-aware BIP-143 digest; the
    PQ signature over that digest is the only real authorization). ~855–860
    SLH-DSA-128s inputs/TX.
  - **Mode 2 — `sighash_builder` (270 B, `'PQV-SH\x05\x00'`, `0x248f0deb...ac67`):**
    the zero-OP_CHECKSIG 3-stream SHA256-S16 fallback (~150–247+ pure-PQ inputs/TX)
    — the path that survives full secp256k1 deprecation. **NO CashTokens claim is
    made for Mode 2 in the thread, and v5's fan-in benchmarks are labeled BCH-Only —
    treat Mode 2 as BCH-shaped until their sources say otherwise.**
- The 570-B verifier was end-to-end verified against live `@noble/post-quantum`
  signatures (N=840 Mode 1, N=100 Mode 2); rev-4.1 carries 6 mainnet vectors; our
  rev-3.0 oracles + PQVault's production mainnet remain valid for the old template.
- Forward-compat: dormant v5 UTXOs upgrade offline to native OP_SIGHASH with zero
  UTXO migration; CHIP-2026-06's overloaded OP_CHECKDATASIG drops in on the same
  shell (~1.5 KB trimmed per leader unlock).

## 3. THE SCOPE (agreed with the owner — tight, shippable, honest)

**IN:** Profile B (our hybrid) + Mode 1 + **the token-aware escape (the ephemeral q=1
path — THE headline proof)** + single-input (leader) spends first. Mode 2 ported +
unit-verified (it is the real Q-Day zero-CS path for Profile B) but the LIVE
acceptance proves Mode-1 legs. P2SH20 stays our product default (the thread itself:
"sole-owner" P2SH20). The UI copy updates honestly: the escape note flips from
"BCH-only, token-blind" to "token-aware via Mode 1" — with the honest caveat that
the zero-CS Mode-2 fallback is BCH-shaped.

**OUT (fast-follows, not blockers):** follower/batch consolidation (the 105-B-wire
multi-input sweeps), MMR multisig (M-of-N), Profile A/C variants, native OP_SIGHASH
migration tooling.

**THE ACCEPTANCE PLAN (the finance-rail discipline, unchanged):**
1. Chipnet (free — faucet + our tPUSD mint key, both proven): deposit → hybrid
   withdrawal → escape → **THE TOKEN ESCAPE** (a token-bearing vault UTXO swept via
   the Mode-1 ephemeral path — the leg NOBODY has ever run) → re-key across the
   template boundary (a rev-3.0 vault swept into a rev-5.0 vault via our multi-account
   + re-key machinery — the live migration proof).
2. Mainnet, ONLY on the owner's GO + their funding (~250,000 sats, the same shape as
   the rev-3.0 acceptance; all fees live inside it): the same legs, merkle-verified
   heights, the record archived to `.secrets/` + the VM.
3. **THE DELIVERABLE — REAL PROOF FOR @bca:** the mainnet txids (deposit · hybrid
   withdraw · escape · **token escape**) + the on-chain scripts decoded against their
   rev-5 published templates + our module-hash cross-verification (§4) + the
   token-movement receipts (the category/amount re-emitted on-chain). A short post
   the owner can drop into topic 2745. THIS IS THE MISSION'S FINISH LINE.

## 4. THE VERIFICATION ANCHORS (use every one)

- Their published module hashes (from post 11): shell pattern `0x7afae434...5ad6`,
  `slhdsa_cds` `0xe184f0a4...4518`, `hybrid_cds` `0x0aabbbe6...55ed`,
  `hybrid_cds_prefix` `0xfdf19b76...bbb2`, Mode 1 `0x64d01357...d097`, Mode 2
  `0x248f0deb...ac67` (the full hashes are in the thread/sources — fetch them, do
  not trust the truncated forms here). OUR BYTES MUST HASH-EQUAL THESE — the same
  cross-check pattern that closed the rev-3.0 review (our modules hashed equal to
  their constants: `6c7e005a…` / `17ebc58c…` / `8ecc835c…`).
- Their noble end-to-end vectors (N=840/100) as signer oracles.
- Our existing ACVP pins for the signer (unchanged — FIPS 205 is version-independent).
- Every spend pre-broadcast VM-gated (the standing discipline — `verifyVaultSpend`'s
  successor for the new template).

## 5. WHAT CARRIES OVER vs WHAT REBUILDS

**Carries over (near-zero work):** the FIPS 205 signer + the 2-SHA-256-midstate
speedup (v2 item 1); the m/20561′ derivation (a v5 vault is just the NEXT account
index); the store shape (init/scan/holdings/createVault/withdraw/escape/rekey/
multi-account — re-key IS the migration mechanism); the QuantumVault.vue panel + the
Concierge Door 01; the Fulcrum scan + holdings logic; the acceptance driver +
faucet/tPUSD tooling; the boxes + CI.

**Rebuilds:** `script.js` (the whole template — shell, Profile-B router, the plug-ins,
Modes 1+2, the nSequence ABI); `vault-tx.js` (assembly, the ephemeral-q=1 escape,
Mode-2 builder integration, NEW fee constants — every old constant (11,542/11,519/
sizes 9,884/9,872) is rev-3.0-scoped and gets re-measured live); tests + oracles;
the acceptance legs (+ the new token-escape leg); docs/copy/AGENTS records.

**TIME (the estimate given + accepted):** ~3–5 focused sessions (≈12–18 h agent work):
tranche 0 (fetch + read + module map, ~½) → 1 (script.js, ~1) → 2 (vault-tx.js, ~1)
→ 3 (store/UI deltas + tests, ~1) → 4 (chipnet acceptance, ~1) → 5 (mainnet on GO
+ the @bca proof package, ~½). PQVault may race us — move while the window is ours.

**COST:** chipnet free; mainnet ~250,000 sats (owner-funded, same as last time);
compute $0 incremental; human = the GO ×2 (start + mainnet funding) + live review.

## 6. THE RULES THAT GOVERN (standing — never violate)

- One task = one commit + push; CI is the gate; the owner reviews LIVE on nito.cash.
- NEVER build on the dev host. Build/verify: the `apecsdev` VM; the clean gate box is
  `apecsdev-namecheap` (uptime FIRST). rsync PER-DIR (multi-source flattens).
  Coverage ratchet: 89% statements/lines hard floor — commit tests WITH the feature.
- The finance-rail discipline: the template flag flips ONLY after the real-money
  acceptance passes; chipnet first, mainnet on the owner's GO.
- NEVER spend another lane's operational funds (fusion fleet/pool wallets).
- **NO MODEL ATTRIBUTION in docs — the build tool is never documented** (the owner's
  standing order, 2026-12-12; reaffirmed for the @bca proof package too).
- The naming rule: "Quantum Vault" everywhere — none of the upstream's identifiers,
  visible or internal.
- Tailwind-only for any UI delta; minimum-diff, logic-preserving edits; no guessing —
  verify every claim against the actual files or the chain; cite `path:line`.
- Honest records in AGENTS.md + this doc's successors; hand-off before closing.

## 7. THE LANDMINES (the ones that WILL bite — from the live record)

- **The '@/' alias is dead in plain node** — acceptance harnesses run through a
  vitest wrapper (scratch spec, hoisted imports at the TOP level, deleted before
  commit).
- **The app's chipnet derivation is 44'/145'** (coin type 145 on BOTH networks —
  44'/1' is the Ledger convention, not ours); `toCashAddress(node, 'chipnet')`.
- **The scripthash is the DIGEST reversed** (sha256(lockingBytecode), then reverse
  the hash hex — NOT input-reversed). Fulcrum needs `include_tokens` (the latent-burn
  lesson: without it, token UTXOs come back stripped and masquerade as spendable BCH).
- **The min-relay fee fixpoint**: the fee must cover the SIGNED size — measure the
  first build, rebuild with fee = size (+2). A 42-B token-output margin FAILED on
  chipnet (code 66); measured token overhead is ~62 B.
- **The token sighash rule**: sourceOutputs MUST carry the token prefix or the input
  NULLFAILs; the BIP-143 preimage covers it (this is WHY Mode 1 is token-aware).
- **Count-based poll loops in acceptance harnesses** — an elapsed-based 480-s budget
  threw at ~45 s in vitest+jsdom (root cause unchased, the fix is structural).
- `client.request('blockchain.transaction.broadcast', hex)` — NOT `client.broadcast`;
  `client.close` does not exist; the faucet claim body needs
  `{ ...challenge, nonce: String(nonce) }`.
- **pkill -f matches your own ssh** (the bracket trick: `vitest.mjs ru[n]`); a stale
  vitest coverage-dir lock dies to `rm -rf coverage`; `cd apps/web && … && cd ..`
  lands in `apps/`.
- Long test runs: nohup + poll (sleep ≤170 s per tool call; CI polls ≤180 s);
  vitest output is ANSI-noisy — pipe through `sed "s/\x1b\[[0-9;]*m//g"`.
- Block-surgery python edits leave ORPHAN BRACES — `node --check` + a parse run
  before launching anything; assert against the ACTUAL file text.
- libauth: `vm.verify` returns boolean OR error string; `sha256` is the hash OBJECT;
  `hexToBin` (NOT hexToBytes); decoded outpoint hashes are ALREADY display order;
  `generateSigningSerializationBCH(context, {coveredBytecode, signingSerializationType}, sha256)`.
- The `OpcodesBch2026` import lives at
  `@bitauth/libauth/build/lib/vm/instruction-sets/bch/2026/bch-2026-opcodes.js`
  (not the package root); bch-2026: 0x65=OP_BEGIN, 0x89=OP_DEFINE, 0x8a=OP_INVOKE.

## 8. THE CURRENT STATE (exact, at handoff time)

- **Master = `0eaf75a`** (CI-green): the Quantum Vault v2-COMPLETE — mainnet-live at
  Concierge Door 01 since block 981,367 (deposit `0481f3bb…` · withdraw `18181cd4…`
  · escape `8aca2a48…`), the midstate speedup, CashToken holdings, multi-account
  indexes + the re-key rotation (chipnet-proven: vault #1 holds the swept 13,458 +
  28,208 sats & 1,000 tPUSD from `3ea39330…`/`d324c01b…`), + the licensing-posture
  record (the MIT grant + the final rev-3.0 source review: the escape branch SOUND,
  the byte-identity cross-checks all equal).
- **The rev-3.0 token-blind escape** (measured, recorded, honestly refused in-product)
  is THE GAP v5's Mode 1 fixes — the owner's reply to bca about it is drafted but
  UNSENT (send it with the proof, or standalone first — the owner decides).
- The rev-3.0 acceptance wallets: chipnet `bchtest:qppnsmftwm34yz3ddf3ntfltz3x0e22vsy4c2dcrqv`
  (record: `.secrets/qv-acceptance-wallet.json`), mainnet
  `bitcoincash:qr9ayewlsdrehrwm2frkst0yj8w3hhyy4cd5g3g9s9`
  (`.secrets/qv-acceptance-wallet-mainnet.json`, 2 · 76,939 sats). The tPUSD mint key:
  `.secrets/pusd-shielded-pool-chipnet-mint.json` (faucet-fed Dec 12: `54c77c32…`).
- v2 suite state: 133 files / 1,336 tests green; coverage 89.73% / 91.70%.

## 9. THE OPEN CONFIRMS for the fresh session (ask the owner, do not assume)

1. The tight scope (§3) sign-off — followers/batching + multisig stay fast-follows.
2. The mainnet funding (~250k sats) — same acceptance-wallet pattern or a fresh one.
3. Whether the rev-3.0 token-blind note to @mainnet_pat goes out before/with the v5
   proof post (the drafted text: the token-blind finding + SPHINCS+ spelling fix).
4. P2SH20 confirmed as the v5 product default (the sole-owner shape — ours today).
