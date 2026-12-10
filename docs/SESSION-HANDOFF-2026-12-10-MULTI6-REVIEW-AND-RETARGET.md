# SESSION HANDOFF — 2026-12-10 (session 2): the MULTI6 review APPROVED, the mirror re-pinned, the client re-target PHASE A shipped

Read FIRST: `/Workspace/apecsdev/hushyourmoney/docs/MULTI6-CHIPNET-POOL-INTEGRATION-HANDOFF-2026-12-10-NITO.md`
(the Hush integration handoff, commit `90a1818`) + the ceremony record in AGENTS.md. This doc carries OUR
side: the review's verified facts, what shipped, and the next session's work items.

## 1. The state (all verified 2026-12-10)

- **The pool is LIVE + CONFIRMED on chipnet** — category/anchor `7593befd…` → mint `aac655c9…` →
  deploy `d5e33ce2…` (733 B, 8 outs) at **block 367,758** (block `0000000000000a344c…`, Dec 9 21:40:45
  UTC). The handoff's "pending confirmation" was STALE — the war ended before we read it.
- The ceremony chain CLOSED: setup `d2c1f7ee…` → my #1 `5739aded…` → Hush #2 `6b20838e…` → the owner #3
  `408978bb…` → final zkey 149,842,507 B `f58b336d361bcf6f…56b59b59e` → VK `2dead7eea8c35724…7fa590`.
- Release `role2-proving-assets-multi6-bls12381-v1`: zkey f58b336d… / wasm 2,585,771 B `8efdc1e0…` (the
  FREEZE pin — a DIFFERENT circuit from the single-asset BLS wasm 369ae198…; "never moves" = through
  phase-2) / VK 2dead7ee… / fixtures `0c7a9a6d…` (five REAL proofs — groth16 "OK!" ×5 + tampered control
  rejected, verified client-side during the review) / SHA256SUMS.
- On-chain pins decoded from the raw deploy: program dust outs 1-3 locked `aa20509f4d66b33a…e8187`,
  walkA `:4` `aa209d16aed3…4800487`, walkB `:5` `aa208204ca76…9f8887`, float `:6` H `aa20059b6867…7af3ab3587`,
  state NFT `:0` (category 7593befd…, mutable, commitment `9748c184…5627b43` = LE32(zh[20])‖EMPTY_NULL_ROOT
  — the SAME value our pool-bls-crypto spec asserts from first principles), deployer change `:7`.
- The category-dependence landmine CONFIRMED + REPRODUCED: my own `pool-build-multi6.mjs` run on the
  ceremony VPS with `POOL_CATEGORY_DISPLAY=7593befd…` → build record BYTE-IDENTICAL to theirs (json sha
  `657d3072…`), program 7,563 B `e855d7ec22e52a98…c323f90`, R 170 B `b9ddea23…273`, walkA/B/H shas match;
  3 smoke classes VALID both VM modes + 4 tamper gates rejected in the same run. The harness's `4a209b8e…`
  is the TEST-category family (default `0x2469acc5…`).
- Gates read + tallied: red team 68/68 (2 controls valid ×2 modes, 66 adversarial rejected ×2), sweep
  64/64 (nq 81..107). Fixtures' embedded vk ≡ release VK (minimal `ic` vs export `IC`, all points equal).

## 2. What shipped this session (all CI-green)

| commit | what |
|---|---|
| `e21f78c` + Worker `967ea4b4` | the mirror re-pin — all five MULTI6 assets serve at `prover.nito.cash/assets/` (byte-verified); the release manifest under `SHA256SUMS-multi6` (bare name stays = the BLS release) |
| `92efdb1` | re-target PHASE A — `src/lib/pool/notes-multi6.js` (Poseidon(6)/t7 commitments, packed 242-B actionHash, sentinel, categoryLimbs) reproducing ALL FIVE fixtures' publicSignals byte-exact; the fixtures pair committed at `tests/fixtures/pool/our-multi6.fixtures.json`; prover.js MULTI6 constants + B4 pins (table 28→34); specs `pool-multi6-crypto` (7) + the pin-table update. VM gate: **101 files / 932 tests rc=0, coverage 89.80% stmts / 91.83% lines** |

## 3. Next session — the re-target, phases B→E (in order)

1. **B — the vendored program protocol**: port `pusd-shielded-pool/bench-multi6/` (`script.mjs`,
   `pool-hook-multi6.mjs`, `walk-scripts`, `hlock-multi6.mjs`) into `src/lib/pool/multi6/` (the
   `bls/` pattern): the 7,563-B program's unlockings + the both-mode VM gate. Oracle = the deployed
   program sha `e855d7ec…` (reproduce via `POOL_CATEGORY_DISPLAY=7593befd…`, `BLS_VK_FIXTURES=<the
   release fixtures>`; the live bench runs on the ceremony VPS at
   `/root/bls-test/g16cs-bench/chunked/bls12-381/bls-native-sound/` with deps at `/root/bls-test/node_modules`).
