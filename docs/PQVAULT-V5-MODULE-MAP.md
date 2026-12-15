# PQVAULT v5 PORT — THE MODULE MAP (Tranche 0 deliverable)

The working blueprint for the Quantum Vault rev-3.0 → rev-5.0 port (the mission:
`docs/SESSION-HANDOFF-2026-12-14-PQVAULT-V5-UPGRADE.md`). Everything below was
verified against the fetched sources on this host — no session-memory facts.
This doc is the port's single source of truth; supersede it only by committing
its successor.

## 1. The sources (fetched + verified)

- **Spec repo CLONE (the build source):** `/Workspace/apecsdev/pqcash` —
  `git clone --depth 1 --branch rev5.0` of `github.com/A60AB5450353F40E/pqcash`,
  tag `rev5.0` → commit `824e181` ("Release v5.0: nSequence aggregation,
  fixed-69B CDS, and 570B SLH-DSA"). Contents: `readme.md` (the full 690-line
  spec), `templates/pq-vault-v5-slhdsa-128s.template.json` (the canonical
  module scripts in libauth assembly), `.check.mjs` (the digest verifier),
  `.test.mjs` (the 1,448-line VM oracle + signing pipeline + benchmarks),
  `templates/lib/bytecode-fingerprint.mjs`, and the MMR-multisig family (the
  OUT-of-scope fast-follow).
  A `node_modules` symlink → `apps/web/node_modules` sits in the clone so the
  check scripts run against OUR pinned `@bitauth/libauth` `3.1.0-next.8`.
- **Research thread:** `bitcoincashresearch.org/t/2745` — 9 posts live (1–7,
  9, 11); fetched as JSON (`curl https://bitcoincashresearch.org/t/2745.json`,
  cached at `/tmp/t2745.json` this session). Post 11 (2026-12-14) = the rev-5.0
  announcement; posts 2/9 (rev-5.0 headline / rev-4.1 history) contain NO spec
  facts beyond the readme — the readme IS the authoritative text.
