# SESSION HANDOFF — the BLS12-381 client port (2026-12-08, session end)

**For: the next session. Read this FIRST, then the repo AGENTS.md's 2026-12-08 mission
section. The chipnet multi-wallet mission (2026-12-04) stays QUEUED behind this one.**

The arc so far: the EF's BN254 warning (2026-12-06) → the migration dossier
(hushyourmoney `83ae1a5`; user orders: NO restart, move off BN254 immediately, two
pools — BLS12-381 today / PQ STARK future, PUSD PARKED) → the 3-slot MPC ceremony
EXECUTED both phases (order FIXED: Nito → Hush → the user personally; Nito's slots:
PoT `e9879a4f…`, zkey p2#1 `e603513e…`) → Hush deployed the BLS pool on chipnet +
confirmed the full lifecycle → our review APPROVED (`9f49db1`) → the client port
phases 1+2 SHIPPED (`ab33325`, `e10a21b`). **The mission now: finish the client and
run the §8 browser acceptance.**

---

## 1. The verified facts (do not re-derive; all chain-verified 2026-12-08)

### The pool (LIVE on chipnet, deployed 2026-12-07T22:37Z)

| fact | value |
|---|---|
| category (= anchor txid) | `56f3a4e1e6fb1ca7bf53230fb8dc7a8da432102399ffe0280891c244a9efb94f` |
| mint tx | `659b8c3513fe994baeb63af3b0dd0a606b0d5b42c48ab9f2300594d4b38f8c5c` (minting NFT + 100,000,000 FT) |
| deploy tx | `22258f58930476c9c957b9a165ad8f40412452ba41996c04267aadcaf215f2a0` (state NFT at :0) |
| program locking (P2SH32) | `aa20172e0095513d5f078d0f702e3b370bf3a4f9fa10b5ab67070d2b44d9822de3ef87` |
| program code | 7,089 B, sha256 `2c5b25389582a340a61920bed3a40f0cc830c1304029f3667ba6a3fbef2d29fd` — the ASSEMBLED runtime blob (chunks 4,229+2,200+660 B pushed on action inputs 1/2/3); the P2SH redeem is a 168-B TRAMPOLINE (hidden layer — vendored as `BLS12381_PROGRAM.trampolineRedeemHex` + `blobHex`) |
| walkA / walkB lockings | `aa20b564ac35…ccde87` / `aa20c1de6d82…427a87` (redeems 278/291 B — vendored as `walkScriptHex`) |
| guard | `aa20023bd733…3d087`, K=64, batch `7ee14133…` minted 64 P2PKH blanks (2 spent per action → **58 remain at Hush's wallet; NO vending on this pool — transfer on ask**) |
| the lifecycle | DEPOSIT `2771bfc3…` (1,000 FT → notes 400+300+300) → TRANSFER `213d5011…` (spent 0,1 → 280+210+210) → UNSHIELD `42d2d655…` (400 FT paid publicly at out2, 1,000 sats; final state **600 shielded, 5 notes, 6 nullifier keys**) |
| the wire | SIX inputs: fuel pair 0/1 (program locking, tagged NFTs = SHA256(carrier[0..64]); a deposit's FT rides fuel0 TOGETHER with the NFT), step 2 (tokenless, 1,000 sats, burn-by-omission), state NFT 3 (64-B commitment = LE32(noteRoot) ‖ nullSetRoot, FT = balance), walkA 4, walkB 5; out0 the 201-B carrier, out1 the new state (10,000 sats float), out2 the payout (unshield only, ≥1,000 sats) |
| fees | ~65k sats/action, VALUE-INDEPENDENT; locks pay 2 sat/B (the live lock 2369d12d: 1,642 sats over 821 B) |
| the nullifier set | ON-CHAIN-ENFORCED sha256 depth-254 SMT keyed by the RAW nf limbs (NOT a hash of them); walkA: old-walk (zeros leaf) → nullSetRootBefore + new-walk (spent marker) → midRoot; walkB: old → midRoot, new → finalNullRoot |
| genesis state | the EMPTY tree: `LE32(zh[20]) ‖ EMPTY_NULL_ROOT` = `9748c184…7af1809e579b9be…7b43` (zh[20] = `4114431861717178184197895769374077586304410975344107986503971619477680900247`); EMPTY_NULL_ROOT == the v4h pools' genesis nullSetRoot (`e579b9be…`) — same construction |

### The proving assets (on the VPS `/root/bls-test/`; the RELEASE is asked but NOT yet shipped)

| asset | sha256 |
|---|---|
| `pool4_bls_final.zkey` (168,510,746 B) | `757882beff8eeca3299f1aabf84d3eb432e29f1266daf5d9873e170d23c919c4` |
| `pool4_bls12381.wasm` (2,310,864 B) | `369ae1989830d032a63c960fac054aacb1449a1082a675373faeff3c564462b4` |
| `verification_key_bls.json` | `c30cf2f0681e55f8b4a0c291802419c652957abe4334a15e3cda05c1fadf2bfa` (groth16/bls12381/nPublic 2/IC 3) |
| ceremony chain | PoT: Nito `e9879a4f…` → Hush `b1ad985e…` → user `4eb5baa0…`; zkey: Nito `e603513e…` → Hush `e6ccc3a3…` → user `6e0f5cd9…` — full record: `../hushyourmoney/docs/BLS12-381-CEREMONY-PACKAGE-2026-12-07.md` §8 |

NOTE: the existing GitHub release `role2-proving-assets-v3-v1` is the **BN254** post-MPC
set (wasm 3.6 MB / zkey 120 MB class — verified via the API), NOT the BLS assets.

### The oracle fixtures (committed in `apps/web/tests/fixtures/pool/`)

- `bls-op.json` — Hush's proved UNSHIELD op 42d2d655 (the covenant limbs, proof,
  publicSignals, the 254-sibling nullSet walks, outNotes WITH SECRETS).
- `bls-pool-state.json` — the pool's own state record (the 5 live notes with secrets,
  the 9-leaf tree, the 6 nullifier keys, the program/guard descriptors).
- `bls-unshield-scenario.json` — the live prevout specs + the FULL expected tx hex.
- `bls-lock-oracle.json` — the live lock's inputs/outputs + fee.
- `zh-bls12381.json`, `verification_key_bls.json`.

## 2. The client port — what's SHIPPED (commits `ab33325` + `e10a21b`)

| module | role | oracle pin |
|---|---|---|
| `src/lib/pool/poseidon-bls.js` | the official-grain Poseidon (t=3 R_F=8/R_P=57, t=5 R_F=8/R_P=60), pure BigInt over Fr | the zh ladder == the fixture; zh[20] → the genesis commitment |
| `src/lib/pool/notes-bls.js` | commitments `Poseidon5(v, ownerPub, rho, r)`, nullifiers `Poseidon3(nk, rho)`, the tree assembly, actionHash (== the v3 recipe) | cm0/1/2 == the live carrier limbs; treeRoot == op.newRoot == the state root; actionHash == publicSignals[1] |
| `src/lib/pool/nullset-smt.js` | the depth-254 SMT: `smtWalk`, `makeNullSetSmt(keysHex).root()/.siblingsFor()` | `siblingsFor` BYTE-EXACT vs the live witness; the 4 walks replay; the 6-key root == the on-chain commitment's nullSet half |
| `src/lib/pool/bls/` (the vendored bench) | `math.mjs` (noble-based field/pairing + the VK-derived constants, every structural fact asserted at import), `protocol.mjs` (the witness layout/transcript/prover/`txPushes` — the DEPLOYED pool placement baked: blob carriers [1,2,3], lens [4229,2200]), `vm.mjs` (the bch-2026 gate + `unlockingsFor`), the generated `fixtures.js` (the ceremony VK + proof fixtures) + `layout.js` | all 6 unlockings BYTE-EXACT vs the live tx; `verifyValues` confirms; the VK == verification_key_bls.json |
| `src/lib/pool/bls-action.js` | `buildBlsAction({op, pool, prevouts, walletLockingHex, balanceBefore})` → the full tx + sources + txid + fee | **the ENTIRE live unshield regenerates — txid `42d2d655…`**; the VM gate ACCEPTS all 6 inputs both modes |
| `src/lib/pool/bls-lock.js` | `buildBlsLock({pool, tag, shield, fundingUtxo, blanks, supplyUtxo?, changeAddress, privateKey})` → the signed lock + the `actionInputs` handoff (the five prevout specs) | the live lock's 6 outputs byte-exact (same inputs → same 70,716-sat change) |
| `src/lib/pool/verifier-program-bls.js` | `BLS12381_PROGRAM` (lockings, codePin, blobHex, trampolineRedeemHex, walkLockings/Pins/ScriptHex, sizes, sats, asset hashes, ceremony) + `BLS12381_GUARD` | every value chain-verified in the review |
| `registry.js` | the `chipnet-pusd-role2-bls12381` entry — **LAST** in chipnet (`getDefaultPool`/`getProverPool` unchanged), `walletProverCompatible: false`, `status: 'awaiting-client-port'` | the registry IS the pool object the specs use |

Tests: `pool-bls-crypto.spec.js` (19) + `pool-bls-action.spec.js` (7). Suite state:
**98 files / 900 tests green, coverage 89.07% stmts / 90.87% lines** (above the ratchet).

## 3. THE REMAINING WORK (the next session, in order)

### (a) The scan decode — the 64-B commitments + the BLS tree/nullSet tracking

`src/lib/pool/decode.js` + `scan.js` currently assume the 2/3-out shapes and 32-B state
commitments. The BLS pool needs:
- the state NFT commitment = 64 B (`LE32(noteRoot) ‖ nullSetRoot`) — decode both halves;
- the action decode: 6 inputs (identify the fuel pair by the tag commitment, the state
  by the 64-B commitment + balance FT, the walks by their lockings), the 201-B carrier
  (the existing 3-out carrier parse applies — cm2 form), the outputs;
- the scan must track BOTH the note tree (assembling cm limbs into the leaf list — the
  `treeRootBls` math) AND the nullSet (the carrier nf limbs ARE the keys — the set
  updates per action; `makeNullSetSmt(root)` is already the verifier-side check);
- `scanPool` validation: the recomputed actionHash == the proven n1 (same as v4h), the
  root chain (n0 == the prev state's root half), and NOW ALSO the nullSet root chain
  (the state commitment's second half — the walkA/B anchors);
- the note decryption path: the BLS notes use the SAME note shape (value, ownerPub,
  rho, r, nk) — the carrier/encrypted-note delivery (NP01) is unchanged.

Oracle: `bls-pool-state.json` + `bls-unshield-scenario.json` — the scan of the pool's
scripthash history must reproduce the state file's leaves/root/nullSet/notes exactly.

### (b) The prove-first orchestrator (`src/lib/pool/bls-actions.js`)

Port `role2-actions.js` to the BLS flow (all the pieces exist now):
1. build the op: select in-notes (2) → out-notes → the tree append (appendIndex +
   `treeRootBls`) → the nullSet walks (`makeNullSetSmt` on the tracked keys →
   `siblingsFor` both keys → midRoot/finalNullRoot via `smtWalk(SPENT_MARKER, …)`) →
   the covenant limbs + the actionHash (== the second public input);
2. **snarkjs `groth16 fullProve`** in the browser: the wasm + zkey from the Worker
   mirror (see (c)); the witness input shape = the op generator's (`merkleRoot`,
   `actionHash`, the private signals) — reference `role2-op-witness-bls.mjs` for the
   exact circuit input fields (in the pusd-shielded-pool repo);
3. the tag = `SHA256(carrier[0..64])` → `buildBlsLock` (the lock depends on the carrier,
   prove-first) → `buildBlsAction`;
4. the pre-broadcast VM gate (`bls/vm.mjs evalTx` — both modes) then broadcast
   (lock + action together — the action may spend the lock's UNCONFIRMED outputs);
5. the off-chain note delivery (the existing outbox/mailbox path).

Demo economics: every action burns ~65k fuel sats + 2 blanks; a deposit also needs the
FT supply UTXO. The wallet needs ~70k sats + 2 blanks (+FT) per action.

### (c) The assets + the Worker mirror

- Hush ships `role2-proving-assets-bls12381-v1` (asked — hushyourmoney `dccdc11`; they
  said same-day on ask). Verify the sha256s vs §1 on receipt.
- Mirror via the prover Worker at `/assets/<name>` (CORS * — GitHub release assets send
  no CORS; the proven pipeline: the 98-MB 3-out zkey already mirrors fine; this zkey is
  168.5 MB). The Worker deploy runs from the apecsdev VM (`pnpm run prover:deploy`);
  the mirror names get pinned in `prover.js` (the B4 data-edit pattern — see the
  `role2-proving-assets-v3-v1` note in the registry's mainnet v4h entry).
- Until the release ships, the acceptance can run against the VPS copies pulled through
  the VM (the harness fetched the 3-out assets from the Worker; a local-file override
  exists for dev — the `*_URL` defaults in prover.js).

### (d) The §8 acceptance (the registry flip)

1. The funding arrives (Hush → wallet A `bchtest:qzzu85xnl99u534d9z40yu7c494hknppx5lu29gl8t`:
   12 blanks + 500k sats + 5,000 FT — asked `dccdc11`).
2. Wire the store: the pool selector + the action flows branch on the BLS shape
   (the `role2-actions.js` store action pattern; `submitRole2Action` branches on
   `pool.outputs`/`txInputCount` — add the BLS branch).
3. Run the browser SHIELD → TRANSFER → UNSHIELD via the real Wallet UI on chipnet
   (the `role2-browser-accept.mjs` harness pattern; wallet A restore; wallet B's
   delivery point for the transfer). Harness notes: the per-action wait is a NODE POLL
   loop (the single long waitForFunction trips puppeteer's 180 s protocol timeout —
   the cold 168 MB zkey download + the prove).
4. Forward the txids to Hush (they verify the shape on chain), then flip
   `walletProverCompatible: true` + `status: 'live'`.

### (e) Carried items (small, slot them in)

- **The BN254 insecure-curve labeling pass** — registry/UI notes marking all live BN254
  pools demo/testnet-only pending the migration (still owed from the EF-warning session).
- **The 182-PUSD v4h note state** — LOCATED (`~/cov/role2-pool4-state.mainnet-v4h.json`
  on the apecsdev VM: 8 notes, 92 base, FULL secrets + the op JSONs; ~95 base
  permanently dead per the 12-01 ledger; ~5 base A/B dust) — PARKED by user order.
  The migration path (unshield-from-v4h or migrate-to-BLS) is recorded in the review §3.
- **F1 (filed with Hush)**: their gates ran on a different category's build — the
  deployed-build gate rerun is THEIR task before the mainnet cut; do not relitigate,
  just check their fresh reports when they land.
- The 2026-12-04 chipnet multi-wallet mission (WizardConnect NULLFAIL re-verify etc.)
  stays queued.

## 4. The landmines (all measured this arc)

1. **libauth encodes the token category from DISPLAY order** — it reverses on both
   encode and decode. Outputs/sources take `pool.assetCategory`, NEVER the on-chain LE
   form. (Found by byte-diff vs the live tx at byte 54,389.)
2. **Vitest fixture resolution**: use `join(process.cwd(), 'tests/fixtures/pool/…')` —
   the `new URL(literal, import.meta.url)` pattern is REWRITTEN by Vite's import
   analysis and breaks (the pool-prover-pin spec precedent).
3. The snarkjs VK JSON points carry a trailing projective `"1"` — `slice(0, 2)` /
   `flat().slice(0, 4)` when comparing coordinates.
4. Plain-node JSON imports fail — vendor JSON as generated `.js` modules
   (`poseidon-bls-constants.js`, `bls/fixtures.js`, `bls/layout.js`).
5. The zkey contribute does NOT print the first challenge hash (debug-suppressed,
   snarkjs cli.cjs:1160) — the input binding lives in `powersoftau/zkey verify`'s
   chain print. Entropy: stdin pipe at run time, never a file, never argv, discarded.
6. Detached jobs on the VM: script files + nohup (never inline `&& … &` chains);
   kill by exact PID only (`pgrep -f` self-matches the invoking ssh session — exit 255
   silent death, hit live twice).
7. VM ssh has no node in PATH — `export PATH=$HOME/bin:$PATH` + run vitest as
   `node node_modules/vitest/vitest.mjs run` (npx is absent in non-interactive ssh).
8. The 2-sat/B lock fee policy (NOT 1) — the live locks pay exactly 2 sat/B on the
   100-B-placeholder probe.
9. Heavy multi-second crypto specs: give explicit timeouts (the action spec uses
   120–240 s; the full-tx oracle ~13 s, the VM gate ~1.8 s).
10. NEVER build on the dev host — rsync to the VM (the scp-per-file flow this session)
    and run vitest there. Never a non-frozen pnpm install on this repo.

## 5. The verification recipes

```bash
# the BLS oracle specs (fast, from apps/web on the VM):
export PATH=$HOME/bin:$PATH && cd ~/apps/nito.cash/apps/web
node node_modules/vitest/vitest.mjs run tests/unit/pool-bls-crypto.spec.js tests/unit/pool-bls-action.spec.js

# the full gate (the ratchet: 89% lines/statements):
node node_modules/vitest/vitest.mjs run --coverage

# a live chain fact-check (plain node, read-only, from apps/web on the dev host):
node --input-type=module -e "…ElectrumClient('nito.cash','1.5','chipnet.bch.ninja',{port:50004,encrypted:true})…"
# (NOTES/bls-handoff-verify.mjs + bls-witness-smoke.mjs hold the full 97-check harness)
```

## 6. The commit chains + the key paths

- **nito.cash**: `ab33325` (phase 1: the crypto core + the registry) → `e10a21b`
  (phase 2: the vendored bench + the builders). Both CI-green + deployed.
- **hushyourmoney**: `83ae1a5` (the EF dossier) → `067fba1` (the ceremony-package
  review) → `33b8ab3` (the PoT slot-1 record) → `56408b9` (the zkey slot-1 record) →
  `9f49db1` (the chipnet handoff review: APPROVED + the two asks answered) →
  `dccdc11` (the funding + release ask).
- **Key paths**: the ceremony record `../hushyourmoney/docs/BLS12-381-CEREMONY-PACKAGE-2026-12-07.md`
  §8; the handoff `…/BLS12-381-CHIPNET-HANDOFF-2026-12-08-NITO.md`; the review
  `…/BLS12-381-CHIPNET-HANDOFF-NITO-REVIEW-2026-12-08.md`; the bench source
  `pusd-shielded-pool/bls12-381/` (+ the VPS `/root/bls-test/` + the bench worktree
  `/root/bls-test/g16cs-bench/chunked/bls12-381/bls-native-sound/`); the Hush state
  `/root/bls-test/bls-pool-state.json` + the op oracle `/root/bls-test/bls-op.json`.

— end of session 2026-12-08. The client's hardest cryptographic lift is DONE and
byte-exact; the next session is the scan/orchestrator wiring + the acceptance run.