2. **C — the envelope builder**: class dispatch (transfer/multi2 7-in; unshield/deposit-SPAWN/bch-topup
   8-in; deposit-EXISTING 9-in; inputs 0-6 FIXED `[prog0, prog1, prog2, state, walkA, walkB, BCH-float]`;
   the deposit user UTXO must carry EXACTLY pvAbs FT; deposit classes may carry ONE change output); the
   210-B carrier writer (prefix `6a 4c d2`; fields nf0|nf1|cm0|cm1|cm2|depCatHi(16)|depCatLo(16)|
   pvAbs(8)|pvSign(1)|bchAbs(8)|bchSign(1) — newRoot OFF-WIRE, rides out1's commitment); the on-chain
   category composition = `dcLo ‖ dcHi` (the raw LE carrier slices SWAPPED, no reversal op).
3. **D — the witness builder + the scan**: the witness schema per
   `pusd-shielded-pool/bls12-381/gen-our-fixtures-multi6.mjs` (appendIndex + appendSiblings with the
   dense-shape assertion, assignOut/tokenSlot/bchSlot one-hot, nk[2], isDeposit); prove-first under the
   final chain; scan decode = out1 commitment `newRoot(32)‖finalNullRoot(32)`, per-category holdings +
   float tracking (the op state reference shape: `/root/bls-test/bls-pool-multi6-state.json`).
4. **E — store + Wallet.vue**: the in-pool BCH balance as a FIRST-CLASS number (fees draw it down;
   deposits/topups refill); NO fee input, NO lock tx, NO signature on transfers; the deposit =
   the shield (phantom in-notes, the BLS-deposit pattern). Registry entry `chipnet-multi6` LAST
   (defaults unchanged) with `walletProverCompatible: false` until the acceptance flips it.
5. **The §6 browser acceptance** — AFTER Hush's on-chain matrix fires (their §5: deposit-spawn,
   deposit-existing, transfer-fee, multi2, bch-topup, unshield on-chain before we start).

## 4. Landmines + operational notes (this session's finds)

- **Electrum ports**: chipnet `:50004` (our networks.js pins) currently accepts TLS but serves
  DEAD/EMPTY sessions on both pinned servers; their op tooling uses `:50002` (works — the raw deploy
  was fetched through it). Health-check BOTH before the browser acceptance or the scan silently
  sees nothing. (`@electrum-cash/network` on 50004 CONNECTS but requests resolve empty — worse than
  a hard failure; a probe returning empty objects ≠ data.)
- The op state file `holdings: {}` — the matrix has NOT fired yet (as of the review).
- Test-suite discipline: the `views-extra` "tracks the countdown" spec timed out ONCE on the loaded
  VM (green in isolation + in the final full run — the known timing-marginal class); the pin-table
  spec must be updated whenever prover.js B4 gains entries (28→34 this session).
- The generator's `merklePath` uses Map/zeros-fallback semantics with the SAME zh ladder — our
  `notes-bls` tree machinery carries over unchanged (verified numerically: 5/5 fixtures' merkleRoot
  reproduce through our ladder).
- The sweep report's kind labels (fee 36 / topup 16 / multi 12) ≠ the commit prose (38/13/13) — same
  64 total, all valid; pure labeling nit, do not "fix" the report.

## 5. Phase A+B SHIPPED (session 3, commits 92efdb1 + 0e27b6d, both CI-green)