- **License state (STRONGER than the handoff's):** the rev5.0 `readme.md`
  itself now declares `## License — [MIT No Attribution]` (Last Edit Date
  2026-12-14). No standalone LICENSE file exists in the repo yet (only
  `readme.md` + `templates/`), but the shipped spec text carries the license
  section, on top of @mainnet_pat's public Dec-12 grant. Port + verify posture
  stands; PROVENANCE.md gets this addendum when the port touches it.
- **Upstream app repo (reference only, rev-3.0):** `/Workspace/apecsdev/pq-vault`.
- **Our porting base:** `apps/web/src/lib/quantum-vault/{script,vault-tx,slhdsa128s,
  hyb-mig,derivation}.js` + `apps/web/src/store/modules/quantumvault.js` +
  `apps/web/src/views/Concierge/Desk/QuantumVault.vue` + the 6 spec files under
  `apps/web/tests/unit/` + the rev-3.0 byte-oracle fixtures
  (`apps/web/tests/fixtures/quantum-vault/`).

## 2. The verification anchors — ALL VERIFIED PASS (2026-12-17)

Their `templates/pq-vault-v5-slhdsa-128s.template.check.mjs` was run from the
clone against OUR repo's pinned libauth (3.1.0-next.8): **exit PASS** — every
module hash-equal, the shell byte-exact, routers at spec sizes, both splits
verified. Recipe (repeatable, dev host — trivial compute):
`node /tmp/qv5-check/run-check.mjs` (chdir's into the clone, imports their check).

| Module | Size | SHA-256 of bytecode (full — the §4 anchors) |
| --- | --- | --- |
| cs_cds_sighash (Mode 1, Fn `<3>`) | 12 B | 64d013573f8e8b80992a4976d398f6e91119d128e22bad29d5b54b647b65d097 |
| hybrid_cds_prefix | 36 B | fdf19b761ebb5a29a1edff6e1d40a9c5024cfb21232dd0c3c317ed8a23c8bbb2 |
| s16_flush (inside sighash_builder) | 11 B | 10b4bfca83fc13da764f7784befb79d1d4259f16c79006a3464a49c6c1381b3c |
| tok_in_prefix (inside sighash_builder) | 32 B | 13d7c3c071f49869874958c06820c8e14e029c2d608fd879042405237d5c789f |
| tok_out_prefix (inside sighash_builder) | 30 B | 5de41566341a9a71139533fa2510cbf08e6a896e370b0628eaad1b80f3e1a99e |
| sighash_builder (Mode 2) | 270 B | 248f0deb8fec9fbf8c8fac8fe5027d62eaf523ea844e74b832124c5fb653ac67 |
| slhdsa_init | 253 B | ef8bbab580a66adcab9895077ae96d2d56347ec4681f2d07e607307b47d959b8 |
| slhdsa_cds_core | 317 B | 09403295963bc086e4a873e239773bca8f43ec4158d9772c11a01f5fd3e2bf0c |
| slhdsa_cds (= init ‖ core) | 570 B | e184f0a42cfd1f1068a1af900fda0119bd558be5f5ee48b750adee0a218e4518 |
| hybrid_cds (= `<0x08>` ‖ prefix ‖ slhdsa_cds) | 607 B | 0aabbbe6bd23699d02c7654f0be9f73134e01612bc413b3271f82695a7da55ed |

Structure (all verified by the same check run):
- **Shell (`prevout_b`) = 62 B:** prefix `748c6376a820` + `SHA256(router_b)`
  (32 B) + suffix `880089008a67c06576c76bcb01188e60975a9c666c6c8768`;
  pattern fingerprint `7afae434987b68c21a7f034ab3febe22fdcd0df6bc69249a24483da802035ad6`.
- **Routers:** router_a 105 B (`59a292a3…7a69`), **router_b 69 B
  (`a70c16ab…f5a8` — OUR shape)**, router_c 62 B (`52b69c83…283`). Compiled
  SHA256(router_b) = `d5eb83befa040bba95777fdb14d312999acd7a66daf2f9ba7d3632b3916f2172`
  — byte-identical to the shell's embedded leader_router_hash (consistency
  cross-checked).
- **Splits:** slhdsa_cds = slhdsa_init ‖ slhdsa_cds_core ✓; hybrid_cds =
  `<0x08>` ‖ hybrid_cds_prefix ‖ slhdsa_cds ✓. Helper lens: wots_step_suffix
  7 B, fn_merkle 48 B, fn_wots_pk 121 B.
- The compiled canonical bytecodes are dumped (hash-verified) at
  `/tmp/qv5-check/modules/*.hex` — Tranche 1 embeds them as JS constants and
  re-pins via `checkModuleIntegrity` against the table above.

## 3. What v5 IS vs our rev-3.0 (the delta map)

| Concern | rev-3.0 (ours, shipped) | rev-5.0 (the port) |
| --- | --- | --- |
| Layer 1 | 317-B monolith: 12-B self-pin preamble + strict-{0,1} router, everything inline (`script.js:169-263` buildPrevout0) | 62-B immutable shell: `OP_DEPTH OP_1SUB OP_IF` → SHA256 pin of the router + `<0> OP_DEFINE <0> OP_INVOKE`; `OP_ELSE` → the 2-iteration nSequence follower loop. NO self-pin preamble (the outpoint-pinned 69-B CDS payload replaces it) |
| Router | inline `<1>`/`<0>` branches, hybrid_prefix + fn ids 'HYB-CDS'/'ESC-BLD'/'ESC-CDS' | router_b (69 B): branchless 2-leaf Merkle root `SHA256(main_bh ‖ esc_bh)`, `bh = SHA256(SHA256(cds_body) ‖ SHA256(pk))`; CDS verify strictly BEFORE `<2>` spend_script; trailing `<1>` for CLEANSTACK; Fn table `<0>`..<5> |
| PQ message | hybrid: SHA256(mid) where mid = BIP143 over the 317-B router; escape: the 'HYB-MIG\x02' digest | ONE fixed 69-B payload for every leg: `SHA256(spend_script) ‖ curr_txhash ‖ LE5(curr_vout)` — replay-pinned by construction, spends never rehash the router |
| Hybrid CDS | hybrid_prefix 56 B (0x17ebc58c…), compound_sig = 0x40‖sig64‖slh7856‖ht | hybrid_cds 607 B: `<0x08>` ‖ hybrid_cds_prefix 36 B ‖ slhdsa_cds 570 B; compound_sig = 0x40‖sig64‖slh7856 (NO trailing ht) |
| SLH verifier | 613 B (0x8ecc835c…), ~6.96M avg opCost | 570 B (0xe184f0a4…), ~5.99M avg opCost (fn_merkle 48 B + fn_wots_pk 121 B + d=0 dispatch) |
| Sighash commit | hybrid: BIP143 scriptCode = the 317-B router; escape: zero-OP_CHECKSIG 'HYB-MIG\x02' builder | Mode 1: `cs_cds_sighash` 12 B (Fn `<3>`) — BIP143 scriptCode = the CONSTANT 12 B, SIGHASH_UTXOS + CashTokens, ~855-860 inputs/TX. Mode 2: `sighash_builder` 270 B 'PQV-SH\x05\x00' — zero OP_CHECKSIG, 3-stream SHA256-S16, ~150-247+ inputs/TX |
| Escape | token-blind (measured; refused honestly in-product) | **Mode 1 ephemeral: TOKEN-AWARE** — a throwaway secp pair (P_eph, q=1) makes OP_CHECKSIG compute the token-aware BIP143 digest; the PQ sig over SHA256(mid) is the only real authorization (Theorem 1: binding holds even with d_eph public). THE headline |
| Fillers | main 800 / esc 800 | F = 850 (Profile-B hybrid, Mode 1; B+Mode-2 cap 916) / 1,000 (C Mode 1) / L=10,000 exact: 1,048 A-esc, 1,052 B-esc, 1,093 C (Mode 2) |
| Aggregation | none (rev-3.0 capped ~10 inputs/TX) | nSequence nibble 6 (bits 27..24 == 0xA): leader `0xfaffffff`, followers `0xffffffff` at 64 B (105 B wire) — OUT of v1 scope (fast-follow), but the ABI shapes our spends: single-input keeps nibble-6 ≠ 0xA (`0xffffffff`) and ANY ht |
| Fees (store) | QV_WITHDRAW_FEE 11,542 / QV_ESCAPE_FEE 11,519 (rev-3.0-scoped) | RE-MEASURE live in the chipnet acceptance (Tranche 4) — the v5 unlock is 9,780 B (hybrid Mode 1, F=850) vs rev-3.0's 9,765/9,785 |

## 4. The v5 wire shapes (byte-exact, from the template + oracle test)

**Lock:** `prevout_b` (62 B) as above; P2SH20 lock = `a914 HASH160(prevout_b) 87`
(sole-owner, OUR product default — zero script change) or P2SH32
`aa20 HASH256(prevout_b) 87`.

**Per-vault params (all derived, nothing hand-built):**
- `compound_pk` = secp_pk(33) ‖ 0x08 ‖ slh_pk(32) (66 B)
- `main_bh` = SHA256(SHA256(hybrid_cds) ‖ SHA256(compound_pk))
- `esc_bh`   = SHA256(SHA256(slhdsa_cds) ‖ SHA256(esc_pk))
- `param_b_root` = SHA256(main_bh ‖ esc_bh) — the router_b push
- `param_router_b_hash` = SHA256(router_b 69 B) — the shell push

**Mode 1 — hybrid withdraw (sel = `<1>`), unlock bottom→top:**
`[secp_tx_sig(64), filler(F=850), compound_sig, compound_pk(66), spend_script(92),
<1>, esc_bh(32), hybrid_cds(607), router_b(69), prevout_b(62)]` — 9,780 B total.
- `mid` = SHA256(BIP143 preimage, scriptCode = cs_cds_sighash 12 B, ht)
- `secp_tx_sig` = Schnorr(secp_sk, SHA256(mid)) — 64 B
- `spend_script` = `<0> <850> OP_NUM2BIN OP_EQUALVERIFY ‖ mid(32) ‖ ht ‖ secp_pk(33) ‖ cs_cds_sighash ‖ <3> OP_DEFINE <3> OP_INVOKE` (92 B)
- `signed_msg` = SHA256(spend_script) ‖ txhash(display) ‖ LE5(vout) (69 B)
- `compound_sig` = 0x40 ‖ Schnorr(secp_sk, SHA256(signed_msg)) ‖ SLH-DSA(slh_sk, signed_msg)
- ht = 0x61 (SIGHASH_ALL|FORKID|SIGHASH_UTXOS) — token-aware by construction

**Mode 1 — TOKEN-AWARE ESCAPE (sel = `<0>`, THE headline leg):** same spine,
but the secp leg is a FRESH throwaway pair: `ephPriv = CSPRNG` (their test:
`sha256([0xeb, seed] ‖ LE32(inputIndex))` — we use our CSPRNG), `P_eph` pinned
inside spend_script, `secp_tx_sig` = Schnorr(ephPriv, SHA256(mid)) over the same
cs_cds_sighash scriptCode, discard ephPriv after signing. Unlock:
`[secp_tx_sig, filler, esc_sig(7856), esc_pk(32), spend_script, <0>, main_bh,
slhdsa_cds(570), router_b, prevout_b]`; `esc_sig` = SLH-DSA(esc_sk, signed_msg).

**Mode 2 — zero-OP_CHECKSIG escape (the deprecation-proof fallback):**
`spend_script` = filler_check ‖ sighash_builder(270) ‖ `<digest> OP_EQUALVERIFY`;
`digest` = SHA256('PQV-SH\x05\x00' ‖ LE5(ver) ‖ LE5(locktime) ‖ LE4(inIdx) ‖
LE4(inCnt) ‖ LE4(outCnt) ‖ curr_txhash ‖ LE5(curr_vout) ‖ in_hash ‖ prevout_hash
‖ out_hash) — 163-B preimage; the three stream hashes are SHA256-S16 folds
(IV = LE32(1/2/3), flush >1,014 B as SHA256(state[0..1014]‖0x00)‖rest, finalize
SHA256(state‖LE8(payload_len)‖0x01)). Stream records: in = txhash(32)‖LE5(vout)‖
LE5(seq) 42 B; prevout/out = LE8(val)‖0x00‖SHA256(bc) 41 B tokenless, or 114 B
token-bearing (0x01 flag, LE8(tamt), pad33(cat), SHA256(comm), SHA256(bc)).
Off-chain mirror = the `s16Hash`/`computeSighashBuilderDigest` reference in
their test.mjs:262-295. Mode-2 signer MUST enforce the CashTokens introspection
refusal rule (readme "CashTokens introspection refusal rule" — 4 checks);
Mode 1 has NO such caveat (native UTXOS covers token prefixes). v5 ships Mode 2
unit-verified; the LIVE acceptance proves Mode-1 legs.

**Filler check:** `<0> <F> OP_NUM2BIN OP_EQUALVERIFY` — spend-time only,
never in prevout/router (F is NOT committed at rest).

## 5. The port map (our files)

**Carry over UNCHANGED (verified vs the v5 signer obligations — Appendix B):**
- `slhdsa128s.js` — the FIPS 205 signer + 2-SHA-256-midstate speedup (v5's
  H_msg inner preimage is an exact 2-block 119-B evaluation; the ACVP pins are
  version-independent).
- `derivation.js` — m/20561'/coin'/account'/100'/change'/index'/leg' — a v5
  vault is just the NEXT account index; v5 Appendix B's derivation guidance
  (distinct domain separators per leg, never zero-pad PK.seed) is exactly our
  pqLeafSeed48 shape.
- `hyb-mig.js` — stays for rev-3.0 vault escapes (the old template's digest).
- The store scan/holdings/re-key machinery, the panel, the Fulcrum plumbing,
  the boxes + CI, the acceptance-driver skeleton.

**REBUILD (Tranche 1 — `script.js`, additive; nothing rev-3.0 removed):**
- Add the v5 module constants (hex) + the v5 pin table (§2) +
  `checkModuleIntegrity` extension.
- Add `buildPrevoutB` (62-B shell from §2: prefix ‖ SHA256(router_b) ‖ suffix),
  `buildRouterB` (69 B — needs the router assembly cat'd from the template's
  exact opcode sequence), and the two spend_script builders + the v5 unlock
  builders (§4). The template JSON scripts are the assembly source; embed the
  COMPILED, hash-verified bytes (like the current rev-3.0 hex constants).

**REBUILD (Tranche 2 — `vault-tx.js`, additive):**
- `deriveVaultParamsV5` (§4 params), `buildVaultWithdrawTxV5` (Mode 1 hybrid),
  `buildVaultEscapeTxV5` (Mode 1 ephemeral — generates + discards the eph pair),
  `buildVaultEscapeTxV5Mode2` (sighash_builder + the S16 digest mirror — new
  off-chain digest function, the hyb-mig.js analog for 'PQV-SH\x05\x00'),
  `verifyVaultSpend` unchanged (bch-2026 VM gates BOTH templates), `vaultTxId`
  unchanged. Template detection helper: rev-3.0 router = 317 B; v5 router =
  62 B (or shell prefix `748c6376a820`) — per-vault spend dispatch.
- NEW fee constants (withdraw/escape) — measured in the chipnet acceptance,
  committed with the acceptance record; until then the store keeps the rev-3.0
  constants for rev-3.0 vaults.

**DELTAS (Tranche 3 — store/UI, behind the finance-rail discipline):**
- The template flag: ONE constant (e.g. `QV_TEMPLATE = 3 → 5` in the store),
  flipped ONLY in the release commit after the mainnet acceptance passes; new
  account indexes derive v5 after the flip. Per-index template binding: a
  persisted `templateByAccountIndex` record written at vault creation (absent
  = rev-3.0 legacy) so existing vaults (incl. mainnet vault #1) keep their
  exact locks; the store picks spend builders by the vault's template.
- UI copy flips: QuantumVault.vue:324 "BCH only — … token-blind" →
  "token-aware via Mode 1" (with the honest Mode-2-is-BCH-shaped caveat),
  :248-249/:336/:447/:456 fee + token-note lines re-measured/reworded.

**Tranche 4 (chipnet acceptance — the legs):** deposit → hybrid withdraw →
escape → **THE TOKEN ESCAPE** (a token-bearing vault UTXO swept via the Mode-1
ephemeral path) → re-key ACROSS the template boundary (a rev-3.0 vault swept
into a rev-5.0 vault via the re-key machinery = the live migration proof).
VM-gate every spend pre-broadcast (standing discipline).

**Tranche 5 (mainnet, owner GO + funding):** same legs on mainnet, the record
archived to `.secrets/` + the VM, then the @bca proof package (txids + scripts
decoded against their published templates + our module-hash cross-verification
+ token-movement receipts + a short post for topic 2745).

## 6. Scope + the open confirms (from handoff §9)

IN (agreed scope): Profile B, Mode 1, the token-aware escape (ephemeral q=1),
single-input (leader) spends first; Mode 2 ported + unit-verified, NOT
live-proven. OUT (fast-follows): follower/batch consolidation, MMR multisig,
Profile A/C, native OP_SIGHASH tooling.
Open confirms, none gating Tranches 0-3: (1) scope sign-off — proceeding per
the owner's go-ahead; (2) mainnet funding ~250k sats — same wallet or fresh
(decides Tranche 5 only); (3) the rev-3.0 token-blind note to @mainnet_pat —
before/with the v5 proof post (deliverable-time); (4) P2SH20 as the v5 product
default — the thread endorses sole-owner P2SH20, our shipped default stays
P2SH20 pending the owner's word.

## 7. The landmines (carried from the handoff + new from the sources)

- Carried: '@/' alias dead in plain node (vitest-wrapper the harnesses); the
  scripthash = sha256(lock) REVERSED; Fulcrum `include_tokens`; the
  min-relay fee fixpoint (measure the first build, fee = signed size + margin);
  the token sighash rule (sourceOutputs carry the token prefix); count-based
  poll loops; `client.request('blockchain.transaction.broadcast', hex)`;
  `pkill -f` bracket trick; ANSI-noisy vitest; libauth `sha256` is the hash
  object / `hexToBin` / vm.verify boolean-or-string;
  `generateSigningSerializationBCH(context, {coveredBytecode, signingSerializationType}, sha256)`;
  OpcodesBch2026 import path; 0x65=OP_BEGIN, 0x89=OP_DEFINE, 0x8a=OP_INVOKE.
- NEW (v5-specific, from the readme/test):
  - nSequence ABI: `0xfaffffff` (or any nibble-6 = 0xA) activates consensus
    nLockTime enforcement; single-input / partial-sighash spends keep
    `0xffffffff`. At most ONE 0xA leader per scriptPubKey per TX (v1: no
    aggregation at all — leaders run `0xffffffff`).
  - Mode-1 ht: 0x61 when nibble-6 = 0xA; ANY ht when != 0xA. Our v1
    single-input spends: 0x61 (UTXOS) for the token-aware headline property.
  - The eph key is DISCARDED after signing (classical TXID non-malleability).
  - Mode 2: CashTokens refusal rule (4 checks) on the SIGNER side; F caps —
    B-hybrid + sighash_builder ≤ 916; L = 10,000 exact needs F = 1,052 (B esc).
  - compound_sig has NO trailing ht byte in v5 (rev-3.0 had one) — the 0x40
    prefix IS the split index.
  - router_b entry ORDER matters: `[...args..., sig, pk, spend_script, sel,
    sibling_hash, cds_body]`; sibling = esc_bh on sel=1, main_bh on sel=0.
  - SLH-DSA sig length is EXACTLY 7,856 B and pk EXACTLY 32 B (strict
    NULLFAIL: empty sig → `<0>` soft-fail; non-empty invalid → abort).
  - Local VM check before broadcast + tail-retry with fresh opt_rand on rare
    WOTS+ outliers (<0.05%) — our signer's opt_rand already flows through
    `slhOptions`.

---

## 8. THE BUILD LOG (updated as tranches land)

- **Tranche 0 — DONE** (`cabaf4c`): sources fetched + verified, this map, all §2 anchors
  verified PASS via their check.mjs against our pinned libauth.
- **Tranche 1 — DONE** (`6ab8785`): script.js v5 section (additive) — modules hash-pinned,
  buildRouterB/buildPrevoutB byte-exact vs the fixtures, spend_scripts, unlocks
  (the upstream-pinned 9,780-B hybrid wire), detectVaultTemplate; 17 spec tests;
  fixtures v5/ + PROVENANCE.md v5 section. Gate: 143 files / 1,464 tests,
  90.06% / 91.87%, build PASS.
- **Tranche 2 — DONE** (`53d8b2d`): vault-tx.js v5 builders (additive) —
  deriveVaultParamsV5, the Mode-1 mid (scriptCode = cs_cds_sighash), the 69-B
  payload, the Mode-1 hybrid withdraw, THE Mode-1 token-aware escape (ephemeral
  P_eph, CSPRNG + discarded, `ephPrivateKey` override for vectors), the
  'PQV-SH\x05\x00' S16 mirror (buildPqvShDigest), the Mode-2 escape (honest
  BCH-only token refusal). 6 gold-lifecycle tests VM-gated with fresh keys:
  **the token escape VM-verified with tokens exiting whole (the dress
  rehearsal)**, Mode-2 + the S16 flush path, negative controls. Gate: 143
  files / 1,470 tests, 90.02% / 91.9%, build PASS. THE UPSTREAM ORACLE RUNS
  100% GREEN ON OUR PINNED LIBAUTH (all three suites, installed in the clone:
  `npm i --no-save @bitauth/libauth@3.1.0-next.8 @noble/post-quantum`).
- **Tranche 3 — NEXT**: the store/UI deltas (per-vault template binding, the
  v5 spend dispatch, the copy flips) — the template flag stays rev3 until the
  chipnet acceptance (the finance-rail discipline); then Tranche 4 (the chipnet
  acceptance legs incl. the re-key migration) and Tranche 5 (mainnet on the
  owner's GO + the @bca proof package).

### The landmines found the hard way (add to §7 before the next session)

- **THE MODE-2 SPEND_SCRIPT CARRIES sighash_builder INLINE** — it is executable
  bytecode in the script stream (310 B at F=850), NEVER a data push: a pushed
  builder makes the on-chain OP_EQUALVERIFY compare the 270-B blob against the
  32-B digest, and libauth reports the composite EQUAL+VERIFY failure as
  "Program failed an OP_VERIFY operation" (misleading — it is not the router's
  CDS OP_VERIFY). Mode 1's cs_cds_sighash is the OPPOSITE: PUSHED + `<3>
  OP_DEFINE <3> OP_INVOKE` (OP_CHECKSIG must sign the 12-B function body as
  scriptCode). The two modes' conventions differ — follow the template JSON
  exactly.
- **The VM introspection pushes the token category REVERSED relative to
  libauth's `token.category` field** (probed live on our pinned libauth,
  2026-12-17: OP_OUTPUTTOKENCATEGORY = 0xd1, takes the output index from the
  stack first; matches the upstream mirror's `rev(out.token.category)`).
  Mode 1 is immune (generateSigningSerializationBCH handles its own encoding).
- **The placeholder unlock must satisfy the builders' own validators**: the
  placeholder compoundSig needs the 0x40 first byte (`cat([0x40], zeros)`),
  not all-zeros — and the 92-B spend_script push uses a PUSHDATA1 2-byte
  header (94 total), not a 1-byte push (the unlock-size arithmetic that
  upstream pins at 9,780 B only closes with the 2-byte header counted).
- **vm.evaluate's `final.ip` is the innermost executing program's ip** (e.g.
  ip=7 = one past the spend_script's 7 instructions), `final.instructions` =
  that program's list — not a global trace; the metrics (hashDigestIterations
  ≈ 4.3k proves the SLH verify ran) are the fast bisect tool.
- **Timing-marginal v5 specs need explicit `{ timeout: ... }`** — every test
  that SLH-signs (≈5-15 s each) starves under full-suite parallel load at the
  20-s default (the PQV-SH test flaked once on the box; fixed with 240000).

---

## 9. THE CHIPNET ACCEPTANCE — ALL GREEN (2026-12-17, the Tranche-4 run)

THE FIRST v5-CLASS TRANSACTIONS ON-CHAIN ANYWHERE, and the full product
lifecycle through the REAL panel (Concierge Door 01, store-driven, every
spend VM-gated pre-broadcast), all confirmed on chipnet:

| # | leg | txid | block | the proof |
|---|-----|------|-------|-----------|
| 1 | the bridge #1 (node-side) | `f1e113cf31119d08412dea5e67c128d06dcedb143aef1888ec60ecc9b475e77d` | 375,369 | 100,000 sats into the v5 lock at account index 1 — the first v5-class OUTPUT ever settled |
| 2 | **THE FIRST v5-CLASS SPEND** (node-side escape) | `c7f42a9a9c4c594a73d0f4cc727864192f1d52431258262ab3030fa70b90bf71` | 375,379 | the 9,644-B Mode-1 escape unlock ACCEPTED BY REAL CONSENSUS — the hidden escape key alone, P_eph discarded |
| 3 | the bridge #2 (node-side) | `c2ac542bd0906f234d37fd997bc118fe62e7da90df9bcdeff269599f8efa7a8d` | 375,380 | 90,000 sats into the v5 lock at account index 2 (the clean probe index — the v2 acceptance's rev3 vault #1 still holds its funds there) |
| 4 | WITHDRAW (panel, v5-bound) | `2ad749e1fa3c228941320666fea865a63abcfad2656c1193359f519cd8a84a60` | 375,38x | the 9,780-B v5 hybrid unlock through the product — the scan PROBE bound the rev3-flagged panel to the v5 lock (the migration seam, live) |
| 5 | TOKEN DEPOSIT (panel) | `bafef485ecacf81a9152cbc41daa3f4a5a65ed1cbbfc5088955e79d88d99d2ec` | 375,38x | 30,000 sats + 100,000-base-unit tPUSD (category 050b5934…) INTO the v5 lock — the holdings acquisition through the panel |
| 6 | ESCAPE (panel, Mode-1 BCH) | `d1d955bd78758eda1c7abd216e8dc4abff4d1e290279718fe68d7acea482c891` | 375,39x | the v5 pure-PQ BCH sweep: 58,620 − 11,187 = 47,433 out |
| 7 | **THE TOKEN-AWARE Q-DAY ESCAPE** (panel) | `f9af1febc4a1f188c495e6c445beeca15d666fef2f5ac0ed489c448f4e223382` | **375,393** | THE HEADLINE: the holding swept sats AND payload WHOLE (18,813 sats + the full tPUSD) to the recipient through the ephemeral-key path — the first token-aware Q-Day escape in history, through the real product |

Post-run verification (direct scripthash scan): the v5@2 lock holds NOTHING;
the wallet holds every leg's payout (8,250 + 20,000 + 47,433 + 18,813-sat
token output). The acceptance record: `scripts/.qv-accept/acceptance.json`
on the apecsdev VM (the four panel legs, template 'v5', vault #2).

**The probe wrinkle (why index 2):** the v2 acceptance's re-key left funds at
the rev3 lock of account index 1 (13,458 sats + its tPUSD holding) — a
non-empty flag-template scan blocks the probe (by design: the flag's lock
wins). The v5 acceptance vault therefore runs at index 2, whose rev3 lock is
empty: the panel boots rev3-flagged, scans the rev3@2 lock EMPTY, probes the
v5@2 lock, finds the bridge funds, binds v5 — THE MIGRATION SEAM, LIVE, THE
EXACT PRODUCT PATH. (The bridge #1 funds at index 1 were first recovered by
leg 2 — the node-side v5 escape — which doubled as the first-ever v5 spend.)

**The fee measurement:** the chipnet broadcasts accepted the byte-oracle
constants (withdraw 11,380 / escape 11,187) at standard relay — no
min-relay rejections anywhere in the run.

### The Tranche 4b/5 status (final, 2026-12-17 — MISSION COMPLETE)

- **THE FLAG FLIP IS LIVE** (`6e3dd22`): `QV_TEMPLATE = 'v5'` — nito.cash
  runs the rev-5.0 template in production (the first v5 deployment anywhere).
  Gate: 143 files / 1,478 tests, 89.93% / 91.8%, build PASS.
- **THE BOUNDARY-CROSSING REKEY — CONFIRMED** `69903304…` @chipnet 375,421:
  the post-flip panel probe-bound the LEGACY rev-3.0 vault #0, a fresh 30,000
  deposit rode it, and the re-key swept through the rev3 rail into the v5
  flag lock at index 1 (18,458 landed, scripthash-verified). Both rails
  proven live on-chain, in both directions, through the product.
- **TRANCHE 5 (mainnet) — COMPLETE (§10):** the self-funded wallet (76,939
  sats — no external funding needed) minted the proof category
  `590b30430bef0991fc36b0f721f13cf9647dcb96a66821076088094505c85df0`
  (mint `ff037604…`, both CONFIRMED @mainnet 981,775), ran all five panel
  legs to confirmation (@981,780-981,785, §10), and the owner posted the
  @bca reply (topic 2796 post #8) — the v5 mission is COMPLETE end-to-end.

## §10 — THE MAINNET v5 LIFECYCLE — COMPLETE (2026-12-17, ledger exact)

The mission's proof, all through the REAL product panel (fresh Chrome session
per leg, `QV_NETWORK=mainnet`, the self-funded acceptance wallet), all
confirmed on mainnet, template v5, account index 0:

| Leg | Txid | Height | The ledger |
| --- | ---- | ------ | ---------- |
| DEPOSIT | `51bdb7c3dded2b39b6d01668b1ce4ad81b3065afc2a67cafc8a17e2772f29d3a` | 981,780 | 50,000 sats into the v5@0 lock — the first mainnet v5 vault |
| WITHDRAW | `8e5aec88c94aacb890cf61aacd5cb104862b3ac35f8e00f81b7397a7bbfa06b7` | 981,781 | the v5 hybrid unlock, 20,000 out, 18,620 re-vaulted (fee 11,380 exact) |
| TOKENDEPOSIT | `71d751ffad3828098c6eb3583e7db1267888506b066fbf78126eb2492d5bb410` | 981,783 | 15,000 sats + the WHOLE 1,000,000-unit fungible payload into the vault |
| ESCAPE | `2077b41008063ece98d9d97ae27e9a6169ad96a6d6167f82c2012835fc681264` | 981,784 | the pure-PQ sweep: 18,620 − 11,187 = 7,433 out (the hidden key alone) |
| **THE TOKEN-AWARE Q-DAY ESCAPE** | `d698a5d71c49fd45a108ffd88ae20d0f64df321360f068ded4d29eb829cb54d2` | 981,785 | **the first on MAINNET: 15,000 − 11,187 = 3,813 sats AND the full 1M-unit payload WHOLE, through the ephemeral-key path** |

The proof category: `590b30430bef0991fc36b0f721f13cf9647dcb96a66821076088094505c85df0`
(anchor/mint confirmed @981,775 — OUR OWN self-minted TEST-ONLY category, 1M
units, fixed supply after the minting NFT's demotion). Post-lifecycle wallet:
3 UTXOs, 30,252 sats incl. the full token payload back — every leg
ledger-exact to the sat.

**The session's new landmines (all diagnosed live, all now recipe):**

- **THE APOSTROPHE:** the acceptance wallet's funding path is
  `m/44'/145'/0'/0/0` (HARDENED account level). `m/44'/145'/0/0` is a
  DIFFERENT account node — its key signs fine but its pubkey hash mismatches
  the prevout lock → the network rejects with exactly
  `mandatory-script-verify-flag-failed (Script failed an OP_EQUALVERIFY)`.
  This masqueraded as a token-digest/multi-input/libauth bug for a full
  debugging arc. When a P2PKH spend fails OP_EQUALVERIFY, diff
  `hash160(pubkey)` against the prevout lock's pkh FIRST.
- **THE MINTING-RE-EMIT RULE:** a spent `minting` NFT can NEVER be re-emitted
  as `minting` outside the category's genesis-anchored tx — it must demote to
  `mutable` (empty commitment is legal). The BCH_2026_05 VM surfaces
  token-rule violations as PER-INPUT script failures (the OP_VERIFY
  misreport), not global token errors.
- **THE NFT CENSUS REMEDY (with the honest post-mortem):** the panel's burn
  guard refuses token deposits while ANY NFT of the category sits at the
  wallet's tracked addresses (the remedy is the guard's own message: move it
  out). The demotion move `852ebf4a…` @981,782 cleared the census and the
  token legs proceeded — but the move's haven lock was BOTCHED by this
  session's own script: line 41 hashed `ripemd160(publicKey.slice(1))` — the
  SHA256 step was MISSING — so the "haven" `qqyvcgap…` carries the pkh
  `ripemd160(x32)` (verified on-chain: `08cc23a1…`), a hash no pushed pubkey
  can satisfy (it would require a SHA256 preimage). THE 1,000-SAT MUTABLE
  NFT IS PERMANENTLY BURNED there — an accident, disclosed to the owner
  immediately. Nothing else was touched: the full 1M fungible supply was
  swept WHOLE by the token escape and is fully spendable; the category's
  supply is thereby fixed forever. THE LESSON: never hand-roll hash160 —
  `ripemd160.hash(sha256.hash(pubkey))` or nothing; and verify a haven's
  address by RE-DERIVING it before paying (the on-chain lock vs the
  intended derivation must match, byte-for-byte). The documented standard
  for any future haven: `m/44'/145'/2147483647'/0/0` (the max hardened
  account — safe by construction; the owner's ruling).
- **THE PATH GRAMMAR (the constants, for the record):** the vault's purpose
  level is `QV_PURPOSE = 20561` — `0x5051` = ASCII **"PQ"** — deliberately
  disjoint from the BIP44/49/84/86 purposes so no payment wallet ever
  enumerates it (noted in `derivation.js:26` + `:34`); the scheme level is
  `QV_SCHEME = 100` (the upstream registry's recommended default — the
  (secp AND SLH) OR SLH-escape hybrid); the coin types are `145'` mainnet /
  `1'` chipnet. Full vault path:
  `m/20561'/COIN'/ACCOUNT'/100'/0'/0'/leg'` (hardened-only, legs 0/1/2).
- **The driver's final print** says `acceptance.json` regardless of network
  (cosmetic — line 275); the RECORD_FILE logic is per-network and the
  mainnet rows landed in `acceptance-mainnet.json` correctly.
