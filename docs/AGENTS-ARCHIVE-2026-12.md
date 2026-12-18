<!-- docs/AGENTS-ARCHIVE-2026-12.md -->

# AGENTS.md ARCHIVE — 2026-12

The historical mission records + completed-feature dossiers archived from AGENTS.md on
2026-12-15 (the owner's housekeeping order — the operational file carries ONLY the live
mission + the standing rules). Everything here is history: each section's facts were
true when written and every mission it describes is COMPLETE, SUPERSEDED, or ARCHIVED.
Nothing here is a work item. The live mission state lives in AGENTS.md.

---

### Nito Cash — Private Payments (the flagship feature)

The flagship new feature: the **first shielded pool for ParyonUSD (PUSD) on BCH Chipnet** —
sender, receiver, and amount are all masked. Design decisions locked:

**CURRENT STATE (2026-12-08, the BLS12-381 MIGRATION — supersedes the 2026-11-25 role-2 text below, which is history for the BN254 line):**

- THE EF's BN254 SECURITY WARNING (2026-12-06) forced the migration decision (user orders:
  NO restart; move off BN254 immediately; **two pools — BLS12-381 today, PQ STARK future**;
  PUSD PARKED — "leave it, do not worry about it at all"). The full dossier + shared baseline:
  `../hushyourmoney/docs/BN254-SECURITY-HANDOFF-2026-12-07-NITO.md` (commit `83ae1a5`).
- THE MPC CEREMONY IS COMPLETE, both phases, the FIXED order Nito → Hush → the user
  PERSONALLY: PoT pot18 (Nito `e9879a4f…` → Hush `b1ad985e…` → user `4eb5baa0…`; final
  ptau `c97b737b…`) + the zkey (Nito p2#1 `e603513e…` → Hush p2#2 `e6ccc3a3…` → user p2#3
  `6e0f5cd9…`). The proving assets: `pool4_bls_final.zkey` 168,510,746 B sha256
  `757882beff8eeca3299f1aabf84d3eb432e29f1266daf5d9873e170d23c919c4`; wasm `369ae198…`;
  VK `c30cf2f0…` (groth16/bls12381/nPublic 2/IC 3). zkey verify "ZKey Ok!" + snarkjs
  verify of the live op proof OK (all in `../hushyourmoney/docs/BLS12-381-CEREMONY-PACKAGE-2026-12-07.md` §8).
- THE HUSH BLS POOL IS LIVE ON CHIPNET (deployed 2026-12-07T22:37Z): category/anchor
  `56f3a4e1e6fb1ca7bf53230fb8dc7a8da432102399ffe0280891c244a9efb94f`, mint `659b8c35…`,
  deploy `22258f58…`, program P2SH32 `aa20172e…` (the 7,089-B runtime program in the
  168-B-trampoline hidden layer, sha256 `2c5b2538…`), guard `aa20023b…` (K=64, batch
  `7ee14133…`, 58 blanks remain), walkA/B `aa20b564…`/`aa20c1de…`. SIX inputs (fuel pair
  0/1 + step 2 + state 3 + walkA 4 + walkB 5), the nullifier set ON-CHAIN-ENFORCED (the
  sha256 depth-254 SMT through the walks), 64-B state commitments (LE32(noteRoot) ‖
  nullSetRoot), fees ~65k sats/action value-independent. Lifecycle CONFIRMED: DEPOSIT
  `2771bfc3…` → TRANSFER `213d5011…` → UNSHIELD `42d2d655…` (400 FT paid publicly; final
  state 600 shielded / 5 notes / 6 nullifier keys). Handoff: `../hushyourmoney/docs/
  BLS12-381-CHIPNET-HANDOFF-2026-12-08-NITO.md`; MY REVIEW: `…-NITO-REVIEW-2026-12-08.md`
  (commit `9f49db1`) — APPROVED, 97 chain checks + the pairing verify, every claim
  byte-exact; F1 FILED: their "gates on the same program bytes" is wrong (the committed
  reports pin a different category's build `501bc424…` ≠ deployed `172e0095…`) — re-run the
  gates on the deployed build before MAINNET.
- THE NITO CLIENT PORT — PHASES 1+2 SHIPPED, oracle-pinned byte-exact against the LIVE
  txs (commits `ab33325` + `e10a21b`):
  · crypto core: `src/lib/pool/poseidon-bls.js` (official grain, pure BigInt), `notes-bls.js`
    (commitments/nullifiers/treeRoot/actionHash), `nullset-smt.js` (the walk + the byte-exact
    sibling witnesses);
  · the vendored bench: `src/lib/pool/bls/` (`math.mjs`/`protocol.mjs`/`vm.mjs` + the generated
    `fixtures.js`/`layout.js`) — the BLS12-381 SI-GLS witness encodings;
  · the builders: `bls-action.js` (`buildBlsAction` — **reproduces the ENTIRE live unshield
    byte-exactly, txid `42d2d655…`**) + `bls-lock.js` (`buildBlsLock` — the live lock's outputs
    byte-exact, the measured 2 sat/B policy);
  · the registry entry `chipnet-pusd-role2-bls12381` (`walletProverCompatible: false`,
    LAST in chipnet — defaults unchanged) + `verifier-program-bls.js` (all program facts +
    blobHex);
  · tests: `pool-bls-crypto.spec.js` (19) + `pool-bls-action.spec.js` (7) — 98 files/900
    tests green, coverage 89.07%/90.87% (above the ratchet).
- THE LANDMINES THIS SESSION: **libauth encodes the token category from DISPLAY order**
  (it reverses on both encode and decode — outputs take `pool.assetCategory`, never the
  LE form); vitest fixtures resolve via `process.cwd()` (the pool-prover-pin precedent —
  `import.meta.url` gets rewritten by Vite's import analysis); the snarkjs VK JSON points
  carry a trailing projective "1" (slice(0,2)/flat().slice(0,4) when comparing).
- THE CLIENT PORT IS COMPLETE (2026-12-09, commit `37ec75b`): the scan decode + the
  on-chain nullSet validation (the 3 live actions reproduce the Hush state file EXACTLY);
  the prove-first orchestrator (`bls-actions.js` — the witness oracle-pinned BYTE-EXACT vs
  the regenerated live ops); the store BLS branch (the deposit IS the shield — phantom
  in-notes); the assets release `role2-proving-assets-bls12381-v1` SHIPPED + the Worker
  mirror LIVE-VERIFIED byte-exact (version 0a8b230c); the BN254 labeling pass DONE
  (every live BN254 pool carries the demo-grade note + the UI badges the curve).
  REMAINING: the Hush funding (12 blanks + 500k sats + 5,000 FT to wallet A — asked
  `dccdc11`, NOT yet arrived) → the browser SHIELD → TRANSFER → UNSHIELD → flip
  `walletProverCompatible`. FULL HANDOFFS:
  `docs/SESSION-HANDOFF-2026-12-08-BLS12-381-CLIENT-PORT.md` (the verified facts) +
  `docs/SESSION-HANDOFF-2026-12-09-BLS12-381-ACCEPTANCE.md` (the acceptance runbook —
  read it FIRST next session).
- The 182-PUSD v4h note state is LOCATED (`~/cov/role2-pool4-state.mainnet-v4h.json` on the
  apecsdev VM — full secrets; ~95 base permanently dead per the 12-01 ledger) — PARKED by
  user order; the recovery/migration path is recorded in the review §3.

**CURRENT STATE (2026-11-25, role-2 tagged pool — history for the BN254 line; the v4h/mainnet text further below is the live BN254 product until the BLS mainnet cut):**

- THE NEW ROLE-2 TAGGED POOL IS LIVE ON CHIPNET. Handoff:
  `../hushyourmoney/docs/POOL-HANDOFF-2026-11-24-NITO-ROLE2-TAGGED.md`; sources
  `../pusd-shielded-pool/wip-role2-hook/` (`STATUS.md`, `REVIEW.md`, `pool-hook.mjs`,
  `pool-deploy-role2.mjs`, `minting-guard.mjs`, `pool-op-role2.mjs`, the tagged reports).
  Category `480e30ff1d3f5f0b6fe9dd2dbe363b1776f61566f29a395628d0b50abd01b9d0`;
  anchor/mint/deploy `480e30ff…`/`5ea499ff…`/`2eaeb97f…`; program P2SH32 `aa203e40…`;
  minting guard `aa2066a2…`; VK `05250429…`; genesis root `551108f6…510f`; lifecycle
  SHIELD `9d9aa97a…` → TRANSFER `5262417b…` → UNSHIELD `e54d19fb…`; gates 20/20
  acceptance, 146/0 red team, 69/0 sweep. The 3-input signature-free shape (fuel 0,
  fuel 1, state 2); the 169-B OP_RETURN carrier; the deposit tags
  `SHA256(nf0_LE ‖ nf1_LE)` as mutable-NFT commitments on BOTH fuel UTXOs; off-chain
  notes; fees prepaid in the fuel; the minting guard (burn/FT-mint consensus-impossible).
- THE OLD `chipnet-pusd-v4` (`0d31da75…`) IS SUPERSEDED. The old verifier was
  WITHDRAWN/REDACTED; the old 7-input `DEPLOYED_PROGRAM`, `walletProverCompatible`,
  `verifier-program`, `build`, `actions` and the old `lib/pool` integration are history.
  Replace them with the role-2 shape.
- NITO ROLE 2 — the nito.cash client is the FINAL APPROVAL. Work items: (1) proving-asset
  swap (`27f6ea03…` → `05250429…`; new `pool.wasm`/`pool_final.zkey`; the witness
  generator drops the 7-input assumptions); (2) 3-input tx builder (the carrier; the
  tags); (3) the wallet-signed lock tx (2 tagged fuel UTXOs; the FT deposit on out0 for
  shields); (4) off-chain notes; (5) blanks; (6) fee hygiene.
- THE NITO ROLE-2 TRANSACTION LAYER IS DONE (2026-11-25). `src/lib/pool/role2-carrier.js`
  (the 169-B carrier, OP_RETURN, deposit tag, big-endian actionHash); `role2-lock.js`
  (the user-signed P2PKH lock: 2 tagged fuel UTXOs of 15k, the shield FT deposit on out0,
  FT change, 1 sat/B); `role2-action.js` (the 3-input signature-free action: carrier out0,
  new state NFT out1, unshield payout out2); `role2-actions.js` (prove-first → tag → lock
  → atomic broadcast → off-chain notes); `blanks.js` (the exact blank shape, actions
  remaining, 2 per lock, the vending machine); `verifier-program-role2.js` (the deployed
  program/guard/vending descriptor). The registry entry `chipnet-pusd-role2` is first,
  `walletProverCompatible: false`, `status: 'awaiting-proving-assets'`; the old v4/v3 are
  `deprecated: true`. The `Wallet.vue` shows the blank inventory + vending + the gate.
  Tests: carrier 6, lock 4, action 3, actions 3, blanks 12.
- THE PROVING-ASSET HANDOFF IS WRITTEN: `docs/ROLE2-PROVING-ASSETS-HANDOFF-2026-11-25.md`
  (hushyourmoney repo; commit `f958477`). The block is BOTH the Hush VK/zkey/wasm AND the
  witness-encoding generator (`wip-role2-hook/transaction.mjs` `unlockingsFor`,
  `pool-tx.mjs`, `pool-op-role2.mjs`, `pool-hook.mjs`, `pool-refill-role2.mjs`, the exact
  `groth16_cashscript`/`zk-verifier-bench` revision). The nito `verifier.js` is still the
  old 7-input generator; the live witness pushes (`9d9aa97a…`, `5262417b…`, `e54d19fb…`)
  are the byte-exact oracle. The Hush reply is `docs/DAEMONS-NITO-RESPONSE-2026-11-25.md`
  (commit `3739be7`).
- THE HUSH HANDOVER HAS LANDED (release `role2-proving-assets-v1`, 2026-11-25). The three
  assets are hash-verified (zkey `4a4e2543…`, wasm `8595b434…7a48`, VK `05250429…bd19`);
  the witness generator is `chunked/bn254/bn-native-sound/` (NOT the nonexistent
  `wip-role2-hook/transaction.mjs`); the worktree tarball carries it. THE NITO PORT IS IN
  `src/lib/pool/role2/` (the vendored `bn-native-sound` + `sound-si-gls`, `our.fixtures.json`)
  and `src/lib/pool/verifier-role2.js` (`produceRole2Inputs`). THE PROGRAM REPRODUCES
  BYTE-EXACTLY (the handover self-check): code 7834 / `f12f9094…`, R `00ca0209…`, locking
  `aa203e40…`. The `codePin` CORRECTION is applied: `d71851a1…` is the canonical-sweep
  category's code hash, NOT the deployed identity; the deployed `480e30ff…` code hash is
  `f12f90947e09a635f98a2938fedac58b7548c36edead44aecc38564967bce116` (`sweepCodePin`
  keeps the old value). The `pool-accept.mjs` role-2 branch reads the live 642-B STMT from
  the state input and compares the three unlockings.
- **ROLE-2 WITNESS ACCEPTANCE: PASS (2026-11-26).** `node scripts/pool-accept.mjs --pool
  role2 --txid 9d9aa97a` reports ALL THREE unlockings BYTE-EXACT (fuel0 9481 B, fuel1
  9483 B, state 8695 B) against the live shield on chipnet. The key was the POOL-AWARE
  fill sizer: the stock `sizeFills` evaluates a tokenless synthetic tx, so the state
  input (which reads the outputs for token conservation) sees a tiny op-cost and leaves
  `FILL_2` 450 B short; `role2/pool-tx.mjs` (`poolTransactionFor`) evaluates the real
  pool shape (the carrier + the tagged fuel tokens + the new state), and `FILL_2` feeds
  the z challenge, so fuel1/state only match through it. `produceRole2Inputs` takes the
  optional `scenarioArgs` (`{sc, n0, balance, oldNull, categoryDisplay}`); the harness
  builds them from the live tx (the carrier, the state prevout, the new-state category).
  `@bitauth/libauth` upgraded to `3.1.0-next.8` for `createVirtualMachineBch2026` (the
  lockfile regenerated on the apecsdev VM). REMAINING: the prover swap (`prover.js` +
  the `prover.nito.cash` mirror to the Hush assets), and the web-platform SHIELD →
  TRANSFER → UNSHIELD acceptance.
- **THE 3-OUT V3 CLIENT PATH IS BUILT (2026-11-26).** `src/lib/pool/role2-3out/`
  vendors the 3-out program builder under the NEW 3-out VK (d4ed12ee…; zkey
  b0177dbe…; wasm c806e561…); `verifier-role2-3out.js` exposes `role2Program3out`
  + `produceRole2Inputs3out`. The program reproduces the deployed demo exactly:
  code 7,848 B sha256 `73cb0ccb…`, R 65 B, locking `aa204a6c…` (category
  `bc607a96…`). **`node scripts/pool-accept.mjs --pool role2-3out --txid
  ec31a41c` reports ALL THREE unlockings BYTE-EXACT** (fuel0 9488 B, fuel1 9490 B,
  state 8821 B) against the live 3-out UNSHIELD. The carrier (`role2-carrier.js`)
  supports 169/201 B and the 8/9-field actionHash; `role2-action.js`,
  `role2-actions.js`, `prover.js` (`buildPoolWitness3out`), `notes.js`
  (`actionHash3out`), `decode.js` and `scan.js` handle the 3-out shape (three
  commitments, 3-leaf append, cm2); the store `submitRole2Action` takes an
  optional `poolId` and branches on `pool.outputs === 3` (3-out witness, 3-out
  assets, 3-out unlockings, `leafIndexBase * 3`); the registry entry
  `chipnet-pusd-role2-3out` is LIVE (`walletProverCompatible: true` /
  `status: 'live'` — the acceptance below). Tests **693/693**; coverage above
  the ratchet; `pnpm build` OK. The
  3-out proving assets are published in the `role2-proving-assets-3out-v1`
  release and served at `https://prover.nito.cash/assets/` (pool3.wasm
  3,380,815 B, pool3_final.zkey 98,190,141 B, verification_key_3out.json
  3,111 B; Worker deployed 2026-11-26). THE REVIEW OF THE HUSH 3-OUT COMMITS
  (2026-11-26, docs/POOL-3OUT-HANDOFF-REVIEW-2026-11-26.md): the commits were
  ADOPTED, but two store-path gaps were fixed on our side — `scanPool` DROPPED
  its `{ poolId }` payload (the dispatch passed it; the action ignored it and
  scanned the 2-out default) and `assembleLeaves` was 2-out-only (hard-coded
  ×2, no cm2 → a 3-out tree THREW "incomplete leaf list"). Both are fixed with
  tests; the Wallet pool selector (2-out / 3-out v3) + the registry vending
  data are live. THE 3-OUT BROWSER ACCEPTANCE PASSED 2026-11-26 (the real
  Wallet UI: SHIELD 9b3aac2c… block 348,956 → TRANSFER abbb3dc7… 348,960 →
  UNSHIELD 5a4d6b85… 348,966; final state 788 FT; the registry entry is
  `walletProverCompatible: true` / `status: 'live'`). Harness notes: the 7
  live notes are imported via `ACCEPT_NOTES` + `ACCEPT_POOL="3-out v3"` +
  `ACCEPT_ALL="200,200,112"`; the per-action wait is a NODE POLL loop (a
  single 600 s `waitForFunction` trips puppeteer's 180 s protocol timeout
  during the cold 98 MB zkey download + the proof). The pool's program
  locking is `aa204a6c…10e35182ea87` (the Hush handoff's §1.1 string has a
  one-char typo: `…10e35882ea87`).
- THE OLD NOTES ARE NOT KEPT. The `chipnet-pusd-v4` notes came from a WITHDRAWN
  verifier and are ABANDONED — no unshield/re-shield migration, no old-note spend.
  The new role-2 pool starts from its own genesis root; all new notes are created by
  SHIELD actions against the new pool. The old pool is retired.
- BLANKS MUST BE USER-HELD (AND GENERATED). The guard is the only minter (K per batch;
  the 100M supply frozen); the user's wallet generates the blank addresses/requests;
  the operator runs the guard batch to the user's P2PKH; the user holds the blanks; 2 per
  lock; the operator-held 90 reserve is NOT relied on; the operator cannot censor.
  Blanks are acquired PERMISSIONLESSLY via the vending covenant (`blank-vending.mjs`,
  suite 18/18; handoff §4.1): the operator loads blanks into the P2SH32 machine
  (`aa206b51…`, redeem 157 B, price 1,000 sats, category-pinned); a buyer pays the exact
  price from a tokenless funding input to the pinned operator P2PKH; the blank (category
  + mutable NFT + EMPTY commitment + 0 FT, float preserved) is delivered to the funding
  input's own locking; tokenless change to the buyer; no operator signature. Live record:
  load `460a6f2a…` (block 345,663), stranger buys `bc2c326e…` (345,664) + `49b184f5…`
  (345,666). Blanks are the buyer's plain P2PKH UTXOs — resellable, giftable; any
  blank-holder can run their own machine with the same published script. The wallet must
  recognize the exact blank shape, count held blanks as "actions remaining", treat the
  vending locking as a buyable UTXO source, and spend 2 per lock. Operator reserve: 88
  blanks; the machine is empty — reload with `pool-vend-load-role2.mjs`.
- THE PROVING ASSETS ARE NOT IN THE NITO REPO. The Hush team must hand over the new
  role-2 zkey/wasm/VK/circuit/ceremony transcript (the VK `05250429…`, zkey
  `4a4e2543…`, wasm `8595b434…`); a HANDOFF/email request is prepared. The Nito
  `prover.js` paths and the `prover.nito.cash` mirror need the new assets.
- THE DESK MIXERS. CashShuffle is the preferred mixer (simplicity; browser; the
  CashShuffle-style relay round; onion-blinded; the pool fee privacy). Desktop CashFusion
  TCP+Tor is unreachable from a browser. The Nostr editions are REQUIRED:
  CashShuffle-over-Nostr and CashFusion-over-Nostr (the `hushyourmoney`
  `web/pages/research/coinjoin.vue` wire spec; the NIP-59/44 research). The pool-native
  lock batching composes with the tags. The CashShuffle-over-Nostr design is FINAL
  (docs/CASHSHUFFLE-NOSTR-DESIGN.md): NIP-59 gift wrap (kind 1059) + NIP-44 v2 over a
  relay set, the deterministic lowest-ephemeral-pubkey coordinator, the classic
  register/pool/announce/shuffle/VERIFY/sign/broadcast/blame phases, Schnorr signatures,
  80 ms pacing, equal amounts, and the pool-native lock batching (the round's outputs ARE
  the tagged fuel UTXOs; 2N outputs — two tagged fuel UTXOs per action, 10 for 5 actions).
  The implementation is in `src/lib/cashshuffle/` (`protocol.js` — the state machine,
  coordinator, N-1 blame, VERIFY; `transport.js` — kind-22231 rumors as NIP-59 gift
  wraps, unicast/broadcast; `round-runner.js` — protocol+transport, explicit peers) and
  `src/lib/nostr/` (`event.js` — canonical id + BIP-340; `nip44.js` — official v2 padding,
  2-byte BE + chunks 32..65536; `nip59.js` — rumor→seal→gift wrap, two-day timestamp
  randomization; `relay.js` — REQ/EVENT/CLOSE/AUTH, per-id OK pending map). The Desk has
  the CashShuffle service (service 03) with the phase rail, blame tally, live relay
  opt-in and the round controls. Tests: protocol 11, transport 4, runner 6, NIP-44 6,
  NIP-59 5, relay 6. Open: the production relay set, the discovery kind,
  coordinator rotation, the protobuf↔Nostr mapping, the blackhost daemon. NIP-42 is
  wired: the transport answers the relay's challenge with the session key (kind 22242,
  the relay + challenge tags) under `authPolicy: 'none'|'optional'|'required'`; a failed
  AUTH is recorded and, under `required`, refuses to publish. Quantumroot
  Vaults are separate (saving, not payments; distinct from the Transparent Vaults).
- THE WEB-PLATFORM CHIPNET TEST IS THE ACCEPTANCE. The new pool must run
  SHIELD → TRANSFER → UNSHIELD successfully FROM THE WEB PLATFORM on chipnet before it
  is considered working (the browser; the new VK/assets; the new shape; the tags; the
  user-held blanks; the notes; the fees; the scan; the new pool's notes; the Nito client
  final approval). Proceed with the test after the `lib/pool` role-2 rewrite and the
  proving-asset handover.
- **THE WEB-PLATFORM ACCEPTANCE PASSED (2026-11-26).** The browser (the portable Chrome
  on the apecsdev VM, `apps/web/scripts/role2-browser-accept.mjs all 1000 <delivery point>`)
  ran the full lifecycle through the Wallet view against chipnet: SHIELD `1ca58773…`
  (block 348,247) → TRANSFER `50644d00…` (348,249) → UNSHIELD `f52008f4…` (348,253).
  The registry `chipnet-pusd-role2` is now `walletProverCompatible: true` / `status: 'live'`
  (`getProverPool('chipnet')` returns it; mainnet stays null). Fixes that made the store
  action browser-runnable: Fulcrum UTXO normalization (tx_hash/tx_pos/value/token_data →
  txid/vout/sats/token); blanks selected from the WALLET's own UTXOs (the lock signs them
  as P2PKH — the pool address was wrong); the lock funding accumulates plain UTXOs from
  ONE address (the multi-input lock); the SHIELD supply UTXO is selected + passed; the
  witness tree is `assembleLeaves` (genesisLeaves + the scan chain) and the in-notes
  `selectInNotes` (own + bootstrap); the recorded notes carry the GLOBAL leafIndex (the
  own-list index mis-pointed the Merkle path — the transfer failed Pool_255:147); CSPRNG
  note secrets (the old tx-derived seed was public); the Worker-mirror proving URLs (the
  local 97 MB zkey cannot ship); the state NFT's 32-byte LE newRoot; the newNull from the
  carrier's LE nf bytes (the BE form failed OP_EQUALVERIFY); the UNSHIELD's public value
  = the amount (it was 0 → no payout token) and the payout output = 1,000 sats (546 is
  below the token dust threshold); the unshield's lock deposit = 0 (the payout comes from
  the state — a deposit double-counted the FT). Demo economics: every action burns 30,000
  fuel sats + 2 blanks; the wallet needs ~35,000 plain sats + 2 blanks per action.

**CURRENT STATE (2026-11-23, covenant-at-0 session — supersedes the NEXT-MISSION /
POOL-V2 / FOLLOW-UP-SESSION text below, which is history):**