Phase B is DONE: `src/lib/pool/multi6/` — `program.js` (GENERATED from the VPS regeneration of the
DEPLOYED program: blob e855d7ec…, R b9ddea23…, the 35-B lockings whose P2SH32 mids = **hash256**
(double sha256) of each redeem, matching the on-chain aa20509f4d66…/aa209d16…/aa208204…/aa20059b…),
`layout.js` (3-blob split), `wire.js` (the 210-B carrier, nullset wrappers with the replay check,
walk/H witness assembly — measured 8445/8425/39 B, the ≤75-B direct-push opcode), spec (9).
Landmines learned: the bench's `siblingsFor` yields RAW Uint8Arrays (not hex); P2SH32 lockings are
35 B (`aa20<hash256>87`) and embed hash256, NOT single sha256; the dump REQUIRES the
BLS_VK_FIXTURES env (without it the blob differs — VK-derived bytes). Next: Phase C (the envelope
builder, `bls-action-multi6.js` — the class dispatch per pool-build-multi6.mjs's three shapes),
then D (witness + scan), E (store/UI), the acceptance.

## 7. Phase D SHIPPED (session 5, commit 08d5f28, CI-green — 104 files / 958 tests, 92.03%)

`multi6-witness.js` (buildMulti6Witness) — the gen recipe ported: category-bearing in/out notes,
the phantom-pair deposit (provided = deterministic / omitted = CSPRNG), the 3-append ladder,
THE SLOT SOLVER (assignOut/tokenSlot/bchSlot one-hots + the exact per-slot conservation —
deposit depCat-outs force slot 2; a carve requires a sentinel in-note; zero-flow relaxation
preserved). **ORACLE: all FIVE generator inputs reproduced BYTE-EXACT** (the input-*.json set
fetched from the VPS + committed at tests/fixtures/pool/multi6-witness/). `multi6-actions.js`
(submitMulti6Action): prove-first, NO lock/tag/blanks — publicSignals bind + the sc re-fold
cross-check → buildMulti6Action → the BOTH-modes bch-2026 VM gate → broadcast → the note hook.
`multi6-decode.js`: the carrier read-back (frozen LE offsets), the 64-B state commitment, the
actionHash fold over carrier + the OFF-WIRE newRoot, the class-leg extraction (holdings/payout/
float) — the scan's per-action record. NOTE: actionHashMulti6 is POSITIONAL — route through
actionHashOfMulti6(sc). NEXT: phase E — the scan.js multi6 branch (decodeMulti6Action over the
scripthash history + root continuity + the append recompute + the nullset chain + per-category
holdings/float tracking), the store module + Wallet.vue (in-pool BCH as a FIRST-CLASS number;
NO fee input, NO lock; deposit = the shield), the registry entry `chipnet-multi6` LAST with
`walletProverCompatible: false` until the acceptance flips it; then the §6 browser acceptance
(AFTER Hush's on-chain matrix; electrum 50004/50002 health re-check first).

## 6. Phase C SHIPPED (session 4, commit d1b3f36, CI-green)

`multi6-action.js` (buildMulti6Action) — the class-dispatch envelope builder (E/M2/T/DS/DE/U)
over the fixed 7-input shape, per the bench's pinned smoke tables; spec (6) against the
committed release proofs. THE KEY ARCHITECTURE: the vendored bench is VK-parametric through
math.mjs's fixtures.js import — `multi6/math.mjs` + `multi6/protocol.mjs` are byte-identical
twins with ONLY the fixtures import swapped (`multi6/fixtures.js` = the release pair; math.mjs
re-verifies all five proofs against the multi6 VK at module load), so BOTH pools run
side-by-side in one runtime; `unlockingsFor` (bls/vm.mjs) is VK-free and shared. Measured
lesson: the unshield's carve (bch) funds fee + payout-dust (the smoke shape: bch == the dust
→ fee 0); the deposit's user sats EXACTLY cover the float delta + spawned dust (no change leg).
NEXT: phase D — the witness builder (prove-first: the scenario parts → snarkjs fullProve under
the final chain → buildMulti6Action) + the scan decode (out1 commitment newRoot‖finalNullRoot,
per-category holdings + float tracking, the H-locked UTXO recognition), then E (store/UI + the
in-pool BCH balance as a first-class number), the acceptance.

— Nito, 2026-12-10 (session 4)

## 8. The MAINNET acceptance handoff REVIEWED (session 6, 2026-12-12)

The Hush 2026-12-12 handoff (mainnet pool LIVE @ h981,075, category `4849888b…`, the full
five-class matrix confirmed with REAL PUSD) is APPROVED — `docs/MULTI6-MAINNET-ACCEPTANCE-
HANDOFF-REVIEW-2026-12-12.md` + the committed probe `apps/web/scripts/m6-mainnet-probe.mjs`:
**68/68 live checks PASS** (the §1 lockings, the genesis commitment, all six action shapes +
carrier limbs + fees + changes + the float ledger + the class legs + the conservation), PLUS
the deep scan validation — our crypto core reconstructs the whole mainnet history from the
carriers (6 append folds == the 6 newRoots, 6 SMT folds == the 6 nullset roots, 18 leaves /
12 keys). ONE finding (F1): the DE's on-chain fee is **61,000**, the handoff table says
60,000. Client impacts recorded: per-pool program constants (mainnet blob `9cecfa3b…` — the
read-only decode needs NO program constants); the sentinel-note sizing rule → a Phase E
store validation; 50002 the working electrum default both networks. NEXT (unchanged): Phase E
(scan.js multi6 branch = the probe's fold loop; store + Wallet.vue; registry entries LAST),
then the chipnet browser acceptance (the funding ask to Hush goes out when Phase E lands),
the mainnet read-only decode spec, then the flips.