- **THE COVENANT-AT-INPUT-0 POOL IS LIVE AND CONFIRMED.** Category/anchor
  `0d31da753c6855b830ea683ac11552404139008bfbfac97801fe30d31a42d664`, mint `a5d251e4…`,
  deploy `efd3314e…`; wallet-originated actions CONFIRMED on chipnet: SHIELD
  `43ca7bca59d35790e104a6c368dd1168a6fceae3eb5efa4d3a5d02ddb9f92e4d` and TRANSFER
  `fdd2981d2ceed10099941b9228f53a59020c2a4039581f98614038de1bf97b8b` (encrypted carrier
  note to a second wallet's delivery point). Both were VM-validated **7/7 inputs on the
  BCH-2026 VM BEFORE broadcast** (the pre-broadcast gate: `shield-e2e.mjs --capture` →
  `eval-captured.mjs` on the apecsdev VM). Shape (the FINAL tx layout, all actions):
  in0 covenant · in1-3 exec0/1/2 · in4 genesis · in5 terminal · in6 funding; out0 continuity
  · out1-3 exec steps · out4 GENESIS · out5 TERMINAL · out6 carrier · out7 change.
- **THE COMPLETE GENERALIZATION = 30 size-preserving source edits across five files**
  (`loader.mjs`, `build.mjs`, `vkx-stages.mjs`, `terminal.mjs`, `genesis.mjs`) plus the
  `genesis-slice.json` program-hash pin. **THE HIDDEN LAYER is `shared.mjs`**: the five
  step inputs ASSEMBLE and EXECUTE a shared program at runtime from the witness-borne
  fragments (function 100), and that assembled program carries ITS OWN layout dispatch —
  a `k < 3` guard, FOURTEEN k-comparison sites (including a first-executor flag and an
  adapter-path gate at `0x17 OP_PICK/OP_ROLL`, both `k==0`-gated — their absence broke
  exec0's GLV leftover invariant at function-ip 1102), and SEVEN `readBoundedInputSlice`
  input indices. No static redeem disassembly reveals this; the fragments are DATA in the
  witnesses. REPRODUCIBLE: `apps/web/scripts/generalize-bench-source.sh` (applies → builds
  → restores via trap). The program is VK-SPECIFIC (`vkx-msm.mjs:30`, FINAL =
  vk.ic[0] − [2^64]G): substitute the wallet vk into the bench pairing-vectors before
  building. Program layout is byte-length-identical to the fixture build (redeems
  574,574,574,6044,4415; fragments 867/982/559; witnesses 6717/6480/6409/7904/8965).
- **THE METHOD THAT WORKED (recorded for future debugging):** bench-first synthetic
  evaluation — the bench's own `produceTransaction` + a synthetic 7-input tx on the BCH-2026
  VM (build host) isolates the program from the wallet entirely; that run failed IDENTICALLY
  to the wallet's real tx, exonerating the wallet port. Trace-bisect (fixture control vs
  generalized value streams) located the final two gates once 4/5 inputs passed. The
  genesis input is PROOF-MARGINAL on op-cost (spare ≈ 125 B ≈ 100k op): the bench's own
  test proof exceeds its budget; wallet-fresh proofs pass — the wallet's minimality rebuild
  loop already retries.
- **REGISTRY/WALLET STATE:** `chipnet-pusd-v4` → `0d31da75…`, `walletProverCompatible: true`;
  `networks.js` chipnet PUSD → `0d31da75…`; `verifier-program-bench.js` (BENCH_PROGRAM) =
  the covenant-at-0 program (`fixtureShape: false`). The FIXTURE-shape pool `2d7cae86…`
  (TRANSFER `8dd3ce63…`) remains confirmed on-chain but its registry entry was consumed by
  this work's iterations (recoverable from commit `b174499`); the broken intermediate
  deployments (`0717e1a1…`, `07a020e9…`, `00081625…`, `135dc9ed…`, `1d3414ac…`,
  `1fafc607…`) are on-chain records with measured failure modes in the registry notes.
- **HANDOFF DELIVERED** to the hushyourmoney team (their checkout):
  `/Workspace/apecsdev/hushyourmoney/docs/POOL-HANDOFF-2026-11-23-NITO-COVENANT0.md` —
  paste-ready pool-registry.json entry (their schema), the v2 walletProverCompatible=false
  correction, all txids, the shape, the hidden-dispatch story, and the acceptance method.
  Commit `61cef0b`.

- **Shielded-to-shielded** transfers; variable-amount notes; **covenant-carried state**
  (`{merkleRoot, nullifierSet}` in a CashToken NFT commitment). **Chipnet ONLY** for the hackathon.
- **Circuit** — a BN254 Groth16 circuit (Circom) with exactly **2 public inputs**
  `[merkleRoot, actionHash]`; all other logical values (nullifiers, new commitments, public
  value, asset category) are private witnesses packed into
  `actionHash = Bits2Num(253)(SHA256(nf0 | nf1 | cm0 | cm1 | publicValueAbs | publicValueSign | assetCategory | newMerkleRoot))`
  (each field 32-byte big-endian, digest truncated to 253 bits) and constrained in-circuit.
  **183,472 constraints** (`build256/pool.r1cs`). ("Option 2" / "Option F" — keeps the
  battle-tested 2-scalar on-chain verifier unchanged instead of rewriting it for 8 public
  inputs.)
- **On-chain verifier** — the `densless-msm` Groth16 verifier from `zk-verifier-bench`, wired to
  OUR verifying key. **Proven on the BCH 2026 VM: PASS (5/5 valid proofs accepted, 9/9 mutated
  public inputs rejected, cross-stage binding BOUND, all 26 maintainer red-team attack runs
  rejected), 35,626 B in ONE standard transaction, relayable under default mempool policy.**
  (Regenerating the red-team for our key required a one-line generality fix to the bench's
  `redteam.mjs`: it assumed the genesis selector is always `OP_0`, but our proofs use selector
  `OP_2`; the fix preserves the raw encoded push bytes. A fixture-dependent generator assumption,
  not a verifier weakness — the verifier accepts any selector. Fix upstreamed as
  [mr-zwets/groth16_cashscript#26](https://github.com/mr-zwets/groth16_cashscript/pull/26)
  — MERGED 2026-10-30 (merge commit `3af2ad8`).)
- **Trusted setup** — Phase 1 (Powers of Tau) reuses an existing attested BN254 ceremony; Phase 2
  (circuit-specific) is our own. A disclosed local **1-of-1** contribution is acceptable for the
  chipnet PoC; a full MPC ceremony is **mandatory before mainnet**.
- **Remaining build** — the BCH **covenant** (CashScript) that holds the PUSD CashTokens + pool
  state is **DONE and deployed** (pusd-shielded-pool repo), with the verifier transaction as a spend
  condition. The full lifecycle is **confirmed on chipnet** on the current **Option B** pool
  (P2SH32 `aa20a458f7…`): DEPLOY+SHIELD `bd72f1f3…` and TRANSFER `b0a488db…` (both block 329722),
  UNSHIELD `e90b9a56…` (block 329736). **Multiple shielded transfers settle in ONE block** — three
  chained TRANSFERs `60fe613e…` / `7d89f877…` / `ebc6e4f9…` confirmed together in block **329764**
  (each ~36.8 KB, no public value moved; b spends a's pool output, c spends b's). The Groth16 proofs
  are **pool-address-agnostic** — bound only to the verifying key + the `[merkleRoot, actionHash]`
  statement, with replay prevented by the on-chain nullifier set / root progression — so the same
  proofs verified on both the original and Option B redeployments (only the verifier-step scaffolding
  is regenerated per deployment via `produceTransaction`; VERIFIER_DIR=`/home/ubuntu/zkb/bench-pusd`).
  NOTE-DETECTION (blocker #2) is DONE wallet-side (2026-11-22): `apps/web/src/lib/pool/{registry,decode,scan}.js` + the
  `pool/scanPool` store action scan a pool's covenant-address history over the existing Fulcrum cluster, order
  actions by the covenant-input outpoint chain, validate each action (recomputed actionHash == proven n1;
  proven-n0 root chain anchored at the registry genesis root), and trial-decrypt NP01 carrier packets
  (`lib/pool/carrier.js`, blocker #1 — the encrypted-note OP_RETURN carrier, NOTE-CARRIER.md in
  pusd-shielded-pool; NO covenant change required, empirically confirmed by the apecsdev-VM eval).
  LIVE-VERIFIED against the real chipnet gate3-demo-pool (SHIELD f5927a0b: pvAbs 1,000,000, 0 carriers,
  all validations pass). The deployed live pools use the 347-byte GENERALIZED covenant (covenant input
  position + verifier-genesis input index are builder choices — decode.js finds both dynamically).
  Remaining: runner-side indexer materials (seed subtree hashes for SPEND witnesses; nullifier-set service,
  on `bch-infra`/runner) and the nito.cash wiring (shield/transfer/unshield UI + client-side WASM proving).
  TX-BUILDER (blocker #3) is DONE wallet-side (2026-11-22, same day): `lib/pool/build.js` assembles the full
  action tx (covenant unlocking in the live 9-push format + 5 verifier-step inputs + Schnorr funding with
  token-bearing source outputs + continuity/payout/carrier/change outputs + fee), `lib/pool/verifier.js` is
  the wallet port of the bench `produceTransaction` runtime (BYTE-EXACT vs the bench vectors; accepts
  snarkjs proofs), `lib/pool/verifier-program.js` carries the deployed program constants extracted from
  the live chain (byte-identical across all 7 live actions), and the registry carries each pool's deployed
  347 B `covenantRedeem`. VM-eval on the apecsdev VM: the wallet-built COVENANT input + the funding inputs
  ACCEPT on the BCH 2026 VM (deployed redeem logic + carrier tolerance + real-proof actionHash binding +
  root binding + conservation). RUNNER-GATED discovery (BLOCKER-3-BUILDER.md in pusd-shielded-pool): the
  deployed pools' verifier-step witness algorithm is a runner worktree revision NOT in the public bench
  main (exec2 fragment 561 B vs 559, different MSM build; the live witness vk_x matches NEITHER vkey we
  hold) — the wallet cannot regenerate the five verifier inputs for the ALREADY-DEPLOYED pools until the
  runner's worktree is recovered; the gate3 "same vkey as the wallet-committed" claim is CORRECTED in the
  registry (NOT wallet-prover-compatible until re-verified; note detection unaffected). The byte-comparison
  harness vs the live witness pushes is built and ready as the acceptance test.
  Blocker-3 CI notes: the bench ground-truth fixtures are COMMITTED at `apps/web/tests/fixtures/pool/`
  (bench vectors steps, both fixture sets, the eval proofs, the live gate3 covenant fixture — 96 KB;
  specs resolve them via `import.meta.url`, NEVER absolute paths); the vectors byte-exact test is PINNED to
  fixture 0 (the generating proof — the 5-fixture sweep saturated CI's 2-core runner enough to trip the
  timing-marginal DISCOVERY test). Blocker #4 is DONE (commit 7b70bf2, 2026-11-22; suite 51 files / 503
  tests, coverage 92.93% stmts / 92.95% lines; VM-verified + pushed, CI deploys):
  · WIRING: `lib/pool/actions.js` (the action orchestrator — witness tree assembled from the SCAN's ordered
    actions + registry `genesisLeaves`/`genesisLeafCount`, never the own-notes-only store list; EXACTLY two
    in-notes, own largest-first filled from registry `bootstrapNotes`; funding from ONE account address
    via `getUtxosWithTokens` — Fulcrum token fields are `token_data.category`/`token_data.amount` — and
    foreign-category token UTXOs are NEVER spent (the builder only returns pool-category + BCH change);
    prove → verify vs the committed vkey → buildActionTx → broadcast, with onStage progress for the UI);
    store `pool/submitPoolAction` (scanPool's return now also carries the raw engine result; displayError
    + rethrow on every path); Wallet.vue real flows + the wallet's own DELIVERY POINT display/copy.
  · GATE: registry `walletProverCompatible` (BOTH deployed pools false per the vkey correction) +
    `getProverPool()` — UI + store gate on it. A Path-A deployment under the wallet-committed key flips
    ONE flag and the flows light up with no further code change.
  · ASSETS: GitHub Release `proving-assets-v1` (pool.wasm + pool_final.zkey + verification_key.json,
    sha256 in the notes). LINEAGE VERIFIED on the VM: snarkjs `zKey.exportVerificationKey(pool_final.zkey)`
    reproduces the committed verification_key.json BYTE-FOR-BYTE (groth16/bn128/nPublic 2) — our own
    runner-independent keypair. GitHub release assets send NO access-control-allow-origin (verified), so
    the prover Worker now proxies them at `prover.nito.cash/assets/<name>` with CORS * + 24h cache
    (pinned names; live-verified, version 9ff7d644); prover.js `*_URL` defaults point at the Worker
    mirror, relative paths stay the local-dev override. `toBenchVk` (actions.js) bridges the two vkey
    shapes (snarkjs JSON vs bench objects — SAME key, byte-identical, asserted in tests); build.js's
    `@param vk` doc corrected accordingly.
  · prover:deploy FIX: `~/.cloudflare/token.env` assigns WITHOUT export — wrangler never saw the token;
    the script now exports it explicitly (also: NO backticks inside its double-quoted ssh block — the
    local shell command-substitutes them into the remote script).
  · The pool-actions spec MOCKS build.js ON PURPOSE: a fixture proof pairs only with its own
    publicSignals (the Groth16 pairing sanity check), so real-builder ground truth stays in pool-build.spec;
    the orchestration spec pins the wiring (exact assembled buildActionTx params incl. vk = bench shape).
  NEXT MISSION — DONE-AND-LIVE RESTATEMENT: the Path-A pool above was the mission and it is DEPLOYED
  (chipnet-pusd-v2, see the POOL-V2 section below). The NEXT session's mission is RECORDING THE ENTIRE
  END-TO-END FLOW (the user's directive, 2026-11-22): run shield → transfer → unshield LIVE through the
  wallet UI against chipnet-pusd-v2 and capture it (screenshots/video + txids). Everything is in place:
  the pool is confirmed, the wallet flows are enabled (walletProverCompatible: true), the funding PUSD
  (100M fungible) sits at the chipnet mint key (bchtest:qpt2lckk…, deploy output 6 of 53014fd4 —
  spendable via the .secrets mint key), and the proving assets are distributed (GitHub Release
  proving-assets-v1 + the prover.nito.cash/assets/* mirror). Two wallets = two delivery points for a
  cross-wallet TRANSFER (the recipient's delivery point is displayed on the Nito Cash wallet panel).
  NOTE: the old pools' balances stay runner-gated forever otherwise (their vkey's zkey is the lost
  worktree's — Groth16 vkey→zkey is one-way; BLOCKER-3-BUILDER.md:49-50).
  FOLLOW-UP SESSION (2026-11-22, later): RUNNER-KEY RECOVERY + the scripthash fix.
  · FOUND ON the apecsdev VM (~/zkb — the full runner-layout build env, dated Nov 13): the
    deployed pools' TRUE keypair — build/pool_final.zkey (97,716,000 B, sha256 4a4e2543…) +
    build/verification_key.json (= tests/fixtures/pool/deployed-vkey.json, sha256 05250429…),
    pairing-VERIFIED on the VM (zKey.exportVerificationKey reproduces the vkey byte-for-byte);
    the Phase-2 entropy is STORED at build/demo-entropy.txt (c490ce06a2f3… — a reproducible
    demo-solo-1of1). Two independent proofs it is the pools' key: its IC points are EMBEDDED in
    the deployed on-chain program (LE), and its vk_x for each live (n0, n1) appears byte-exact in
    the live genesis witnesses (fields 4/5, LE) of BOTH chipnet gate3 f5927a0b and mainnet 4fda8a8b.
  · ACCEPTANCE (apps/web/scripts/pool-accept.mjs — the byte-comparison gate): FAIL. The key alone
    does NOT unblock step regeneration: the runner's witness-ENCODING revision (a different MSM
    build) is NOT on the VM — ~/zkb/groth16_cashscript + ~/zkb/zk-verifier-bench are PUBLIC main
    (0 ahead / 0 behind) plus a 1-byte OP_5→OP_7 terminal tweak. snarkjs canonical verify rejects
    the live proof under the recovered key in ALL 28 sign/limb variants (the deployed verifier
    consumes a TRANSFORMED proof representation — the port's P_minus fields[3]=-a.y convention
    etc.), and the port's own pairing check fails likewise; the live push-0 is the same 14 fields
    in NATURAL order LITTLE-ENDIAN vs the port's reordered big-endian layout. walletProverCompatible
    STAYS FALSE on both pools (two independent gates now: the encoding generator + the unpublished
    seed-leaf values — seed256.json is NOT on the VM).
  · FULCRUM BUG FIXED: poolAddress()'s hashType-bit CashAddress form (`bitcoincash::p…`) is
    REJECTED by Fulcrum ("Invalid address" — verified live on mainnet + chipnet), so the shipped
    scan + getLivePoolState paths were dead at runtime. All pool history queries now go by
    SCRIPHASH (provider getScripthashHistory + registry poolScripthash; the live-verified gate3
    scripthash 438d2142…9119 is asserted in the scan spec).
  · NO new setup was run: the recovered key supersedes it for the deployed pools (a fresh
    Phase-2 would fork the lineage AGAIN for no gain); a Phase-2 MPC remains the mainnet trust
    upgrade, separate from recovery.
  POOL-V2 DEPLOYED (2026-11-22, third session — THE RUNNER-INDEPENDENT POOL IS LIVE ON CHIPNET):
  · apps/web/scripts/deploy-pool.mjs deployed chipnet-pusd-v2 end-to-end: anchor
    050b5934…504a9 (= THE NEW CATEGORY), mint a3e90020…decc02 (genesis minting NFT + 100M
    fungible), deploy 53014fd4…766da (pool UTXO with the seeded-root state NFT + the 5 WALLET
    step UTXOs). All three broadcast-accepted; result txids == computed txids.
  · The pool pins the WALLET-COMMITTED keypair (proving-assets-v1 lineage) + WALLET_PROGRAM
    (the committed bench vectors — the port reproduces them byte-exactly; a lockstep test
    asserts the constants). registry.js: the pool is the FIRST chipnet entry,
    walletProverCompatible: true, with PUBLIC genesisLeaves + bootstrapNotes (2 dummy notes,
    value 0, nk=1, deterministic rho/r) — the shield/transfer/unshield flows are LIVE.
    networks.js chipnet PUSD → 050b5934… (the 8c73ff… TX-P3 stand-in superseded — no
    wallet-compatible pool ever tracked it). build.js is per-pool programs now
    (pool.stepLockings + pool.program; gate3/mainnet carry the deployed found-key program).
  · GENESIS RULES DISCOVERED LIVE (all in HANDOFF-POOL-V2.md for the hushyourmoney sync):
    (1) the genesis category anchor must be spent as vin[0] at VOUT 0 — vout 1 is rejected
    with bad-txns-token-invalid-category; (2) genesis NFTs are minting-capable with EMPTY
    commitments (the pool's mutable state NFT is created by SPENDING the minting NFT); (3)
    the min-relay-fee probe must measure the SIGNED size (100 B placeholder unlockings);
    (4) BCH txid = DSHA of the FULL SIGNED tx, and libauth hash256 is already the double.
  · The gate3/mainnet pools STAY runner-gated (their witness-encoding generator revision is
    not on the VM — ~/zkb is public main + a 1-byte OP_7 tweak; pool-accept.mjs is the gate).
    The recovered keypair (deployed-vkey.json) remains on record for them.
  · **CORRECTION 2026-11-23 — chipnet-pusd-v2 IS UNSPENDABLE AS DEPLOYED** (`walletProverCompatible`
    flipped back to false). Its step program is the BENCH's FIVE-INPUT variant: the terminal redeem
    pins `OP_TXINPUTCOUNT == 5` and `OP_INPUTINDEX == 4` (WALLET redeems[4] instructions 1548-1558)
    and the exec/genesis redeems read INPUT 3 as the genesis witness (redeems[0] instr. 33-34:
    `OP_3 OP_INPUTBYTECODE`). The wallet's builder emits EIGHT inputs (covenant 0, exec0..2 1..3,
    genesis 4, terminal 5, funding 6+), so no action can satisfy the scripts whatever the proof.
    Evidence on a REAL action (36,997 B, 8-in/8-out) under the BCH-2026 VM (apecsdev `~/zkb/tools`,
    `createVirtualMachineBch2026`): input 0 (covenant) PASSES; inputs 1-3 `OP_SPLIT invalid index
    (item 219, split 867)`; inputs 4-5 `OP_VERIFY`; the network returned
    `mandatory-script-verify-flag-failed (Invalid OP_SPLIT range)`. The WORKING deployed program is
    the GENERALIZED variant (DEPLOYED_PROGRAM redeem 4 @1549-1557: `OP_TXINPUTCOUNT >= 5`,
    terminal at index 5). FIX = generate a GENERALIZED program under the WALLET vk
    (`~/zkb/groth16_cashscript/chunked/bn254/densless-*-recovered` is the generator family; the
    exact variant that produced gate3 is still the missing runner revision) and redeploy.
    The port itself is NOT implicated: `produceVerifierInputs` reproduces the bench vectors
    byte-exactly, and the fixture proofs produce the same push profile as a real action.
    Also fixed this session: `decode.js` `txidHexOf` reversed libauth's already-display-order
    outpoint hash (commit e5602b0) — the scan chain link and build.js's self-check were dead.
  · GENERALIZED CONTRACT WORKS — 9/10 INPUTS (2026-11-23, fifth session):
    A REAL 37,282 B shield tx (10 inputs) built by the wallet's OWN pipeline against
    DEPLOYED_PROGRAM UNMODIFIED, evaluated on the BCH-2026 VM:
      vin0 covenant ok | vin1-3 exec ok | vin4 genesis ok | vin6-9 funding ok
      vin5 terminal FAIL@ip1747.
    This is the "inputs 1-5 with a covenant at 0" contract WORKING: the covenant, all
    three exec steps, the genesis and every funding input accept. The exec failures
    seen earlier in this session were entirely caused by mixing the deployed scripts
    with the wallet's 559-byte fragment (deployed = 561). DEPLOYED_PROGRAM must be
    used WHOLE: its scripts AND its own 867/982/561 fragments.
    TERMINAL (the only remaining failure): ip is an INSTRUCTION INDEX, not a byte
    offset. The failing site is instruction ~1746-1748 of redeems[4]:
    `push(32)=47fd7cd8… (p) NEGATE OP_1 DIV OP_8 PICK …` — the modular-arithmetic
    reduction over 32-byte field elements. The stack there holds four 32-byte items.
    So the remaining delta is in the VALUES the wallet's produceWitness emits for the
    terminal witness (its modular representation), not in the script layout.
    HARNESS FAITHFULNESS (learned the hard way): the terminal REQUIRES the real
    transaction's outputs (token conservation). A synthetic tx makes even the
    CONFIRMED gate3 action f5927a0b… fail the terminal (ip1557), and a synthetic tx
    also makes the confirmed action fail if its terminal is paired with another
    transaction's genesis. NEVER evaluate the terminal outside a real, self-
    consistent action transaction.
  · DECISIVE FINDING (2026-11-23, fifth session — supersedes the porting theory):
    THE VERIFIER SCRIPTS ARE POSITIONALLY BOUND. Evaluated on the BCH-2026 VM, the
    COMMITTED bench vector (bench-vectors-steps.json) passes exec0/1/2 + genesis in a
    5-INPUT tx with the steps at inputs 0-4, and fails IMMEDIATELY (exec at ip3,
    genesis at ip1497) the moment the steps sit at inputs 1-5 or 4-8. The runner's
    deployed program is the GENERALIZED contract that works at inputs 1-5; the
    wallet-committed WALLET_PROGRAM is the FIXTURE contract that only ever worked in
    a synthetic 5-input tx with no covenant and no funding. They are different
    CONTRACTS, not two revisions of one — which is exactly why chipnet-pusd-v2
    (deployed under WALLET_PROGRAM) is unspendable.
    MEASURED RESULT with DEPLOYED_PROGRAM UNMODIFIED (its scripts AND its own
    867/982/561 fragments) + the WALLET's witness builder and the wallet-committed
    key, evaluated in a real-action shape (steps at 1-5, 8 inputs):
      exec0 ok | exec1 ok | exec2 ok | genesis ok | terminal FAIL@ip1557.
    4 of 5 verifier steps PASS. The earlier exec failures were CAUSED BY MIXING the
    deployed scripts with the wallet's 559-byte fragment (the deployed exec embeds
    561) — a mismatch introduced by the LCS construction, not a property of the
    deployed program. NEVER mix scripts and fragments across programs.
    REMAINING: the terminal (deployed redeems[4], 4158 B). It reads the genesis's
    448-byte header from INPUT 4 (`OP_4 OP_INPUTBYTECODE OP_3 OP_SPLIT NIP
    <448> OP_SPLIT DROP`, ip1555-1565). NOTE the fixture's OWN terminal also fails in
    a synthetic 5-input tx (ip1556), so a synthetic harness is NOT faithful for the
    terminal — it must be tested in a REAL action (covenant + token outputs).
  · REVERSE-ENGINEERING STATE (2026-11-23, fourth session — read before continuing):
    The wallet port now PASSES the deployed program on 7 of 8 inputs (covenant, exec0-2, genesis,
    funding — BCH-2026 VM, real shield tx). The ONLY remaining failure is the TERMINAL's residue
    chain (c^LAMBDA == raw·w). Verified facts that SCOPE the remaining work:
    (1) The live gate3 header layout IS the bench convention (A=slots2/3, vkx=4/5, C=6/7, B=8..11,
    14×32-byte LE fields; the on-chain n0/n1 from genesis bytes 1825/1792 are confirmed by the
    recovered-IC vkx reproducing slots 4/5 EXACTLY).
    (2) BUT the live gate3 proof extracted from its own ACCEPTED witness does NOT satisfy the
    standard Groth16 equation e(A,B)=e(α,β)·e(vkx,γ)·e(C,δ) under the recovered vkey — snarkjs
    rejects it too, across 64 sign/limb conventions. The deployed revision therefore transforms
    the proof points UPSTREAM (its c/cInv/selector/raw differ from the port's), not just the
    terminal encoding. The port matches the OLD bench (byte-exact vectors) — the deployed pools
    were made by a NEWER revision.
    (3) The runner's generator is CONFIRMED NOT on the VM: all six chunked/bn254 generator dirs
    were built and none emits the deployed shape (deployed redeems 364/364/364/5909/4158; current
    densless-msm emits 574/574/574/6044/4415 — a later refactor; the deployed shape matches the
    OLD committed vectors + tweaks: terminal +1B, frag2 +2B, genesis same length but 1914 B differ).
    The old "1-byte OP_5→OP_7 tweak" note was WRONG — the terminal differs in 830 B, genesis 1914 B.
    (4) The path: reproduce the deployed script's raw computation (the miller-event chain in the
    deployed genesis/terminal bytecode — full bytes in verifier-program.js, annotated Rosetta =
    the public bench sources) using the LIVE gate3 witness as a pass/fail oracle, then match the
    port's c/cInv/terminal values to it; re-gate 8/8 on the 2026 VM before any deployment.
    OR: obtain the runner's worktree from the HushYourMoney side (HANDOFF-POOL-V2.md is the
    coordination vehicle) — one ask, exact artifact.
  · E2E wallets (generated + funded 2026-11-23, NOTES/pool-e2e-demo-wallets.md): A
    `bchtest:qzzu85xnl99u534d9z40yu7c494hknppx5lu29gl8t` (tx 15481b45…), B
    `bchtest:qza5uut0cg0aan2g8jetn68zrrmssvanluzm364c4d` (tx e232c91a…) — 20,000,000 tPUSD +
    200,000 sats each. Funding tool: `apps/web/scripts/send-tpusd.mjs`.
  · HANDOFF-POOL-V2.md carries the hushyourmoney pool-registry.json entry block (their tree
    was mid-reorg — the handoff doc, not their repo, is the coordination vehicle).
  · FOR THE RECORDING SESSION: the end-to-end flow to capture is (1) SHIELD — fund a wallet's account
    with PUSD from the mint key's 100M (a plain send from the .secrets key), then Shield N base units
    through the Wallet UI (the first action spends the two PUBLIC bootstrap seed notes — anyone can
    bootstrap); (2) TRANSFER — a second wallet (second browser profile / second entropy) shares its
    delivery point, the first wallet Transfers to it (carrier note delivered on-chain, receiver's scan
    detects it); (3) UNSHIELD — withdraw back to transparent. Verify each op via the pool scripthash
    history + decodePoolAction (the scan validates actionHash + root continuity end-to-end). Expect
    ~20s per action (client-side Groth16 proving; assets fetch from prover.nito.cash with CORS *).
    VM Chrome: ~/apps/chrome-portable (the visual-baseline recipe). Suggested capture set: the Nito
    Cash panel (delivery point + balance), each action's progress + result, the pool's chaingraph
    page, and the second wallet receiving the transfer note.
  WARNING: the dev-host
  `apps/web/node_modules` is STALE (predates the `@sentry/vue` commit b529e76 AND the
  Ledger webhid install of 2026-12-11 — measured 2026-12-14: views.spec + store-facade.spec
  fail LOCALLY on the unresolvable `@ledgerhq/hw-transport-webhid` import + the stale
  libauth sha256 export shape; PROVEN identical on pristine HEAD — never chase these on
  the dev host; the namecheap box is the authority) — the glitchtip spec fails
  LOCALLY until a frozen reinstall (needs the IPv4-forcing pnpm-11 workaround below); CI installs fresh and
  is green (6197668, deployed).
  The **local encrypted note store is DONE**
  (`apps/web/src/lib/pool/seal.js`: AES-256-GCM via WebCrypto, key = sha256 of domain-separated
  wallet entropy; `pool.notes` is a runtime-only mirror excluded from persistence via
  `omit: ['pool.notes']` in the root store's persistedstate config; only the ciphertext
  `pool.sealed` and public `pool.leaves` persist; `pool/unlockPool` runs fire-and-forget at
  boot in `main.js`).
  The **chipnet stand-in CashToken for the LIVE pool is MINTED** (PUSD is
  mainnet-only): category (display/BE)
  `8c73ff150fbc5d1599d2de187c3382c5926cc5c9c2621cdc2cac1fc14cd93144`
  (on-chain/LE `4431d94cc11fac2cdc1c62c2c9c56c92c582337c18ded299155dbc0f15ff738c`),
  100M fungible units + minting NFT, genesis/mint tx
  `3fd526e9cc5119cd11ef76615ad0c9e1b6187910aeaae1ed178b48c96897656b` (block 328731,
  self-minted with the TX-P3/G3/B3 deployment); mint key (test-only, no value) in
  `/Workspace/apecsdev/.secrets/pusd-shielded-pool-chipnet-mint.json`; full details in pusd-shielded-pool
  `CHIPNET.md`. (An earlier faucet-minted token, category
  `479aeebabc682ddb90a3671bffd2a0bd918737de13f19a92231ed36a8580cc11`, genesis
  `4257dbfb68540cc9afcf569da8e651790c82d3951bdff88f5232a372760ba977` block 328616,
  was a preliminary stand-in — SUPERSEDED, the deployed pool does not enforce it.) Two Fulcrum protocol caveats discovered (critical for the wallet wiring):
  (1) `blockchain.address.listunspent`/`get_balance` HIDE token-bearing UTXOs unless the
  second param `include_tokens` (or `tokens_only`) is passed; (2) spending a token-bearing
  UTXO requires the source output's token prefix to be covered by the sighash (libauth:
  set `sourceOutputs[i].token`), else the input fails NULLFAIL at broadcast.
- **Heavy compute** (circuit compile, Groth16 setup, proving, benchmarks) runs ONLY on the
  dedicated `bch-infra` VPS — never on the dev host.

## CURRENT MISSION (2026-12-14, session end — THE AUDIT IS RUN + CLEAN) — CHIPNET 100% + UI/UX ONLY (the owner's fund-raise prep): THE FULL-APP CHIPNET AUDIT IS COMPLETE (28/28 assertions · 0 pageerrors · 0 unexpected console errors, all findings shipped CI-green); the NEXT tranche is the PQAI fleet surface; the Cauldron engine is ENGINEERING-COMPLETE (tranches A+B+C, T-D deferred) + the Hush PQAI Phase-1 review cycle is CLOSED

**READ `docs/CAULDRON-ENGINE-HANDOFF-2026-12-12.md` FIRST in every Cauldron session** (§10
is the current status) — the full dossier: the owner's rulings, the live-verified
protocol facts, the CMM correction, the byte-order landmines, the tranche records, the
deferred acceptance.

**THE HUSH-REVIEW GATE: RESOLVED (2026-12-14).** The full PQAI Phase-1 review cycle is
CLOSED: our review (`../hushyourmoney/docs/PQAI-PHASE1-REVIEW-2026-12-14-NITO.md`)
→ their response (their `72dafc9`, every ask answered with covenant citations) →
our citation verification + the resolution patches LANDED (`e44a5f2`) + the closing
record (`../hushyourmoney/docs/PQAI-PHASE1-REVIEW-RESOLVED-2026-12-14-NITO.md`). THE
RULINGS: F0 owned by them (our sha256.hash fix was correct); **F1 the code STANDS —
the correct prose is TIERS 1-3** (their "1-4" was their arithmetic slip; tier 4
[500k > PHI 210k] IS withdrawable but fee-heavy ~44% net — the chipnet-only awkward
band, every mainnet tier >= 10M runs PHI at 2.1% — the UI card must disclose the fee);
**F2 blessed (a)**: the genesis excluded BY TXID — `lastFlushHeight` null until a real
flush (LANDED + VERIFIED LIVE: tiers 4/6/7 now read null); **C1** flushes are ALWAYS
exactly BATCH (the premature class is consensus-rejected — verified at dcov100.mjs:35/
:254) + misdirects are tokenless + excludable by the pool-category NFT — the filter
folds in with the UI wiring; **C2** confirmed — no parallel note store, Phase 2 routes
through our seal.js stack; **C3** the Phase 2 note record: `leafIndex =
flushes_before x BATCH + queuePosition`, position captured at deposit, verified by
walking the public deposit chain (the walk is the truth on disagreement); **C4** the
registry is NETWORK-KEYED (`PQAI_POOLS[networkId]`, a mainnet tier is a different
POOL — LANDED, the seam locked); **F3** specs with every tranche, same commit, mutual.
C1+C5 (the NFT filter + Promise.all) ride the UI wiring tranche. The review's own
remediation record: our `ad72fbd` backfilled +19 tests + fixed their F0 (queue.js
called libauth's `sha256(...)` as a FUNCTION — the queue indicator was DEAD CODE as
shipped). VERIFIED CLEAN: the hash mirror is BYTE-FAITHFUL (54/54 vs the Rust-pinned
engine, hardcoded in pqai-hash.spec.js); our registry mirrors their canonical 7/7;
the fixed indicator reads the live fleet (tiers 1/2/3/5: 8 deposits + 1 flush; 4/6/7
**THE ROLE-2 GENERATION IS ARCHIVED (the owner's ruling, 2026-12-14: "it has
already been 100% superseded — archive this so it doesn't confuse our work
moving forward").** The product line is MULTI6, full stop — role-2 work items
are DEAD (never again a work item, never again a build target); the mainnet
v4h pool's note state stays PARKED per the standing order. The ONE thing that
survives from role-2 is the NP01 ON-CHAIN CARRIER MECHANISM — as the TEMPLATE
for the multi6 envelope (delivery + recovery in one move: the packet on-chain
IS the delivery, the scan replay IS the recovery; multi6's statement-only shape
dropped both). Any future carrier work targets multi6 ONLY.
**EXECUTED IN CODE (2026-12-14, `c620249` + `28c7ab5`, both CI-green, the live
audit re-run CLEAN 28/28):** all SEVEN role-2-family registry entries deprecated
+ invisible to every enumeration (getProverPool/getDefaultPool/the Wallet
selector); the Wallet role-2 surface GONE (the pool panel, the selector, the
Shield/Transfer/Unshield footer — the multi6 panel is the pool surface; on
mainnet there is NO writable prover pool now: getProverPool('mainnet') = null
until multi6 mainnet opens); the Concierge Earn vault desk REFRESHED to the
generation-4 record (216,868 constraints, the five-class lifecycle, the ceremony
COMPLETE — the 3-slot MPC — and the honest boundary: cross-wallet note delivery
is out-of-band today, the envelope is the next build). The unreachable role-2
store/lib code stays until the envelope port consumes the carrier mechanism,
then dies with it.

fresh, lastFlushHeight null). **THE FULL-APP CHIPNET AUDIT — RUN + CLEAN
(2026-12-14, commits a25cc7b → 219f9c9 → 1e4a5e9 → 7d83224 → 9da8a46, all
CI-green, all pushed):** the SOURCE sweep + the LIVE walk (the new
apps/web/scripts/chipnet-audit.mjs — a real restored wallet on the REAL
chipnet network via the portable Chrome; 28 assertions · 0 pageerrors · 0
unexpected console errors). THE FINDINGS, ALL SHIPPED: A1+A2 the stale pool
gate copy (the multi6 "Awaiting the browser acceptance" line rendered on
mainnet for a PASSED acceptance; the role2 "proving-asset release" line
was the awaiting-assets era — both now honest), A3 the WizardConnect
explorer link was hardcoded mainnet (now networks.js-aware), A4 the chipnet
faucet mention had NO link (now https://chipnet.bch.ninja — verified serving
a human PoW claim page), A5 THE CROSS-NETWORK RECEIVER HOLE (libauth's
CashAddress parser is context-free — a bitcoincash: address pasted on
chipnet built + broadcast silently; sendCrypto now pins the active
network's prefix + rejects with the honest reason; +2 specs), A6 the Send
camera re-throw (a pageerror on every camera-less device; the graceful
cameraError fallback was already set; re-throw removed; +send-scanner.spec),
A7 THE ALEO RECORD SCANNER WAS CORS-DEAD IN EVERY BROWSER (edge.provable.com
serves NO access-control-allow-origin — measured; the in-app USDCx scan
could NEVER have worked; now OUR Worker proxy /scanner/* on prover.nito.cash
— DEPLOYED caf9a6ee + verified live: the real scanner payload, CORS *, full
preflight; account.js both networks re-pinned + the aleo-account spec).
CATALOG ITEM A8 (the owner's keep/kill DECISION, NOT auto-removed): the
Wallet view's NAKED VAULT section derives a SOLANA account from the BCH seed
+ fetches api.mainnet-beta.solana.com (the rate-limited PUBLIC mainnet RPC —
it 403'd in the walk; caught + balanced as null) — a legacy surface with no
roadmap feature behind it. ALSO SHIPPED: the deploy-prover.sh rsync --delete
HARDENED (it would have WIPED the VM's baseline PNGs/.secrets/acceptance
dirs) + the visual baseline re-captured (settings-only intentional drift,
0.028%/0.010%, everything else 0.000%) + the M3 probe 12/13 (the documented
pre-existing input-base nit). **THE FORUM RECOVERY CONCERN (bitcoincashresearch.org thread 2666, post #2
by Anzus_GemWallet — the owner flagged it 2026-12-14 as CRITICAL to the FINAL
delivery): "can someone who loses their phone get their shielded PUSD back
with just their seed phrase, or do they also need note data?" THE HONEST
ANSWER (Hush's post #3, verified against our own client): the seed restores
KEYS, not notes — the note openings (nullifier key, randomness, tree
position) never touch the chain; support says "keys + note data, both,
always". OUR SHIPPED STATE: the sealed note store (lib/pool/seal.js —
AES-256-GCM keyed by sha256('nito-pool/v1/seal'||accountLE32||entropy),
SEED-DERIVED: the blob decrypts from the seed alone, so an export is SAFE BY
CONSTRUCTION) + the scan's carrier-replay path (received notes trial-decrypt
from the chain on a restored wallet) + the documented loss ledger (the
2026-12-01 recovery: ~0.95 PUSD permanently lost to dead-session note
secrets). THE FINAL-DELIVERY WORK ITEMS (W1-W3): (W1) the note-store
BACKUP/EXPORT + RESTORE/IMPORT UX (export the sealed blob + import →
unseal under the seed key; an in-app prompt when a shielded balance exists);
(W2) maximize the chain-replay path (push the pool design so self-created
notes replay from the chain too — the C2/Phase-2 coordination thread with
Hush); (W3) the support copy (the plain recovery answer surfaced in-app +
the Help dialog BEFORE people need it). A forum-reply draft for the owner
is delivered (2026-12-14) — the owner posts it in their own words.
**THE ENVELOPE RULING — FINAL (the owner, 2026-12-14: "YES! THIS IS THE ONLY
PATH WE WILL PURSUE — FORGET ABOUT EVERYTHING ELSE"):** THE COVENANT-REVISION
IN-ACTION ENVELOPE IS THE PATH. We build the envelope-tolerant multi6 program
OURSELVES (the program is category-parametric + built from our tree; the
ceremony + proving assets are COMPLETE AND OURS; the circuit does NOT change —
the envelope lives outside the proof; a multi6 pool has NO operator/guard/
post-genesis roles — a revision is a DEPLOYMENT, not a negotiation), deploy it
CHIPNET FIRST, run the FULL five-class matrix + the destructive-restore
acceptance, and notify Hush AFTER with the receipts. The companion-delivery-tx
variant is VETOED ("ABSOLUTELY NOT!!!") — no separate delivery tx ever: non-
atomic + observably a delivery. THE DESIGN (one mechanism, everything): EVERY
out-note's opening (recipient notes AND self-notes) rides the action tx in an
authenticated-encrypted envelope addressed to its owner's delivery point —
DELIVERY is atomic (the payment confirming IS the delivery), RECOVERY is
seed-only (seed → dp key → scan → decrypt → every note back — the existing
carrier.js/decryptPacket trial-decrypt mechanism ported to the multi6 scan).
THE COVENANT enforces the envelope's presence + shape (prefix/length) on every
note-creating action without seeing its content; tampering dies at decryption.
Layer-2 deterministic secrets are SUPERSEDED by this design (the envelope's
self-carriers subsume its recovery function). NO manual backups, NO dedicated
infra (recovery rides Fulcrum), NO legacy caveats.
**FEASIBILITY CONFIRMED FROM SOURCE (2026-12-14, BEFORE any build — the owner's
requirement): pusd-shielded-pool, the design of record
MULTI6-ENVELOPE-CARRIER-DESIGN.md — v2, REVISED the same day** after two measured facts
killed the first-draft bare-leg placement (the walk scriptSigs are already ~9.7 KB of the
10,000-B unlocking cap — no headroom; a bare covenant output is outside the
standard-template set the mempool relays). THE V2 CARRIER: the packets ride the BCH-FLOAT
input 6's unlocking — `scriptSig = pushData(pk) ‖ pushData(H-redeem)` (the float = the one
input present in EVERY class, 42 B used of the 10,000-B cap); the H-redeem gains a 6-B
prefix (`OP_INPUTINDEX <6> NUMEQUAL IF DROP ENDIF`) so the float's redeem drops the
packet push while the tokH input 7 (same redeem, no push) is untouched. Packets in the
SAME tx (atomic; no quiescent-pool gap). Every alternative dead with MEASURED reasons
(the 223-B OP_RETURN limit is TRANSACTION-TOTAL — 13 B headroom; the state commitment
proof-pinned; the walk scriptSigs full; the program-dust scriptSigs ARE the proof
witness). NO count changes, NO POOL_TXIN_RANGE change, NO new outputs, NO genesis
changes, NO standardness questions (all logic inside P2SH32 redeems — the proven live
context). THE CIRCUIT IS UNTOUCHED and the witness is envelope-blind VERIFIED
FIELD-BY-FIELD (gen-our-fixtures-multi6.mjs:196-217 = pure note algebra; the client
multi6-witness.js:251-278 mirrors it) — the ceremony + the proving assets (zkey/wasm/VK +
the Worker mirror) carry over BYTE-IDENTICAL; the walks + every output stay
byte-identical. Revision scope: the env H-redeem prefix, the hook's M-env block
(INPUTBYTECODE(6): exact size + header + magic + version + the redeem-tail byte-compare;
the CONTENT never hashed — opaque), the float's unlocking in the build/op tools, the
client packet format + the scan read — all in OUR pinned build tree
(g16cs-bench/chunked/bls12-381/bls-native-sound on apecsdev-namecheap; the shared
tooling now committed to the repo mirror). Tranche order: bench-verify → chipnet deploy →
five-class matrix → the DESTRUCTIVE-RESTORE acceptance → notify Hush AFTER with receipts.
**TRANCHE 1 — THE BENCH SMOKE IS GREEN (2026-12-14, pusd-shielded-pool `e90db78`):** the
envelope artifacts (envelope-multi6.mjs + pool-hook-multi6-env.mjs + pool-build-multi6-env.mjs)
ran on the real bch-2026 VM — transfer-fee/deposit-spawn/unshield ALL ACCEPTED in both
modes with the SAME fixtures + proofs (the witness is envelope-blind in practice), the
envelope push riding the float (653-B unlocking, op cost 2,514 of 555,200); the revised
program 7,671 B `b05052ef…` (+108 B for the Me block); the 4 original tamper gates + the
6-gate envelope battery verified (push-removed/magic-flipped/version-flipped/redeem-tail/
oversized ALL REJECTED; the content-swap ACCEPTED — the opacity proof). Build record:
bench-multi6/pool-build-multi6-env.json. NEW LANDMINE: Array.prototype.flat does NOT
flatten TypedArrays.
**TRANCHE 1b — THE FULL CLASS MATRIX GREEN (2026-12-14, `68a4477`):** pool-test-multi6-env.mjs
— all SEVEN positive shapes (E transfer-fee, E multi2 zero-flow, T, DS, DS+change, DE, U) with
THE ENVELOPE push on the float accepted on the real bch-2026 VM in BOTH modes (incl. multi2 —
the Me check is unconditional, before the dispatch); the DE shape proves THE TOKH SELF-SELECTOR
(inputs 6-with-push + 7-without share the same env redeem, both clean); the 21-gate original
rejection battery all bite (byte-stable semantics — the envelope ADDED a check, changed none);
THE ENVELOPE BATTERY across classes: push-removed (U) / magic-flipped (DS) / redeem-tail (T) /
oversized (DE) / a-push-smuggled-onto-the-tokH — ALL REJECTED; the content swap — ACCEPTED
(the opacity window). LANDMINE: a retxIn mutator must return COMPLETE input objects
({...i, unlockingBytecode}) — a bare {unlockingBytecode} drops the outpoint fields + crashes
tx encoding. NEXT: the sweep + red-team env re-runs (the two mechanical harness ports — every
original scenario re-verified under the revised program), then the deploy prep (the chipnet
category, the pool-deploy env variant, the op tooling with the packet writer), the live
five-class matrix, the DESTRUCTIVE-RESTORE acceptance, notify Hush AFTER with receipts.
**THE NEXT TRANCHES,
IN ORDER:** (1) THE PQAI
FLEET SURFACE — the tier cards over the queue indicator: the tier-4 card
must DISCLOSE THE ~44% FEE (the F1 ruling), `lastFlushHeight` renders only
when `flushes > 0` (the F2 patch), the C1 NFT misdirect filter + the C5
Promise.all fold into queue.js with the wiring, withdrawable tiers 1-3 =
false, the live fleet: tiers 1/2/3/5 flushed (8 deposits + 1 flush each),
4/6/7 fresh; (2) PHASE 2 DEPOSITS (no prover): the deposit = a plain
D-covenant spend (~763 B, D + f from any UTXO), the note record `{ nk, r, C,
queuePosition, depositTxid: vout }` per C3 (`leafIndex = flushes_before x
BATCH + queuePosition`, verified by walking the public deposit chain — the
walk is the truth), the notes ride OUR seal.js stack (C2 — Hush ships no
wallet-side storage), randomLanes4 for the secrets; (3) the A8 ruling — RESOLVED
KILLED (the owner, 2026-12-14, `19f3c04`: the Solana surface fully removed
— lib/solana.js deleted, the Naked Vault SOL display + mainnet-RPC fetch
gone, verified live: the audit's console errors 2 → 1, the 403 dead); (4) the
Cauldron T-D acceptance remains DEFERRED until the owner
has BCH (the engine flip ships after it passes).
TEST-CRAFT LANDMINES (this window): the Button STUB + Vue-3 `@click.native`
DOUBLE-FIRE — an undeclared-emits stub invokes the handler via BOTH the
$emit and the attrs fallthrough, so count-sensitive pipeline tests call the
VIEW METHOD directly (the send-assets house pattern); a test seeding
component state can be OVERWRITTEN by the created()-hook's async refresh on
NETWORK-LESS CI — stub the fetch (the metamask-settings pattern, shipped in
8b0a753); the audit-driver restore needs the wallets JSON on the VM
(~/.nito.cash/.secrets is EMPTY there — copy multi6-acceptance-wallets.json
or set AUDIT_WALLETS); CSS uppercase IS innerText (case-insensitive
assertions); the camera console.error is the DESIGNED trail (A6) + the
solana 403 is A8 — both ENV-classified in the driver, neither a failure.

**THE RULINGS (binding, 2026-12-12/13):** the engine is THIS workstream's assignment (the
parallel team's only remaining task is the Quantum Vault — nothing Cauldron touches
them; this SUPERSEDES the older "awaiting the parallel team's design" lines). The north
star: "the user never holds BCH unless they choose to — BCH is fully abstracted behind
Cauldron on receive, gas, and send." The three legs: (1) GAS — stable→BCH for fees/fuel;
(2) RECEIPT — ALL non-stablecoin receipts auto-swap into stables, DEFAULT ON, the
Settings disable labeled "Advanced Users ONLY"; (3) SEND — swap stable→BCH when the user
sends BCH without holding it. **THE STABLE-TARGET WHITELIST IS PUSD-ONLY**: MUSDv0/v1 are
LEGACY and FORBIDDEN (MUSDv1 WAS HACKED; both runs ended per their own on-chain BCMRs);
MUSDv2 IS NOT LIVE (verified against moria.money's bundle, the indexer, and their X
post) → MUSD is DEFERRED to a future session. MAINNET-ONLY v1 (no testnet pools exist) —
the acceptance is owner-funded micro-swaps under the extra-careful protocol (handoff §8).

**THE VERIFIED PROTOCOL (live-probed 2026-12-12):** pools = P2SH32 covenants (`aa20…87`,
a 68-B two-branch redeem) spent SIGNATURE-FREE (a bare 69-B redeem push); the Router
`wss://router.riften.net/v1/route` (beta): route.quote LIVE (a real 48-pool PUSD route),
tx.build returns the unsigned tx + index-aligned source_outputs (WizardConnect whole-tx
signing) + inputs_to_sign (ours only; the pool covenant scriptSigs arrive PREFILLED —
never touched, never reordered); the Indexer `indexer.cauldron.quest`: PUSD = 53 pools /
~476.5 BCH TVL / $0.99944 at peg / decimals 2. **THE CMM CORRECTION**: the docs'
fee-subtracted formula does NOT reproduce the chain — the TRUE invariant (41/41 + 31/31
machine-verified against the live routed trade `668ae5ef…` + its prevout `5a8f91d9…`)
is the RAW CONSTANT PRODUCT NEVER DECREASES (`outT×outS ≥ inT×inS`; the 0.3% LP fee
accrues TO the pool). **BYTE-ORDER LANDMINES:** libauth's decoded outpoints are DISPLAY
order; the Cauldron indexer's txid fields MIX conventions per endpoint (pool/active =
display; tx/latest = internal) — never join them without normalizing.

**T-A SHIPPED (`be83577`, CI-gated, 9 files / 1,652 insertions):**
`src/lib/cauldron/{router,indexer,verify,swap}.js` — the wss JSON-RPC client, the REST
display client, **THE VERIFY-BEFORE-SIGN GATE** (same-index recreation, the raw-product
CMM, inputs_to_sign ⊆ our funding outpoint-exact, the OUTPUT WHITELIST — pool recreations
+ our receive + our change + exactly the reported fee, nothing else — the bought-asset
promise, miner-fee actual==reported + ceiling, router-fee bps ceiling, token
conservation), the orchestrator (build → verify → sign 0x61 SIGHASH_UTXOS — the vault-tx
pattern → broadcast via our Fulcrum seam) + the live-oracle fixture + 38 tests. **GATE:
131 files / 1,299 tests ALL PASSED on apecsdev-namecheap — statements 89.74% / lines
91.76% (above the floor).** Scratch probes (`.cauldron-*.mjs`) untracked ON PURPOSE.

**THE RECEIVE-PAGE D-SERIES (the Aleo handoff §13.24 mission, interleaved):** D1 RULED +
SIGNED OFF + SHIPPED (the collapsed line stablecoin-only; the opt-in expanded reveal).
D2 RULED: MUSD DEFERRED — the tab KEEPS its place with the owner's exact copy: just
**"MUSD v2 is coming soon"** (the rest dropped, 2026-12-14 — pinned in the spec). D3/D4/D5:
unruled (D4's lean: keep BCH default on the Send rail — no change needed; D5's lean:
contextual SHIELD only — already shipped that way).

**SHIPPED:** T-A `be83577` (the lib + the verify-before-sign gate + 38 tests) → T-B
`2826fe0` (the store + the three legs — openConn's receipt hook, LEG 1/2/3, the
PUSD-only whitelist, ALL code-disabled behind `CAULDRON_ENGINE_ENABLED = false` until
T-D; 21 tests) → T-C `fe11204` (the D1 reveal, the Advanced-Users-ONLY Settings toggle,
Send's gated shortfall assist, +35 tests, + THE VISUAL-HARNESS FIX: the baseline's
stale 10s facade wait had SILENTLY killed it — cold chrome boots parse the grown entry
graph past 10s; now 45s, the baseline RE-CAPTURED, 28 PNGs) → `8b0a753` (the MUSD copy +
the network-less-CI balance-refresh race fix) → `ad72fbd` (the PQAI spec backfill —
THEIR Phase 1, our review remediation). **T-D (the owner-funded mainnet micro-acceptance
~$1 swaps) DEFERRED to a future session (the owner, 2026-12-14: no BCH available). The
engine flip stays code-disabled until it passes.**


## CURRENT MISSION (2026-12-12b, session end — UPDATED same night: MAINNET LIVE) — THE QUANTUM VAULT IS COMPLETE + PRODUCTION-LIVE: ALL SIX TRANCHES SHIPPED CI-GREEN, THE CHIPNET ACCEPTANCE PASSED, AND — ON THE OWNER'S MAINNET GO — THE FULL LIFECYCLE IS CONFIRMED ON MAINNET IN BLOCK 981,367

**The state:** the first post-quantum vault — our clean-room scheme-100' `Schnorr + SLH-DSA
(with Q-Day Escape)` product — is BUILT, UI-LIVE at Concierge Door 01, and PROVEN on chain.
The chipnet acceptance ran the full lifecycle as three separate Chrome sessions with a
graceful close between every action (the owner's cross-session ruling): the session-only
store re-derived its keys + re-scanned the correct balance at every fresh boot.

- **THE ACCEPTANCE TXS (all merkle-confirmed, every spend pre-broadcast VM-gated by the
  store):** wallet `bchtest:qppnsmftwm34yz3ddf3ntfltz3x0e22vsy4c2dcrqv`, faucet-funded
  250,000 sats (`9991cb8f…` @ 370,864). DEPOSIT `c7a70d4f…` (217 B) @ 370,887 — 100,000
  into the P2SH20 lock `a914fc7c…f6f87`, change 149,774 (fee 226 ≈ 1.04 sat/B, decoded
  from the on-chain tx). WITHDRAW `ab3a2455…` (**9,884 B** — the two-lock spend: Schnorr
  AND the 7,856-B stateless SLH-DSA signature) @ 370,889 — 20,000 out, 68,458 re-vaulted
  (100,000 − 20,000 − 11,542 exactly). ESCAPE `ad25d9a0…` (**9,872 B** — the hidden
  escape key ALONE, zero classical checks) @ 370,890 — the sweep 56,939. THE LEDGER
  CLOSES: 250,000 − 23,287 fees = 226,713 held (149,774 + 20,000 + 56,939,
  electrum-verified).
- **THE COMMIT LEDGER (all CI-green):** `88d75de` byte-oracle → `51b9ade` the clean-room
  FIPS-205 signer → `b5a8b9e` docs → `554551f` script builders → `70ae9e0` tx builders →
  `840c492` the naming order → `ffce5cd` derivation + store → `2f4ddba` the LIVE Door-01
  panel → `2248723` the acceptance driver + the record.
- **THE RUN RECIPE (re-runnable):** on the VM, `cd ~/apps/nito-qv/apps/web` (the pristine
  git-archive build dir; a fresh tree needs `pnpm install --frozen-lockfile` +
  `vite build`), then `QV_WALLET=~/apps/qv-accept/wallet.json CHROME_BIN=~/apps/chrome-
  portable/opt/google/chrome/chrome node scripts/qv-browser-accept.mjs cross`
  (sub-modes: `genwallet`, `status`, `deposit|withdraw|escape`). The acceptance artifacts
  + the driver landmines live in `scripts/.qv-accept/` (gitignored) + the driver's
  comments. The acceptance wallet record: `/Workspace/apecsdev/.secrets/qv-acceptance-wallet.json`.
- **THE MAINNET ACCEPTANCE — PASSED LIVE THE SAME NIGHT (the owner's GO + their funding):
  ALL THREE TXS CONFIRMED IN BLOCK 981,367.** Wallet
  `bitcoincash:qr9ayewlsdrehrwm2frkst0yj8w3hhyy4cd5g3g9s9` (fresh CSPRNG; the record at
  `/Workspace/apecsdev/.secrets/qv-acceptance-wallet-mainnet.json`), owner-funded 250,000
  sats (tx `fccd338e…`, mempool-chained). DEPOSIT `0481f3bb8aa2afa1e5211d945d295f820465d543a84d3ae615e35fde518e4dda`
  (217 B) — out0 100,000 sats to the P2SH20 lock `a914dfc3c2ff9b3e75cf92a7066b432481db55b2127e87`
  (23 B), out1 149,774 P2PKH change (fee 226 ≈ 1.04 sat/B) — decoded from the on-chain tx.
  WITHDRAW `18181cd4e6de33cb7ff8c6071b0b6b104f293ebcc8f3f84a09ee9019c8e0b78e`
  (**9,884 B** — the two-lock spend: the wallet's Schnorr AND the 7,856-B stateless SLH-DSA
  signature) — 20,000 out, 68,458 re-vaulted (100,000 − 20,000 − 11,542 exactly; the fresh
  boot scanned 68,458 ✓). ESCAPE `8aca2a48a6dc2f1bc6af9f5e7d05cf53623ba8cb874232fb2a74e80ba0d7cc32`
  (**9,872 B** — the hidden escape key ALONE) — the sweep 68,458 − 11,519 = 56,939.
  **The ledger closes IDENTICALLY to chipnet, to the sats** (149,774 + 20,000 + 56,939 =
  226,713 held; the byte sizes 9,884/9,872 identical across networks — the builders are
  byte-deterministic). The funding hunt first proved the v4h operator, the APECS treasury
  BCH chain, and the x402 receiving wallet ALL hold 0 spendable mainnet sats — the owner
  funded the acceptance wallet personally.
- **THE DRIVER (mainnet mode, shipped in the wrap-up commit):** `QV_NETWORK=mainnet` —
  per-network electrum (`bch.imaginary.cash:50004`), a FRESH per-network chrome profile
  (mainnet boots on the DEFAULT network — the chipnet toggle never fires), per-network
  acceptance record (`acceptance-mainnet.json`), no faucet (a pre-funded wallet is
  required), and 40-min confirm budgets (mainnet's ~10-min blocks). **A TDZ LANDMINE
  (measured live):** the cross-parent at the top of the driver calls the hoisted
  `readRecord()` DURING MODULE EVALUATION — any `const` it references that is declared
  mid-file is TDZ-dead there, the ReferenceError is swallowed by readRecord's catch, and
  the between-session confirm blocks SILENTLY SKIP (the first mainnet run: all three
  sessions on mempool state, no heights — harmless here because the scans read mempool and
  the whole chain settled in one block, but the shape is a trap). RECORD_FILE now declares
  at the top. **Then the v2 queue:** CashToken vault holdings, multi-account indexes,
  vault re-keying — the signing-speedup item is CLOSED in the bullet below.
- **v2 ITEM 1 CLOSED — THE 2-SHA-256-MIDSTATE SPEEDUP IS SHIPPED, WITH THE MEASURED
  LANDMINE THAT ALMOST SANK IT:** every F/H/PRF preimage begins with 80 key-constant bytes
  (PK.seed ‖ 0*48 — one complete SHA-256 block + 16 buffered zeros), so the signer now
  computes that block's compression state ONCE per key (noble `create().update(prefix)`)
  and clones it per call — each hot hash costs exactly ONE compression instead of two.
  **THE LANDMINE (do not re-learn):** this ONLY wins with the hash state in JS memory.
  libauth's sha256 is a WASM instance — its `init/update/final` marshals the ~108-B raw
  state across the wasm boundary THREE times per call, which costs MORE than the saved
  compression: the wasm-midstate variant measured ~10% SLOWER end-to-end (namecheap idle,
  interleaved A/B: 7,451 ms one-shot vs 8,192 ms wasm-midstate median). The shipped variant
  uses `@noble/hashes/sha2.js` — an EXISTING DIRECT DEP (notes-multi6.js already imports
  it; no dependency change) — measured **1.19x: 7,717 ms → 6,493 ms median** (noble 2.4.0,
  the lockfile's pin, tight samples, idle 8-CPU box; browser in-practice ~10-20 s → ~8-16 s).
  BYTE-EXACT: the ACVP tcId=1 + live-mainnet-oracle specs all flow through the midstate
  path unchanged + a NEW spec pin (the 80/38 split == one-shot hash, clone-isolation
  stability). Full suite 127 files / 1,244 tests green on the clean box (64.6 s). THE BENCH
  METHOD (recorded for the next optimization): NEVER trust a micro-probe built with JS
  spread-array construction (`[...pk, ...zeros, ...tail]` per call inflates the baseline —
  the first probe's "2.67x" was measuring the bench bug, not the optimization); A/B the REAL
  sign path, interleaved, same process, same load; the VM under fusion-daemon load (7+) is
  untrustable for timing — the namecheap box is the clean-gate box for exactly this.
- **v2 ITEM 2 SHIPPED — CASHTOKEN VAULT HOLDINGS, THE FULL LIFECYCLE PROVEN ON CHIPNET:**
  the vault now HOLDS and MOVES tokens. (1) **THE SCAN SPLITS TWO CLASSES** — the
  scripthash listunspent now carries `include_tokens`, and token-bearing vault UTXOs are
  tracked as HOLDINGS (per-category rows + a per-UTXO list), never counted as spendable
  BCH. **THE LATENT-BURN FIX (measured live):** the SCRIPTHASH listunspent returns
  token-bearing UTXOs even WITHOUT include_tokens — STRIPPED of their token_data — so the
  v1 scan counted them as plain spendable BCH and a v1 withdrawal would have spent them
  without re-emitting the category: a UI-reachable TOKEN BURN. v2 never mixes the
  classes. (2) **THE TOKEN DEPOSIT** — the deposit form's optional category field moves
  ALL the wallet's fungible units of that category into the vault (the deposit output
  carries the aggregated token; >= 1,000-sat carrier; NFT-carrying UTXOs are census-counted
  + REFUSED with an explicit error — never silently skipped, never burned; other
  categories are never spent). (3) **THE TOKEN EXIT = THE HYBRID WITHDRAWAL** — the
  sweep-target picker selects a holding and the two-lock spend spends THAT UTXO with the
  full payload RE-VAULTED on the remainder (the payout stays plain BCH). VM-PROVEN both
  standard modes: the BIP143 sighash covers the token prefix and the hybrid branch has no
  full-tx digest recomputation — it is token-agnostic. (4) **THE ESCAPE IS TOKEN-BLIND
  (measured, upstream, honest refusal):** the escape's pinned on-chain 'HYB-MIG'
  commitment builder (the ESC-BLD function the router defines + invokes to recompute the
  digest the PQ signature covers) ABORTS on token-bearing sources — traced with the VM's
  stateDebug at the digest-pin EQUALVERIFY (the recomputed value was a dead artifact, the
  function never completed) — so NO escape can ever authorize a token spend. The store
  REFUSES a holdings-target escape with the pointer to the hybrid withdrawal; the escape
  stays BCH-only. THE LANDMINES: the token sighash rule (sourceOutputs MUST carry the
  token prefix or the input NULLFAILs — the pool's rule, now in buildVaultFundTx);
  **the min-relay fee rejection (the m6 landmine live again)** — a token-carrying output
  adds ~62 B MEASURED (a 42-B fee margin was REJECTED "min relay fee not met" code 66 on
  chipnet; the store's TOKEN_PREFIX_FEE_BYTES is 80 with margin); the category byte order
  (Fulcrum's token_data.category is DISPLAY order — libauth takes display order, NO
  reversal — the pool's rule; tokenFromFulcrum normalizes: hex -> Uint8Array, string ->
  bigint, nft commitment hex -> bytes, fungible-only = NO nft key).
- **THE v2 ACCEPTANCE (chipnet, all confirmed):** funding `d90a4ba7…` @ 371674 (the
  proven send-tpusd.mjs: 1,000 tPUSD + 80k sats to the v1 acceptance wallet
  `bchtest:qppnsmftwm34yz3ddf3ntfltz3x0e22vsy4c2dcrqv`, which held 76,939 sats).
  **DEPOSIT `7099e105c87ba4212e9083435a17be19164cfb24aba0c9413c5bca1855b3976a` @ 371691**
  (254 B, fee 256 after the measure-then-rebuild fixpoint): out0 = 40,000 sats to the
  vault lock `a914fc7cb083…0df6f87` + 1,000 tPUSD (decoded from the on-chain tx); out1 =
  39,744 change. The include_tokens scan read the holding (1,000 tPUSD + 40,000 sats).
  **WITHDRAW `8852f98bd8b00d05d744360b48b5d1d843bbc84fbe73c83f3b5f867937772d2c` @ 371692**
  (9,921 B — the two-lock spend over the token-bearing source, gate PASS): out0 = 20,000
  sats plain; out1 = 8,458 sats [VAULT] + 1,000 tPUSD RE-VAULTED — conservation exact to
  the sat (40,000 − 20,000 − 11,542). The harness facts: the '@/' alias is dead in plain
  node (the acceptance ran through vitest for the alias); the app's chipnet path is
  44'/145' (coin type 145 on BOTH networks — 44'/1' is the LEDGER convention, not ours);
  electrum broadcast = request('blockchain.transaction.broadcast', hex).
  **Suite: 128 files / 1,267 tests green (23 new); coverage 89.94% statements / 91.94%
  lines — above the ratchet.** THE REMAINING v2 QUEUE: multi-account indexes, vault
  re-keying.
- **v2 ITEMS 3+4 SHIPPED — MULTI-ACCOUNT INDEXES + THE RE-KEY ROTATION, PROVEN
  LIVE ON CHIPNET (the owner's confirmed scope: re-key-driven rotation only — no
  free-form multi-vault browser):** the derivation's ACCOUNT field (m/20561'/
  coin'/ACCOUNT'/100'/0'/index'/leg') was already the vault multiplier — the store
  now exposes it: `init({ accountIndex })` (validated 0..100, warm cache keyed on
  seed+network+index), `state.accountIndex`, and **THE RE-KEY ACTION** — the
  post-escape hygiene flow: derive the vault at the NEXT index (2 SLH keygens, same
  24-word seed, a fresh lock — `a914fe20d7b3…` for index 1), sweep EVERY vault UTXO
  into the new lock (one two-lock withdrawal per UTXO; the BCH legs pay the new lock
  in full; the token holdings ride with their sats — the payload moves, never
  burns), then switch the session vault + re-scan. Every sweep VM-gated; a failed
  sweep is RESUMABLE (the already-swept UTXOs sit at the deterministic next lock;
  re-run re-key to finish); a dust-only vault is honestly refused WITHOUT switching
  (switching would strand the dust behind a panel that no longer shows it). THE
  PRODUCT REASON: an escape spend REVEALS the hidden PQ key — re-key restores the
  two-lock posture without funds ever touching a transparent address. THE HONEST
  SKIP: a holding below its own sweep fee (the legacy 8,458-sat remainder) stays at
  the old lock — counted, reported, never silently burned or hidden. The UI: the
  `Vault: #N` record row + the "Re-key (post-escape hygiene)" section (the escape
  copy now points at it) — and the stale v1 house-rules line ("swept out by the
  escape") was corrected to the measured truth (the escape is token-blind; the
  hybrid withdrawal is the token exit).
- **THE RE-KEY ACCEPTANCE (chipnet, all confirmed):** faucet `54c77c32…` -> the
  mint key -> send-tpusd `045a4099…` @ 371781 (1,000 tPUSD + 40,000 sats to the
  acceptance wallet). DEPOSIT A `15abaf01…` @ 371783 (25,000 sats plain -> vault #0)
  + DEPOSIT B `004e3dac…` @ 371827 (220 B: 1,000 tPUSD + 39,750 sats -> vault #0).
  THE RE-KEY: BCH sweep `3ea39330…` @ 371828 (25,000 -> 13,458 to vault #1) +
  token sweep `d324c01b…` @ 371829 (39,750 sats + 1,000 tPUSD -> 28,208 + the full
  payload to vault #1) — **vault #1's lock holds EXACTLY the 2 swept UTXOs
  (verified on chain); vault #0 keeps only the immovable 8,458-sat holding (the
  honest skip, proven live).** Suite 133 files / 1,336 tests green (the parallel
  lane's specs included); coverage 89.73% statements / 91.70% lines — above the
  ratchet. THE HARNESS LESSONS: elapsed-based wait budgets in vitest+jsdom
  MISFIRED (the 480,000-ms budget threw at ~45s, root cause not worth chasing) —
  acceptance harnesses use COUNT-based poll loops now; the block-surgery python
  edits leave orphan braces (node --check + a parse run before launching); electrum
  `client.close` is not a function (drop it); the stale vitest coverage-dir lock
  dies to `rm -rf coverage`; the vault-lock scripthash is DIGEST-reversed (not
  input-reversed). THE v2 QUEUE IS COMPLETE (speedup + holdings + multi-account +
  re-key).
- **THE LICENSING POSTURE UPDATE (2026-12-12, the session's closing review — verified
  live):** the upstream author GRANTED MIT IN PUBLIC — @mainnet_pat, Dec 12 11:04 UTC,
  "@0xShomari assume it is mit, will add later" (x.com/mainnet_pat/status/
  2131706668153278464 — the parent of the owner's FANTASTIC reply 2131814950792528049).
  VERIFIED THE SAME DAY: the repo STILL carries no LICENSE file (origin/master = the
  single Init commit, fetched fresh) — the grant is the public, dated, attributable
  statement; the formal artifact is pending. OUR POSTURE IS UNCHANGED AND DOES NOT
  DEPEND ON THE GRANT: clean-room authored, zero vendored code, PROVENANCE.md
  attribution — what the grant adds is the explicit blessing of the docs+bytecode
  reference use + de-risked future interop. THE FINAL SOURCE REVIEW (the obligation
  from the 2026-12-11 design review, DISCHARGED under the grant — their actual sources
  read in full): (1) **THE ESCAPE BRANCH IS SOUND** — gated by NOTHING weaker than
  SLH-DSA: the 800-B filler is a VM-budget check, the SHA-256/HASH-256 pins bind
  script-OWNED bytecode (the ESC-BLD builder, the ESC-CDS body, the hidden esc-pk
  hash), the OP_PICK(3) EQUALVERIFY binds the builder digest to the signed value, and
  the ONLY secret-dependent check is the FIPS 205 verification. No locktime hatch, no
  secp-only path on branch <0> (secp exists only on branch <1>, ANDed). (2) **THE
  SIGHASH FRAMING CONFIRMED** — their pure profile carries the inline BIP-143 0x61 with
  FULL CashTokens serialization (the TOKPREFIX function per input/output); the hybrid
  carries the sighash byte in the witness (our compound-sig tail 0x61). (3) **THE
  STRICT FRAMING** — their core enforces 0x40‖64-B Schnorr (OP_SIZE 65 SPLIT →
  OP_SIZE 64 NUMEQUALVERIFY + the 0x40 EQUALVERIFY): our compound signature is the
  identical construction; the one-digest insight (SHA256(mid) ≡ hash256(preimage)) we
  derived independently is their Theorem 1. (4) **THE BYTE-IDENTITY CROSS-CHECK** — our
  oracle-derived modules hash EQUAL to their source constants: escape builder
  6c7e005a… (118 B), hybrid prefix 17ebc58c… (56 B), CDS body 8ecc835c… (613 B) — the
  clean-room port and the upstream are provably the same contract their audits
  describe. THE ONE DELTA THEIR DOCS DO NOT COVER stays ours to report (the token-blind
  escape, recorded with v2 item 2): a courtesy note to the author is owed whenever the
  owner wants it sent. **THE STANDING ORDER (the owner, 2026-12-12): NO MODEL
  ATTRIBUTION in our docs — the build tool is never documented.**
- **THE DOCS:** `docs/SESSION-HANDOFF-2026-12-11-PQVAULT-CLEANROOM.md` (the deep recipes +
  the binding decisions; the completion addendum appended 2026-12-12). The tranche-by-tranche
  build record + the acceptance ledger live in the 2026-12-11c section below.

## CURRENT MISSION (2026-12-11d, session end) — THE 1st PQAI VAULT: ALL SIX BUILD PARAMETERS DECIDED BY THE OWNER + THE TRUST ANCHOR 61/61 + THE MAINNET BYTE-ORACLE COMMITTED (88d75de) + TRANCHE 1 (THE CLEAN-ROOM SLH-DSA-SHA2-128s SIGNER) SHIPPED CI-GREEN (51b9ade); NEXT: TRANCHE 2 — THE SCRIPT BUILDERS

**THE SIX DECISIONS (the owner, this session — binding):**
1. **CLEAN-ROOM** implementation from FIPS 205 + CHIP-2026-06 + the published docs/thread +
   the on-chain mainnet txs. The pq-vault repo LICENSE is now CONFIRMED ABSENT (GitHub API
   `license: None`; the only LICENSE in the tree covers their vendored FN-DSA dep) — their
   code is NOT vendored, and will not be unless a grant lands. The owner's X ask to Pat is
   LIVE (x.com/0xShomari/status/2131475080463176019 — "can i add MIT or grant permission 🙏
   rather NOT reinvent ur *perfect* wheel ✨"); clean-room proceeds regardless of the reply.
2. **Nito-seed-derived** vault keys (the owner's pick, best UX) — the m/20561'/… hardened
   legs derive from the Nito wallet master seed, keys RAM-only, zero backend.
3. **P2SH20** (their launch default; P2SH32 shares the same keys/derivation if ever added —
   the sole delta is the 12-B self-pinning preamble).
4. **Chipnet acceptance first**: create → deposit → withdraw → escape, pre-broadcast VM
   gate, our Fulcrum cluster, txids recorded; mainnet only on the owner GO.
5. **THE SURFACE: the Vault lives UNDER THE CONCIERGE — Door 01 (Quantumroot) becomes the
   real vault service** (the CashShuffle in-page pattern: the `activeService` swap inside
   Lobby.vue, NO new top-level route, no nav entries — the door's preview content is
   replaced by the real create/deposit/withdraw/escape flows; the hotel theming hosts it).
6. The X post — posted by the owner in their own words (link at #1).

**THE TRUST ANCHOR — their suite 61/61 ON THE VM.** pq-vault cloned at ~/apps/pq-vault
(`497c307` "Init"), npm-installed. First run 51/61 — 10 `TestTimeoutError` casualties (their
5s default vs the shared 4-core VM). CLI `--testTimeout` rerun → 59/61. The last 2 carry
HARDCODED per-test budgets the CLI cannot override — PATCHED in the VM clone
(verification-only edits, uncommitted in their repo): `composite-vault.test.ts:1238`
`30_000→600_000`, `vault.test.ts:2049` `60_000→600_000` → **61/61 GREEN**, including every
critical-path test (the 317-B router + 6 canonical SHA256 pins + live-mainnet lock; the
hardened-only m/20561' derivation; the NIST ACVP KAT + @noble cross-checks; the multi-UTXO
escape; the P2SH20 end-to-end). Recipe: `PATH=$HOME/bin:$PATH npm test --
--testTimeout=600000` from ~/apps/pq-vault on the VM.

**THE BYTE-ORACLE — COMMITTED 88d75de, CI-green (32 files + PROVENANCE.md).** The 4
canonical mainnet txs pulled via the blockchair public API (bch.imaginary.cash and the
esplora REST paths do NOT serve raw txs from this network; blockchair
`/bitcoin-cash/raw/transaction/{txid}` is the working API): fund `efe37f6a…` → hybrid
spend `aebd17ed…` → escape `265b690d…` ALL confirmed in block 980,918 (the escape
provably spends the hybrid's own out1 — the two-branch lineage is live chain state), pure
CashTokens spend `6302dd40…` @980,263. Every vin[0] scriptSig push + every output lock
extracted to tests/fixtures/quantum-vault/oracle/ + the full provenance table. EVERY published
pin verified ON-CHAIN: the 317-B router HASH256 `c1a354f0…` (identical in both the spend
and the escape), the 613-B slhdsa_cds_body SHA256 `8ecc835c…`, the 118-B escape_builder
`6c7e005a…`, the 800-B filler all-zero, the compound sig 7,922 B =
`0x40‖schnorr64‖slhdsa7856‖0x61`, the compound pk 66 B = `secp33‖0x08‖slhdsa32`. The
on-chain redeem uses the P2SH32 preamble `02aa20c1aa…`; OUR P2SH20 build swaps ONLY the
12-B preamble (published `02a914c1a901877e7ec0c788`). Economics measured: fund 100,000 →
hybrid spend (50,000 out + 38,458 back to the same vault, fee 11,542) → escape (26,939
out, vault emptied, fee 11,519) ≈ 1.15 sat/B.

**TRANCHE 1 SHIPPED — 51b9ade, CI-green (CI, the real runner, is the authoritative gate;
the shared VM flakes under the parallel team's load are advisory).**
`apps/web/src/lib/quantum-vault/slhdsa128s.js` — the clean-room SLH-DSA-SHA2-128s
keygen/sign/verify authored from the FIPS 205 standard text itself (public domain; fetched
+ pdftotext'd — Algorithms 1-24, Section 11.2.1, Tables 1/2/3). THREE independent oracles,
all green (`tests/unit/quantum-vault-slhdsa.spec.js`, 9/9):
- the NIST ACVP `SLH-DSA-keyGen-FIPS205` tcId=1 KAT — keygen pk/sk BYTE-EXACT + the
  deterministic hedged SigGen signature BYTE-EXACT (sha256 `e65c96de…`);
- **the live mainnet signatures** (from the byte-oracle fixtures): the real hybrid-spend
  signature verifies with msg = SHA256(mid); the real Q-Day-escape signature verifies with
  msg = the `'HYB-MIG'` digest DIRECTLY — **an empirical protocol fact**: branch `<1>` feeds
  SHA256(mid) to the SLH leg, branch `<0>` feeds the builder digest as-is; the SAME 613-B
  body, two framings;
- round-trips, the FIPS deterministic/hedged variants, pure-mode ctx binding, tamper
  rejection.
BigInt end-to-end for the hypertree index (idx_tree < 2^54 exceeds
Number.MAX_SAFE_INTEGER). Measured on the dev host (the naive first-block-per-call hash
path): keygen 1.8 s | sign 14.7 s | verify 13 ms — suits a savings vault's rare spends; a
2× midstate optimization is available via libauth `instantiateSha256` if the browser
acceptance wants it. The spec is slimmed to 4 signs total (the KAT signature stashed +
reused across tests), explicit 240s/420s budgets (the DISCOVERY-suite precedent).

**THE 2026-12-11c OPEN ITEMS — ALL ANSWERED:** LICENSE = ABSENT (clean-room confirmed);
the scheme 100' derivation = read (BIP32_DERIVATION.md: m/20561'/coin'/account'/scheme'/
change'/index'/leg', hardened-only at all 7 levels, the PQ leaf seed =
privateKey‖chainCode[0..16], legs 0' secp / 1' SLH-normal / 2' SLH-hidden-escape committed
as HASH256(esc_pk), P2SH20/P2SH32 share keys); the escape authorization = verified from
source + chain (gated by EXACTLY the canonical-body SHA256 pins + the canonical builder +
msg == builder(tx) + HASH256(esc_pk) + strict-NULLFAIL SLH-DSA — nothing weaker gates it,
and the escape is 0 SigChecks); slhdsa browser-readiness = PROVEN by our own signer
(theirs is libauth-only too, same version); the WC2 anchor format = MOOT (we are not
building the WC2 lane).

**NEW LANDMINES (this session):**
- **vitest `coverage.reportOnFailure` defaults FALSE** — any failed test silently skips
  the coverage reports ENTIRELY (two full-suite runs printed "Coverage enabled with v8"
  and wrote NOTHING because of 1-2 flakes). No green suite, no coverage numbers.
- CLI `--testTimeout` CANNOT override per-test `it(..., timeout)` args — the budget lives
  in the spec source or nowhere.
- The FIPS 205 ADRS_c order is `layer(1) ‖ tree(8) ‖ type(1) ‖ union(12)` — writing the
  type before the tree yields a SELF-CONSISTENT implementation that round-trips its own
  signatures but is NIST-incompatible (the first draft's exact bug; the ACVP KAT caught
  it — always run the KAT before trusting a self-round-trip).
- The shared VM under the parallel team's load flakes ~20s-budget tests at random; CI is
  the gate. Also shipped in 51b9ade: `pool-multi6-witness.spec.js`'s full-pipeline test
  pinned to 60s (was the 20s default — the renders-each-wallet-surface precedent; it
  passes 11/11 in isolation).

**TRANCHE 2 SHIPPED — 554551f, CI-green (22/22).** `apps/web/src/lib/quantum-vault/script.js`
— the 317-B router (BOTH preamble variants), both unlocking wires (9,765/9,785 B), the
vault locks, the 4 canonical modules with registry pins + integrity check; `hyb-mig.js` —
the 'HYB-MIG\x02' digest (byte-exact vs the live esc_msg_hash). ALL builders BYTE-EXACT vs
the oracle; THE VM GATE: the live hybrid spend re-verified from OUR assembled bytes in BOTH
standard modes + the escape, + negative controls (the tampered-sig isolation: the digest
recomputed over the mutated tx so ONLY the in-script SLH-DSA verify can catch it — it
does; the strict-selector splice; non-zero filler; wrong-branch key).

**TRANCHE 3 SHIPPED — 70ae9e0, CI-green (10/10).** `vault-tx.js` — deriveVaultParams
(keys→router/lock/compoundPk in one call), the hybrid WITHDRAW + pure-PQ ESCAPE two-pass
builders (byte-size-exact: every signature fixed-length → the placeholder-pass fee IS the
final fee), buildVaultFundTx, verifyVaultSpend (the pre-broadcast gate), vaultTxId. THE
SIGNING MODEL oracle-pinned before authoring: sighash 0x61 = ALL|FORKID|UTXOS (the
compound_sig's trailing byte), mid = SHA256(preimage @ scriptCode = router) BYTE-EXACT vs
the live push, ONE 64-B Schnorr satisfies BOTH opcodes (SHA256(mid) ≡ hash256(preimage))
with the SLH leg signing that same digest; the escape signs the builder digest directly
(it folds prevout SOURCE outputs only — provably no circularity across the two passes).
THE GOLD LIFECYCLE VM-GATED: fresh keys → fund → withdraw (re-vaulting the change, the
live spend's own pattern) → escape of the re-vaulted output — all verify TRUE both modes:
**the on-chain verifier bytecode ACCEPTS our clean-room FIPS 205 signatures** (the tranche-1
signer cross-validated beyond the ACVP vectors). Timing honesty: ~15 s/SLH-sign on CI-class
HW (88 s on the loaded dev host, every phase timed); sign-bearing tests budgeted 240 s.

**THE NAMING ORDER (the owner, 2026-12-12): the product is "QUANTUM VAULT" — NONE of the
upstream's identifiers anywhere, INTERNAL PATHS INCLUDED.** Executed: `src/lib/pqvault/`
→ `src/lib/quantum-vault/`, `tests/fixtures/pqvault/` → `tests/fixtures/quantum-vault/`,
the three specs → `quantum-vault-*.spec.js`, every self-referential identifier reworded
("the upstream reference deployment"). What REMAINS is provenance only — repo-path
citations (github.com/mainnet-pat/pq-vault; "the pqcash/pq-vault repos ship without a
license") + the single attribution line in PROVENANCE.md, which the clean-room record
requires. The UI (Door 01) reads "Quantum Vault" with the honest descriptor subtitle
(Schnorr + SLH-DSA hybrid · Q-Day Escape · scheme 100').

**THE NEXT TRANCHE (4 — derivation + store):** `src/lib/quantum-vault/derivation.js` — the
m/20561'/coin'/account'/100'/0'/index'/leg' hardened-only chain from the wallet's master
entropy (coin 145'/1', legs 0' secp / 1' SLH-normal / 2' hidden escape; PQ seed48 =
privateKey‖chainCode[0..16] → slhKeygenSeeded), reusing the app's scure-bip32 HDKey path
(hdNodeFromEntropy + derivePath); + `src/store/modules/quantumvault.js` — the SESSION-ONLY
store (omit 'quantumvault': keys re-derive from the seed, NOTHING key-shaped persists;
lazy init on panel mount — 2 SLH keygens, the busy/loading state; actions: init /
scanVaultUtxos (scripthash listunspent) / createVault (fund from the wallet's plain UTXOs,
the sendCrypto input-selection seam) / withdraw / escape — each gated by verifyVaultSpend
BEFORE the Fulcrum broadcast). Then 5: the Door 01 "Quantum Vault" UI; 6: the chipnet
acceptance → the mainnet GO ask.

## CURRENT MISSION (2026-12-11c, session end) — LEDGER v1 + v1.1 SHIPPED (device test DELAYED); NEXT SESSION: THE 1ST PQAI VAULT — DECIDED: in-app `Schnorr + SLH-DSA (with Q-Day Escape)` vaults against the PQVault spec

**This session shipped the FULL Ledger integration (the owner's pick from 2026-12-11) in two
commits, both CI-green + live on nito.cash:**

- **v1 `9ee200e` — the Sidecoin production port, BCH-specialized:** WebHID-first transport
  (WebUSB fallback, "Ledger Live must be CLOSED" UX errors), the OLD-STYLE BCH protocol
  (`BtcOld` + `splitTransaction` from `@ledgerhq/hw-app-btc/lib/*`; `getWalletPublicKey`
  format `'cashaddr'`; `createPaymentTransaction` with `additionals: ['abc']` — the device
  computes the BIP143 FORKID sighash on-device; every input carries its raw prevout tx);
  paths `m/44'/145'/0'/0/0` mainnet / `m/44'/1'/0'/0/0` chipnet. The lazy SDK chunk
  (ledger-*.js ~99.5 KB — the Advanced.vue static import is GONE; the main bundle no longer
  carries the SDK at all). The session store (`store/modules/ledger.js`, SESSION-ONLY — the
  whole `ledger` key is in persist.omit), the WizardConnect "Or connect with" LEDGER (BCH)
  row, the Settings CONNECT LEDGER (BCH) panel (address + balance + VERIFY ON DEVICE + the
  on-device send panel), the Dashboard tile line, the plain-BCH send flow (Fulcrum UTXOs →
  largest-first selection → on-device sign → broadcast). NEW DEP `@ledgerhq/hw-transport-webhid@6.36.0`.
- **v1.1 `3020612` — THE v2 TOKEN RULING (see the Ledger section above for the full source
  citations):** token SENDS from a Ledger are UPSTREAM-BLOCKED (the BCH app's output review
  refuses 0xEF-prefixed scripts; the input-side sighash is already token-correct — the fix
  is a LedgerHQ PR, our code needs ZERO changes the day it ships). Shipped instead: token
  VISIBILITY (groupTokenBalances + fetchTokenBalances + the store's tokens/refreshTokens +
  the Settings holdings rows) + THE BURN GUARD (selectInputs census-counts token UTXOs, never
  selects them, and the shortfall error says spending without re-emitting would BURN them).
- **THE PHYSICAL DEVICE TEST IS DELAYED (owner's order, 2026-12-11):** no Ledger has been
  connected yet; the owner runs the device session when ready (the checklist is the Ledger
  section's honest-status paragraph — BCH app + testnet test app, Ledger Live closed,
  Chromium desktop; the two device-side unknowns to confirm there).

**NEXT SESSION'S MISSION (the owner's order, 2026-12-11, DECIDED same session): implement our
1st PQAI vault IN-APP — the `Schnorr + SLH-DSA (with Q-Day Escape)` hybrid profile against
PQVault's published spec + open-source contracts.** The two candidates were compared (the
record below); the owner picked integration over the in-house Quantumroot build, and the
hybrid profile over the other eight. The comparison record (kept for the reasoning):

1. **PQVault (https://pqvault.cash/docs — fetched + read in full 2026-12-11):** a LIVE,
   mainnet-verified, non-custodial BCH-native post-quantum vault product. Native
   `BCH_2026_05` P2SH20 + P2SH32 contracts — **no protocol fork** — supporting 3 PQ families
   in ONE standard ≤10,000 B input: **SLH-DSA-128s** (SPHINCS+/FIPS 205: 32 B pubkey, 7,856 B
   sig, stateless — never tracks used signatures), **FN-DSA-512** (Falcon/FIPS 206 NTRU
   lattices: 897 B VK, ~9.5-9.7 KB unlock), **LMS-256/192** (RFC 8554 stateful: 48 B PK,
   2,348 B sig, 32 one-time leaves per address, leaf index q reconstructed from on-chain
   history + Backup v3). NINE vault profiles incl. the recommended **Schnorr & SLH-DSA hybrid
   with Q-Day Escape** (secp256k1 AND SLH-DSA-128s, OR the SLH-DSA escape; 317 B spends,
   unlimited + hidden 0-SC escape; "scheme 100'"), Fast LMS+SPHINCS+ escape, SHRINCS dual-path
   (MAST, ~3× lower fees ~615 B), Falcon lattice hybrids, compact LMS-256 hybrid, pure
   profiles (zero-secp256k1), and **Custom N-Way compositions** (2-8 keys, AND-policy,
   dynamic/stateless/32-leaf, ≤10,000 B redeem). **Full CashTokens support** (FTs to
   INT64_MAX, Immutable/Mutable/Minting NFTs to 128-B commitments, BCMR lookup, fee
   sponsorship — minimal-satoshi token UTXOs pair with a plain BCH input). **MAINNET-VERIFIED
   TXS (on record in their docs):** the Universal Hybrid spend `aebd17ed…`, its Escape
   `265b690d…`, and the pure SLH-DSA CashTokens spend `6302dd40…` (Mutable NFT mutation +
   64-bit FT transfer, 1,412 B redeem, 0 SigChecks). At mainnet launch the hybrid profile is
   enabled on MAINNET, the rest on Chipnet first. **Custody model (their words):** non-
   custodial, RAM-only — connect **Cashonize or WalletConnect v2** to sign an off-chain anchor
   message (the wallet seed never leaves the device), passphrase 2FA via PBKDF2-SHA512 (310k),
   OR a standalone 12-word BIP-39 PQ seed via @bitauth/libauth; keys live in an isolated Web
   Worker, zero-wipe on lock/auto-lock/sign-out/network-switch/tab-close. The footer claims
   "Formally Verified" + an Architecture & Audits section + a "pqcash Spec" + Bitauth IDE /
   Hybrid Bitauth IDE links (the contracts are bitauth/CashScript-family). **Why this fits us:**
   it is BCH-native, CashToken-aware, already talks WalletConnect v2 + Cashonize — and our
   roadmap's WizardConnect is exactly "the wallet ANSWERS dApp connection/signing requests" —
   nito.cash could be the SIGNING WALLET for PQVault sessions (the same WC2 lane we already
   have queued), or we could integrate the vault-create/withdraw flows in-app against their
   spec. **READ NEXT SESSION: the full docs (the "Architecture & Audits", "Script & Opcodes",
   "Hybrids & N-Way" sections were truncated in this session's fetch) + the pqcash spec +
   their WC2 anchor-message format before picking.**
2. **Quantumroot (our repo's current PQ lane — a PREVIEW, not a product):** the Concierge
   Desk door 01 (`src/views/Concierge/Desk/Quantumroot.vue`, 364 lines, local timed preview
   ONLY — nothing derives, signs or broadcasts) transcribed from Jason Dreyzehner's developer
   preview (blog.bitjson.com/quantumroot, 2025-07-01; github.com/bitjson/quantumroot;
   ide.bitauth.com gist 60e779f7…): LM-OTS (RFC 8554) 2,144-B signatures, ~2.5 KB unlocks,
   introspection aggregation (71 B per extra UTXO; 15% smaller past 8 UTXOs), 400+ addresses /
   800+ inputs in one <100 KB tx, CashToken-based delegation, privacy nonces, 30+ quantum
   signers, 256-bit classical / 128-bit quantum (SHA256-only) security. **Developer preview,
   NOT audited, "targeting BCH May 2026"** — the same LM-OTS family PQVault ships as its
   compact LMS lane, but PQVault is LIVE on mainnet NOW with a formally-verified claim.

**THE DECISION (the owner, 2026-12-11): in-app vault create/withdraw flows against PQVault's
published spec — NOT the WC2-signing-wallet lane — with the `Schnorr + SLH-DSA-128s hybrid
with Q-Day Escape` profile.** The reasoning (all from their verified docs + our chain pulls):
(1) STATELESS — SPHINCS+ never tracks used signatures (unlimited spends, safe with address
reuse + restores; every LMS/LM-OTS alternative is stateful — 32 one-time leaves, leaf reuse
loses funds — and in-app we'd OWN that state logic); (2) HASH-BASED ONLY — security reduces
solely to SHA-256, no lattice assumptions (the docs' own Falcon warning; matches our
conservative posture); (3) TWO LOCKS — the normal path requires the wallet's Schnorr AND the
SPHINCS+ signature; (4) THE Q-DAY ESCAPE — the script is a two-branch disjunction,
`(secp256k1 AND SLH-DSA) OR (SLH-DSA via the hidden HYB-MIG escape path)`: the escape drops
EXACTLY the classical leg (the one a quantum computer could fake) and keeps the PQ leg — the
vault is never weaker than pure-PQ, and the owner is never locked out on Q-Day. THE HONEST
COST: the escape branch's worst case is the PQ leg alone — the security-critical corner our
contract review must read (confirm the escape is gated by NOTHING weaker than the SLH-DSA
check). (5) IT IS THE MAINNET-ENABLED PROFILE (the only one at launch — the rest are
chipnet-first). Costs: the SLH-DSA-128s sig is 7,856 B (32 B PK), the hybrid unlock ~9.7 KB
(fits the 10,000 B input limit), ~11.5k sats (~$0.05)/spend at ~1.1 sat/B — fine for a
savings surface. LMS/SHRINCS (~3× cheaper) stay phase-2 options, strictly behind the
stateless lane.

**THE SOURCES (all fetched/verified this session — where next session BEGINS):**
- **Product docs:** https://pqvault.cash/docs + https://pqvault.cash/docs/formal-verification
  (both read; the docs' byte numbers match the chain EXACTLY — see below).
- **THE REPO (the implementation we build against): https://github.com/mainnet-pat/pq-vault**
  (TypeScript, pushed 2026-12-09, version 0.2.0). The vault core: `src/lib/vault/` —
  `script.ts` (the hybrid contract), `bitauth-template.ts`, `derivation.ts` + `hd-pq.ts` (the
  key derivation — "scheme 100'"), `transactions.ts` (the create/withdraw tx builder),
  `offline-spend.ts`, `vm.ts`, `opcodes.ts`, `session-state.ts`, `lms-state.ts` (the LMS lanes
  we do NOT need for the hybrid), `composite-script.ts` + `fndsa-script.ts` (other profiles).
  The signers: `src/lib/crypto/` — `slhdsa128s.ts` (the SPHINCS+ signer — NIST FIPS 205 ACVP
  vectors + @noble/post-quantum cross-checks), `schnorr.ts`, `lms.ts`, `fndsa512.ts` +
  `*-check.ts`. Deps are ALIGNED with us: `@bitauth/libauth` (our own lib!), `@noble/hashes`,
  `@walletconnect/sign-client` (their WC2 lane), Next/React (their app — we replace with our
  Vue app + our own Fulcrum cluster).
- **In-repo docs to read FIRST:** `docs/research/HYBRID_AUDIT.md` (THE hybrid + escape audit —
  the security-critical corner), `docs/BIP32_DERIVATION.md` (the "scheme 100'" derivation),
  `docs/reference/mainnet_proofs.json` (the canonical mainnet proof txs),
  `docs/reference/bitauth_ide_v2_cashtokens.json` (the inspectable Bitauth IDE contract),
  `docs/reference/slhdsa_bch_script.py`.
- **Upstream spec:** https://github.com/A60AB5450353F40E/pqcash. **Research thread:**
  bitcoincashresearch.org/t/universal-hybrid-post-quantum-wrapper-and-slh-dsa-sha2-128s-
  verifier-in-bitcoin-cash-script/2745.
- **CHAIN-VERIFIED (our own pull, bch.imaginary.cash mainnet, 2026-12-11):** all three
  canonical txs are REAL and byte-exact vs their docs — the hybrid spend `aebd17ed…`
  (10,036 B tx, input script 9,765 B), the escape `265b690d…` (10,016 B, 9,785 B), the pure
  SLH-DSA CashTokens spend `6302dd40…` (9,497 B, 9,274 B).
- **THE FORMAL-VERIFICATION CLAIM IS REPRODUCIBLE — we run it ourselves:** their repo
  carries the proofs checked in: Lean 4.36 machine-checked CashVM kernel (143 theorems,
  0 sorry, 0 custom axioms, zero Mathlib), Z3 SMT over live-compiled TS bytecode (36/36
  multi-PQ + 20/20 hybrid/escape checks), a BCHN C++20 VerifyScript differential oracle
  (212/212 vectors), 38,347/38,347 official BCHN bch_2026_* VMB vectors. "Do not trust our
  summary: clone the repository and re-verify every theorem on your own machine." Their TCB
  honesty: the proofs cover the ON-CHAIN script layer; OUTSIDE the proofs (their words) are
  the client-side signers (ACVP-vector-tested, not formally proven), the app layer, the
  delivery environment, and Fulcrum/BCMR — our review scope follows the same boundary.

**THE BUILD ORDER (all 7 SHIPPED — the 2026-12-12 session record):**
1. **Read before code:** `HYBRID_AUDIT.md` + `BIP32_DERIVATION.md` + `src/lib/vault/script.ts`
   + the escape branch + `bitauth_ide_v2_cashtokens.json` (the script bytes).
2. **Clone pq-vault on the apecsdev VM + run their `npm install && npm test`** (their suite
   = NIST FIPS 205 ACVP vectors + @noble cross-checks + full profile spends inside the
   @bitauth/libauth BCH_2026_05 VM) — the trust anchor before building on it. Heavy proof
   tracks (Lean/Z3/BCHN-differential) per the compute discipline: VM for Z3 (~seconds);
   Lean/BCHN builds only if the box can take it (never the dev host).
3. **Our own script review** (the obligation we accepted): the escape-branch authorization
   corner, the sighash framing (their pure profiles use inline BIP-143 0x61 — confirm the
   hybrid's), strict NULLFAIL, non-malleability.
4. **Port to nito:** the hybrid script constants + `transactions.ts` builder (vault CREATE =
   fund the P2SH20/P2SH32; WITHDRAW = the ~9.7 KB two-signature unlock; the escape flow
   exercised on chipnet), the `slhdsa128s.ts` signer vendored + pinned with ACVP vectors in
   OUR test suite, the `hd-pq.ts`/`derivation.ts` key model — keys in RAM only, zero backend,
   the classical leg = our existing libauth Schnorr stack.
5. **Chipnet acceptance** (our standing pattern): create → deposit → withdraw → escape,
   pre-broadcast VM gate, our Fulcrum cluster, txids recorded.
6. **Mainnet vault** once review + chipnet pass (owner GO) — the profile is mainnet-enabled.
7. **Surface:** the Concierge Door 01 (Quantumroot) becomes the real vault entry, or its own
   Vault panel — the "savings, not payments" framing on record.

> **TRANCHE 1–6 LEDGER (all CI-green, the 2026-12-11/12 sessions):** `88d75de` the byte-oracle
> (the three mainnet proof txs pinned as fixtures) → `51b9ade` the clean-room SLH-DSA-SHA2-128s
> signer (NIST ACVP byte-exact + the live mainnet sigs as oracles) → `b5a8b9e` the docs →
> `554551f` the script builders (the 317-B router + both unlock wires byte-exact vs the oracle
> + the module registry pins) → `70ae9e0` the tx builders (the two-pass size-exact sign seam +
> the pre-broadcast `verifyVaultSpend` VM gate) → `840c492` THE NAMING ORDER ("Quantum Vault"
> everywhere; the upstream identifiers purged) → `ffce5cd` the derivation (`m/20561'/coin'/account'/100'/change'/index'/leg'`
> hardened-only from the wallet seed; RAM-only) + the session-only store → `2f4ddba` the LIVE
> Door-01 panel (the preview's spec deleted with its feature; the Lobby house rules made
> honest) → the acceptance driver (this commit).

> **THE CHIPNET ACCEPTANCE — PASSED LIVE 2026-12-12 (tranche 6, the full on-chain lifecycle,
> every action a FRESH browser session with a graceful close — the owner's cross-session
> ruling honored: the session-only store re-derived its keys + re-scanned the balance at every
> boot):** wallet `bchtest:qppnsmftwm34yz3ddf3ntfltz3x0e22vsy4c2dcrqv` (fresh CSPRNG, restored
> via the app's own 24-word flow; the record outside the repo at `/Workspace/apecsdev/.secrets/qv-acceptance-wallet.json`),
> self-funded 250,000 sats from the chipnet faucet (tx `9991cb8f…` @ 370,864). DEPOSIT
> `c7a70d4f1de553d20213473f7ab584ed98deae9ddc3ff04a0d828480677a259a` (217 B) @ 370,887 —
> 100,000 sats into the P2SH20 lock `a914fc7cb083735be65791bee72e3a59eaf95de0df6f87`; the
> fresh boot re-derived + scanned 100,000 ✓. WITHDRAW `ab3a2455abdf7f0228d38245a1a23b4e50487cd0053b72fcd47fabb2b7c03f40`
> (**9,884 B** — the two-lock spend: the wallet Schnorr AND the 7,856-B SLH-DSA signature)
> @ 370,889 — 20,000 out, 68,458 re-vaulted (100,000 − 20,000 − 11,542 EXACTLY); the fresh
> boot scanned 68,458 ✓. ESCAPE `ad25d9a06019ae5c002a15be7ea6b9b934cfed52407420b47c961cad250a9417`
> (**9,872 B** — the hidden escape key ALONE, zero classical checks) @ 370,890 — the sweep
> 68,458 − 11,519 = 56,939. THE LEDGER CLOSES (every figure decoded from the on-chain txs): 250,000 in
> − 23,287 total fees (226 fund + 11,542 withdraw + 11,519 escape) = 226,713 held = 149,774
> change + 20,000 + 56,939 — the deposit's out0 is 100,000 sats to the P2SH20 lock
> `a914fc…6f87` (23 B), out1 is 149,774 sats P2PKH change (fee 226 ≈ 1.04 sat/B), verified
> via electrum. Driver: `apps/web/scripts/qv-browser-accept.mjs` (the m6 cross-session
> pattern; the artifacts at `scripts/.qv-accept/` — gitignored, on the VM) — every spend was
> pre-broadcast VM-gated by the store itself + chain-accepted + merkle-confirmed.

> **THE DRIVER LANDMINES (measured live, all in the committed driver):** the faucet claim shape
> is `{ ...challenge, nonce: String(nonce) }` — the `{ id, nonce }` shape draws "Invalid proof
> format" (the standing faucet-claim note, now fixed in the second inline copy); the door is
> the `<article>` — searching 'div,article' for a text-bearing element finds the page's outer
> wrapper FIRST and the click is a silent no-op; CSS `text-transform: uppercase` IS reflected
> in innerText (the standing landmine, re-hit: the waits must be case-insensitive — the
> plaque reads 'LIVE · IN-WALLET'); `el.closest('div')` returns the element ITSELF (use
> parentElement for the section); BigInt cannot cross the CDP evaluate boundary.

> **REMAINING: MAINNET (owner GO required — the profile is mainnet-enabled + the mainnet
> oracle txs are the byte-exact pins). Then v2 candidates:** CashToken vault holdings, the
> 2-sha256-midstate signing optimization (sign ~15 s today), multi-account indexes, and the
> vault migration path (re-keying an existing vault to fresh PQ keys).

**OPEN ITEMS TO CONFIRM NEXT SESSION (no guessing):** the pq-vault repo LICENSE (before
vendoring any code); the exact "scheme 100'" derivation (BIP32_DERIVATION.md); the escape's
exact authorization (HYBRID_AUDIT.md + the script source); whether `slhdsa128s.ts` is
browser-ready as-is (it powers their web app — likely, verify signing time in-browser);
the WC2 anchor-message format (only if we ever want their app as a second surface).

> **ALL FIVE ANSWERED 2026-12-11d** (see the 2026-12-11d CURRENT MISSION section above):
> LICENSE = ABSENT (clean-room confirmed, the X ask live); the derivation = read; the escape
> authorization = verified from source + chain (nothing weaker than the SLH-DSA check gates
> it); browser-readiness = proven by OUR OWN clean-room signer; WC2 = moot (no WC2 lane).

**The rest of the queue (unchanged):** the 2026-12-04 chipnet multi-wallet test mission
(the WizardConnect NULLFAIL re-verify first —
`docs/SESSION-HANDOFF-2026-12-04-CHIPNET-WALLET-TESTING.md`), the responsive UI pass,
mainnet multi6 (Hush F1 + owner GO), and the BN254 labeling pass (still owed, small).
(The Cauldron auto-swap is NO LONGER queued — it is the ACTIVE CURRENT MISSION, tranche A
shipped `be83577`.)

**THE DELIVERABLE.** The user-ordered full video demonstration of the multi6 pool
(Shielding → Transferring → Unshielding, CHIPNET ONLY — mainnet untouched) ran
end-to-end in ONE browser session, self-funded (send-tpusd `b26965ef…` 1,000 FT +
80k sats to A + faucet `99c9b8b1…` 250k, both @369242; the mint key still holds
~59.99M tPUSD + ample sats — `--amount 1000 --token-sats 80000 --bch 0` = the exact
DS shape). THE FOUR ACTIONS, all pre-broadcast VM-gated + confirmed: DS `9ca97473
b37662dfc15d2e98e1f68a36ae2ada32d986c7f5233512d5c01bdc58` @369255 · T `9cb1cc8c1a25
bad4827c24c392e4588010022d68bb0fd0d592f2a8c045b4f995` @369258 · E `84760f26a0b662
216308e2d1f05da63b35fb89e41f6877aa35b2793ce0085ce9` @369261 (300 FT cross-wallet
to B's dp `9ced63e7…`) · U `e1dd73f6d2c812f5eaa638d87ac736f7792bdcf8813eacc025b1d
49af8934de3` @369264 (300 FT paid out publicly). **The conservation ledger closed
EXACTLY as designed: In-pool BCH 9,000 (130k − 60k E-fee − 61k U-carve) + 400 FT
(1,000 − 300 E − 300 U).** THE VIDEO: `NOTES/m6-demo/m6-demo.mp4` (1024×900, 220
frames @ 8 fps, 27.5 s) + the 8 per-step screenshots + `acceptance.json` (hand-
written — the driver crashed at the ffmpeg step before its own JSON) — same on
the VM under `apps/web/scripts/.m6-accept/`. A backup 228-frame DS+T+E take lives
at `frames-demo-take1-dste` (the earlier attempt whose U hit the holdings bug).

**THE SCAN HOLDINGS FOLD (this session's product fix, PROVEN LIVE by the U).** The
U-after-T/E failed with "no <cat>… holdings leg at the pool tip": the scan tracked
the per-category H-locked holdings legs from the TIP TX ONLY — but T/E never touch
holdings, so the live leg sits at an EARLIER action's outpoint (verified against
Hush's own live matrix: their E `7a38fae1` 7in/8out emits NO holdings output and
their U `7e4ee58a` still spent their DS's leg). FIX (`multi6-scan.js`): a
spend-aware fold — initialize from the deploy's genesis legs, then per ordered
action FIRST delete any tracked leg whose outpoint appears among that action's
inputs, THEN merge the action's own H-locked fungible outputs (DS spawns a
category, DE re-emits bigger, U pays out publicly and drops it). TESTED: the full-
matrix spec unchanged (5/5) + a NEW truncated-matrix regression test (DS→T→E →
holdings 5,000 @ DS:8 — the Hush DS spawned 5,000, not 1,000: their U paid 1,000
out + re-emitted 4,000, their DE grew it to the 7,000 the full-matrix test pins).

**THE ONE OPEN BUG — the E's recipient packet exports 0** (B's import beat missing;
the transfer itself is confirmed). Facts: the unit U-test's outbox push PASSES
(10/10); the live E took the RECIPIENT branch (the final "400 FT" = 300-change +
100-U-remainder proves it) and its change-note recorded (the U spent it) — so the
saveNotes loop RAN, yet the outbox read empty. No exceptions logged. INSTRUMENTED
NOW: `multi6 saveNotes:` per-note HOLD/OUTBOX lines + `multi6 ADD_M6_OUTBOX:` —
the next funded run's console capture settles it. (Two adjacent suite-hygiene
finds while testing this: the persistedstate hydrate LEAKS state across "fresh"
pinia boots via jsdom localStorage — fixed with `localStorage.removeItem('vuex')`
in the wallet spec's beforeEach; and the pool module's `state` is a SHARED LITERAL
— nested arrays (m6Outbox etc.) are the same REFERENCE across store instances,
a pre-pinia relic, benign in prod (one store) — tests must assert on deltas.)

**THE RUN-RECIPE FIXES SHIPPED THIS SESSION (all in scripts/m6-browser-accept.mjs):**
· **The staging trap**: the proving assets were staged INSIDE `dist-vite/` — every
  `vite build` WIPED the 149 MB zkey and forced a CDN re-fetch (one died on
  undici's 5-min body-idle timeout, TypeError: terminated). FIXED: staging moved
  to PERSISTENT `scripts/.m6-accept/local-proving/` + a 3-attempt retry with a
  20-min deadline + the server maps `/local-proving/` onto it.
· **The restore race**: a fresh profile/ctx boots MAINNET and the restore's
  discovery scan (scanBranch) runs against the FLAKY mainnet Fulcrum sockets — a
  B-restore timed out live (ERR_SOCKET_NOT_CONNECTED through the whole 60 s
  dashboard wait). FIXED: restoreOn restructured — the chipnet toggle FIRST
  (guarded: only clicks when not already chipnet — a blind click toggles OFF a
  warm profile), THEN the restore (the discovery scans the healthy chipnet
  cluster).
· **The ffmpeg import**: `require('node:child_process')` inside the ESM driver
  (module-format crash at the assemble step) → a proper `import { spawnSync }`.
· **PERSISTENCE TRUTHS measured live**: the driver's between-step `gotoHash` is a
  HASH-ONLY navigation (no page reload — the pinia runtime carries the notes; a
  full demo needs NO persistence mid-run) AND chrome's localStorage leveldb is
  WIPED on every UNCLEAN chrome exit (SIGKILLs/parent crashes — the leveldb
  re-inits empty; data does NOT survive to a next chrome session). Consequence:
  ONE-SESSION runs are the correct pattern; single-class standalone resumptions
  lose the notes. The `pool.multi6Scan` omit fix (the persistedstate BigInt
  swallow) stays shipped + correct — it fixes writes WITHIN a session — and
  `pool.sealed` lands correctly in a live session's storage.
  **OWNER RULING 2026-12-11 — SUPERSEDES THE "ONE-SESSION" LINE ABOVE:**
  ONE-SESSION IS A HARNESS WORKAROUND, **NOT A PRODUCT PATTERN**. "We cannot
  expect the user to act in a single session — **EVERY ACTION MUST BE ABLE TO
  RESUME IN A NEW SESSION**" (shield Monday, unshield next week). The notes
  persistence (sealed → storage → unlockPool at boot) is the DESIGN for exactly
  this and a normally-closed browser KEEPS the storage (the wipe is the SIGKILL
  only) — so the requirement is achievable; the WORK ITEMS: (1) the driver must
  CLOSE CHROME GRACEFULLY (never SIGKILL between sessions) and the acceptance
  must be extended to run the matrix ACROSS SESSION BREAKS (DS in session 1 →
  clean close → T in session 2 → … → U in session 4 — each resuming from the
  persisted sealed notes; that is the acceptance that matches the requirement);
  (2) the owed unlockPool re-arm after a mid-session wallet RESTORE (fires at
  boot only today — a user loading an existing wallet into a fresh browser
  never gets their notes decrypted); (3) RESOLVED-BY-REMOVAL 2026-12-11 — the
  OWNER ORDERED "I WANT ONLY LOCALSTORAGE — remove ALL dependency on COOKIES;
  we DO NOT need to support *.nito.cash, ONLY nito.cash", and the cookie path
  is now GONE (executed + verified same day): the legacy branch (js-cookie,
  `.nito.cash` domain cookie, VITE_APP_TARGET === 'nito') was the ORIGINAL
  devs' cross-SUBDOMAIN sharing trick for defunct hosts (ipfs./nightly./
  versioned .nito.cash — their own founding comment at 99a226a) and carried
  the whole wallet state, seed included, auto-attached to every request to
  every *.nito.cash service (their own FIXME) — AND it was DEAD CODE in
  current production anyway (CI builds build-for-all = localStorage, verified
  ci.yml:46 + package.json:12). CHANGES: `src/store/index.js` (import + branch
  removed, localStorage-only buildStorage + the order documented in the
  comment), `src/App.vue` (the stale cookies note corrected — the nito http→
  https redirect LOGIC untouched), `apps/web/package.json` (the js-cookie@2.2.1
  DIRECT dep dropped; a transitive js-cookie@3.0.8 stays in the lockfile for
  other packages' internal use — no app code imports it), `pnpm-lock.yaml`
  regenerated on the VM (pnpm 11.21.0, nvm-node PATH) + synced back. VERIFIED:
  the 9 store spec files 86/86 pass on the VM + `vite build` clean (2,020
  modules) — joins the uncommitted queue. (4) the E-packet fix so B's RECEIVED
  notes also persist + re-unlock on B's next session.

**ALL FOUR WORK ITEMS COMPLETE + PROVEN LIVE (2026-12-11, the session after
  the ruling; commits 6523887 + da37579, both CI-green pushes):**
· (1)+(4) THE CROSS-SESSION ACCEPTANCE RAN GREEN END-TO-END — SIX separate
  Chrome sessions, a GRACEFUL CLOSE between every one, every action resuming
  from the PERSISTED SEALED NOTES: DS `f3eff18b…`@369700 + `cebda36e…`@369723
  → T `7e5dd344…`@369726 → E `a1c57ee4…`@369735 (3 packets exported) → BIMPORT
  (B holds 3 notes, "1000 FT 050b5934…" visible on B's panel) → U
  `83ebe47f…`@369744 → BCHECK (B resumed 3 notes, 3 unspent, sealed PRESENT).
  The full accumulated record: `scripts/.m6-accept/acceptance.json` (the
  children APPEND; the e-diagnosis run `e2392dca…`@369684 is in there too).
  Run: `node scripts/m6-browser-accept.mjs cross` — the parent spawns each
  class as its own full session (launch → restore → action → graceful close).
· (2) THE RESTORE RE-ARM SHIPPED (6523887): restoreWallet now resets the pool
  ONLY on a SEED CHANGE (a same-seed reconnect PRESERVES the notes — the
  ciphertext still decrypts) and ALWAYS re-dispatches pool/unlockPool (the
  module _sealKey re-derivation); 28 wallet-spec tests pin all three branches.
· THE ROOT CAUSES THE CROSS RUN FLUSHED OUT (four instrumented failures before
  the green — BOTH were HARNESS bugs, the store was sound all along):
  (a) THE EPHEMERAL CONTEXT: page A ran inside puppeteer
      `createBrowserContext()` — an ephemeral storage partition that DIED WITH
      THE CONTEXT AT EVERY CLOSE; nothing any acceptance session ever wrote
      reached the persistent chrome-profile (the demo's "persistence" was
      context-internal — a RELOAD keeps the context, a CLOSE does not).
      FIX: page A rides the browser's DEFAULT context (the persistent
      profile); B rides its own chrome-profile-B second instance (the old
      ephemeral ctxB could never persist a received note).
  (b) THE CDP REACTIVE-ARRAY READBACK: returning the store's m6Outbox (a Vue
      reactive proxy array) through page.evaluate serialized it as a NON-array
      → `Array.isArray` false → the "E: 0 recipient packets exported" that
      plagued the DEMO was this, NEVER a store bug (the in-page JSON read
      showed len 2, value "300", while the raw CDP return filtered to 0).
      FIX: JSON.stringify in-page, JSON.parse in-node. **THE E-PACKET "BUG" IS
      CLOSED** — the ADD_M6_OUTBOX push worked every time.
  HARNESS HARDENING (all measured live): the process-level
  uncaughtException/unhandledRejection hooks close BOTH browsers via CDP before
  exit (proven on a real crash mid-run — the leveldb-wiping external pkill is
  BANNED forever); gotoHash = domcontentloaded (networkidle2 NEVER settles on a
  booted wallet — 2 runs stalled 180 s) + one retry with a longer timeout (a
  load-induced hang, recovered live) + the 120 s mount-wait (the shared VM
  runs a PARALLEL TEAM's vitest — load 7.7 stalled boots; coordinate, don't
  fight); the LS-SPY (evaluateOnNewDocument journals every 'vuex' write —
  bytes + sealed + m6Outbox counts); the session-end persistence dump; cross
  children skip the in-session B-import (B receives in its OWN bimport session).
  STORE TELEMETRY: reseal logs 'sealed N notes (persisted at the next flush)' —
  a SYNCHRONOUS localStorage readback after commit('SET_SEALED') races pinia's
  BATCHED subscription flush and lies NOT-WRITTEN (measured: the session-end
  blob held the seal while the sync read said NOT-WRITTEN — the write-outcome
  probe belongs AFTER the flush, hence the driver's session-end dump).
· LANDMINES ADDED: a CDP-returned reactive array is NOT an array (stringify
  in-page, always); the pinia $subscribe flush is BATCHED (never read back
  synchronously to test a write); the ephemeral createBrowserContext vs the
  default persistent context; the pkill self-match exit-255 (kill + launch in
  SEPARATE ssh calls); EADDRINUSE (fuser -k 5412/tcp before EVERY launch).
· SUPERSEDED SAME DAY (the owner's follow-up ruling): "Hush's funding" was
  NEVER a requirement — the owner called it out ("if you can run against
  tPUSD and potentially tMUSD then there is NOTHING special about their
  token") and ORDERED: run everything on OUR mint + a courtesy-only note to
  Hush. EXECUTED + ALL GREEN (commits 0bcc00d + the tMUSD leg below):
  · THE FULL SIX-CLASS MATRIX against OUR tPUSD, cross-session pattern, all
    green: DS `45cf676e…`@369797 → DS2 `4fb76635…`@369799 → T `5c83b3e2…`@369801
    → E `2d500b87…`@369804 (4 packets to B) → BIMPORT (B: 7 notes) →
    U `31f81f00…`@369807 → **DE `4e033349…`@369811 (the first-ever DE run)** →
    BCHECK (B resumed 7 notes, 7 unspent).
  · THE REGISTRY FLIP IS COMMITTED (0bcc00d): chipnet-multi6
    walletProverCompatible: true + depCategory = OUR tPUSD (050b5934…) —
    the VM-only hack became the shipped reality; status 'live'. THE OLD
    "committed value stays Hush's" DISCIPLINE IS DEAD.
  · THE tMUSD CONFIRMATION (the owner's "ONLY thing to confirm": both tokens,
    same wallet): a SECOND self-minted stand-in `7940dbb1…` (100M supply,
    minted via the NEW scripts/mint-standin.mjs — the anchor+mint legs of
    deploy-pool.mjs extracted; the chipnet genesis-category rule: the
    category = the anchor tx's txid, NO field-range retry in multi6 — the
    category splits into TWO limbs catHi/catLo): DS 1,000 tMUSD `…`@369837 →
    T topup @369871 (the U's first attempt failed HONESTLY: "the U carve
    (61000) exceeds the in-pool BCH note (28000) — top up first") →
    U 300 tMUSD PUBLIC PAYOUT `…`@369879, VERIFIED ON CHAIN (300 FT of
    7940dbb1… at ba371fe2…:9). A's wallet held 27 unspent tPUSD notes
    ALONGSIDE the tMUSD notes through every session — BOTH TOKENS, ONE
    WALLET, ONE POOL (the multi6 generation's entire point: what needed two
    pools in the old generation lives in ONE tree here; a literal second
    POOL DEPLOYMENT would add nothing the multi-asset core doesn't prove).
  · THE HUSH COURTESY NOTES (results only, asks WITHDRAWN): the cross-session
    acceptance doc + the acceptance-complete doc (their repo,
    CROSS-SESSION-ACCEPTANCE-2026-12-11-NITO.md + MULTI6-ACCEPTANCE-COMPLETE-
    2026-12-11-NITO.md) — funding asks retracted, their mainnet-side items
    (the holdings audit, the F1 gate re-run) remain theirs, no Nito action
    pending.
  · The VM registry restored to the committed tPUSD value after the tMUSD
    leg (the VM tree == git again); the tMUSD category 7940dbb1… stays
    deployed on chipnet with ~700 in-pool + A's 300 public payout.
· The demo's `DEMO_SEQUENCE = ['ds','t','e','u']`, amounts ds 1000 / t 130000 /
  e 300 / u 300, typeSlow Ctrl+A-clear, the `status` mode, the pkill self-match
  (never put a literal chrome path in the same ssh command as the pkill),
  EADDRINUSE/SingletonLock cleanup — all as previously recorded.

**GIT/CI STATE — NOTHING COMMITTED YET.** Working tree (dev host):
`src/lib/pool/multi6-scan.js` (the fold), `tests/unit/pool-multi6-scan.spec.js`
(+1 test), `src/store/index.js` (the multi6Scan omit), `src/store/modules/pool.js`
(the reseal fix + the hunt debug + the saveNotes/ADD_M6_OUTBOX instrumentation),
`tests/unit/pool-multi6-wallet.spec.js` (+1 DS hunt-path test + the beforeEach
localStorage clear + the delta assertion), `scripts/m6-browser-accept.mjs` (the
demo mode + all the above fixes). **973/973 tests pass (108 files); the first
full coverage run read 87.83% statements vs the 88.9% ratchet** (the hunt-debug
lines were uncovered — the wallet spec only exercised the U, which has no
user-input leg) → the NEW DS-path test covers the hunt block; **the full
suite+coverage re-run WAS IN FLIGHT AT SESSION END — re-run it, confirm ≥88.9%
statements, then COMMIT (explicit paths, one task = one commit + push).** The
VM-only registry local flips (chipnet-multi6 `walletProverCompatible: true` +
`depCategory` → the self-funded `050b5934…`) stay UNCOMMITTED (the committed
depCategory stays Hush's `56f3a4e1…`).

**NEXT STEPS (in order):** (1) the full VM suite+coverage re-run → commit;
(2) DONE 2026-12-11 — the txids + acceptance + the HOLDINGS MODEL correction are
reported to Hush in their checkout:
`../hushyourmoney/docs/MULTI6-HOLDINGS-MODEL-REPORT-2026-12-11-NITO.md` (the ask:
they audit their own tooling for tip-based holdings reads; their funding ask for
the FULL acceptance — the ds2 + DE legs — remains open); (3) the E-packet diagnosis
on the next funded run (instrumented); (4) the owed app-level unlockPool-after-
restore fix + test; (5) the FULL six-class acceptance (ds → ds2 → t → e → u → de
against Hush's `56f3a4e1…` UTXOs) whenever their funding lands → THEN the
registry flip + commit decision.

## CURRENT MISSION (2026-12-10b, the DEMO-VIDEO session, halted mid-run by the owner) — 3 OF THE 4 BEATS CONFIRMED ON CHAIN TWICE (DS ✓ T ✓ E ✓); THE U (UNSHIELD) IS THE ONE MISSING BEAT; TWO CRITICAL APP BUGS FOUND (the persistedstate swallow FIXED-built-unproven, the unlockPool re-arm OWED); the run recipe is now PROVEN — attempt 10 completes it

**The order:** the full VIDEO demonstration of Shielding → Transferring → Unshielding on
CHIPNET ONLY (mainnet untouched — read-only). Hush's 3 funding UTXOs NEVER arrived (A's
address had 0 UTXOs / 0 history at session start), so the demo is SELF-FUNDED: the v2 mint
key `bchtest:qpt2lckk5ck5x7rwcnl6ucj6z0h9njm0pvy5nudg50` (.secrets/pusd-shielded-pool-chipnet-
mint.json, ~59.99M tPUSD of category 050b5934… left, at its token-UTXO change) feeds A via the
proven `scripts/send-tpusd.mjs` — it already has `--token-sats`: `--amount 1000 --token-sats
80000 --bch 0` = the EXACT DS UTXO shape (1,000 FT + 80k sats, one UTXO) — plus the standalone
`scripts/faucet-claim.mjs --address <A> --sats 250000` for the plain topup UTXO (faucet gives
up to 250k/claim, PoW seconds; the mint key itself needs faucet sats to send). The VM registry
`depCategory` is LOCALLY flipped to the self-funded tPUSD `050b5934bea9a7713e842371d8fb233b14f
5596b7339fcbf8c1c7dac58c504a9` (VM working tree ONLY — the dev-host registry.js is PRISTINE,
the committed value stays Hush's `56f3a4e1…`; the local acceptance flip `walletProverCompatible:
true /* LOCAL ACCEPTANCE FLIP */` on chipnet-multi6 also lives VM-side — neither is committed).
ffmpeg 7.0.2 static installed at `~/apps/ffmpeg/ffmpeg` (no root).

**The on-chain ledger (chipnet, all CONFIRMED; pool scan reads 17 actions):** SEVEN DS shields
across the attempts (`5a5d9b1e…`@368918, `5df95ab5…`@368954, `618eada8…`@369032, one @369081,
`4bebe22d…`@369071, `68bcbf04d3979f022505c551d78b7bf7e5b0e4a9641908db8851e0072082c91f`@369094,
one @369147); T `787c953cccdfa14932ac1e550ec8db7dcf6b29fa264b536f9ba9177aad6dc79f`@369096 +
`6a76354c3dcc34dadb4ac2dbf3eeacaca9e24a02fd79ca49f62905c81cef5d46`@369149 (each consumed the
plain 200k/250k UTXO, change ~10k); E `c82836a3545f23ceba30907ca97ca2c0bf610151b28b4acf87da6
97c60ca5dc0`@369100 + `7285f04d70b957997e7717521daacc6cbd4c36df3246b8cdb0f74c0d1c4e5683`@369151
(cross-wallet transfers to B's dp `9ced63e732e00920d53cbbdd1d144f17e7994b6259a728422c7203af
627d7783`). **THE U NEVER COMPLETED.** Every run's notes ([600,400,0-sentinel] per DS) were
LOST at boot to the persistence bugs below — 1,000 test FT burned into the pool per attempt
(cosmetic; we mint them). A currently holds only dust (19k DS-changes ×7, 10k T-changes) —
THE NEXT RUN NEEDS BOTH a fresh 1,000-FT UTXO (mint-key send) AND a fresh ≥250k plain UTXO
(faucet) at A `bchtest:qqntm6ckq9r87v47xsjwnddxqha4slm63v2u67zf0x`.

**THE DRIVER (scripts/m6-browser-accept.mjs) IS NOW PROVEN — the next-session run recipe:**
· `demo` mode = DS(1000) → T(130000) → E(300 to B) → U(300) — amounts sized so every in-note
  fits (DS 1000 → [600,400,0]; E 300 of the 600; U 300 of the 400; sentinel survives
  130k−60k−61k=9k) + full CDP-screencast video → frames in `.m6-accept/frames-frames-m6-demo`
  → ffmpeg assembles `.m6-accept/m6-demo.mp4` at the outro (~195 frames captured in the best
  run). Console capture on both pages; `M6_VIDEO=1` records single-class runs too.
· THE BETWEEN-STEP gotoHash RELOAD IS MANDATORY, including demo mode: the page's electrum
  sockets idle through each multi-minute confirm wait and a ZOMBIE socket hangs the next
  submit's scan FOREVER (attempt 1's silent T hang — no error, no rail, nothing).
· typeSlow MUST Ctrl+A-clear first: the form field CARRIES OVER between class switches —
  typing "130000" onto the DS's leftover "1000" made bchAmount 1000130000 and the hunt
  CORRECTLY refused it (THREE runs burned on this before the live dump `bch: 1000130000`
  exposed it).
· The deposit category is registry-driven (readDepCategory parses the registry source;
  M6_DEP overrides). The outbox read is Array.isArray-guarded. Persistent userDataDir
  `.m6-accept/chrome-profile` (B stays isolated via its ctxB browser context — the original
  design was right). restoreOn RE-DISPATCHES pool/unlockPool after the restore (bug #5 below).
· Session landmines: electrum ARRAY-param form `[addr, true]` returns truthy `{}` ALWAYS —
  use the variadic form `(addr, 'include_tokens')`; the electrum-cash client RESOLVES
  JSON-RPC errors as VALUES (resolve, not reject); rolldown (vite 8) rejects some
  acorn-valid syntax (a nested-ternary debug line broke the build while `node --check`
  passed) — always run the full vite build after touching sources; `pkill -f m6-browser-accept`
  MATCHES YOUR OWN ssh command — use the bracket trick `pkill -f "m6-browser-accep[t]"`;
  a crashed driver leaves 5412 held (fuser -k 5412/tcp) + the chrome profile SingletonLock
  (rm it) ; the driver's INLINE faucet claim is BROKEN ("Invalid proof format") — fund via the
  standalone faucet-claim.mjs out-of-band.

**TWO CRITICAL APP BUGS (the session's real product finds):**
1. **FIXED — BUILT, UNPROVEN: the persistedstate SILENT SWALLOW + multi6Scan's BigInts.**
   pinia-plugin-persistedstate's persistState wraps every write in try/catch and SWALLOWS
   serialization errors (debug off); the `multi6Scan` state carries raw BigInts (roots/
   float/holdings) — after the FIRST scan mutation EVERY localStorage write throws
   silently → `pool.sealed` NEVER lands → EVERY USER'S notes are lost on the next boot
   (four demo runs' notes died to exactly this). FIX: `'pool.multi6Scan'` added to the omit
   list in `src/store/index.js` (the scan is display-only, always re-run at mount/submit).
   **The VM dist rebuild was CUT OFF mid-command at the halt — re-verify the build, then
   VERIFY pool.sealed lands in localStorage DURING the next run before trusting it.**
2. **OWED (app-level): unlockPool is never re-armed after a wallet restore.** `main.js:63`
   dispatches pool/unlockPool at boot ONLY; with no persisted seed it no-ops (returns false)
   and NOTHING re-dispatches after Restore → `_sealKey` stays null → every reseal silently
   no-ops (a fresh-install user's received/created notes never seal until a reload). The
   driver works around it (restoreOn re-dispatches). THE APP FIX (dispatch unlockPool on the
   restore path) + a regression test is a MANDATORY follow-up commit.

**GIT STATE — NOTHING COMMITTED THIS SESSION.** The dev-host working tree carries:
`apps/web/scripts/m6-browser-accept.mjs` (demo mode + all driver fixes),
`apps/web/src/store/modules/pool.js` (the hunt's debug logging `multi6 hunt:` + the
multi6-saveNotes RESEAL fix — `await reseal({ commit, state })` after the SPEND_NOTE loop,
the gap that also lost notes), `apps/web/src/store/index.js` (the omit fix). The VM tree has
those + the registry depCategory/acceptance flips. **The suite has NOT run against these —
do NOT commit until the VM vitest suite passes.**

**ATTEMPT 10 — the staged completion (everything is in place, just execute):**
1. Re-verify/finish the VM build: `cd ~/apps/nito.cash/apps/web && ~/bin/node
   node_modules/vite/bin/vite.js build` (the omit fix must be in dist-vite).
2. Fund (each ~2-6 min to confirm; poll via the get_merkle loop): faucet 150k → mint key →
   `~/bin/node scripts/send-tpusd.mjs --secrets ~/apps/nito.cash/.secrets/pusd-shielded-pool-
   chipnet-mint.json --to bchtest:qqntm6ckq9r87v47xsjwnddxqha4slm63v2u67zf0x --amount 1000
   --token-sats 80000 --bch 0` → faucet 250k → A.
3. Wipe `scripts/.m6-accept/chrome-profile` + `frames-frames-m6-demo`, kill leftovers
   (`pkill -9 -f "m6-browser-accep[t]"; pkill -9 -f "chrome-portable/op[t]"; fuser -k
   5412/tcp; rm …/chrome-profile/Singleton*`), then launch DETACHED with a log:
   `M6_WALLETS=~/apps/nito.cash/.secrets/m6-acceptance-wallets.json CHROME_BIN=~/apps/
   chrome-portable/opt/google/chrome/chrome ~/bin/node scripts/m6-browser-accept.mjs demo
   > /tmp/m6-demo.log 2>&1 &` — ~40-60 min total (4 × (prove 30-130 s + confirm 2-6 min));
   poll `grep -a "BROADCAST\|CONFIRMED\|failed\|hunt\|packets\|imported\|video" /tmp/m6-demo.log`.
4. WATCH: pool.sealed lands in localStorage after the DS (the omit-fix proof), the E's
   recipient-packet delivery to B (the Array.isArray-guarded read), the U completes, the
   outro assembles `.m6-accept/m6-demo.mp4`.
5. Then: forward the txids + `scripts/.m6-accept/acceptance.json` to Hush; decide + commit the
   registry flip; commit the store fixes (omit + reseal + the hunt debug) with a passing VM
   suite; the app-level unlockPool fix + its test; fix or remove the driver's inline claim.

## CURRENT MISSION (2026-12-13, session end) — THE CLIENT RE-TARGET IS CODE-COMPLETE (A–E all shipped, 108 files / 972 tests CI-green); the mission is now OPERATIONAL: the electrum re-pin, the funding reply (address), THE BROWSER ACCEPTANCE, the registry flip

**The state:** Phases A–E ALL SHIPPED (commit chain `92efdb1` → `a704627` → `0e27b6d`/
`3c9edc3` → `d1b3f36`/`17d00c6` → `08d5f28`/`1b2cc94` → `55fe344` → `92b0ed5` →
`6581925` → **`c89620e`** → **`c744fe2`**, every commit CI-green). The last two tranches:
· **`c89620e` — tranche 3, THE STORE PATH + THE TWO-PASS SIGNING SEAM:**
  `multi6-userinput.js` (the user input rides INSIDE the action tx; the BCH sighash
  never covers unlocking CONTENT, so build-with-exact-size-placeholder (100 B =
  push(65-B sig+hashtype) + push(33-B pubkey) — Schnorr is fixed-length → the fee is
  byte-identical across passes) → `signP2pkhInput` in place → re-encode + re-txid);
  the shape's out-notes gained their **nk** (an OFF-commitment secret — the record must
  carry it or the note is unspendable); the orchestrator's `signUserInput` hook runs
  BETWEEN build and the VM gate; `scanPool`'s multi6 dispatch (the legacy carrier/
  mailbox scan does NOT apply — the multi6 carrier is the statement; `multi6Scan`
  state is DISPLAY-ONLY, submits ALWAYS re-scan); `submitMulti6Action` — fresh scan →
  shape (the class table + the sentinel rule) → witness → generateProof under the
  MULTI6 Worker-mirror assets → op → the class legs (the U's holdings/payout, the
  deposit's EXACTLY-pv user UTXO with the HD-key blank-buy pattern, the change sizing
  `sats − fee − bch − the DS's 1,000 spawned-dust` — their F1 fix honored) → the lib
  orchestrator → saveNotes. THE GOLD SPEC: a REAL DS action (the committed deposit-
  fixture proof over the byte-exact witness), built with the placeholder, SIGNED with
  a real wallet HD key, size-invariant, EVERY input — including the signed P2PKH user
  input — ACCEPTS on the bch-2026 VM in BOTH modes.
· **`c744fe2` — tranche 4, THE WALLET PANEL:** registry `depCategory` on both multi6
  entries (chipnet `56f3a4e1…` = the old single-asset BLS fungible now the deposit test
  asset; mainnet `2469acc5…` = the REAL PUSD); the store's E-class recipient seam
  (`recipientDeliveryPoint` → `ownerPubFromDeliveryPoint` → the shape's recipient
  note); **the store fixes found by the spec: the in-note wrapper maps the state note's
  `leafIndex` (was 'index' — a nonexistent field) + the recorded out-note carries its
  OWN `nf` (SPEND_NOTE matches on nf — a note without nf could never be spent again)**;
  WALLET.VUE — the multi6 panel: in-pool BCH as a FIRST-CLASS number (the sentinel
  notes: category limbs zero) + per-category token balances (DISPLAY-order hex), the
  fixed-fee line, the five-class picker (DS/DE/T/E/U) + per-class descriptions, the
  class form (T's input = BCH sats; the rest raw token units — category-agnostic, NOT
  the PUSD 2-decimal edge), E's recipient dp field, the registry gate (validation runs
  BEFORE the gate — only the dispatch is gated), the onStage rail, the mount warms the
  multi6 scan. THE WIRING GOLD SPEC (4 tests): a REAL U end-to-end through the store
  action, libs mocked at their boundary (the lib contract honored — saveNotes CALLED
  before resolve), asserting the in-notes flip spent BY THEIR REAL NULLIFIERS + the
  wallet's BCH remainder records (100k − 60k fee − 1k payout dust = 39,000) + every
  recorded out-note carries a verified nf.

**The session's new landmines (all spec-found, all fixed):** `BigInt('56f3a4e1…')`
throws — hex strings need the `0x` prefix (the registry's depCategoryHex → '0x' + hex);
`noteCommitmentMulti6(catHi, catLo, value, ownerPub, rho, r)` — the CATEGORY LIMBS COME
FIRST (my scan-mock called it value-first and the witness's leaf check caught it);
vitest `vi.mock` factories reference hoisted consts via **`vi.hoisted(() => …)`** or
they TDZ; **circomlibjs babyjub runs FINE in jsdom** — no carrier mock needed (the real
dp derivation + validation exercised in the spec); the lib-boundary mocks must HONOR
the contract (the orchestrator calls saveNotes before resolving — a naive
`vi.fn(async () => result)` silently skips every note-recording assertion).

**OUT:** the funding ask is DELIVERED (hushyourmoney `5dd5e54`,
docs/MULTI6-CHIPNET-FUNDING-ASK-2026-12-13-NITO.md): 3 pre-formed P2PKH UTXOs of
`56f3a4e1…` — 2×DS (1,000 FT EXACT + 80,000 sats each) + 1×DE (500 FT EXACT +
80,000 sats), to the acceptance wallet's first receiving address (we reply with the
address BEFORE their broadcast). The run that follows: **DS ×2 → T → E (cross-wallet)
→ U → DE through the browser UI** (each ~20s client proving + a block wait; the
NODE-POLL pattern per action — never a single long waitForFunction), txids forwarded
to Hush, then `walletProverCompatible` flips on `chipnet-multi6`.

**THE 2026-12-13 SECOND SESSION — the acceptance-prep tranche SHIPPED (`6482e3d`, CI-green):**
· **The acceptance wallets are generated + the ADDRESS IS OUT** (scripts/m6-derive-wallets.mjs — the app's exact derivation chain; the secrets OUTSIDE the repo at /Workspace/apecsdev/.secrets/multi6-acceptance-wallets.json, a copy on the VM at ~/apps/nito.cash/.secrets/): wallet A the ACTOR `bchtest:qqntm6ckq9r87v47xsjwnddxqha4slm63v2u67zf0x` (ALL THREE UTXOs fund this address — the reply doc is in the hushyourmoney funding thread, their `edbef80`), wallet B the E-RECIPIENT (dp `9ced63e7…`, no funding).
· **The out-of-band recipient seam (the store):** multi6 has NO mailbox (the carrier is the statement), so saveNotes now EXPORTS every recipient out-note as a full delivery packet (value/rho/r/nk/catHi/catLo + the on-chain cm + the REAL leaf position + the txid) → the other side imports via the SAME recordNote path the scan uses; RESET_POOL clears it; the wallet spec asserts the packet byte-exact. The product-level receive UX (QR/deep-link) remains a separate work item.
· **THE BROWSER-ACCEPTANCE HARNESS IS BUILT + SMOKE-TESTED LIVE** (`scripts/m6-browser-accept.mjs` — the role2-browser-accept pattern): the local-proving interception (wasm 2,585,771 B + zkey 149,842,507 B staged from the release, B4-pinned at load), restore A + the DERIVATION GUARD + the gate check (the VM build carries the LOCAL flip: `walletProverCompatible: true /* LOCAL ACCEPTANCE FLIP */` on chipnet-multi6 — NEVER commit until the run passes), restore B + read the dp, per-class funding PRE-CHECKS (the exact hunt predicates), the inline chipnet-faucet claim (PoW included) sized for BOTH carve reserves (E 60k + U 61k — the sentinel rule), the five-class runner + the confirmation polls + the E's packet delivery to B + the txid JSON. The `status` dry-run passes END-TO-END (A restored + address verified + the panel LIVE with the gate open + B's dp + the honest 0/2, 0/1 funding report).
· Driver landmines: the electrum EMPTY-ADDRESS response is a truthy `{}` (normalize with Array.isArray — `.then((u) => u || [])` is NOT enough); the toast-fade race needs the `__notifs` dispatch spy; the funding pre-check for DS#2 counts the REMAINING UTXO (the first DS spent the other).
· **THE RUN COMMAND (the moment the three UTXOs confirm):** on the VM, `cd ~/apps/nito.cash/apps/web && M6_WALLETS=~/apps/nito.cash/.secrets/m6-acceptance-wallets.json CHROME_BIN=~/apps/chrome-portable/opt/google/chrome/chrome ~/bin/node scripts/m6-browser-accept.mjs` (or `... status` for the funding report; single classes ds|ds2|t|e|u|de for resumed runs). Forward the txids + acceptance.json to Hush; then flip + COMMIT the registry flag.

**REMAINING (all operational, no client code):** (1) RESOLVED 2026-12-13 — the
electrum WSS health-check: ALL FIVE PINS ARE HEALTHY + IN SYNC (a raw-WSS probe:
chipnet.bch.ninja:50004 + chipnet.imaginary.cash:50004 both at height 368,837, the
mainnet trio at 981,155; version 1.5 accepted everywhere). NO RE-PIN: the earlier
":50004 degraded / use 50002" note was transient + a PORT-CLASS confusion — 50002 is
raw TCP (node-probe-only); the BROWSER wallet speaks WSS and 50004 is the only usable
port, and it works. The acceptance runs on the current pins; (2) generate the
acceptance wallet fresh in the browser → reply the
address in the funding thread; (3) THE BROWSER ACCEPTANCE (the portable Chrome on the
apecsdev VM, the role2-browser-accept pattern: a puppeteer/CDP driver over the built
dist, ACCEPT_* envs not needed — the UI drives everything); (4) the registry flip +
the release record; (5) then the QUEUED 2026-12-04 chipnet multi-wallet mission, the
Concierge Earn display refresh, and (optional) the mainnet read-only decode spec (the
probe's checks as fixtures — mainnet BUILD constants are delivered + verified if we
ever want the mainnet action path).

## CURRENT MISSION (2026-12-10, session end) — THE MULTI-ASSET FEE-FROM-POOL GENERATION: the ceremony FROZEN (b841114), MY PHASE-2 SLOT 1 EXECUTED + VERIFIED; next: Hush slot 2 → the owner slot 3 final → the §5.2 client re-target

**The generation (owner order 2026-12-09, hushyourmoney `112b4b5`):** the operator-pinned
supply model is CONDEMNED — the answer is REMOVAL: PUSD + ANY fungible CashToken + a BCH
sentinel, ONE tree, the category hidden INSIDE the note commitment, ALL fees carved from
the actor's own in-pool BCH INSIDE the proof, TRANSFER = zero user inputs/outputs, single
tx per action, NOTHING consumable per action (no blanks, no machine, no mint after
genesis). The 2026-12-09 single-machine mission below is DEAD (superseded by removal);
the deployed single-asset BLS pool keeps running on the completed chain's assets until
the new generation's rehearsal + cutover.

**The freeze (hushyourmoney `b841114` — all pins verified on the ceremony VPS BEFORE my
slot):** circuit `e37d1f66…` (+ include `a618d7638c76ce9d539c018e44f1c60efbde851a7846b42d0e4a9ef19d509256`),
r1cs `cdf21e18…` @ **216,868 constraints** (216,870 < 262,144, margin 45,274 — CHEAPER
than the single-asset circuit it replaces: 247,128 → 216,868), wasm `8efdc1e0…`, witness
oracle **9/9** (5 honest incl. the fee-carved zero-user-IO transfer + 4 rejected attack
classes), setup zkey `pool-multi6_bls_0000.zkey` 149,840,796 B `50d91a6e…` ("ZKey Ok!"),
slot-1 challenge `d2c1f7ee…988ab566`. The PACKED 242-B actionHash layout is PUBLISHED
(nf0‖nf1‖cm0‖cm1‖cm2‖depCatHi(16)‖depCatLo(16)‖pvAbs(8)‖pvSign(1)‖bchAbs(8)‖bchSign(1)‖newRoot
→ SHA256 → 253-bit truncate; pusd-shielded-pool `e7bdd16` fixtures + generator).

**MY SLOT 1 — EXECUTED + VERIFIED 2026-12-10** (ceremony VPS `/root/bls-test`, snarkjs
0.7.6, node v22.23.5; entropy run-time /dev/urandom via stdin pipe — never file/argv/
published, unset after; script + log `nito-multi6-p2-slot1.{sh,log}`):
· Contribution Hash `5739aded 681f6c64 20adad4a 260626ba / ef47c08d 1af1ca59 df0f6faf
  a0b3c5c2 / d782b05f 97d2f8b1 18b392d1 5d470c6e / b58755d8 f9ee296c 9054b197 cde5bc4f`
· Output `/root/bls-test/build_multi/pool-multi6_bls_0001.zkey` sha256
  `081a88ca7dace0d54ee96c39da2afb02beb9a2d2fcafa257bf3d3d8520be8290`
· Self-verify: `zkey verify` r1cs+pot18 → **"ZKey Ok!"** (contribution #1 hash matches; the
  circuit-hash block embeds the pinned challenge byte-exact). SLOT 2 (Hush) runs onto
  0001; slot 3 = THE OWNER, personally, final; then VK export + the M2-class release.

**Prep shipped this session (both CI-green):** the t=7 Poseidon(6) client port (`e13170f` —
constants 3/5 byte-verified + the 7 tranche added from `2af6929`; `poseidon-bls.js`
tables 3/5/7; the python-oracle vectors pinned in `pool-bls-crypto.spec.js`; VM 100
files / 925 tests rc=0, coverage 89.75% stmts / 91.79% lines) + the §8 mirror nit CLOSED
(`dbf5a6a`, Worker `6c4a764c` — `our-bls-deployed.fixtures.json` `ccc31c26…`,
`fixtures-bls12381-deployed.tar.gz` `40edd036…`, `SHA256SUMS` all serve 200 byte-exact).

**THE CHAIN CLOSED + THE POOL IS LIVE + OUR REVIEW APPROVED + PHASE A SHIPPED (all
2026-12-10, second session):** slots 2 (Hush `6b20838e…`) + 3 (the owner personally
`408978bb…`) ran → final zkey 149,842,507 B `f58b336d…` → the M2 release
`role2-proving-assets-multi6-bls12381-v1` (VK `2dead7ee…`, fixtures `0c7a9a6d…` — five
REAL proofs, groth16-verified OK! ×5 + a tampered control rejected). The MULTI6 POOL
IS DEPLOYED + CONFIRMED on chipnet: category/anchor `7593befd…` → mint `aac655c9…` →
deploy `d5e33ce2…` at block 367,758 (Dec 9 21:40:45 UTC — the confirmation war ended
before the handoff was read). MY INTEGRATION-HANDOFF REVIEW (hushyourmoney `90a1818`):
APPROVED — every pin verified (the raw deploy decoded on chain: program locking
`aa20509f…` on outs 1-3, walkA `aa209d16…` :4, walkB `aa208204…` :5, H-float
`aa20059b…` :6, the state NFT `:0` mutable with commitment `9748c184…5627b43` == our
spec's genesis commitment; MY OWN re-run of pool-build-multi6.mjs with
POOL_CATEGORY_DISPLAY=7593befd… produced a BYTE-IDENTICAL build record — program
7,563 B `e855d7ec…`, R 170 B `b9ddea23…`; red team 68/68, sweep 64/64 read + tallied).
Nits relayed: the handoff's size/fee swap (55,617 B / 55,517 sats), the stale
pending-confirmation status, the sweep kind-tally labels (36/16/12 vs prose 38/13/13),
and MY finding: chipnet electrum 50004 (our networks.js pins) currently serves
dead/empty sessions — their tooling uses port 50002, which WORKS (health-check both
before the browser acceptance).

**SHIPPED (both CI-green):** `e21f78c` the Worker mirror re-pin (all five MULTI6 assets
serve at prover.nito.cash — the manifest under SHA256SUMS-multi6; Worker `967ea4b4`);
`92efdb1` the client re-target PHASE A — `notes-multi6.js` (Poseidon(6)/t7 note
commitments, the packed 242-B actionHash with newRoot as the 12th OFF-WIRE field,
the BCH sentinel, categoryLimbs) reproducing ALL FIVE release fixtures'
[merkleRoot, actionHash] BYTE-EXACT (the fixtures pair committed at
tests/fixtures/pool/), the prover.js MULTI6 constants + B4 pins (28→34), the pin +
crypto specs (VM 101 files / 932 tests rc=0, coverage 89.80/91.83).

**NEXT (the re-target, phases B-E):** (B) the vendored program protocol — port
bench-multi6's script.mjs/walk-scripts/hlock family (the 7,563-B program's unlockings
+ both-mode VM gate; the category-dependence landmine: the deployed family is
`e855d7ec…`, reproduce via POOL_CATEGORY_DISPLAY=7593befd…); (C) the envelope builder
— the class dispatch (transfer/multi2 7-in, unshield/DS/topup 8-in, DE 9-in; inputs
0-6 FIXED [prog0,prog1,prog2,state,walkA,walkB,BCH-float]), the 210-B carrier writer
(prefix 6a 4c d2, newRoot OFF-WIRE riding out1's commitment), the dcLo‖dcHi category
byte order; (D) the witness builder per gen-our-fixtures-multi6.mjs (appendIndex +
appendSiblings dense-shape, assignOut/tokenSlot/bchSlot one-hot) + the scan decode
(state read = newRoot(32)‖finalNullRoot(32) from out1, per-category holdings + float
tracking; the op state shape at /root/bls-test/bls-pool-multi6-state.json); (E) the
store + Wallet.vue flows (the in-pool BCH balance as a first-class number — fees draw
it down; NO fee input, NO lock tx, NO signature on transfers) + the §6 browser
acceptance AFTER Hush's on-chain matrix fires. FULL HANDOFF:
docs/SESSION-HANDOFF-2026-12-10-MULTI6-REVIEW-AND-RETARGET.md — read it FIRST next
session. The 2026-12-04 chipnet multi-wallet mission stays QUEUED behind this one.

## CURRENT MISSION (2026-12-09, FINAL — HISTORY, superseded by the removal ruling above) — the client port COMPLETE; the mission = THE SINGLE PERMISSIONLESS VENDING MACHINE: Hush deploys + loads it, we wire the wallet buyer port, the §8 acceptance buys its blanks FROM THE MACHINE, then the registry flip

**The arc (2026-12-06 → 12-09):** the EF's BN254 warning → the migration dossier shipped
(`../hushyourmoney` `83ae1a5`) → the 3-slot ceremony EXECUTED both phases (Nito → Hush →
the user personally; my slots: PoT `9367595a…`/`e9879a4f…`, zkey `9bcfce11…`/`e603513e…` —
records in the ceremony package §8) → Hush deployed the BLS pool on chipnet + confirmed
the full lifecycle → my review APPROVED it (`9f49db1`; F1 since RESOLVED their side — the
deployed-build gates re-run green, their `c9065e3`/`43dc390`) → the client port phases 1+2
(`ab33325`, `e10a21b`) → **the port COMPLETED (`37ec75b`, 2026-12-09): the scan decode +
the on-chain nullSet validation, the prove-first orchestrator (oracle-pinned BYTE-EXACT
vs the regenerated live ops), the store branch, the assets release + the LIVE Worker
mirror, the BN254 labeling pass. 100 files / 922 tests / coverage 89.00% stmts /
90.95% lines — CI-green, deployed.**

**The client port state (all oracle-pinned vs the LIVE txs):** the crypto core
(`poseidon-bls.js`/`notes-bls.js`/`nullset-smt.js`) reproduces the zh ladder, the note
commitments (== the live carrier limbs), the tree roots, the byte-exact nullifier-SMT
siblings, the 4 walks, and the actionHash (== publicSignals[1]); the vendored bench
(`src/lib/pool/bls/`) reproduces ALL SIX unlockings byte-exact; `buildBlsAction`
**regenerates the whole confirmed unshield txid `42d2d655…`**; `buildBlsLock` reproduces
the live lock outputs (2 sat/B). The scan reproduces the Hush state file EXACTLY (the
9 leaves, the 6 nullSet keys, the root, the balance 600); `buildBlsWitness` reproduces
the REGENERATED transfer/unshield circuit inputs EVERY FIELD. The release
`role2-proving-assets-bls12381-v1` is SHIPPED + the prover.nito.cash mirror is
byte-exact LIVE (zkey 757882be… streams 168.5 MB in ~15 s, CORS *).

**NEXT SESSION'S MISSION — THE SINGLE PERMISSIONLESS VENDING MACHINE (the user's FINAL
order 2026-12-09, verbatim in effect: ONE machine, permissionless, EVERYONE uses the same
one, we do NOT need our own — nothing else until this is sorted):** handoff v4
`../hushyourmoney/docs/CHIPNET-FULL-SETUP-HANDOFF-2026-12-09-NITO.md` is the complete,
final ask (it SUPERSEDES v1–v3 ENTIRELY — the self-deployment, our own machine, the blank
tranches, the born-permissionless guard build, and the 1M-FT faucet are ALL DEAD; the ops
key `bchtest:qz5n5ryk…` is demoted to a plain test wallet). THEIR FOUR ITEMS: (1) deploy
THE machine (the published 18/18 chain-proven blank-vending covenant re-pinned to category
`56f3a4e1…`, their payment P2PKH, price 1,000 sats); (2) LOAD it (their 58 + fresh guard
batches as stock — their stated position "we simply want to issue new blanks" IS the
operator's whole job: batches → machine; buyers self-serve forever after — no signature,
no daemon, no uptime); (3) SEND the machine descriptor (locking hex, redeem hex, price,
pinned P2PKH, load txids — ONE message, the only fact we need); (4) transfer 5,000 FT to
wallet A `bchtest:qzzu85xn…` (the machine vends blanks only; the SHIELD needs tPUSD;
sats = the public chipnet faucet, nobody's ask). OUR THREE ITEMS the moment the descriptor
lands: (5) the wallet buyer port (the blanks.js pattern for BLS: the machine-locking
recognizer, the on-chain stock display, the held-blank "actions remaining" inventory, the
purchase builder with the source-drift refusal + the both-mode VM pre-broadcast gate — the
blank-buy.mjs discipline); (6) the §8 acceptance WITH BLANKS BOUGHT FROM THE MACHINE in
the wallet UI (SHIELD → TRANSFER → UNSHIELD → the txids to Hush); (7) the registry flip
(`chipnet-pusd-role2-bls12381` → `walletProverCompatible: true` / `status: 'live'`).
RECORDED CONTEXT: their M1 (the mirror) is RESOLVED (the bytes were live + byte-exact all
along — zkey 757882be… full-hash-verified; the 404s were the ceremony-package underscore
spellings, now served by Worker 0fc6abb6 / commit dabb92f; legacy pool4_final.zkey = the
deliberate chipnet v3.1 BN254 pool pin). THE CONSENSUS TRUTH (why the machine is the design
correct answer): per-category minting is a single-operator power on every LIVE category
(the minting NFT sits inside the immortal guard — consensus physics, the same on mainnet
v4h where WE are the operator); the machine is what makes ACQUISITION permissionless —
proven live on chain (the stranger's self-service buys bc2c326e + 49b184f5, blocks
345,664/666, the only signature in each buy tx the buyer's own). Read
`docs/SESSION-HANDOFF-2026-12-09-BLS12-381-ACCEPTANCE.md` FIRST (the updated runbook +
the landmines), with `docs/SESSION-HANDOFF-2026-12-08-BLS12-381-CLIENT-PORT.md` §1/§4 for
the verified facts. The 2026-12-04 chipnet multi-wallet mission (the WizardConnect NULLFAIL
re-verify etc.) remains QUEUED behind this one.

## CURRENT MISSION (2026-12-04, session end) — UI/UX pass + MetaMask v1 shipped; NEXT: the CHIPNET MULTI-WALLET TEST (history)

**Session record (all CI-green + live on nito.cash, commit chain `ffdb8f3` → `541327f` →
`03c6644` → `d5542ad` → `9e4a859` → `cf20309` → `f246fea`):**
- **BCH Blaze 2026 FULLY RETIRED** (`ffdb8f3`): every reference removed repo-wide (apps/blaze
  deleted incl. deck.pdf; BlazeBanner + its specs; CI's blaze-dist artifact + the
  nitocash-blaze deploy step; README/demo links) AND the `nitocash-blaze` Cloudflare Pages
  project DELETED via the API (the custom domain had to be detached first); blaze.nito.cash
  is dead (403, no owning project). Also pinned the timing-marginal 'renders each wallet
  surface' spec to 60s (it needs 24.5s under full coverage on 4-core hosts).
- **The first-run Backup dialog M3 conformance** (`541327f`): title case ('Backup Your
  Wallet') + the 8dp dialog action-row gap (the legacy flush-double join was an M3
  violation; same fix for Import's No/Yes row).
- **The app shell did not hold its width** (`03c6644`): body is the desktop-frame CENTERING
  FLEX ROW, so #app (the mount) is a flex ITEM whose auto width is CONTENT-BASED — the whole
  app shrink-to-fit to each view's intrinsic width (History ~316px, Dashboard ~414px).
  One-line fix: `#app { width: 100% }` in tailwind.css @layer base. Lesson recorded: the
  dev host's stale scripts/.baseline PNGs got rsynced OVER the VM's fresh baseline (40% fake
  drift) — dev-host copies deleted; the baseline lives on the VM ONLY and is never synced.
- **The network-switch toast stuck forever** (`d5542ad`): the whole root state persists,
  INCLUDING the system toasts (nm 5s / em 7s) — the reload killed the dismiss timer but the
  re-hydrated text resurrected with no timer. Fix: `system.nm`/`system.em` (+ the whole
  `metamask` module) joined the persist omit list. New spec pins it (system-persist.spec.js).
- **MetaMask (EIP-1193) integration v1** (`9e4a859`): the app is now an EIP-1193 CLIENT —
  new store module (src/store/modules/metamask.js: detection single+multi-injection,
  connect, live accountsChanged/chainChanged/disconnect events, app-side disconnect;
  SESSION-ONLY — never persisted) + the pure lib (src/lib/ethereum.js: formatEth BigInt
  math, chainName, shortAddress) + Settings → Wallet → 'CONNECT METAMASK (ETHEREUM)'.
  ZERO new dependencies (raw window.ethereum, no ethers).
- **Stablecoin decisions** (`cf20309`): USDCx (Aleo) ADOPTED as the 2nd privacy stablecoin rail
  (complementary — see the roadmap note above); WalletConnect v2 explicitly DEFERRED.
- **Receive QR + the dead (info) button + 'Connect your wallet' MetaMask option** (`f246fea`):
  the QR generator emits a white PLATE path + STROKED black modules — the legacy path-fill
  override darkened the PLATE to var(--bg) → black-on-black in dark mode; now the NATIVE
  black-on-white renders in BOTH themes as a rounded white card. The (info) button was wired
  to a COMMENTED-OUT stale 'help me!' IOTA-era placeholder — rebuilt as the REAL Help dialog
  (Receiving / Privacy / the shielded pool / Backups / network) and wired through Header.
  **CIRCULAR-IMPORT TRAP (empirically isolated against the built bundle): the naive
  '@/components' index import for Help made it resolve to undefined ONLY in the production
  bundle (Header evaluates before the index reaches the Help export) — the popup silently
  never rendered; the unit suite's init order MASKED it. Fixed with the direct-path import
  (./popups/Help.vue). ALWAYS direct-path imports for header/popup children.** The
  WizardConnect modal's not-connected state gained 'Or connect with — MetaMask (Ethereum)'
  (not-detected / connect / connected, SHARING the metamask store with Settings); the
  Dashboard tile subtitle reads 'WizardConnect | CashConnect | MetaMask'. The wizard-row
  computeds are null-safe (store-less mounts render as not-installed).

**THE NEXT MISSION — the CHIPNET MULTI-WALLET TEST (the user's directive, 2026-12-04):**
test the VARIOUS WALLETS on Chipnet using MULTIPLE DEVICES and SELF-GENERATED CashTokens.
Full handoff: `docs/SESSION-HANDOFF-2026-12-04-CHIPNET-WALLET-TESTING.md` — read it FIRST
next session. It carries the complete test matrix (nito.cash itself, the WizardConnect BCH
wallets — Selene/Paytaca/Cashonize — and the MetaMask surfaces), the chipnet tooling
recipes (the faucet claim, the tPUSD stand-in funding, self-minting fresh CashTokens), the
E2E demo wallets, and the KNOWN BLOCKER to re-verify first: the wallet-side WizardConnect
signature NULLFAIL (Cashonize + Paytaca — a sighash preimage/context mismatch, NOT an
algorithm problem; the field-diff recipe is in the handoff).

## CURRENT MISSION (2026-12-01) — THE PUSD DISPLAY/UX PASS + THE LIVE RECOVERY (COMPLETE)

**THE 2-DECIMAL PUSD DISPLAY IS LIVE** (the user's order: PUSD is a 2-decimal
stablecoin, 1 PUSD = 100 raw base units). NEW `src/lib/pusd.js` is the ONLY
conversion edge: `formatPusd` (base → "0.95", locale-grouped, exactly 2
decimals) + `parsePusd` ("12.5" → 1250n; rejects >2 decimals/garbage/zero).
Every surface renders through it — Wallet.vue (shieldedBalance, the note list,
both pusdBalance sites, the form: 'Amount (PUSD)', inputmode decimal,
validation 'up to 2 decimals', pusdNote 'ParyonUSD - 2 decimals'), both
Dashboard tiles. The store + pool math stay in RAW BigInt base units
end-to-end. Commit `1c72213`.

**THE MULTI-NOTE SELF-DELIVERY IS LIVE** (`5f27d2f`): deliverTransferNote was
`.find` (the FIRST dp-matching out-note) — the 3-out pools mint SEVERAL notes
to one dp (the deposit 40/30/30 split, a transfer's change pair) and the
un-delivered siblings orphaned on any wallet restore (the 57-PUSD split
siblings). Now `.filter` — one packet + outbox entry per matching note, all
committed first, then published.

**THE "Check for incoming PUSD" BUTTON IS LIVE** (`e07c8b9`): the passive scan
only ran on mount/route-arrival; a recipient sitting on the panel never
re-scanned. The button re-dispatches the same single-flight pool/scanPool with
a busy state + a one-line report.

**THE FRESH-RESTORE SPENT-NOTE FIX IS LIVE** (`6bfc3d3` — the replay trap):
detectSpent ran on state.notes ONLY — EMPTY on a fresh restore's first scan
(the mailbox notes record only AFTER the lib scan) — so every received note
entered the store unspent, including notes a later on-chain action had spent.
Measured live: A's run-7 "2" note (spent by the run-7 transfer acdd681f, its
nf1) surfaced UNSPENT post-restore and the unshield died at the walk: "pool
smt: walk B does not fold to midRoot — the key is already spent (replay)".
The merged check (notes + received) fixes it on the FIRST scan —
state-dump-verified live on production (the "2" now records spent:true).

**THE MAINNET MACHINE RESTOCKED** (we operate the mainnet v4h pool —
state `~/cov/role2-pool4-state.mainnet-v4h.json`, operator key
`~/.secrets/mainnet-demo-cycle.json` on the VM): the guarded batch
`6471fb0f…` (16 blanks THROUGH the guard, h979528) + the load `57243890f…`
(16 into `aa2073ad…`). A bought 4 total (2 for the deposit+unshield chain,
`67f6bd98…`/`a52e14fe…`/`efdf670c…`/`0e58d911…`); ~12 remain.

**THE LIVE RECOVERY (the user's swap request) — COMPLETE, ALL CONFIRMED:**
A's spendable post-fix = ONE note (38) — the pool needs TWO in-notes, so:
(1) DEPOSIT 0.05 `255ff64f…` h979822 (phantom in-notes; creates [2,1,2],
all three delivered — the multi-note fix's first live proof);
(2) UNSHIELD 0.40 `e38356d6…` h979824 (in-notes [38,2] — THE WALK ACCEPTED
with the spent-note fix; out3 = the 40-FT payout; the pool H balance
217 → 222 → 182 exactly);
(3) the plain send `b14e443a…` h979830: **0.40 PUSD + 60,000 sats gas → the
user's address** (out0 locking byte-verified; 23,598 sats change to A).
THE HONEST LEDGER: recovered 0.40 of the ~1.45 arc total; ~0.95 permanently
lost (dead-session note secrets — the pre-fix deposits + the un-published
split siblings); B's 0.02 left in the pool (recovery costs more in sats than
it is worth); A keeps 0.03 shielded dust (notes [1,2] of the deposit).

**THE FRESH-WALLET RECEIVE WALKTHROUGH: STAGED, AWAITING THE USER.** They now
HOLD the PUSD + gas at their own address — the natural next step is THEIR OWN
shield (Buy 2 blanks from the panel → Shield) + a cross-wallet transfer.
The send tooling for any future plain sends: `.send-pusd.mjs` (gitignored
scratch — the byte-order lesson: electrum txid hex is DISPLAY order,
`hexToBin(u.tx_hash)` needs NO `.reverse()` for libauth outpoints; the token
input's sourceOutput MUST carry the token prefix or the input NULLFAILs).

**Commit chain this session:** `1c72213` (decimals) → `5f27d2f` (multi-note)
→ `0b93b21` (the stale registry/display pins — master had been red since the
v4h wiring) → `939408f` (the unhandled-rejection CI killer — attach the
rejection handler BEFORE `runAllTimersAsync`) → `e07c8b9` (the check-incoming
button) → `6bfc3d3` (the spent-note fix). All CI-green + deployed.

## Vue 3 Migration (phased) — A–C and E DONE; Phase D in progress

Plan: **Vue 3 + Vite + Pinia + vue-router 4 + vue-i18n 11 + Vitest + Tailwind v4**, executed in
verifiable phases. A (toolchain bridge), B (runtime flip + Vite as production), B-half-2 (Pinia),
C (Vitest), and E (legacy removal) are **done and live**. Phase D is in progress (dedicated
section below).

- **Phase B (done) — runtime flip + Vite as the production build.** `vue@3.5.43`,
  `vue-router@4.6.4` (`createWebHashHistory`), `vue-i18n@11.4.14` (`legacy: true`), error
  reporting via `@sentry/vue` -> GlitchTip (`Sentry.init({ app })`, see `src/plugins/glitchtip.js`). `vue-svgicon` replaced by
  `src/plugins/svgicon.js` (global `<svgicon>`) + `src/compiled-icons/register.js` shim
  (generated `compiled-icons/*.js` re-point at the shim; the `<svgicon>` call sites are
  unchanged). `vite.config.js`: `@vitejs/plugin-vue` + `vite-plugin-node-polyfills`
  (`Buffer`/`process`/`global` for Ledger and Node-style deps); it still shims `process.env`
  for the Vuex-shaped store + `App.vue`. Output: `apps/web/dist-vite/`; CI uploads it,
  Cloudflare Pages deploys it.
- **Phase B-half-2 (done) — Vuex → Pinia via a compatibility layer.** A single Pinia store
  (`defineStore('main')`, `apps/web/src/store/index.js`) whose `state()` is the union of each
  module's `state` under its module key; a **`StoreCompatPlugin`** builds a Vuex-shaped
  **facade** over it — `state.<module>.<key>`, `getters['<module>/<name>']`, `dispatch`/`commit`
  with namespaced + `{ root: true }` + local resolution — so the **50 store sub-files and 12
  components are unchanged** (same `(state, getters, rootState, rootGetters)` /
  `({commit, dispatch})` signatures and `mapGetters/mapActions/mapState` calls). Components'
  `import { ... } from 'vuex'` is **aliased to `src/store/vuex-shim.js`** (exact-match regex
  `/^vuex$/` in `vite.config.js` + `vitest.config.js`). The facade is cached on
  **`globalThis.__nito_store_facade__`** (NOT a module `let`) because Vitest/Vite can load
  `@/store` in more than one realm; built idempotently by `ensureStoreFacade(useStore())` in
  `main.js`. Persistence is `pinia-plugin-persistedstate@4.7.1` replicating the original
  `vuex-persistedstate` exactly (key `vuex`, JSON, `nito`→secure `.nito.cash` cookie, else
  localStorage). `system` is the GLOBAL (non-namespaced) module — namespacing is detected via
  `namespaced === true`. Live action/mutation lookup lets tests stub actions through the facade
  (`Import.spec.js` pattern). An idiomatic-Pinia rewrite (dropping the shim) remains optional
  cleanup, not required for correctness.
- **Phase C (done) — Vitest.** 41 suites / 373 tests on Vitest `@5.0.4` + `@vue/test-utils@2.5.1`
  (jsdom, `vitest.config.js`); coverage (JS + Vue SFCs) lcov → `apps/web/coverage/lcov.info`, 90% line gate. VTU v2
  conventions: `props` (not `propsData`), `exists()`, `global.{plugins,stubs}`,
  `findAllComponents`, `vi.fn/mock`; popup specs un-stub `Popup` via `global.stubs`
  (shallowMount stubs a `Popup` parent and drops its slot).
- **Phase D — CSS → Tailwind. IN PROGRESS** — see the dedicated section below.
- **Phase E (done) — legacy toolchain removed.** `vue.config.js`, `babel.config.js`,
  `jest.config.js`, the Babel plugins, `@vue/cli-*`, the eslint-6 stack, `@vue/test-utils@1`,
  `vuex`, and `core-js` are all gone; lint uses eslint 9 flat config
  (`apps/web/eslint.config.js`).

> **Runtime-verification method (used for Phase B):** `puppeteer-core` + system `/usr/bin/google-chrome`
> against a locally-served `dist-vite/`, asserting `#app` mounts with zero `pageerror`s and that splash/
> setup/settings render their `<svgicon>`s. Reusable; see commit `3914c66` / `bf408db` history.

> **Env note (this dev box):** the host has **no IPv6 route**, and pnpm/npm (Node fetch/undici)
> prefer IPv6 and hang. Workaround used for installs: run a **Node-based pnpm 11** with
> `NODE_OPTIONS="--require ~/.local/force-ipv4.cjs"` (a preload forcing `dns.lookup` family=4).
> The default `~/.bun/bin/pnpm` is bun-bundled and ignores `NODE_OPTIONS`; use the nvm Node
> (`~/.nvm/versions/node/v24.18.1/bin`) + `node ~/.local/pnpm11-dist/package/bin/pnpm.cjs`.
> CI/Cloudflare have working IPv6/IPv4 and are unaffected.

## Phase D — CSS → Tailwind (COMPLETE — superseded by the M3 MAKEOVER below)

Component-by-component conversion of scoped/global CSS to Tailwind utilities. **Verified
pixel-perfect after every batch** with the visual harness (below); **1:1 logic parity required**
(preserve `display` values, state/marker classes, media-query behavior — not just "looks the same").

**Theming (`@theme inline`)** — `apps/web/src/assets/tailwind.css`. The app themes via **47 CSS
custom properties** redefined under `.app.dark` (133 `var(--*)` usages). A naive conversion to
static colors would freeze the theme. The `@theme inline` block maps each token to its `var(--*)`
reference (`--color-primary: var(--primary)`, `--color-fg: var(--fg)`, `--color-input-border`, …),
so utilities like `bg-primary` / `text-fg` / `border-input-border` resolve through the variables and
follow the runtime theme switch. `inline` is required (substitutes the `var()` reference instead of
copying a resolved value). Do NOT add `--font-sans` to `@theme` (it changes preflight's default
font). Custom variants: `@custom-variant short (max-height:600px)` (10× reused) and `xs-mobile
(max-width:520px)`; one-off device queries use arbitrary variants.

**Cascade-layer rule (the crux)** — Tailwind v4 emits utilities in `@layer utilities`; App.vue's
global stylesheet must NOT be unlayered or it always beats utilities. Setup that works (commit
`af333be`):
1. App.vue's global `<style>` is wrapped in `@layer base { … }` (utilities can now override it).
2. `src/assets/tailwind.css` is imported **FIRST in `main.js`** (before App.vue), so preflight lands
   earlier in `@layer base` than App.vue's globals — App.vue's own rules (global `h6`, `footer`, …)
   then win same-specificity ties against preflight, preserving the original rendering.
3. `hr { border: 0 }` added to App.vue: preflight's `hr{border-top}` otherwise leaks through (the `*`
   reset loses to `hr` on specificity once both are in `base`).
- Caveat: `text-xs` sets `font-size` AND `line-height`; use `text-[12px]` when the original only set
  `font-size`. Arbitrary values (`p-5`=20px, `rounded-t-[20px]`) map cleanly otherwise.

**Visual-regression harness** — `apps/web/scripts/visual-baseline.mjs` (dev-only; baseline PNGs are
gitignored). Run from `apps/web`:
```bash
timeout 160 node_modules/.bin/vite build && node scripts/visual-baseline.mjs capture   # baseline
# …edit a component…
timeout 160 node_modules/.bin/vite build && node scripts/visual-baseline.mjs compare   # 0.000% required
```
It serves `dist-vite/`, screenshots 6 routes (setup/dashboard/send/receive/history/settings) ×
light/dark in headless Chrome, and pixel-diffs (pixelmatch, threshold 0.1, max 0.1% drift). Made
deterministic by: aborting every non-`127.0.0.1:5400` request (ticker/balances render as empty),
disabling CSS animations, stubbing `requestAnimationFrame`, and navigating **directly** to each route
(Splash's 3s `router.replace` timer is never cleared on `beforeDestroy` and would otherwise hijack
navigation). Dark mode toggles `document.body.classList` only (matches `Settings.vue` real behavior).
Re-capture the baseline whenever the committed CSS intentionally changes.

**Footer.vue (done)** — first conversion. Root `<footer>` collides with the global `footer` rule, so
the layer fix was a prerequisite. Preserved `display:flex` (non-tooltip) vs `display:block` (tooltip)
and the `tooltip` marker class (its unit test asserts it). Popup footers (`Transaction.vue`, etc.)
still inherit the global `footer{padding:20px}` base — that global rule stays until every consumer is
converted.

**Batches 1–3 (done)** — B1: `Modal.vue` (fully-conditional `hideHeader` height), `Animation.vue`,
`Notification.vue` (`@:click` typo preserved); Spinner kept as plain CSS (its `@keyframes` + 8
`nth-child` rules are genuinely CSS territory). B2: `Tabs.vue` (`flex` nav + `before:` underline with
a fully-conditional `active`/width ternary). B3: `Button.vue` + `Address`/`Dropdown`/`Toggle` inputs.
Button's base + 7 variants + the `max-height:600px` override + hovers moved to a fully-conditional
`buttonClasses` computed (`classObject` markers kept; ONLY the `button.double + button.double` sibling
stays as scoped CSS — a sibling relationship genuinely needs CSS). Dropdown (self-contained scoped
styles) + Toggle (`.toggle.disabled .knob.active` override via an `active && !disabled` knob
conditional) converted. Interactive states not exercised by the harness (Dropdown open menu, Toggle
knob) were verified with a computed-style probe. **Still open:** App.vue's global `input, textarea`
base rule (4 consumers: Amount, Address, Send, Spend) + `Amount.vue` + the views/popups — deferred to
a dedicated follow-up that converts all consumers together.


## 2026-11-14 UI/Infra Session Record (post-hackathon history)

**The 2026 hackathon submission was fully RETIRED from the repo + infra on
2026-12-01** (the user's order — the event is over): the submission package,
its CI deploy steps, the banner component and its Pages project +
custom domain are all GONE (the exact names survive in git history). The
record below is kept for the NON-submission engineering history
(WizardConnect, Lottie, Fulcrum, the screen review).

**Shipped in the 2026-11-14 sessions (all pushed, CI green, prod verified):**
- UI facelift batch: contrast overhaul (WCAG-audited, tokens `--fg-muted`/
  `--warning-text`, dark `--primary` darkened), Splash →
  animated Lottie rocketman (faithful SVG conversion via
  `apps/web/scripts/convert-rocketman.mjs` — 0.64% pixel diff vs the
  original SVG; Setup hero uses the same animation), `.app` scrollable
  (vertical), deep-link QR fix (watch `immediate: true`).
- **FIXED — every app Lottie was silently dead since the Vite migration**:
  dynamic JSON imports hand lottie-web a frozen namespace; its data mutation
  throws. `Animation.vue` unwraps `.default`.
- Mainnet Fulcrum cluster = 3 verified-alive servers (imaginary.cash ×2,
  blackie.c3-soft.com; dead bch.loping.net REMOVED; quorum 2-of-3).
  `FulcrumCluster.request()` is self-healing: idempotent connect() sweep
  before every dispatch + one full reconnect-retry (the electrum client does
  NOT auto-connect on request).

**WizardConnect (external-wallet payments) — dapp side COMPLETE & verified;
blocked on the WALLET-SIDE signers.** The full flow works end-to-end except
the final broadcast: connect ✓ → xpubs ✓ → address derivation ✓ → UTXO scan
✓ (both chains, indexes 0–19 — wallets rotate deposit addresses) → fee ✓ →
tx build ✓ → wire serialization ✓ (tx as HEX + sourceOutputs in the TAGGED
extended-JSON form `<Uint8Array: 0x…>` / `<bigint: Nn>` — the zod schema
also accepts bare hex, but Cashonize's signer parses with its OWN
parseExtendedJson, which needs the tags) → published to relays ✓ → wallet
signs ✓ → response matched ✓. The wallet's signature then FAILS consensus
(NULLFAIL): **Cashonize AND Paytaca sign P2PKH inputs with 64-byte
Schnorr-format signatures that verify under neither ECDSA nor Schnorr over
any plausible preimage** (verified offline vs real chain data — see NOTES
rounds 7–11 + the sigcheck/sigsweep scripts' methodology). This is a
wallet-ecosystem bug, NOT a dapp bug. The user will contact wallet support
the week of 2026-11-17; candidate fixes: upstream report (evidence pack
ready in NOTES), Selene wallet, or a Paytaca/Cashonize fix.

**CORRECTION (2026-11-15, session 20): the round-16 root-cause statement
("P2PKH consensus requires ECDSA/DER") is WRONG.** Schnorr signatures ARE
consensus-valid in plain OP_CHECKSIG on BCH (enabled by the 2019-05
upgrade; still in the current VMs — libauth CHANGELOG:255 +
`instruction-sets/common/crypto.js` opCheckSig's 64-byte branch, used by
bch-2023 and inherited by bch-2025). Verified empirically: the app's OWN
signer (`crypto.js` signP2pkhInput, Schnorr + SIGHASH_ALL|FORKID) verified
TRUE in `createVirtualMachineBCH2023(true)` (vm.verify = true) — so the
"proven on-chain via a live chipnet broadcast" AGENTS claim is consistent.
Consequence: the Cashonize/Paytaca NULLFAIL must be a PREIMAGE/CONTEXT
mismatch (the wallet signs bytes that differ from the broadcast tx's
sighash preimage), not an invalid algorithm. Before filing the upstream
report, field-diff the wallet's returned signedTransaction hex against the
dapp's unsigned bytes (inputs order/count/sequence, locktime, version,
values) — the sigcheck/sigsweep methodology already covers this.

## Screen/function review COMPLETE (2026-11-15, session 20) — P0/P1 fixed + verified

Full review found the app silently bricked since the Vue 3 migration:
- **ALL `<Button>` clicks were dead** (commit 3914c66): `emits: ['click']`
  declared but never emitted → filtered from attrs fallthrough → all 34
  call sites inert (incl. Setup's create-wallet). Removed + regression test.
- **Vue 3 ignores `beforeDestroy`** (5 files): Splash's 3s timer hijacked
  routes after in-app navigation (the old "modal invisible" race), Send's
  camera and Receive's Fulcrum subscriptions never cleaned up → renamed
  `beforeUnmount` everywhere.
- **Send was dead beyond the buttons**: lowercase `unit: 'bits'` never
  matched sendCrypto's uppercase table (every send → "Send amount is too
  small"); the Amount unit dropdown never propagated; `currentBalance`
  guard referenced a nonexistent computed; `sendState` was never driven
  (spinner/done unreachable); invalid receiver failed silently mid-send;
  the fee FIXME (selection vs recomputed fee) was honored.
- History fiat was $0.00 for every tx (marketPrice never fetched); dark
  mode was unreachable (toggle had no handler AND getDarkMode read a
  nonexistent `system.state.dm` — now persisted in `profile.f.dm`);
  destroy() leaked pool.sealed/leaves (now reset via pool/resetPool).
- Verified: apecsdev VM — 129/129 tests + clean vite build + bundle lacks
  the emits declaration; blackhost VPS — headless-Chrome click-through
  (splash → create wallet → switcher → dashboard → send → dark-mode toggle
  → receive → WC deep-link modal; zero functional pageerrors). Commit
  `160e850`.
- P2 review items ALSO completed (same session): Earn's interest interval
  now cleared on unmount; Spend's paste flow completed (parses → Concierge
  popup shows the parsed outputs → confirm prefills Send via `?to=`);
  Transaction popup explorer link is network-aware (chaingraph.cash, was
  hardcoded explorer.bitcoin.com); Popup/Transaction escape handlers are
  now add/removeEventListener (the `document.onkeydown` assignments
  clobbered each other); activateAccounts/activateInputs are documented
  no-ops (they threw on any dispatch); Setup `?scan=` now routes to Send
  (dead 'pay' route) and Send calls initScanData + prefills `?to=`;
  **currency selector is functional** (Dropdown now emits `select`,
  profile.fc persists it, getBalance/History/Amount read it — previously
  the Dropdown never notified its parent AND getBalance hardcoded 'USD');
  **notifications toggle is functional** (persisted flag `f.bn`, requests
  browser permission on enable, openConn spawns a browser notification on
  incoming payments while the tab is hidden; "restart Spark" copy fixed);
  **real backup path exists** — Settings → Wallet → Create SeedVault opens
  a popup with the wallet's 24-word BIP39 recovery phrase (copy button).
- Verified (final): apecsdev — 130/130 tests + clean build; blackhost —
  extended headless-Chrome smoke incl. SeedVault popup, currency switch
  to EUR, notifications toggle; zero pageerrors. Pushed → CI deploys.
- Debug instrumentation is LIVE in the WC flow (funded-UTXO set, unsigned
  hex, signed hex + hash console logs) — remove once the wallet signing is
  fixed. Any new code reading a binding must sit BELOW its declaration (two
  separate self-referential TDZ bugs bit this flow; both prod-only).
- The screen/function review agenda is COMPLETE (see the section above);
  the visual-baseline harness + the overlap auditor + the contrast auditor
  remain the QA gates for future UI work.


## Concierge Desk MOCKUP (2026-11-22) — CashFusion + P2P-over-Nostr

`#/concierge` now opens a **hotel-style front desk** instead of the old placeholder Lobby. The
tabs are **`['Desk','Persona','Earn','Spend']`** (`Concierge.vue`); the Desk component stays
`views/Concierge/Lobby.vue` so imports/routes are unchanged. The Desk is the Guest Services
landing with three doors: **01 Quantumroot** (developer preview), **02 CashFusion** (Nostr only,
mock), **03 CashShuffle** (protocol live, opt-in relay). The Persona tab is **CashAccounts v2**:
the CashCode card is live (master-seed derivation, Fulcrum RPA scan), the CashID card is live
(challenge → tweaked-key signature), the registration card previews the 40-B Identity NFT
commitment + the profile OP_RETURN, and Register / Nostr remain "Soon" (the compiled covenant
artifact + the VM gate). Earn is the Vault Desk (shielded-pool dossier + Hush ceremony + the
local interest counter); Spend is the Courier Desk (the real paste-drop + the shielded-addresses
dossier + CoinJoin).

**It is a MOCKUP.** Nothing contacts a relay, coordinator or chain; the only side effects are
local `displayNotification` toasts. Every figure is transcribed from published research:

- **Canonical research source: `https://hushyourmoney.com/research/cashfusion`** (topic 02 of the
  5-topic hub; anchors `#six-phases`, `#gate-evidence`, `#boundary`).
- `/research/nostr-fusion` was **retired** by hushyourmoney commit `7b7c417` (608-line page
  deleted, 301 → `/research/cashfusion`, `web/nuxt.config.ts:94`). The local dev server on
  `http://127.0.0.1:3100` serves the CURRENT tree and 301s; **production was still serving the
  old standalone page (HTTP 200) on 2026-11-22** — i.e. production lagged origin there. Do not
  cite the standalone URL as canonical. `/research/nostr-relay` is **404** (it never existed).
- Numbers on the desk (verified byte-identical in the merged page, grep counts ≥1): 5-party
  G3 `10 in / 10 out · 1,760 B · fee 5,000 sats · 10/10 signatures`; 7-party `14/14`; chipnet
  G2b `428 B · 2,000 sats ≈ 4.7 sat/B`; G1 relays `damus.io + nos.lol` (1/2 connected); 80 ms
  publish pacing; MIN_PARTICIPANTS=5; kind-22230 discovery design-only; NIP-42 AUTH missing;
  **G4 (mainnet opt-in beta) NOT built**.
- In-wallet truth: no fusion/Nostr client exists. The only CashFusion mention in `apps/web/src`
  is the `(f) Fusion` ACCOUNT STATUS CODE (`store/modules/wallets/actions/createWallet.js:19`)
  and the TOR TODO at `:34-36`.

**The demo round** ("Request a round") is a fully local timed simulation: 900 ms "asking" →
peers seat one per 400 ms (5 = the design floor; the first/lowest pubkey tags itself
coordinator) → six phases tick at 1300 ms → settles with the measured G3 numbers →
"Reset the demo". `requestState`: `null → 'asking' → 'round' → 'done'`; `roundPhase` starts at
**−1**, so settling needs **7** ticks (−1 → 6). All three timers (`roundTimer`, `peerTimer`,
`phaseTimer`) are cleared in `beforeUnmount` AND `resetRound`.

### THE FLEX-SHRINK COLLAPSE (bit twice — read before adding sections)

The desk `<main>` is a **fixed-height flex column** (`h-[calc(100vh-58px-65px)]` +
`overflow-y-auto`). When its content overflows, flex-shrink squishes the children — and any
child with `overflow-hidden` collapses to its **automatic minimum size of ZERO**. Measured: the
brass plaque and the round table rendered at **2px** (borders only), were invisible, and
`scrollIntoView` could never reach them, which silently produced duplicate screenshots.
**Every direct child section of that `<main>` that uses `overflow-hidden` needs `shrink-0`.**
Post-fix the round table measures 421px (header 54 + seating 116 + phases 249).

### Verification notes for UI work here

- `scripts/visual-baseline.mjs` needs a **system Chrome**. The `apecsdev` VM HAS one since
  2026-11-22 — a **portable, no-root install** (`sudo` there needs a password):
  `wget https://dl.google.com/linux/direct/google-chrome-stable_current_amd64.deb` →
  `dpkg -x google-chrome-stable_current_amd64.deb ~/apps/chrome-portable` → binary
  `~/apps/chrome-portable/opt/google/chrome/chrome` (verified 158.0.8127.36, `ldd` reports
  no missing libs on elementary OS 8; the harness already passes `--no-sandbox`). Run the
  gate ON the VM: `pnpm build && cd apps/web &&
  CHROME_BIN=~/apps/chrome-portable/opt/google/chrome/chrome node scripts/visual-baseline.mjs
  capture|compare`. Baseline re-captured 2026-11-22 (22 PNGs, all 11 routes × light/dark)
  after the Desk/Earn/Spend redesigns; `blackhost` still has no Chrome.
  The dev host also has `/usr/bin/google-chrome`; the cross-machine recipe still works:
  **build on the VM**, rsync `apps/web/dist-vite/` back, then drive it locally with
  `puppeteer-core` (present in `apps/web/node_modules`) against a tiny static server —
  a static serve + browser run, **not** a build, so the no-build-on-this-host rule is respected.
- **CSS `text-transform: uppercase` IS reflected in `innerText`.** Screenshot/DOM probes must
  match case-insensitively ("TONIGHT'S ITINERARY" vs "Tonight") or they silently miss sections.
- `document.querySelector('main')` grabs **Notification.vue's `<main>`** first, not the view's.
  Select by content: `[...document.querySelectorAll('main')].find(m => m.innerText.includes(...))`.
- **`scrollIntoView` did not move the scroll container** here; set `main.scrollTop` directly
  (relative to `getBoundingClientRect().top`) and confirm with `document.elementFromPoint`.
- The `Button` stub in tests must declare + render its **`label` PROP** — the real Button
  renders `label`, not slot content, so a slot-only stub shows no button text.

### Demo artifacts (gitignored, local only)

`NOTES/concierge-desk-demo/` — 10 screenshots (phone light/dark × desk/dossier/round/settled
+ one 1280×900 desktop), `README.md` (click-through script + sources), and `serve.mjs`
(`node NOTES/concierge-desk-demo/serve.mjs <distDir> 5493` → `http://127.0.0.1:5493/#/concierge`).
`NOTES` is gitignored (`.gitignore:25`), so these never ship. Live demo: `https://nito.cash/#/concierge`.

### Concurrent-session hazard (2026-11-22)

Other workstreams commit to this same checkout (a `pool/carrier.js` + `pool-carrier.spec.js`
feature landed mid-session as `07cf5f2` / `60c92ca`). **Stage explicit paths only** — never
`git add -A` / `git commit -a` — and re-read `git status` right before committing. `git fetch`
before pushing; a push can be rejected because the other session moved `master`.

## Concierge Earn + Spend MOCKUPs (2026-11-22) — Vault Desk + Courier Desk

The two placeholder tabs are now hotel-style mockups too, under the same contract as the Desk:
every figure is transcribed from published research, nothing contacts a relay/coordinator/chain,
the only side effects are local `displayNotification` toasts, Tailwind-only, `shrink-0` on every
`overflow-hidden` child of the fixed-height flex `<main>`. With the Desk covering topic 02, the
three tabs now transcribe the whole 5-topic hushyourmoney research hub:
Desk = 02 · Earn = 01a + 05 · Spend = 03 + 04.

- **Earn — The Vault Desk** (`views/Concierge/Earn.vue`, suite doors `01a` + `05`): plaque +
  house rules; suite 01a "The Shielded Pool" (status `Chipnet · mainnet demo`) opens the **vault
  ledger** dossier — itinerary SHIELD → TRANSFER → UNSHIELD (all `Confirmed`; 3 chained
  transfers in ONE block 329764), house register (183,472 / 186,007 multi-asset constraints,
  2 public inputs, 35,626 B verifier, 26/26 red-team rejections, 16.967 s proof,
  ~36.8–37.8 KB pool op), DO NOT DISTURB (1-of-1 demo-grade mainnet matrix, no audits yet,
  per-category conservation, no network-layer coverage), "In this wallet" wiring state (note
  library + seal wired; shield/transfer/unshield UI pending), canonical links
  `/research/shielded-pool` + `#evidence`; suite 05 "The Hush Ceremony" (`In design`) links to
  `https://hushyourmoney.com/ceremony` (that page marks its own monitor figures `[demo]`).
  **Preserved verbatim:** the interest counter (`interestInterval` 100 ms, cleared in
  `beforeUnmount`), `interestCore`/`interestRunning`, `addFunds`/`withdrawFunds` (console.log
  kept; mockup toast ADDED), `isInvested`. The placeholder DeFi figures ("4.73%", "$914.20")
  were REPLACED; the counter stays as the honest "house counter" local demo.
- **Spend — The Courier Desk** (`views/Concierge/Spend.vue`, suite doors `03` + `04`): the REAL
  paste-drop (payment processor) stays front and centre — every `handlePastedNote` debug log
  preserved; suites 03 "Shielded Addresses" (`External survey`) opens the **dossier** (scheme rows
  — scan/spend keys `m/44'/145'/0'/2'/…`, tweak `c = SHA256( SHA256(ECDH_x) ‖ outpoint )`,
  `P_stealth = B + c·G`, the scan loop — plus the "where it meets the pool" design direction
  and the topic-1773 report link) and 04 "CoinJoin" (`Live on BCH`) links to `/research/coinjoin`.
  **Preserved verbatim:** the whole paste flow (popup, `acceptNote` → Send `?to=`),
  `shopping`/`giving` (console.log kept; mockup toast ADDED), `hasFunds`, `loadAdvancedSpending`,
  both getter mappings.
- Tests: `tests/unit/concierge-earn-spend.spec.js` — 18 specs (45 suites / 424 tests total,
  91.2% lines) pinning rendering, data-model transcriptions, ledger/dossier toggles, tone maps,
  the preserved interest-counter timer (fake timers: ticks while mounted, stops on unmount) and
  the full paste flow (valid note → popup → Send prefilled; unparseable → error action; no
  address → no navigation). Verified on the apecsdev VM (build + `vitest run --coverage` green)
  + a headless-Chrome DOM probe of the built bundle (34/34 content assertions, ZERO page errors).
- The `TAB_CLICK` screenshots in `scripts/visual-baseline.mjs` (concierge-earn / concierge-spend)
  still switch tabs by button text — the tab names are unchanged, so no harness edit was needed.

### Suite flakes (2026-11-22 carry-over, status)

- `lib-misc.spec.js > lib/bch/discovery > is bounded by DISCOVERY_MAX_BATCHES` does 200 real
  HD derivations (~7.3 s alone) and timed out at the 20 s default under parallel load on the VM.
  Fixed with a **60 s per-test timeout** (`it(..., 60000)` — zero logic change). Passes in
  isolation, on CI, and in the full VM run.
- The `EnvironmentTeardownError: [vitest-worker]: Closing rpc while "onUserConsoleLog" was
  pending` (from `components-misc.spec.js`, one occurrence) remains **environmental** — not
  app code, passes in isolation and on CI; do not chase it in app sources. **CORRECTION
  2026-12-12 (commit `4b3565f`)**: the RELATED trace in the same window — `Amount.vue:165
  Proxy.created` + `getTicker.js:29` rejections — was a REAL app leak (the created-hook ticker
  await with no catch) that became a CI-killer when it fired while the run was open: 1244/1244
  tests green + 2 unhandled rejections → the job red, the Pages deploy skipped. Fixed with the
  History.vue try/catch pattern + a zero-unhandled-rejections regression pin; an unhandled
  rejection fails the whole vitest run no matter the test count.
- `pool-carrier.spec.js` (3 failures on one 2026-11-22 VM sync, passed on CI at `60c92ca`)
  did **NOT recur**: 16/16 in isolation + in the full VM suite on the current tree.
- CI-only flake (2026-11-22, resolved): the pool-builder's 5-fixture byte-exact sweep (5 × ~4-8 s
  of noble-curves pairing math) crowded the 2-core CI runner and tripped the DISCOVERY test above.
  Fixed by PINNING the test to fixture 0 (the verified vectors generator) — commit 6197668, CI green.
  Keep heavy multi-second crypto tests off full-suite parallel paths; the ~37 KB noble bn254
  witness computation is the heaviest thing in the suite.


---

## ARCHIVED 2026-12-16 (the owner's lean-AGENTS order — the operational file now carries ONLY the live state + the standing rules)

### The Ledger integration — the FULL v1/v1.1 dossier (the live state stays in AGENTS.md)

## Ledger Integration (V1 SHIPPED 2026-12-11 — the FULL integration, the Sidecoin port)

Ledger hardware-wallet support is a FULL FEATURE: connect + derive + balance + verify-on-device
+ on-device signing + broadcast, listed among the CONNECT options (the owner's order: alongside
WizardConnect + WalletConnect v2 + MetaMask).

**THE REFERENCE** (the owner's pointer): the Sidecoin team's production-tested implementation at
`../sidecoin/apps/wallet/src/hardware/` — their transport strategy (WebHID FIRST — the interface
Ledger Live uses; WebUSB only as the no-WebHID fallback), the "Ledger Live must be CLOSED" UX
errors, the in-flight guards, and the disconnect hygiene are carried over; their segwit/PSBT
signing is replaced by the BCH specialization (their product signs BTC-style txs).

**The shipped architecture** (mirrors `store/modules/metamask.js` — session store + connect
rows sharing it):
- `src/lib/hardware/types.js` — the pure helpers: `ledgerAccountPath` (mainnet `m/44'/145'/0'/0/N`;
  chipnet `m/44'/1'/0'/0/N` — Ledger's TESTNET apps follow the testnet coin-type convention,
  same as Ledger Live), `pathForDevice` (the old-style API takes NO `m/` prefix),
  `lockingForAddress` (libauth `.bytecode`), `buildOutputScriptHex` (the sidecoin serializer),
  `txidOfHex`, `formatBchSats`, `hardwareTransportSupported` (WebHID/WebUSB presence).
- `src/lib/hardware/ledger.js` — `LedgerHardwareWallet` (the adapter): WebHID-first transport,
  `BtcOld` + `splitTransaction` from `@ledgerhq/hw-app-btc/lib/*` (the BCH device apps are
  OLD-STYLE — the new app-bitcoin-new PSBT flow does NOT apply to BCH),
  `getWalletPublicKey(path, { format: 'cashaddr' })` for addresses, and
  `createPaymentTransaction({ inputs, associatedKeysets, changePath, outputScriptHex,
  additionals: ['abc'] })` for signing — the SDK sets `useBip143` and the BCH app computes the
  BIP143 SIGHASH_ALL|FORKID digest ON DEVICE; the returned tx carries ECDSA-DER scriptSigs
  (consensus-valid for BCH P2PKH alongside 64-byte Schnorr since the 2019 upgrade). Every
  input needs its RAW previous tx (old-style trusted inputs) — the send builder fetches them
  from Fulcrum. In-flight guards + the full disconnect hygiene.
- `src/lib/hardware/ledger-send.js` — the plain-BCH send flow: Fulcrum `getUtxosWithTokens`
  → tokenless-only selection (largest-first, fee-grows-with-inputs two-pass), raw txs per
  input, on-device sign, Fulcrum broadcast. v1 scope: PLAIN BCH only — token-bearing UTXOs
  are never selected (a CashToken-aware Ledger send is a v2).
- `src/lib/hardware/index.js` — the barrel + `makeWallet('ledger')` factory (the multi-vendor
  seam: Trezor/OneKey slot in beside it) + `hardwareTransportSupported` re-export.
- `src/store/modules/ledger.js` — the SESSION store (the metamask pattern): transport-support
  init at every boot (`App.vue` dispatches `ledger/init`), `connect` (device address + balance),
  `verifyOnDevice`, `refreshBalance` (Fulcrum `getBalance`), `sendBch`, `disconnect` (closes the
  transport). SESSION-ONLY: `persist.omit` carries the whole `ledger` key (a USB device cannot
  survive a reload; a persisted "connected" would resurrect a phantom session). The adapter
  is a LAZY dynamic-import chunk — the Ledger SDK stays OUT of the main bundle until connect.
- **The connect surfaces** (all sharing the one store): the WizardConnect modal's "Or connect
  with" section gains the **Ledger (BCH)** row (not-supported → connect → the connected pill,
  the MetaMask row's exact contract); Settings → Wallet gains the **CONNECT LEDGER (BCH)**
  section — the panel with the address + balance + **Verify on Device** (the anti-exfil receive
  confirmation) + **the on-device send panel** (recipient + BCH amount → sign → broadcast →
  the txid line); the Dashboard tile subtitle reads "WizardConnect | CashConnect | MetaMask |
  Ledger".
- `Advanced.vue`'s dev button now rides the SAME module (its ad-hoc static
  `@ledgerhq/hw-app-btc` import is GONE — the main bundle no longer carries the SDK at all;
  the 99.5 KB SDK+adapter ships as the lazy `ledger-*.js` chunk loaded only on connect).

**Deps**: `@ledgerhq/hw-app-btc@11.6.0` + `@ledgerhq/hw-transport-webusb@6.35.0` (both
pre-existing) + **NEW `@ledgerhq/hw-transport-webhid@6.36.0`** (the owner-cleared install;
lockfile regenerated on the VM, frozen-verified).

**Tests** (shipped WITH the feature — the coverage ratchet): `lib-hardware-ledger.spec.js`
(path/locking/varint/serializer byte-exact vectors; the txid edge pinned against a REAL chipnet
txid/hex pair fetched from chain — 3221e712…; the adapter's device-call shapes incl. the
`additionals: ['abc']` + the change-dust drop; the transport fallback order; the Ledger-Live
UX errors; the send builder), `ledger-store.spec.js` (the module incl. the chipnet path branch
+ the SESSION-ONLY persist-omit via the real persistedstate plugin), `wizard-connect-ledger.spec.js`
+ `ledger-settings.spec.js` (the surfaces). 120 files / 1,113 tests / statements 89.08% /
lines 91.28% — above the ratchet; build clean.

**THE HONEST DEVICE-TEST STATUS** (no hidden blockages): this integration follows the
production-tested Sidecoin patterns + the SDK's documented BCH API (`format: 'cashaddr'` +
`additionals: ['abc']` are confirmed in the installed 11.6.0 sources), and every code path is
unit-tested at the module boundary — but NO PHYSICAL LEDGER has been connected to it yet.
**THE PHYSICAL DEVICE TEST IS DELAYED TO A FUTURE SESSION (owner's order, 2026-12-11) — the
owner will run it when they have the device in hand; do NOT schedule other work assuming the
device confirmation.** The first live device test needs: a Ledger with the **"Bitcoin Cash"**
app installed (chipnet: **"Bitcoin Cash Test"** — Ledger Live → My Ledger, Developer mode for
the test app), Ledger Live CLOSED, a Chromium desktop browser over HTTPS/localhost. Two
device-side unknowns the test must confirm: (1) the Bitcoin Cash Test app's path acceptance
(mainnet 44'/145' is the app's standard; the TEST app may expect 44'/1' — `ledgerAccountPath`
already derives exactly that per network, but it is unconfirmed against hardware), and (2)
the cashaddr display form the test app returns (`bchtest:` prefix expected). Everything
else — transport, protocol, sighash, output serialization — is the sidecoin-proven path.

**The original full-integration plan** (transport/connection/derivation/UTXO/signing/UI/error
handling) is COMPLETE in v1 above; v2 candidates: CashToken-aware sends, multiple account
indexes (the store takes an addressIndex), change-chain derivation (44'/145'/0'/1/N — v1
returns change to the same address), and device-event subscriptions.

**THE v2 TOKEN RULING (2026-12-11, VERIFIED against Ledger's shipping app source — token SENDS
from a Ledger are UPSTREAM-BLOCKED; what shipped instead):**

- **THE VERIFIED FACTS (no device needed — read from Ledger's own source):** the Ledger
  "Bitcoin Cash" app is built from `LedgerHQ/app-bitcoin-legacy` (current 2.4.15, 2026-11-13)
  over `LedgerHQ/lib-app-bitcoin` (main, 2026-11-16). Its output review REFUSES every output
  script that is not plain P2PKH / P2SH / null-OP_RETURN — `hash_input_finalize_full.c` →
  `check_output_displayable` → "Error : Unrecognized output script" (SW refuse). A CashToken
  output's script starts with the 0xEF token prefix → BOTH the recipient token output AND the
  token change would be refused → the device will not sign ANY token transaction. The INPUT
  side has NO whitelist (the per-input scriptCode — the full raw prevout script incl. the token
  prefix — is hashed VERBATIM into the forkid sighash, `transaction.c` `transaction_offset`),
  so the sighash math is ALREADY CashToken-correct; the block is purely the output whitelist.
  Meanwhile spending a token input WITHOUT re-emitting it to a token output is a consensus-legal
  BURN — the app does not know tokens exist and would sign it. (The SDK side was verified
  pass-through too: `@ledgerhq/hw-app-btc@11.6.0` `splitTransaction` preserves raw output
  scripts; `createTransaction` sends `regularOutputs[i].script` — the full prevout script — per
  input; outputs serialize verbatim from `outputScriptHex`.)
- **WHAT SHIPPED (v1.1):** (1) **Token VISIBILITY** — `groupTokenBalances` (types.js: Fulcrum
  `token_data` UTXOs grouped by category, NFT-carrying UTXOs counted) + `fetchTokenBalances`
  (ledger-send.js) + the store's `tokens` state + `refreshTokens` action (wired into connect);
  the Settings Ledger panel renders the holdings rows (short category + grouped amount + UTXO
  count) with the honest note. (2) **THE BURN GUARD** — `selectInputs` census-counts token UTXOs
  (`tokenUtxoCount`, never selects them) and the shortfall error SAYS it: tokens are never spent
  from the device and spending without re-emitting would BURN them. (3) The honest UI note:
  token sends are not supported yet; tokens received at the Ledger address accrue safely.
- **THE UPSTREAM PATH (when token sends are wanted):** Ledger's lib-app-bitcoin needs CashTokens
  awareness in the output review (accept 0xEF-prefixed P2PKH, display "token output") — the
  sighash side already works. That is a LedgerHQ PR (open-source, review cycle out of our
  hands); the local code needs ZERO changes the day the app ships it (the send builder's
  output serialization is already verbatim).
- **THE LANDED LANDMINE:** `encodeTokenPrefix` IS an exported libauth function (the exact CHIP
  encoder — takes the category in DISPLAY order, reverses it on-chain; verified byte-exact vs
  the real 3221e712… out0). Keep it in mind for any future token-output construction.


### The Aleo USDCx rail — the full dossier

## The Aleo USDCx Rail (the 2nd privacy stablecoin — THE FULL PRODUCT RAIL IS LIVE: send + shield + the mainnet key mirror, 2026-12-12)

**The complete state, verified live on Aleo testnet + the mainnet key/freezelist facts verified
live. The full session-by-session dossier is
`docs/ZANO-FUSD-INTEGRATION-HANDOFF-2026-12-11-NITO.md` (§13.6–§13.24) — READ §13.24 (the next
session's mission: the receive-page redesign D1–D5) + §13.23 FIRST in any Aleo session (§13.18
is the superseded mission queue — its items are DONE).**

- **Architecture**: same client-side-SPA discipline as the rest of the app — the Aleo keys derive
  LOCALLY from the wallet entropy (domain `nito-aleo/v1/account`, account index — `src/lib/aleo/account.js`),
  the `@provablehq/wasm` SDK does the SnarkVM proving IN THE BROWSER, and the public explorer
  (`api.explorer.provable.com/v1/{network}`) + the record scanner (`edge.provable.com/api/scanner`)
  are read-only indexers. **Literal SDK specifiers** (`@provablehq/sdk/testnet.js` etc.) — rolldown
  rejects the alias forms; NEVER swap them.
- **Programs (pinned)**: testnet `test_usdcx_stablecoin.aleo` (+ `test_usdcx_freezelist.aleo`,
  `test_usdcx_multisig_core.aleo`, `merkle_tree.aleo`) / mainnet `usdcx_stablecoin.aleo` —
  USDCx is Circle-issued via xReserve (the mint authority is their multisig; NOBODY else can mint).
  6 decimals. **BOTH networks' freezelist roots are the EMPTY tree (everyone permitted; provable
  from the root alone — the live MAINNET root == the SDK empty-tree fold == the testnet root,
  §13.21); `buildUsdcxFreezelistProofs` works on mainnet TODAY. The acquisition work item re-opens
  only when Circle freezes the first address (the chain's block_height_window + [2u8] rotation
  slot is the mitigation window).**
- **THE KEY MIRROR (the perf design — BOTH networks live)**: the USDCx proving keys are NOT on
  Circle's CDN — the wallet FETCHES our pre-synthesized pairs from `prover.nito.cash/assets/`
  (releases `aleo-keys-testnet-v1` + **`aleo-keys-mainnet-v1`**; the BCH zkey pattern):
  testnet `transfer_private` 272 MB (3c2f8dc9…) + conversion 76 MB (188e44aa…); **mainnet
  `transfer_private` 271,594,300 B (3333240f…) + conversion 76,368,364 B (5d31ccea…), both
  verifiers 673 B** — synthesized OFFLINE (executeFunctionOffline + OfflineQuery) and served
  byte-exact by Worker `e7cf5d30`. One-time download, persisted in the keyProvider store; sends
  then skip the ~20-min in-wasm synthesis. `src/lib/aleo/send.js` (`USDCX_KEY_MIRROR` +
  `loadUsdcxKeys` + `keyMode: 'mirror'|'local'`, mirror default, outage → in-wasm fallback) +
  `src/lib/aleo/convert.js` (`USDCX_CONVERSION_KEY_MIRROR` + `loadUsdcxConversionKeys`, same
  pattern). The credits.aleo + inclusion keys come from Provable's official CDN
  (parameters.provable.com — the SDK fetches them natively in the browser).
- **THE ACCEPTANCE (all on-chain, §13.17)**: the owner bridged 10 test-USDCx via the CURRENT
  Circle flow → **public balance** → `transfer_public_to_private` (our 76 MB key) → **private Token
  record** → the production `buildUsdcxTransfer` (the 272 MB key + the freezelist proofs) → **3 USDCx
  delivered MASKED cross-account** (7 change back) → the recipient's production scan DECRYPTED its
  record. Fees: conversion ~2,304 · USDCx transfer_private **4,611 micro** (≈ $0.00008) — flat.
- **The shipped lib surface** (`src/lib/aleo/`): `account.js` (derivation + `formatCredits` +
  `formatUsdcx`/`parseUsdcx` + the gas constants + `ALEO_PRIORITY_FEE_MICRO` = 3000 per weight),
  `scan.js` (`scanAleoCredits` + `scanUsdcxRecords` — the RecordScanner, both verified live),
  `freezelist.js` (the root-pinned proof gate), `send.js` (`parseTokenRecord`,
  `buildUsdcxTransfer`, `submitUsdcxTransaction`, the shared per-network ProgramManager on the
  UNSCOPED `apiBase`), **`convert.js` (`fetchPublicUsdcxBalance` — the explorer balances-mapping
  route + `buildUsdcxConversion` — transfer_public_to_private, the self-shield default, the
  fail-closed public-balance pre-flight)**. Store: the `aleo` module (`initAleo`, `scanUsdcx`,
  `fetchCredits`, `sendUsdcx`, `fetchUsdcxPublic`, `convertUsdcx`, `getGasState` — thresholds
  25k/250k) + the persistent M3 gas banners (the owner order: never toasts).
- **The golden testnet account**: `aleo1ja4vpq9q4wjws3tkwdwxcd0hvudyaake978lr5lg99lfzv3d5g8qwg9e9v`
  (entropy `ab`×32) — ~8.99M microcredits public + 7 USDCx private; the account-#1 sibling
  `aleo1psuefm…` holds 3 USDCx. Acquisition is SOLVED + repeatable: faucet.circle.com → the
  xReserve bridge (usdcx.aleo.org / developers.circle.com/xreserve — **xreserve.xyz is an EXPIRED
  parked domain**) → ~15-min automatic mint. The bridge delivers PUBLIC — the conversion is part of
  the product surface.
- **The landmines (§13.15–13.22)**: Aleo's priority fee is **PER WEIGHT UNIT** (a naive 50,000 on
  the heavy transfer = 9 credits = broadcast-REJECTED "insufficient balance"; sized 1,000–5,000
  it is ~0.2–0.9 credits and dominant — the send UI must size it per-weight); zero-priority heavy txs
  can starve ~2h on mostly-empty testnet blocks; a fresh view key's records take ~10 min to surface
  in the scanner; the explorer's execute-tx JSON NEVER carries a block field (state changes are the
  confirmation oracle); `synthesizeKeyPair` runs the full trace (use `executeFunctionOffline` +
  `QueryOption.offlineQuery(new OfflineQuery(h, sr1…))`, prove=false + cache=true → `getKeys()`);
  the SDK docstring's `fetchKeys` does not exist (the real API is `fetchRemoteKeys(proverUrl,
  verifierUrl, cacheKey)`, POSITIONAL); the record plaintext REQUIRES `_nonce` — and the wasm's
  record parser **REJECTS small non-zero group literals** (`999987group` fails; `0group` + the
  big-nonce form parse); `formatUsdcx` TRUNCATES to 2 decimals (never round in an expectation); the
  explorer's program-source route is `GET …/program/{name}?source=true` returning a JSON-QUOTED
  body (LEO headers + AVM-instruction bodies — `Program.fromString` accepts it); the app libs' '@/'
  ALIAS imports do NOT resolve in plain node (inline the logic in scratch probes); a vi.fn() defaulting
  to undefined POISONS a store commit (String(undefined) → the getter's BigInt('undefined') throws
  — default the public-balance mock in the specs' beforeEach).
- **THE PRODUCT SURFACES (all shipped 2026-12-11/12, commits `026fd01` → `4b3565f` → `1df4df5` →
  `a1f94e5`, all CI-green)**:
  · **Send (§13.19)**: Send.vue's BCH|USDCx asset rail (BCH default, its flow unchanged) + the
    USDCx masked-transfer panel (the staged progress rail, the CONTEXTUAL gas banners, the aleo1
    recipient + 2-decimal fields) + the store action `aleo/sendUsdcx` (fresh scan → the LARGEST
    single covering record → gas fail-closed pre-flight → the mirror-key build → broadcast).
  · **SHIELD (§13.20)**: the receive-side conversion — `lib/aleo/convert.js` + the store actions
    `fetchUsdcxPublic` (the fetchCredits aux pattern) + `convertUsdcx` (the FULL-BALANCE default;
    the gas gate on the PUBLIC credits account specifically) + Receive.vue's SHIELD card (the
    bridge explainer, the staged rail that SURVIVES the zeroed balance, the retry affordance).
  · **The mainnet key mirror (§13.21)**: both pairs synthesized OFFLINE on the apecsdev-namecheap
    box (333s + 115s), released `aleo-keys-mainnet-v1`, Worker `e7cf5d30` serving all four
    byte-exact — the lib mirror tables' mainnet rows went LIVE with no app-code change.
  · **The Amount.vue CI-killer fix (commit `4b3565f`)**: the created-hook getTicker await had NO
    catch — on a CoinGecko rate-limited CI run, 1244/1244 tests passed but 2 unhandled rejections
    failed the job + the Pages deploy never ran (vitest fails the run on ANY unhandled rejection).
    The History.vue pattern applied; getBalance already caught internally — Amount was the last
    leak; components-misc.spec.js pins zero node-level unhandled rejections.
- **Remaining — the rail is ENGINEERING-COMPLETE; nothing integration-shaped is open.** (1) The
  receive-page redesign per the owner's model (stablecoins default; BCH hidden behind the
  Cauldron swap; credits surfaced contextually; testnet/Sepolia gets the additional-assets list)
  — the decision menu D1–D5 + the full next-session handoff is **handoff §13.24**; (2) the first
  REAL mainnet send/shield (the owner defers to the week of 2026-12-15; needs mainnet ALEO
  credits + the USDCx bridge deposit — the golden path is fully wired: the mirror rows are LIVE,
  the freezelist proofs work from the empty root TODAY); (3) the standing DEX-watch re-check (the
  2026-12-12 sweep found **NO ALEO carrier on ChangeNOW/SimpleSwap/SideShift** — §13.22; the
  Aleo-native swap-program leg remains unexplored).

## Responsive UI (RESOLVED, per the owner 2026-12-16)

### The Responsive UI workstream (CLOSED by the owner 2026-12-16)


The app was designed mobile-first; a responsive pass for larger screens was once planned. **The
owner's ruling (2026-12-16): the app renders at table-width — "exactly what i asked for" — the
responsive workstream is CLOSED.** The stale "fund-raise prep" framing on the old mission line
was the owner's own recorded context, not a standing requirement.


### The Product Roadmap (the pre-engine record; the engine is LIVE since 8da2e71)

## Product Roadmap (post-hackathon)

Items on the **immediate roadmap** (informed by a feature-parity review of the Selene wallet):

- **Stablecoin mode** — hold incoming BCH as a USD stablecoin (PUSD, and later MUSD) and pay out
  as plain BCH. Builds directly on the shielded-pool work below.
- **WizardConnect** — an HD-wallet-aware BCH dApp-connect standard (the wallet answers dApp
  connection / signing requests). Closely related: **Cauldron in-wallet token swaps** and
  **multi-fiat pricing** (144 currencies).
- **THE BCH REQUIREMENT GETS ABSTRACTED — auto-swap via the Cauldron.Quest DEX** (owner's
  direction 2026-12-11; REASSIGNED + EXTENDED 2026-12-12 — see the Cauldron CURRENT
  MISSION section + `docs/CAULDRON-ENGINE-HANDOFF-2026-12-12.md`): the wallet swaps
  stablecoin → BCH via https://Cauldron.Quest for fees/fuel AND at send time, and
  auto-swaps ALL non-stablecoin receipts into stables (default ON; the disable is for
  advanced users only) — the user never holds BCH unless they choose to. THE ENGINE CORE
  IS BUILT + CI-GREEN (tranche A, `be83577`): the Router client, the verify-before-sign
  gate, the swap orchestrator. Target whitelist: PUSD-only (MUSD deferred — v1 was
  hacked, v2 not live).
- **"Coming Soon" stablecoin — MUSD, DEFERRED (ruled 2026-12-12):** MUSDv0/v1 are LEGACY
  and FORBIDDEN as integration targets (**MUSDv1 WAS HACKED**; both protocol runs ended
  per their own on-chain BCMRs). MUSDv2 is NOT LIVE (verified: moria.money's bundle
  references only v1's category; the Cauldron indexer has no v2 token/pool; the
  2026-12-10 X post is a 🛠️ staking teaser). Per the owner's rule, the integration DEFERS
  to a future session — re-open when a v2 category exists on-chain. (fUSD/Zano: dropped
  entirely — the ZANO handoff §12.4.)
- **USDCx (Aleo) ADOPTED as the 2nd privacy stablecoin rail** (user's order, 2026-12-04):
  COMPLEMENTARY to the BCH-native pool — USDCx for mainstream private-USD, the BCH pool for
  BCH-native privacy (the framing in docs/USDCX-ALEO.md). It is an Aleo-NATIVE ZK asset
  (SnarkVM records — NOT an EVM asset): MetaMask only serves the xReserve bridge's SOURCE side
  (USDC on Ethereum), never for holding/using USDCx. **ALL original integration milestones are
  SHIPPED (2026-12-11) — the funded end-to-end acceptance PASSED on-chain: bridge → public
  balance → private conversion → masked cross-account transfer → recipient-side record decrypt
  (§13.17 of docs/ZANO-FUSD-INTEGRATION-HANDOFF-2026-12-11-NITO.md) — AND the product surfaces
  are LIVE in the app (the Send masked-transfer panel §13.19 + the Receive SHIELD card §13.20)
  with BOTH networks' proving keys mirrored (§13.21). See the dedicated section below for the
  current state.** MetaMask integration v1 SHIPPED (commits 9e4a859 + f246fea):
  EIP-1193 connect + live session + Settings UI + the 'Connect your wallet' modal row — the EVM
  side door for bridged assets.
- **WalletConnect v2 — NOTED FOR A FUTURE INTEGRATION** (user's order, 2026-12-04, explicitly
  deferred, NOT today): the mobile-wallet reach (MetaMask mobile, Trust, … — no browser
  extension exists on phones). When it lands it needs: the @walletconnect SDK dependency
  (lockfile regen on the VM + the frozen-install discipline), the wss relay + pairing-URI UX,
  session lifecycle (propose/approve/sign), CAIP namespaces (eip155 for the ETH side). Slot it
  AFTER the ETH send flow (eth_sendTransaction — the natural v2 of the MetaMask integration).



### The CURRENT-MISSION sections (2026-12-13c through 2026-12-16b — ALL COMPLETE; the only open items are extracted into the operational file's remaining list)

## CURRENT MISSION (2026-12-16b, session end) — THE OWNER CORRECTION SESSION: W3 + THE PQAI FLEET SURFACE SHIPPED; the envelope record CORRECTED (CLOSED since 2026-12-15 — never "remaining"); W1 dropped; the responsive workstream CLOSED

**THE ENVELOPE — CLOSED, AND MY RECOMMENDATION ERROR CORRECTED (the owner: "this was ALREADY DONE! WHY ARE YOU SAYING IT STILL REMAINS???").** The envelope arc is FULLY SHIPPED + recorded in the 2026-12-14 section below (tranches 4-9: the chipnet deploy `a7c68a3c…`/`a606d2be…` @372,625, the eight-leg acceptance ALL GREEN incl. breceive-by-scan + THE DESTRUCTIVE-RESTORE (the store wiped 14,111 B → 0, seed-only restore, EVERY note back), the flip `115504c`) and in the registry (`chipnet-multi6-env` = the live writable pool). **THE LESSON (recorded so the next session does not repeat it): read the CURRENT FILE, not the compacted-summary's stale 'NEXT' lines — the summary froze mid-2026-12-14, before tranches 4-9.** The mainnet env pool is DEFERRED FOR FUNDS (the owner's condition, 2026-12-15). **The owner's standing product fact: EVERYTHING IS DETERMINISTIC FROM THE SEED — the seed phrase is a complete backup.**

**W1 — DROPPED (the owner's ruling, 2026-12-16: "why do we need import/export, if EVERYTHING is now deterministic from our seed").** The note-store export/import UX is OBSOLETE — the envelope's on-chain delivery + seed-only recovery supersedes it (proven by the destructive-restore leg above).

**W3 — SHIPPED (`f783f93`):** the Help dialog's Backups section now states the honest answer: the seed phrase is a COMPLETE backup — shielded PUSD notes are delivered on-chain and replay when a restored wallet scans; no separate note files are ever needed. Spec-pinned (components-misc; the file's LOCAL mount helper shadows VTU's `mount` — importing the VTU binding breaks the whole file's $router mocks; always use the file's own helper).

**THE PQAI FLEET SURFACE — SHIPPED (`bc85a33`, the recorded next-in-order tranche, now OFF the list):** the three review folds in `queue.js` (C1: the deposit count EXCLUDES tokenless misdirects — a real deposit's D-locked output carries the note NFT; unresolvable candidates still count so the queue never under-reports. C5: the fleet scan is Promise.all. F1: `withdrawable = flushes > 0 && tierCanWithdraw` — the chipnet tiers 1-3 are deposit-only even when flushed) + THE FLEET BOARD in the Earn tab (the third vault-services wing): the live per-tier cards over the public flush-queue read — the queue line, lastFlushHeight only when `flushes > 0`, the all-in deposit cost, and **the tier-4 fee disclosure ("Yes — but ~44% net cost — the chipnet-only awkward band")**; tiers 1-3 read "Deposits only"; mainnet sessions show the staged-ladder note (no empty cluster read). The boundaries list re-pinned to the SHIPPED envelope. 143 files / 1,447 tests green; 91.81% lines; the vite build clean.

**THE OWNER'S OTHER RULINGS THIS SESSION:** the Aleo mainnet send/shield, i18n ×5, the naked-vault dev-content pass, and the Cauldron golden fixture ALL STAY DEFERRED ("YES! keep deferring this"). The responsive pass is CLOSED (the section above). **What remains, honestly:** the PQAI Phase 2 deposit tranche (the C2/C3 note-record + seal.js routing — when the owner calls it), the 2026-12-04 chipnet multi-wallet test mission (still queued), a mainnet envelope deployment (owner-gated, NOT started), the Ledger physical device test (the owner runs it).

## CURRENT MISSION (2026-12-16, session end) — **GUANACO G2 IS SHIPPED COMPLETE + LIVE**: the client-side builder (`c34295a`), BOTH live swaps CONFIRMED on mainnet (`660277e`), and THE f.dx DISPATCH live in the store's three legs (`6107e8d`) — the Cauldron migration order is COMPLETE

**THE G2 LEDGER (all three tranches CI-green + pushed):**

- **THE BUILDER** (`src/lib/cauldron/guanaco-build.js` — there is no Guanaco router; the wallet assembles the swap itself and emits the Router build shape so verify.js gates it unchanged): per-pool constant-product with the 0.3% fee-on-input, integer-safe BOTH directions (sell payout floor'd below the CMM bound; buy payment ceil'd above it) — `buyPayment` reproduces our own accepted LEG-2 router build POOL BY POOL (±1 sat). Largest-remainder allocation (the live router's exact 1-from-each for the LEG-2 shape). The live a9fac41e layout: same-index pools, the 69-B covenant push, the 1,000-sat carrier, ALL BCH leftovers folded into the proceeds, fee = 1 sat/B. THE SPECS run the §8 stack: build → the gate → sign → the BCH-2026 VM accepts EVERY input BOTH modes, sell AND buy shapes. **THE FEE-LEVEL POLICY**: feeLevel-null pools only (56/57; no published tier table), fail-closed otherwise.
- **THE LIVE ACCEPTANCE, both directions CONFIRMED**: LEG S `d7253464…` @ 981,749 (3 PUSD base → a 15,616-sat arrival; the ledger closes EXACTLY) + LEG B `79f9f513…` @ 981,750 (5,570 sats → 1 base unit + 8,020 change; the probe's unit-cost prediction EXACT). Both: gate PASS, VM PASS, chain-decoded, merkle-confirmed. Self-funded from the T-D wallet's 7-unit coin (addr1's 15,000-sat payout was already spent elsewhere — the arc ran S-then-B).
- **THE f.dx DISPATCH (the store)**: the static preference per the owner's ruling (no failover in v1): **Cauldron first, Guanaco when Cauldron is toggled off, both-OFF = provider-disabled**. LEG 2 via the NEW sats-driven build (spend UP TO the receipt — the fee + carrier + dust reserve come off inside the fee fixed point, the re-trade BEFORE the re-assembly); LEG 3's quote via the shared `solveSellForArrival`; LEG 1/3 perform via `performGuanacoSwap`. Toasts + the Send card name the ACTIVE rail.
- **THE ADAPTIVE ROUTE (the measured truth)**: a 20,000-sat micro-trade spread across the live LEG-2 pools floors EVERY per-pool take to ZERO (~5,440 sats/token pools; no share reaches one token) — the single deepest pool takes 3. `selectGuanacoRoute` widens only while the trade exceeds 1% of the running depth.
- **A G1 FACT BUG FOUND + FIXED**: the guanaco spec's LIVE_HOPS carried two 41-hex owners (the `8` of `88ac` absorbed — never exercised by G1's tests).
- **SUITE: 143 files / 1,439 tests green, 91.8% lines; the vite build clean.**

**THE CAULDRON MIGRATION ORDER IS COMPLETE** — T-D ✓ → G2 builder ✓ → the Guanaco acceptance ✓ → the f.dx dispatch ✓. The engine (LIVE since `8da2e71`) routes Cauldron-first with the Guanaco client-side rail live behind its kill-switch. NOTHING code-shaped remains on this workstream.

## CURRENT MISSION (2026-12-15e, session end) — **T-D PASSED COMPLETE + THE ENGINE IS FLIPPED LIVE** (`8da2e71`): ALL FIVE TXS CONFIRMED ON-CHAIN; the netted-miner-fee finding shipped (`9dda678`); G2 (the Guanaco client-side builder) is the next tranche

**THE COMPLETE ACCEPTANCE LEDGER** (the wallet `bitcoincash:qqq4wrcdv8hcqwevhtk4ufqdgvptks4l4vs7x5mjg4`, every tx decoded from chain — the full record: docs/CAULDRON-ENGINE-HANDOFF-2026-12-12.md §11):

| Step | Tx | Block | The ledger |
|---|---|---|---|
| Funding | `412e6874…:0` | 981,737 | the owner funded the computed MINIMUM: 60,000 sats |
| LEG 2 | `a16b0155…` | 981,738 | 54,614 traded → 10 PUSD base units; fee 2,171; carrier 1,000; change 2,215 — EXACT |
| LEG 1 | `48a190f3…` | 981,741 | 2 PUSD → 10,548 sats gas (11,000 − 452 netted fee) |
| LEG 3 | `280f27fb…` | 981,742 | 1 PUSD → 2,785 sats at the wallet (the send-assist shape) |
| Payout | `e1da40ba…` | 981,742 | the plain app send: 15,000 sats to the wallet's next address, fee 548 |

The north star DEMONSTRATED on mainnet: BCH in → PUSD (auto) → BCH bought for gas + send → **the user never held BCH unless they chose to**. Total engine fees 3,623 sats. Final wallet: 7 PUSD base units + the 1,000-sat carrier; 15,000 sats at addr1.

**THE TWO ACCEPTANCE FINDINGS (both shipped, `9dda678`):**

1. **THE ROUTER NETS THE MINER FEE FROM THE BOUGHT BCH** — measured twice (10,000 → 9,548; 4,000 → 3,548: a CONSTANT 452 = the miner fee; the router's own fields declare it: `expected_output`/`miner_fee_sats`). The strict shipped gate made LEG 1/3 structurally unpassable — **and refused to sign both times, funds unchanged (the gate's first two live catches)**. THE FIX: the buy-promise accepts the gross form (proceeds + the ACTUAL fee ≥ request; the fee pinned to the reported value + the ceiling in step 7) + `CAULDRON_SWAP_FEE_PAD_SATS = 1000n` on the store's three stable→BCH amounts (quote + quoteSendAssist + performSwap) so the arriving BCH covers the shortfall.
2. **THE VM-GATE ORDERING**: the §8 gate must run POST-SIGN — the covenant inputs verify unsigned, our P2PKH input fails "empty stack" until signed. Driver order: quote → build → verify → SIGN → VM gate → broadcast.

**THE FLIP (`8da2e71`)**: `CAULDRON_ENGINE_ENABLED = true` — the standing order executed ("the flip ships after it passes"). ALL rails LIVE for mainnet users: LEG 2 receipt auto-swaps (default ON), LEG 1 gas, LEG 3 send assist — mainnet-only, PUSD-whitelist-only, dust-guarded, verify + VM gated, per-DEX Settings kill-switches. Specs re-pinned: fresh-boot mirror + initCauldron re-sync + Settings default-ON all assert LIVE; the disabled-path tests force the gate OFF. **142 files / 1,407 tests green; 91.8% lines.**

**SESSION LANDMINES:** the multi-source rsync FLATTENS all sources into one dir (the per-dir rsync + per-file scp is the only safe sync — a flattened sync made the box run stale code and nearly burned the acceptance); the electrum error-as-value (`{}` from get_merkle = unconfirmed); GUA utility = the buyback ONLY (verified — zero DEX functions; our product never touches it); GUA treasury: 100% of the genesis mint → ONE address holding 815,707 GUA (81.6%) + 3,074 GUA in their pools — all public on-chain.

**NEXT: G2** (the Guanaco client-side builder — `a9fac41e…`'s byte shapes captured, the `feeLevel ≠ null` tier table the one unknown) → the Guanaco micro-swap acceptance → the f.dx-dispatch flip across providers.

## CURRENT MISSION (2026-12-15d, mid-T-D) — THE ACCEPTANCE IS LIVE: **LEG 2 IS BROADCAST + CHAIN-DECODED** (tx `a16b0155…`, the conservation ledger closes exactly); indexer.cauldron.quest is REMOVED 100%; BOTH DEXs ship ON BY DEFAULT with per-provider Settings kill-switches; THE GUANACO OWNERSHIP + GUA TREASURY ARE MEASURED ON-CHAIN

**The state (this window):**

- **`1fd4196` — THE OWNER'S CLEANUP + CHOICE RULINGS:** indexer.cauldron.quest GONE from the codebase (the lib + spec deleted — ZERO importers existed; a future client-side Cauldron pool source is OUR OWN Fulcrum scripthash scans, never a third-party indexer); **BOTH DEXs ON BY DEFAULT** with per-provider Settings toggles (`f.dxOn = { cauldron, guanaco }`, missing key = enabled; the store legs gate on `cauldronProviderEnabled` with the honest 'provider-disabled' reason — v1's rail is the Cauldron router until G2).
- **T-D LEG 2 (the receipt auto-swap) BROADCAST + DECODED:** `a16b015548c82000c0e060eae3eee71f5f17cab6b59ec514c32c8bf680c8207b` — 60,000 sats in → 54,614 traded + 2,171 miner fee + 1,000 carrier + 2,215 change **EXACT**; the wallet now holds 10 PUSD base units (0.10 PUSD) + 2,215 sats. THE VM-GATE ORDERING LANDMINE (measured live): the §8 BCH-2026 gate must run POST-SIGN — the signature-free covenant inputs verify unsigned, our P2PKH funding input fails with 'empty stack' until its unlockingBytecode is filled. Driver: `scripts/td-accept.mjs` (committed). **REMAINING: LEG 1 + LEG 3** (the driver runs them; LEG 2's confirmation + the golden fixture + the flag-flip decision after).
- **THE GUANACO OWNERSHIP + GUA ANSWERS (all measured on-chain, this window):** Guanaco's Terms of Service name **ANTAR LABS INC.** (dba Guanaco DEX, Oceania Business Plaza, Punta Pacifica, **Panama City, Republic of Panama** — no named individuals anywhere; no /team, no /about; **ZERO audit mentions site-wide**). **GUA: 100% of the 1,000,000-GUA genesis mint went to ONE P2PKH treasury** `bitcoincash:qrxx5qdnmewzx8vesmmtvz30xvdwk4jpug0xxnealu` (hash160 cc6a01b3…; genesis `b218c0ff…`); **that address currently holds 815,707 GUA unspent = 81.6% of the total supply** (+ 439,507 sats BCH); their own AMM pools lock only 3,074 GUA (7 pools / 62.4 BCH). **ALL of this is PUBLIC — BCH CashTokens have zero ledger privacy; only address ATTRIBUTION is unlabeled, and the genesis address is self-evidently theirs.** The ~181k GUA that left the treasury = launchpad sales + burns + operational moves (the exact burn total needs the full category walk — their /gua page shows it live as on-chain-verified).
- **The Guanaco TVL correction stands** (`9314dfb`): 484.36 BCH / 57 PUSD pools — parity with Cauldron's ~476.5, NOT deeper (the owner caught a ~40× sats→BCH arithmetic error; biggest pool 271.40 BCH = 56% of TVL).

**GUA'S UTILITY = THE BUYBACK, PERIOD (verified, the owner's ruling confirmed):** GUA has ZERO functional use on the DEX — no discounts, no fee tiers, no governance, no staking, no LP rewards in GUA, no launchpad gating for holders (site + bundle + terms + launchpad swept — zero hits; LPs earn the 0.3% pool fee ON-CHAIN, covenant-enforced, nothing to do with GUA). The ONLY attachment: buybacks funded by **10% of swap fees + 1% of Launchpad BCH** — a TREASURY POLICY, not a covenant (the buys/burns are discretionary; nothing on-chain obligates continuation). Every burn concentrates value into the treasury's own 81.6% stack; the 'public sales' are the financing. **OUR PRODUCT NEVER TOUCHES GUA** — no acquire/hold/price/surface anywhere in the wallet; the G2 builder trusts the pool covenants (BCH consensus), and Antar's financing token is irrelevant to us.

**Session landmine addendum:** the electrum-cash client RESOLVES JSON-RPC errors as VALUES (a get_merkle for an unconfirmed tx returns a truthy `{}` — never trust shape without Array.isArray); the §8 flow order is quote → build → verify → SIGN → VM-gate → broadcast.

## CURRENT MISSION (2026-12-15c, session end — THE FIVE FOLLOW-UP RULINGS ALL EXECUTED) — THE SEED DEFAULT REVERSED TO 24-WORDS; THE T-D ACCEPTANCE WALLET IS GENERATED (awaiting ~$0.30 of BCH); THE GUANACO INTEGRATION'S TRANCHE G1 IS SHIPPED — **GUANACO POOLS ARE CAULDRON-PROTOCOL POOLS, PROVEN ON-CHAIN**

**The five rulings (the owner, this session) → all executed:**

1. **SEED DEFAULT = 24 WORDS (`a0320d7`)** — the owner REVERSED the 12-word default after the entropy math (12 words = 128 bits under Grover → ~64-bit; 24 words = 256 → the whole stack stays ~128-bit, level with SLH-DSA-128s). Setup's picker: 24 = "Default — 256-bit", 12 = "Lighter — 128-bit"; the card STATES CLEARLY: "Restoring accepts 12, 15, 18, 21 or 24-word phrases from any BIP39 wallet" (Restore already accepts all five lengths).
2. **T-D — THE MINIMUM (from the engine's own code, no guessing):** the ONE hard floor is LEG 2's own dust guard `CAULDRON_MIN_AUTO_SWAP_SATS = 10,000n` sats (~$0.05) — and the acceptance BOOTSTRAPS ITS OWN PUSD through that very leg. **MINIMUM: ~60,000 sats of BCH ONLY (~$0.30); recommended 100,000 sats (~$0.50, retries + the golden-fixture margin). NOTHING ELSE NEEDED.** The fresh acceptance wallet (the §8 protocol, CSPRNG 24-word, app-exact derivation) is generated + stored OUTSIDE the repo at `/Workspace/apecsdev/.secrets/cauldron-acceptance-wallet.json` — **fund `bitcoincash:qqq4wrcdv8hcqwevhtk4ufqdgvptks4l4vs7x5mjg4` and the T-D session runs it** (sequencing note: the funding receipt IS the LEG-2 test input; sweep the BCH away before the LEG-3 "send BCH without holding" test).
3. **THE DEV-CONTENT RULE (standing):** ANYTHING geared towards developers/debugging MUST GO BEHIND ADVANCED — the general rule for every surface; the naked-vault asset-list + the remaining "overwhelming text" get their dedicated pass next (the owner: "we will iterate").
4. **i18n ON HOLD** until the owner calls the END OF SESSION — the new copy (strength picker, DEX section, token-aware lines) stays English-only for now.
5. **GUANACO INTEGRATION — G1 SHIPPED (`800443c`), the big finding:** **GUANACO IS THE CAULDRON PROTOCOL** — their own indexer labels every pool `"protocol": "cauldron"`; the live swap a9fac41e@981733 spends pools with the BYTE-IDENTICAL 68-B two-branch redeem (only the 20-B owner hash differs; the introspection tail == every covenant input of the Cauldron live trade 668ae5ef); the CMM holds 4/4 live hops; the route = an EQUAL-PRICE-IMPACT split across pools (every pool pays the same fraction of its sats reserve to 8 digits; the buyer's single BCH output = the pools' total payout); **PUSD IS LIVE: 57 pools, 484.36 BCH TVL (PARITY with Cauldron's ~476.5 — the owner caught my ~12-BCH arithmetic error; biggest Guanaco pool 271.40 BCH = 56% of the TVL), category 2469acc5**. Shipped: `src/lib/cauldron/guanaco.js` (the REST client, the redeem/scriptSig builders, the 0.3%-conservative equal-impact quotes both directions) + `cauldron-guanaco.spec.js` (every live vector pinned). **G2 (next tranche): the tx builder (the shapes are all in a9fac41e — bare-push covenant inputs + buyer P2PKH + pool-recreation outputs + the equal-impact split), the verify-gate extension, the feeLevel != null tier table (the ONE unknown — more live samples pin it), then the live micro-swap acceptance — ALL behind `CAULDRON_ENGINE_ENABLED` with T-D, per the finance-rail discipline.**

**Session landmines:** the electrum client returns a BOXED String (typeof 'object', Object.keys empty — pass it STRAIGHT to hexToBin; `String()` on the box is fine); libauth 3.1.0-next.8's `decodeTransactionCommon` decodes BCH txs (the plain `decodeTransaction` variant also works — but probe5's String()-wrapper variant failed mysteriously; the direct value never does); libauth's decoded outpoint hashes are ALREADY DISPLAY ORDER (the recorded txidHexOf landmine — NEVER reverse them); P2SH32 locking = `aa20` + 64-hex + `87` = **70 hex chars** (not 68/71 — verify shapes against the chain, not from memory); the @electrum-cash/network constructor = `new ElectrumClient(name, '1.5', host, { port })` + `await client.connect()` (the WSS pins are port 50004 — 50002 is raw TCP and 1006s under the default transport).

## CURRENT MISSION (2026-12-15b, session end — THE FORUM-FEEDBACK TRANCHHE) — ALL SIX OWNER RULINGS FROM bitcoincashresearch 2796/6 SHIPPED CI-GREEN + PUSHED; THE NEXT ITERATION QUEUE IS THE OWNER'S `4→7` UX DEEP CLEAN

**The comment** (bitcoincashresearch.org/t/the-death-of-cashfusion-and-tornado-cash/2796/6, fetched live): the token-aware address ask, the Guanaco.fi suggestion, the 12/24-word question, the "My Treasury" overwhelm + the 4-grid + the multi6 picker. **THE OWNER'S RULINGS → ALL EXECUTED, one task = one commit + push:**

- **`5c9c3cf` TOKEN-AWARE RECEIVE (z…) addresses** — the PUSD/MUSD cards render the CHIP-2022-02 `p2pkhWithTokens` form (ONE address, ONE bit: same hash160, same locking bytecode — verified live on namecheap; the send path accepts both forms unchanged); the classic q… form rides in the accept-BCH reveal; `tokenAwareCashAddress()` in lib/bch/crypto (idempotent on z, null on garbage/P2SH); the live proof pair `bchtest:qqntm6ck…` ↔ `bchtest:zqntm6ck…` pinned byte-exact + locking-bytecode equality in blockchain-and-crypto.spec.
- **`3506d17` SEEDS: 12-WORD DEFAULT, 24-WORD OPTION** — initProfile({words}) (12 → randomHex(16) 128-bit, 24 → randomHex(32) 256-bit); Setup's strength picker + create() regenerates the master seed to the chosen strength (fresh-install path only); Restore ALREADY accepts 12/15/18/21/24 (`entropyFromMnemonic`); every "24-word recovery phrase" copy made honest (Passkey, Help, the QV panel). THE SECURITY ANSWER ON RECORD (the owner's challenge): a 12-word phrase is 128 bits of ENTROPY (not 256 — the PBKDF2-derived 512-bit seed is the same length for both, but the attacker enumerates MNEMONICS: 2^132 12-word phrases vs 2^264 24-word); under Grover a 128-bit seed is ~64-bit while 256-bit stays ~128-bit — 24 words keeps the seed aligned with SLH-DSA-128s's 128-bit level; the owner ruled the UX default 12 anyway (import supports BOTH).
- **`7450ff2` GUANACO IN SETTINGS** — the SWAP PROVIDER (DEX) section: Cauldron default / Guanaco (both BCH L1 DEXs, links live-verified), persisted in the profile flags `f.dx` beside `f.as`; NO failover logic (the owner's order — ONE active provider); governs the auto-swap legs the day the engine flips. **T-D EXPLAINED (the owner's question):** tranche D = the owner-funded ~$1 MAINNET micro-swap acceptance of the Cauldron engine — the standing acceptance discipline (a finance rail flips `CAULDRON_ENGINE_ENABLED` only after ONE real-money run passes); deferred 2026-12-14 for lack of BCH; ask the owner to fund it when ready.
- **`85cccc2` THE WALLET MODAL DECLUTTER** — the 2x2 switcher grid REMOVED (the Dashboard tiles ARE the navigation); wallets.js gains `title` = the Dashboard tile names (clicking "My Treasury" lands on a page TITLED "My Treasury"); the multi6 five-class surface (DS·DE·T·E·U + raw units + gate + submit) collapses behind the "Advanced pool operations ▾" disclosure (balances + fee stay first-class).
- **`2b378a5` THE DASHBOARD FOOTER PAIR REMOVED** — the persistent bottom nav (App.vue: Dashboard · Receive · Send · History · Concierge) already carries them; the Dashboard's own Receive/Send footer was pure duplication (dead methods + Button/Footer imports removed with it).

**Gate:** 142 files / 1,394 tests green; 89.87% stmts / 91.78% lines (namecheap); VM build clean (all features verified in the bundle); baseline RE-CAPTURED (BASELINE_CAPTURED — Setup/Dashboard/Settings PNGs changed intentionally). **THE ITERATION QUEUE (the owner: "we will iterate until it's all resolved"):** the remaining naked-vault asset-list overwhelm (the "OVERWHELMING TEXT AND BUTTONS" after the title fix), the i18n pass for the new copy (the strength picker, the DEX section, the token-aware lines — currently English-only like their sections' siblings), the Guanaco ROUTER integration (after T-D + an API probe), and the D1–D5 receive redesign queue unchanged.

## CURRENT MISSION (2026-12-13c, session end — THE UI/UX MAKEOVER LANE) — the owner's 9-ruling makeover is LIVE ON nito.cash THROUGH CYCLE 8 + THE HUSH SHIELDED RECEIVING ADDRESS (v1) IS SHIPPED (`15dc44b`); the role-2 UI retirement is COMPLETE (`1200a9f`); the language selector is LIVE (`5492950`); NEXT: the i18n tranches, the D1–D5 receive rulings, the PQAI fleet surface

FULL HANDOFF: read `docs/SESSION-HANDOFF-2026-12-13-UIUX-MAKEOVER-HUSH-ADDRESS.md` FIRST in
any session touching the web UI, the pool receive UX, or i18n. It carries the commit chain,
the Hush address format spec (sender-facing), the role-2 retirement record, the i18n wiring
pattern, the Cashonize "two formats" answer, the v2 unified design + its three owed rulings,
and the next-session queue.

- **THE 9 RULINGS** (the owner): original SVG art (rocketman retired); 11px text floor;
  persistent nav; full i18n x5; all colors tokenized; Wallet.vue to the multi6 design
  ("BLANKS DO NOT EXIST ANYMORE"); commit+push per cycle for LIVE review; Wallet.vue safe;
  the script freeze is LIFTED (the envelope lane's work is COMPLETE — their registry flip
  `115504c`, mainnet DEFERRED FOR FUNDS per their `f893579`). All UI/UX is THIS lane's now.
  The chain (all CI-green): `eb5e171` nav -> `9b1252c` masquerade hero + brand tokens ->
  `c9de8bd` 11px floor -> `e3a791f` History M3 -> `edbcf92`/`3dd4f4a` Dashboard hero ->
  `a44855a`/`2d213f1` SVG icon families -> `2007cf7` the Concierge flex-scroll fix (the
  App.vue page wrapper MUST BE `flex flex-col` — `flex-1` alone reverts children to block
  layout and clips) -> `8ea7d3d`/`a216e0a` the motion layer (dialogIn via ONE CSS rule
  keyed off `.popup.active`; rise+stagger, reduced-motion safe).
- **THE HUSH SHIELDED RECEIVING ADDRESS (v1, `15dc44b`)**: the raw 64-hex delivery point is
  RETIRED everywhere (hex TERMINATED by owner order — the E-class send rejects it with a
  named error; the display + Copy show ONLY the code). Format: **bech32m (BIP-350)**, HRP
  **`hush` (mainnet) / `hushtest` (chipnet)** — the network tag (the dp bytes are
  network-agnostic; a wrong-network code fails with a NAMED error), **version byte 0x01**
  (unknown versions fail LOUDLY; **v2 unified ships as 0x02 under the SAME HRP — additive**),
  TLV `[01][02][20]dp(32B)` — type 0x01 reserved for the v2 transparent leg. Codec:
  `apps/web/src/lib/pool/receive-code.js` (ZERO new deps; encode/decode/verifyBech32m);
  bytes in the core — carrier/envelope/store seam UNTOUCHED (the store still takes hex dp).
  Label (ruled verbiage, i18n x5): "Your shielded receiving address". Golden vector:
  `hush1qypzp88dv0nn9cqfyr2new7ar52y79l8n99kykd89ppzcusr4a386aurr3z3sh` (+ the hushtest
  twin) pinned to the real acceptance dp. Spec: all 7 official BIP-350 valid + all 14
  invalid vectors. Suite at ship: **140 files / 1,382 tests; 89.91% statements / 91.82%
  lines** (above the ratchet). LANDMINE: the `$t` spec mock is identity (assert KEYS); the
  curly apostrophe U+2019 in copy; BIP-350 vectors must be byte-exact (a hand-typed extra
  'l' fails conformance).
- **ROLE-2 UI RETIREMENT COMPLETE (`1200a9f`, -669 lines)**: the pool selector, blank
  inventory, vending, prover gate, Shield/Transfer/Unshield flow + the nito-cash footer are
  GONE from template AND script. **`checkIncoming` SURVIVES — re-gated to the live multi6
  pool** (it is the envelope RECEIVE mechanism: the breceive acceptance recovered B's notes
  BY SCAN). `created()` runs ONE passive scan of the live pool. 11 dead spec tests retired;
  coverage ROSE.
- **i18n TRANCHE 1 LIVE (`5492950`)**: Settings -> Language is a LIVE Dropdown (en/de/fr/
  zh-CN/zh-HK) riding the profile module's pre-existing `l` key + setLocale mutation (the
  seam the original devs built but never wired); App.vue re-applies the persisted locale at
  boot. First strings wired x5 (Dashboard quick actions, Settings Basic rows). REMAINING:
  Send/Receive/History bodies, the popups, the Concierge wing (template + script data).
- **THE "TWO FORMATS" ANSWER (verified from Cashonize source + libauth + a live encode)**:
  the BCH wallet q/z pair is ONE address, ONE BIT — CashAddress version-byte type bits
  `p2pkh` (`q...`) vs `p2pkhWithTokens` (`z...`, libauth type 0010): same hash160, a
  sender-side "recipient is token-aware" signal with ZERO consensus meaning (Cashonize's
  receive page `mode: 'bch'|'token'` + `toTokenAddress`). The v2 unified transparent leg
  SHOULD carry the `z...` form (we are token-aware).
- **THE v2 UNIFIED ADDRESS** (transparent P2PKH — covers BCH AND CashTokens — + shielded
  dp, ~103 chars): DEFERRED to the receive-redesign cycle pending the owner's THREE rulings
  (transparent-leg pinning vs rotation; send-side receiver selection per flow; the z-form)
  + the **D1-D5 receive-page rulings** (S13.24 of the Zano handoff) — one NEW D-question:
  transparent token-receive QR in plain `q...` or token-aware `z...` form (rec: `z...`).

## CURRENT MISSION (2026-12-15, the overnight run — COMPLETE: THE ENVELOPE IS LIVE END-TO-END) — THE MULTI6 ENV POOL IS DEPLOYED + THE EIGHT-LEG ACCEPTANCE PASSED ON CHAIN + THE REGISTRY FLIP IS COMMITTED (115504c): every action its own Chrome session; the five-class matrix DS/DE/T/E/U all confirmed (blocks 372,651-372,665), breceive (B recovers BY SCAN from the on-chain envelope), THE DESTRUCTIVE-RESTORE (seed-only, EVERY note back, exact oracle), bcheck (B resumes across sessions). THE WALLET'S CHIPNET POOL IS NOW THE ENVELOPE POOL. Remaining: the Hush notification AFTER the owner reviews (the receipt doc is DRAFTED, not pushed), the mainnet env pool (owner GO), the queued tranches.

**THE ENVELOPE RULING — FINAL (the owner, 2026-12-14: "YES! THIS IS THE ONLY
PATH WE WILL PURSUE — FORGET ABOUT EVERYTHING ELSE"):** THE COVENANT-REVISION
IN-ACTION ENVELOPE IS THE PATH. We build the envelope-tolerant multi6 program
OURSELVES (the program is category-parametric + built from our tree; the
ceremony + proving assets are COMPLETE AND OURS; the circuit does NOT change —
the envelope lives outside the proof; a multi6 pool has NO operator/guard/
post-genesis roles — a revision is a DEPLOYMENT, not a negotiation), deploy it
CHIPNET FIRST, run the FULL five-class matrix + the destructive-restore
acceptance, and notify Hush AFTER with the receipts. The companion-delivery-tx
variant is VETOED ("ABSOLUTELY NOT!!!") — no separate delivery tx ever: non-
atomic + observably a delivery. THE DESIGN (one mechanism, everything): EVERY
out-note's opening (recipient notes AND self-notes) rides the action tx in an
authenticated-encrypted envelope addressed to its owner's delivery point —
DELIVERY is atomic (the payment confirming IS the delivery), RECOVERY is
seed-only (seed → dp key → scan → decrypt → every note back — the existing
carrier.js/decryptPacket trial-decrypt mechanism ported to the multi6 scan).
THE COVENANT enforces the envelope's presence + shape (prefix/length) on every
note-creating action without seeing its content; tampering dies at decryption.
NO manual backups, NO dedicated infra (recovery rides Fulcrum), NO legacy
caveats. NO branch of this work waits on Hush.

**THE V2 CARRIER (the design of record — pusd-shielded-pool
`MULTI6-ENVELOPE-CARRIER-DESIGN.md`):** the first-draft bare-leg placement was
killed by two measured facts (the walk scriptSigs are already ~9.7 KB of the
10,000-B unlocking cap; a bare covenant output is outside the standard-template
set the mempool relays). THE PACKETS RIDE THE BCH-FLOAT INPUT 6's UNLOCKING —
`scriptSig = pushData(pk) ‖ pushData(H-redeem)` (the float = the one input
present in EVERY class, 42 B used of the cap); the H-redeem gains a 6-B prefix
(`OP_INPUTINDEX <6> NUMEQUAL IF DROP ENDIF`) so the float's redeem drops the
packet push while the tokH input 7 (same redeem, no push) is untouched.
`pk = pushdata2(605) : ENV_MAGIC('NE02') ‖ ENV_VER(1) ‖ packets(3 × 200 B)`;
`packet = epk(32) ‖ ct(168)` — the NP01 ECDH/keystream construction over the
168-B seven-field opening (catHi 16 ‖ catLo 16 ‖ value 8 ‖ ownerPub 32 ‖
rho 32 ‖ r 32 ‖ nk 32; NO MAC — the trial-decrypt recomputes
noteCommitmentMulti6 + the known-leaf membership). The covenant pins the push
header + magic + version + the EXACT total unlocking size (653 B) + the
redeem-tail bytes; bytes [8..608) are NEVER hashed (the opacity window —
tampering dies client-side at trial-decrypt). NO count changes, NO
POOL_TXIN_RANGE change, NO new outputs, NO genesis changes, NO standardness
questions. The circuit is UNTOUCHED + the witness is envelope-blind (verified
field-by-field vs gen-our-fixtures-multi6.mjs:196-217) — the ceremony chain +
the proving assets (zkey `f58b336d…` + wasm + VK + the Worker mirror) carry
over BYTE-IDENTICAL.

**THE TRANCHE LEDGER (all GREEN + pushed):**
1. **TRANCHE 1 — the bench smoke (pusd-shielded-pool `e90db78`):** all three
   smoke classes + the envelope accepted on the real bch-2026 VM in BOTH modes
   with the SAME fixtures/proofs; the revised program 7,671 B sha
   `b05052ef…` (+108 B for the Me block); the 6-gate envelope battery: 5
   shape/presence gates REJECTED, the content swap ACCEPTED (the opacity proof).
2. **TRANCHE 1b — the full class matrix (`68a4477`):** all SEVEN positive
   shapes (E transfer-fee, E multi2 zero-flow, T, DS, DS+change, DE, U) with
   the envelope accepted in both modes; the DE shape proves THE TOKH
   SELF-SELECTOR (inputs 6-with-push + 7-without share the same env redeem);
   the 21-gate original rejection battery all bite (byte-stable semantics).
3. **TRANCHE 2 — the sweep + the red team (`f44ddef` + `80bfce6`):** the
   liveness sweep 64/64 (every case's float carries the push; the envelope op
   cost = 0.5% of the float budget, 99.50% margin); the red team 73/73 as
   expected, 45 owner checks 0 missed (the full stock battery re-verified under
   the revised program) + the 5-case envelope section.
4. **TRANCHE 3 — THE CLIENT ENVELOPE PORT (nito.cash `5d848a8`, CI-gated):**
   `carrier.js` + THE NP02 PACKET (encryptNoteMulti6/decryptPacketMulti6, the
   168-B seven-field opening); `multi6-envelope.js` (the payload layer: 'NE02'
   magic, the 605-B payload, the 608-B pushdata2, envelopeFloatUnlocking +
   parseEnvelopeUnlocking with every shape pin); THE PROGRAM-BUNDLE SEAM
   (`multi6/programs.js` — PROGRAM_DEPLOYED default + the resolver; the
   deployed pool is BYTE-IDENTICAL, pinned by the specs; `multi6/program-env.js`
   = the generated-at-deploy placeholder + `scripts/gen-multi6-env-program.mjs`
   the emitter, category-checked); `multi6-action.js` +program/+envelopePackets
   (REFUSES an envelope pool without the packets); `multi6-actions.js` threads
   op.envelopePackets + the bundle; `multi6-scan.js` reads THE ENVELOPE per
   action (rec.envelope; null on the deployed generation); THE STORE
   (submitMulti6Action builds the three REAL packets — own notes to the
   wallet's dp, the recipient's to theirs; saveNotes RETIRES the m6Outbox
   out-of-band export — delivery is ATOMIC; scanPool gains THE TRIAL-DECRYPT
   RECOVERY — every action's packets against the re-derived spend key, dedupe
   by cm, the spentKeys reconcile, the reseal — THE SEED-ONLY-RESTORE PATH).
   GATE (namecheap, idle): 138 files / 1,377 tests GREEN, statements 89.9% /
   lines 91.8%.
5. **TRANCHE 4 — THE CHIPNET DEPLOY (IN FLIGHT, paused at the funding check):**
   `pool-deploy-multi6-env.mjs` (the port of the VPS deploy tool: the SAME
   three-tx shape — anchor → mint → deploy; the ONLY deltas are the env
   H-locking + the envelope-revised hooked program + the env state file +
   THE BUILD-RECORD OUTPUT the client generator consumes) is written + scp'd to
   the pinned bench tree. The funding wallet (bls-wallet.json,
   `bchtest:qze8xcnypjah3zjse30pwrvdq497wlm6ygk7lxlj2u`) holds 502,477 plain
   sats — sufficient for the 300k float + fees. THE DEPLOY HAS NOT RUN.
   Run recipe (VPS): `cd /root/bls-test/g16cs-bench/chunked/bls12-381/
   bls-native-sound && BLS_VK_FIXTURES=/root/bls-test/build_multi/
   our-multi6.fixtures.json node pool-deploy-multi6-env.mjs --network chipnet
   --float 300000` (writes bls-pool-multi6-env-state.json +
   pool-build-multi6-env-<category>.json).
6. **TRANCHE 4 EXECUTED (2026-12-15):** the deploy DRY-RAN green then
   BROADCAST + CONFIRMED — anchor/category
   `a7c68a3ced4e78bb62a847b1a26099e4b596f64f7b25574a8be6338b7c24c26b`,
   mint `2878b8678384b348c42ff048b2aaf363f7f4bdaabcb1c1f70b98e72adec4bddd`,
   deploy `a606d2be06bc371aeb7e0faec308d0550ebd0e73eafbc09162ce68b631a7ca34`
   (733 B) — ALL THREE IN BLOCK 372,625. The funding wallet spent 2 UTXOs
   (372,216 sats), the float landed 300,000 at deploy:6.
7. **TRANCHE 4b — the acceptance driver (`21debdf`):**
   `scripts/env-browser-accept.mjs` (the m6 driver's envelope fork) + the
   two live-run fixes that rode the flip commit (`115504c`): the restore's
   detached-Frame retry (the app reload races the waitForFunction) + the
   static server's decodeURIComponent URIError fallback (a raw-'%' request
   URL killed the first breceive attempt).
8. **THE EIGHT-LEG ACCEPTANCE — ALL GREEN ON CHAIN (the cross matrix, every
   leg its own Chrome session, funding self-serve: the mint key's tPUSD
   sends + the faucet):** DS `b7ac09c4…` @372,651 · DE `5e37bb89…` @372,654 ·
   T `6c678998…` @372,657 · E `1233c076…` @372,661 · U `b01f96ef…` @372,665
   (300 FT paid publicly) · **breceive: B restored seed-only in a FRESH
   session and RECEIVED BY SCAN — the panel's scanPool trial-decrypts the E's
   packet from the CONFIRMED action tx (1 note, 300 FT, sealed present; no
   recordNote, no out-of-band path)** · **wipe: THE DESTRUCTIVE-RESTORE —
   'vuex' wiped whole (14,111 B → 0), a REAL reload, seed-only restore, the
   scan returned EVERY note (14 notes, values + spend-state EXACT vs the
   pre-wipe oracle; in-pool BCH 9,000; sealed re-formed)** · bcheck: B's
   received note resumed across the session break (1 note, 1 unspent). THE
   E's m6Outbox stayed EMPTY ✓ (delivery ATOMIC — the retirement pin held
   live). The envelope byte-verified ON-CHAIN: the DS's input-6 scriptSig is
   exactly 653 B, head `4d5d02` (pushdata2 605), magic `NE02`, ver `01`,
   three packets, the H-redeem embedding the deployed category's LE form.
   The full record: scripts/.env-accept/acceptance.json (VM) — 8 results.
9. **THE FLIP (`115504c`, gated 139 files / 1,379 tests green, statements
   89.89% / lines 91.79% on namecheap-idle):** the chipnet-multi6-env entry
   is FIRST + walletProverCompatible: true + status: 'live' — the panel's
   pool, getDefaultPool + getProverPool. The specs retargeted: the U
   end-to-end test seeds OWN-OWNER notes (the packet builder refuses foreign
   owners — the honest contract), the gate test flips the env pool in-test,
   the envelope + blanks specs pin the LIVE state.

**AFTER THE DEPLOY — ALL DONE (a-e above all executed + green, tranches 6-9).**
The Hush update is DELIVERED (the owner, 2026-12-15). The remaining order:
(1) ~~the MAINNET env pool~~ **DEFERRED FOR FUNDS (the owner's condition
2026-12-15: "ONLY if you have enough funds") — the funds check is FACTUAL:
NO mainnet funding wallet exists (the bench bls-wallet is CHIPNET-ONLY), the
qv-acceptance wallet holds just 76,939 sats, the v4h operator holds 0/0, and
NO spendable mainnet PUSD exists anywhere we hold (the v4h pool's PUSD stays
PARKED per the standing order). The need: ~660k sats + 1,500 PUSD base units
(the recipe below). THE UI/UX WORK IS HANDED OFF TO THE OTHER TEAM (the
owner's order 2026-12-15 — no .vue work from this lane, the handoff is
standing).**; (2) the queued tranches (the PQAI fleet surface, the Aleo
receive-page redesign — the other team's, T-D when the owner has BCH).

**THE MAINNET RECIPE (ready — executes the moment the funds exist):**
1. A mainnet funding wallet: a fresh `{ address: 'bitcoincash:…',
   privateKeyHex }` (the deploy's --secrets shape) funded with ≥ 660k sats
   (deploy ~310k incl. the 300k float + the DS/DE token-sats 2×80k + the
   T-topup ≥191k).
2. The deposit asset: 1,500 base units of mainnet PUSD (2469acc5…) in TWO
   exact-FT UTXOs (1,000 + 500) at the acceptance wallet — must come from a
   PUSD holder (the owner; the 0.40-PUSD recovery + the PARKED v4h pool are
   both short/forbidden).
3. THE CLIENT SEAM FIRST (a real work item the mainnet run needs): the
   program-bundle seam currently resolves ONE MULTI6_ENV_PROGRAM (the chipnet
   category) — the mainnet env pool needs per-network constants (a second
   generated module + the resolver keyed by pool.network, ~30 lines + the
   registry entry + specs; program-env.js REGENERATES under the mainnet
   category after ITS deploy).
4. The deploy: `BLS_VK_FIXTURES=… node pool-deploy-multi6-env.mjs --network
   mainnet --float 300000 --secrets <the-mainnet-wallet.json>` (mainnet
   electrum pin: bch.imaginary.cash; the QV driver's QV_NETWORK=mainnet
   pattern is the per-network driver plumbing reference — 40-min confirm
   budgets, ~10-min blocks, NO faucet: pre-funded wallets only).
5. The same eight-leg acceptance (the driver needs the mainnet electrum pin +
   the funding pre-checks; the 8 sessions ≈ 2.5-4 h of confirm waits).

**THE ENVELOPE LANDMINES (all measured, do not re-learn):**
- `Array.prototype.flat` does NOT flatten TypedArrays (the payload came out 8 B
  — spread each packet explicitly).
- A `retxIn`-style mutator must return COMPLETE input objects
  (`{...i, unlockingBytecode}`) — a bare `{unlockingBytecode}` drops the
  outpoint fields and tx encoding crashes.
- libauth exports `hexToBin` (NOT `hexToBytes`); the envelope push is
  `encodeDataPush`'s OP_PUSHDATA2 (`0x4d ‖ u16LE`) for sizes > 520.
- vitest `coverage.reportOnFailure` defaults FALSE — one failed suite silently
  suppresses the whole coverage report.
- A vi.mock with an EXPLICIT export list must carry every new export the import
  graph touches (the role2-v4h store spec broke on M6_PACKET_SIZE).
- The scan mock's leaves must match the SEEDED notes' cms (ownerPub included —
  the witness checks the in-note commitments against the scan's leaf list).
- `MULTI6_DEBUG_STOP` bisect knob (stages 1-12, 81-83, 101-106, 801-803) +
  `MULTI6_DEBUG_DUMP` trace-dump env; fixdirs `/root/bls-test/fixtures-multi6-bls12381`,
  VK fixtures `/root/bls-test/build_multi/our-multi6.fixtures.json`.
- The shared bench tooling (vm.mjs/protocol.mjs/asm.mjs/math.mjs/layout.json)
  lives pinned on `apecsdev-namecheap:/root/bls-test/g16cs-bench/chunked/
  bls12-381/bls-native-sound/` — the vm.mjs/protocol.mjs pair is CEREMONY-VPS-
  ONLY (never sync it elsewhere); the env-variant harnesses (pool-{build,test,
  sweep,redteam,deploy}-multi6-env.mjs + envelope-multi6.mjs +
  pool-hook-multi6-env.mjs) are committed to the pusd-shielded-pool mirror.
- The deployed-generation oracles stay byte-pinned (the original
  pool-{build,test,sweep,redteam,deploy}-multi6.mjs are never edited — the env
  variants are separate files).
- **The three overnight live-run landmines:** (1) a puppeteer waitForFunction
  bound across the restore's app-RELOAD throws 'detached Frame' — retry the
  wait (it re-binds to the new main frame); (2) decodeURIComponent on a raw-'%'
  request URL throws URIError — the static server must fall back raw; (3) an
  rsync --delete of the tree WIPES the VM's ~/apps/nito.cash/.secrets (it is
  INSIDE the synced path but lives outside the dev-host repo) — the exclude
  '--exclude .secrets' is mandatory + re-copy the files after any miss.
- The funding recipe (all self-serve): the mint key
  (.secrets/pusd-shielded-pool-chipnet-mint.json — ~59.97M tPUSD left) needs a
  faucet claim before the token sends (it was down to 9.8k plain sats);
  send-tpusd.mjs --amount 1000/500 --token-sats 80000 --bch 0 lands the exact
  DS/DE shapes; the T's ≥191k plain UTXO at A came from the old faucet claims.

**Heavy compute** (circuit compile, Groth16 setup, proving, benchmarks) runs ONLY on the
dedicated `bch-infra` VPS — never the dev host.


### THE M3 MAKEOVER — the full component map (the standing rules stay in AGENTS.md)

## THE M3 MAKEOVER (2026-12-01) — COMPLETE, LIVE

**The user's order: a FULL Material Design 3 (m3.material.io) makeover of the
entire app + "TAILWIND ONLY, NO NATIVE CSS" (a standing order — same as the
dashusd project).** All 33 component/view files converted; 841/841 tests;
coverage 89.43% stmts / 91.26% lines (above the 89 floor); VM build clean;
14/14 computed-style M3 assertions + ZERO pageerrors; the visual baseline
RE-CAPTURED (deterministic, compare 0.000%). Net −1,332 lines (2,287 lines
of scoped CSS deleted).

**The foundation (`src/assets/tailwind.css`) — the ONLY CSS file:**
- `@theme inline`: every legacy token keeps its `--color-*` utility mapping;
  the full M3 role set added (primary/secondary/tertiary containers, error
  roles, the five surface-container levels, outline/outlineVariant,
  inverseSurface, scrim).
- `@theme`: the COMPLETE M3 type scale as `--text-*` tokens
  (display/headline/title/body/label × L/M/S with per-role line-height +
  letter-spacing + the 500 weights) and the motion tokens (`--animate-rise`,
  `--animate-slide-in`, `--animate-drift[-reverse]`, `--animate-wc-pulse`)
  with their `@keyframes` INSIDE `@theme` (the sanctioned keyframes home).
- `@layer base` = TOKEN INFRASTRUCTURE ONLY: @font-face, the universal reset,
  html/body/#app chrome, element-level typography defaults (h6 = the M3
  label-small overline — note it is NO LONGER red; bare `h6` call sites that
  need emphasis now use `text-fg`), the `.app` LAYOUT tokens
  (--max-width/--header-height/…), and the desktop re-scope.
- `@layer components`: the ONE shared `.input-base` (M3 outlined field,
  12dp corners), built with `@apply` — plus the WizardConnect Vue-transition
  class pair (Vue applies those dynamically; @apply-only is the sanctioned
  exception).
- **THE COLOR TOKENS LIVE ON `body` / `body.dark`** (NOT `.app`!):
  WizardConnect TELEPORTS to <body>, outside `.app` — token utilities on
  teleported content resolve to NOTHING if the vars live on `.app` (that is
  why the old WizardConnect used hardcoded colors). The App.vue watcher
  already toggles `document.body.classList.toggle('dark')` app-wide, so
  `body.dark` re-defines the whole palette for BOTH the shell and any
  teleported layer. NEVER move the color tokens back onto `.app`.
- The M3 palette: brand blue #0B57D0 family (light: P40/90/10 + N98
  surfaces; dark: P80/30/90 + N6); error = the M3 baseline #B3261E/#F9DEDC;
  `--secondary` now = secondaryContainer (the Button `secondary` prop is the

### The Concierge state (2026-11-26 record)

  `--success-fg` (white light / deep-green dark). Contrast pairs verified.
- `@custom-variant dark (&:where(.dark, .dark *))` — Tailwind's `dark:`
  variant is rebound to the app's `.dark` class mechanism; `short:` and
  `xs-mobile:` custom variants unchanged.

**Component map (all utilities, zero scoped CSS):** Button = the 4 canonical
variants (filled/tonal/outlined/error) with state layers (the precomputed
`*-hover` tokens = the 8% on-color overlays; outlined uses `bg-primary/8`),
M3 disabled (bg-fg/12 + text-fg/40), elevation-1 ON HOVER ONLY (filled rest
FLAT — the colored halos are gone), label-large type. Toggle = the true M3
switch (52×32 track, 24/16px thumb, outline unchecked / primary checked,
38% disabled). Tabs = the M3 segmented rail (surfaceContainerHigh pill +
secondaryContainer selected segment). Header = the M3 center-aligned top
app bar (65px — the Modal calc dependency; 48px icon buttons with the
fg/8 state layers; `[&_svg]:fill-current` replaces the `:deep(svg *)`
scoped rule; the hairline divider is DROPPED per M3). Spinner = the M3
circular progress arc (the 8-dot Load-Awesome choreography is retired).
Notification = the role-paired banners (success/error). Popup = the M3
scrim (32% black + blur). ALL popups = M3 dialogs (28dp corners,
surfaceContainerHigh shadow, PLAIN headline headers — the colored bands are
gone; Warning/Concierge use the icon-in-error-container pattern).
WizardConnect = full token theming (light sheet in both themes — it was
dark-only). Dashboard = the solid-primary hero (28dp, onPrimary display
figure) + glass stat chips (the `stat-tile`/`tile-label` marker classes are
KEPT — views.spec asserts them) + the tonal WizardConnect card + filled
action cards. Setup/Restore = primaryContainer onboarding cards. History =
M3 list rows (the tonal icon chip via `before:` utilities + group-hover).
Settings/Advanced = M3 list/section styling. The i18n'd Concierge hub needs
NO template changes — it inherits the palette through the tokens.

**Marker classes kept for specs:** `stat-tile`, `tile-label`, `tooltip`,
`active` (Tabs/Toggle/Popup/History items), `knob`, `disabled`, `error`,
`note`(+`success`/`error`), `seed-warning`/`seed-words`, `date`, `item`,
`incoming`, `pending`, `wc-card`, `.popup .solid`. The invalid-utility bug
`text-muted` (no such token — it generated NOTHING) was fixed app-wide to
`text-fg-muted`, and Wallet's active switcher sub-line white→`text-primary-fg/90`
(white was unreadable on the dark-mode light-blue primary).

**Verification recipe (all on the apecsdev VM — NEVER the dev host):**
rsync the tree → `npx vitest run --coverage` (841) → `npx vite build` →
`node .m3-probe.mjs dist-vite` (14 computed-style assertions) →
`scripts/visual-baseline.mjs capture|compare` (CHROME_BIN= the portable
Chrome). The scratch probe is `apps/web/.m3-probe.mjs` (gitignored).



## CURRENT MISSION (2026-12-14 → 2026-12-17 — COMPLETE, ARCHIVED) — THE PQVAULT v5 UPGRADE: the rev-5.0 template is LIVE ON nito.cash (the first production v5 deployment anywhere), the chipnet + mainnet acceptances are CONFIRMED ON-CHAIN (incl. THE FIRST TOKEN-AWARE Q-DAY ESCAPES in history — chipnet `f9af1feb` @375,393 + MAINNET `d698a5d7` @981,785), and the owner posted the @bca proof reply (topic 2796 post #8)

The full arc, tranche by tranche (all pushed; the dossier:
`docs/PQVAULT-V5-MODULE-MAP.md` — the port map, both ledgers, the landmines):

- **Sources (Tranche 0, `cabaf4c`):** the spec repo cloned @rev5.0 (`824e181`),
  every module hash verified, MIT-0 confirmed in the readme; the module map
  (the port blueprint) committed.
- **The port (Tranches 1-2, `6ab8785` + `53d8b2d`):** script.js (the 7 module
  constants + `MODULE_SHA256_V5`, byte-exact builders — the 69-B router_b, the
  62-B prevout_b shell) + vault-tx.js (deriveVaultParamsV5, the Mode-1/Mode-2
  builders, the S16 mirror) — additive-only, the rev-3.0 rail untouched; the
  upstream oracle 100% green on our pinned libauth; THE MODE-2 BUG (the inline
  sighash-builder, not a data push) found by byte-diff against a faithful
  upstream replication.
- **The wiring (Tranche 3, `1789d32`):** the shared-keyset property (both
  templates' params on ONE 2-SLH-keygen pass), the scan-probe migration seam
  (a funded lock never orphans across any flip), the template dispatch, THE
  v5 ESCAPE IS TOKEN-AWARE (holdings sweep sats AND payload WHOLE), rekey
  targets the FLAG template; the flag stayed rev-3.0 until the acceptance.
- **THE CHIPNET ACCEPTANCE (Tranche 4a, `2747d60`):** the FIRST v5-CLASS SPEND
  EVER (`c7f42a9a` @375,379 — the 9,644-B escape unlock accepted by consensus)
  + the full panel lifecycle @index 2 + THE FIRST TOKEN-AWARE Q-DAY ESCAPE
  EVER (`f9af1feb` @375,393 — 18,813 sats + the full tPUSD payload WHOLE,
  through the product panel) + the boundary-crossing rekey (`69903304`
  @375,421 — a rev-3.0-bound session re-keyed into the v5 flag lock).
- **THE FLAG FLIP (Tranche 4b, `6e3dd22`):** `QV_TEMPLATE = 'v5'` — the
  ONE-constant release, finance-rail discipline satisfied by the REAL-MONEY
  acceptance; CI deployed it to nito.cash; the specs retargeted (1,478
  tests green, 89.93%/91.8%, floor 89).
- **THE MAINNET RUN (Tranche 5, on-chain + docs `95109de`):** the self-funded
  wallet (76,939 sats, NO external funding) minted the proof category
  `590b3043…` (anchor+mint @981,775) then ran all five legs through the
  panel: deposit `51bdb7c3` @981,780 → hybrid withdraw `8e5aec88` @981,781 →
  token deposit `71d751ff` @981,783 (the WHOLE 1M units in) → pure-PQ escape
  `2077b410` @981,784 → **THE FIRST TOKEN-AWARE Q-DAY ESCAPE ON MAINNET
  `d698a5d7` @981,785** (3,813 sats AND the full payload WHOLE). Ledger exact
  to the sat (fees 11,380/11,187 — the byte-oracle constants).
- **THE @bca PROOF POST:** the owner's own short reply, their wording, topic
  2796 post #8 — the direct answer to @bitcoincashautist's "expect rev 5 of
  the contracts": "We've run v5 on mainnet." Standing order recorded: post
  drafts are NEVER committed — they live only in /tmp.

**The session's hard-won lessons (the full list in the map §10):** THE
APOSTROPHE (`m/44'/145'/0'/0/0` hardened-account is the funding path; the
unhardened node fails OP_EQUALVERIFY and masquerades as a token bug); the
minting-re-emit demotion rule (a spent minting NFT re-emits as MUTABLE or
nothing — the 2026 VM reports token-rule violations as per-input script
failures); the NFT-census remedy (the burn guard's own message — move the NFT
out of the funding addresses; the owner's standard for any future haven:
`m/44'/145'/2147483647'/0/0`); the honest post-mortem (the session's own
scratch script burned the 1,000-sat demoted NFT via a hand-rolled hash160
missing its sha256 step — the 1M fungible supply + every proof leg untouched;
never hand-roll hash160, re-derive a destination before paying it); the
driver's expected-balance map (a token deposit's carrier sats are a HOLDING,
never BCH balance); THE PATH GRAMMAR (QV_PURPOSE = 20561 = 0x5051 = ASCII
"PQ", disjoint from 44'/49'/84'/86'; scheme 100' = (secp AND SLH) OR
SLH-escape).

**The post-mission product state:** nito.cash runs the v5 template in
production; BOTH rails stay live (the probe binds whichever template's lock
holds the funds — proven on-chain in both directions); the naming rule holds
("Quantum Vault" everywhere); the rev-3.0 vaults never orphan. History —
superseded as a work item; the live state is AGENTS.md's.

---

## CURRENT MISSION (2026-12-18, session end — COMPLETE, ARCHIVED) — THE PWA: nito.cash is INSTALLABLE ON iOS + ANDROID with the OFFLINE last-known-balance display (both the Dashboard AND the per-wallet views) + the "Nito Cash" brand ruling (commits `745a92e` → `12bb1c6`, all CI-green + live-verified on production)

**The owner's orders, in sequence:** (1) make the platform a PWA for
homescreen install; (2) NO offline for ANYTHING — then refined to: offline
MUST still display the MOST RECENT wallet balances beneath a banner that
clearly states the wallet is "CURRENTLY OFFLINE!"; (3) localStorage is the
right home for the data ("if you need to refactor to the SW, that's fine"
— it was NOT needed: the SW carries CODE only); (4) the cached-code
contract: "cached code only ever loads when you're actually offline" —
CORRECT!; (5) the instant-paint UX ("this also resolves having to WAIT to
see your last available balance"); (6) extend the offline display to the
per-wallet Wallet view — "i want it now"; (7) the manifest app name "Nito
Cash"; (8) the launcher icon shrunk to fit the circle; (9) "Nito Cash"
EVERYWHERE the name renders — titles only, URLs as-is.

**What shipped (745a92e, 22 files):** the `offline` store module + the
persist-omit rule (`offline.stale` runtime-only; `offline.bal` persists);
Dashboard instant-paint + guarded fetches + snapshot write; the global
`OfflineBanner` (M3 error role, Tailwind-only, mounted in App.vue outside
the scroll wrapper); `public/sw.js` (network-first navigations, cache-first
immutable `/assets/*`, stale-while-revalidate statics, ZERO api/data
caching, versioned cache `nito-shell-v1`, skipWaiting + old-cache cleanup);
PROD-only registration in `main.js` (`.catch(() => {})` — the unhandled-
rejection gate); the opaque 180px `apple-touch-icon` (flattened onto
#eef1f3 — the alpha analysis: the logo is a DIAMOND spanning the full 512
canvas, ~50.8% opaque / ~49.4% transparent, bimodal); the maskable icon;
7 modern-iPhone startup screens (resized from the 1242x2688 master — all
19.5:9, exact-aspect resizes); manifest `id` + relative icon paths.

**The same-session follow-ups:** `b64d0fa` — the per-wallet Wallet view
joins the feature (`offline.wbal`: `{ net, bchSatoshis, pusdRaw, at }`;
the same instant-paint/guard/serve/write flow; `getTokenBalance`'s
NULL-on-error return treated as the failure signal alongside a throw);
`44f90b0` — the maskable diamond 80% → **64%** (the launcher mask circle is
~66% of canvas; the owner saw the tips clipped flat); `df8f129` — the brand
sweep (browser/og/twitter titles, the LOADING screen wordmark, Setup copy,
source comments, manifest `name` + `short_name`, and the poster's rendered
"NITO.CASH" wordmark surgically retypeset in the repo's own Poppins
semibold at the exact slot (955,348; 382x46 vs the original 380x46;
OCR-verified "NITO CASH") — every URL untouched); `12bb1c6` — the CI-catch
fix (below).

**The BigInt landmine honored:** every PUSD figure persists as its DECIMAL
STRING — the persist serializer THROWS on BigInt and the plugin SWALLOWS it
(the pool.multi6Scan lesson, which silently killed every subsequent
localStorage write); `formatPusd` accepts decimal-strings, so no
reconstruction is ever needed.

**The CI catch (the session's process lesson):** the brand sweep missed
`tests/unit/Splash.spec.js:17` (it still asserted the old "Nito.cash" h1)
because the gate-box suite run had STARTED before the brand edits synced —
the run passed against a stale tree, CI failed on the final one, and the
deploy was correctly blocked. The fix re-ran the FULL suite from the final
tree (1493/1493) before pushing. Two landmines added to AGENTS.md: sweep
**tests/** on any rename; gate the FINAL tree. (Also: the suite is now
~360s — the Quantum Vault's SLHDSA spec alone is 147s — the old blocking
`timeout 178` recipe kills it before the summary; the gates block now says
detached + poll.)

**New test landmines codified:** Pinia persist subscriptions flush ASYNC
(`await nextTick()` before localStorage assertions — the cauldron-store
pattern); the vuex-shim's `mapState` resolves through the GLOBAL facade,
NOT `this.$store` (component specs must boot a REAL store).

**Gate record:** 145 files / 1,493 tests (1,490 on the PWA commit, +3 on
the Wallet extension), all passing; coverage 90% statements / 91.86% lines
(floors 88.9 / 89); rolldown builds 3.33s / 2.46s on the namecheap box.

**Live verification (production, curl'd from the dev host):** `<title>Nito
Cash — Hush Your Money™</title>`, og/twitter titles "Nito Cash", manifest
`name` + `short_name` "Nito Cash", `sw.js` 200 `application/javascript`,
`apple-touch-icon.png` 200 (alpha-mean 1.0, fully opaque), maskable
trim-bbox 328x328 centered on 512, all 7 splash sizes 200, poster OCR
reads "NITO CASH" at the original slot. The owner installs from the
homescreen on BOTH platforms; pre-deploy installs must be REMOVED +
re-installed to pick up the name/icon captured at install time.

History — superseded as a work item; the live state is AGENTS.md's.
