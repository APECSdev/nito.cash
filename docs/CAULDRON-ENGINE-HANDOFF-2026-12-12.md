# THE CAULDRON DEX ENGINE — SESSION HANDOFF 2026-12-12/13 (NITO, IN FLIGHT)

**The living dossier of the Cauldron engine build — the owner's three-leg order that
abstracts BCH out of the wallet UX. READ THIS FIRST in every Cauldron session.**
Every external fact below was fetched/probed live (host curl/node, IPv4) on 2026-12-12;
every repo fact cites file:line or commit. The Aleo rail's receive-page D-decisions
(D1–D5, handoff `ZANO-FUSD-INTEGRATION-HANDOFF-2026-12-11-NITO.md` §13.24) are
INTERLEAVED with this build — their status is §5 below.

## 0. THE OWNER'S SESSION ORDERS (verbatim effect)

1. **THE ENGINE IS THIS WORKSTREAM'S ASSIGNMENT.** "NO! THIS IS NOW YOUR ASSIGNMENT — THE
   OTHER TEAM HAS NEARLY COMPLETED THEIR WORK AND THEY WILL NOT BE HANDLING ANYTHING TO DO
   WITH CAULDRON. THEIR FINAL TASK IS ONLY THE QUANTUM VAULT." This supersedes every
   "awaiting the parallel team's design" line in older docs.
2. **THE NORTH STAR** (owner: "100% CORRECT!"): *"the user never holds BCH unless they
   choose to — BCH is fully abstracted behind Cauldron on receive, gas, and send."*
3. **THE THREE LEGS** (all owner-ruled):
   - **Leg 1 — gas** (recorded 2026-12-11, AGENTS roadmap): stablecoin → BCH via
     Cauldron.Quest whenever the wallet needs BCH for fees/fuel.
   - **Leg 2 — receipt** (ruled this session): ALL non-stablecoin receipts auto-swap into
     stablecoins, UPON RECEIPT, **DEFAULT ON**; a Settings option disables it, explicitly
     labeled **"Advanced Users ONLY"**.
   - **Leg 3 — send** (ruled this session): a user who wants to SEND BCH without holding
     it swaps stable → BCH at the Cauldron DEX at send time.
4. **THE STABLE-TARGET WHITELIST IS PUSD-ONLY.** "WE ARE NOT GOING TO INTEGRATE MUSDv0 OR
   MUSDv1 — THEY ARE BOTH LEGACY. MUSDv1 WAS HACKED!! IF MUSDv2 IS NOT AVAILABLE, THEN WE
   WILL DEFER THE INTEGRATION FOR A FUTURE SESSION." (v2 is NOT live — §6; MUSD is
   DEFERRED.)
5. **MAINNET, owner-funded, extra care:** "I CAN FUND IT WITH REAL BCH AND MUSD AS I DO NOT
   BELIEVE THERE IS ANY TESTNET STABLECOINS FOR US TO WORK WITH. JUST BE EXTRA CAREFUL WITH
   THE MAINNET ASSETS." (Correct: NO testnet/chipnet Cauldron pools exist — verified
   across the Riften docs + the live indexer.)
6. **The receive-page D1 ruling** (the §13.24 mission's first decision): no 4th BCH tab; BCH
   hidden from the MAIN UI; an opt-in "expanded" reveal for users who specifically want to
   accept BCH. The collapsed copy + the affordance + the reveal copy are SIGNED OFF (§5).
7. **A standing correction the owner caught:** the handoff §13.24's suggested copy
   "Paying in BCH? Cauldron swaps it to PUSD before it lands" was DIRECTIONALLY WRONG
   (paying in BCH = the payment lands as BCH; the on-record Cauldron direction was the
   stable→BCH leg). No copy may assert the un-built in-flight conversion. The signed-off
   reveal copy (§5) asserts only verified facts.

## 1. THE THREE-LEG MODEL

| Leg | Trigger | Direction | Status |
|---|---|---|---|
| 1 — gas | wallet needs BCH for fees/fuel | stable → BCH | ordered (2026-12-11); engine = T-A shipped; wiring = T-B |
| 2 — receipt | non-stablecoin lands at the address | BCH → stable, AUTO, default ON; Settings disable = "Advanced Users ONLY" | ordered (this session); wiring = T-B |
| 3 — send | user sends BCH without holding it | stable → BCH at send time | ordered (this session); wiring = T-B |

## 2. THE VERIFIED PROTOCOL FACTS (live-probed 2026-12-12)

**The protocol** (docs.riftenlabs.com — Cauldron is Riften Labs' BCH DEX):
- Pools are ON-CHAIN UTXOs: P2SH32 locks (`aa20<32B>87`, 35 B) holding `{sats, tokens}`.
- The redeem: a 68-B two-branch covenant — `OP_DEPTH OP_IF OP_DUP OP_HASH160 <owner-pkh>
  OP_EQUALVERIFY OP_CHECKSIG OP_ROT <introspection CMM body>` — spent by traders
  **SIGNATURE-FREE** with a bare 69-B redeem push (`0x44` + the 68-B redeem).
- 0.3% LP fee inside the pool math (see §3 — the docs' formula is misleading; the chain's
  truth is pinned).
- The live routed trade `668ae5efc9a8db4001284ee79d20a849e8df0026112206ee2e4e2c76da9925ac`
  (43 in / 43 out): 41 pool inputs across 31 distinct PUSD pools + 2 trader funding inputs
  (100-B Schnorr P2PKH unlocks); trader outputs = the bought tokens on a 657-sat dust
  output + a BCH change output; NO fee output in that client's build.

**The Router** — `wss://router.riften.net/v1/route` (official, BETA; Electrum-style
JSON-RPC over one socket; no REST):
- `route.quote` **LIVE-VERIFIED**: `{sell:"bch", buy:<PUSD>, amount:"100000", side:"buy"}`
  → a REAL 48-pool route (input_amount 547,449,763 sats; pre/post prices 5396.23 → 5520.74).
- `tx.build` → `{unsigned_tx_hex, source_outputs (index-aligned prevouts — the
  WizardConnect whole-tx signing aids), inputs_to_sign (OUR funding indices only; the
  covenant scriptSigs arrive PREFILLED — keep them, never reorder), fee_sats,
  affiliate_fee_sats, miner_fee_sats, use_fee_sats, expected_output, route}`. Params:
  funding `{txid, vout, value, script_hex, token?{category,amount}, unlocking_script_size?}`
  (P2PKH defaults price our exact 100-B Schnorr unlock), `receive_addr`, `change_addr`,
  `min_output` (sell-side slippage floor), `max_fee_bps` (token↔token guard, default 300).
- `tx.broadcast` (same socket) or `POST https://broadcast.cauldron.quest/broadcast
  {"tx": hex}` — or OUR OWN Fulcrum (the lib's injected seam).
- Fees: router fee = a SEPARATE output ("read the actual fee from the build — do not
  hard-code"); affiliate optional ≤3% (disclosure REQUIRED by their docs; we never request
  it — verify.js rejects an unrequested one); delegation use fees (`use_fee_sats`); miner
  fee separate. Their own mandate: "verify and sign it in the wallet."
- Limits: 1024 conns / 32 per IP / 5-min idle / 1 MiB frames. Amounts = integer strings;
  categories = DISPLAY-order hex.

**The Indexer** — `https://indexer.cauldron.quest` (no auth, GET-only JSON):
- 24 `/cauldron/` endpoints + `/tokenbch` + `/tokentoken` + `/oracle` + `/bcmr` + `/moria/v11`.
- Live: `contract/count` = 3,779 active / 21,261 ended / 4,372,109 interactions.
- **PUSD** (the REAL mainnet category `2469acc5afa4b10cb5b5c04afb89c3a3ffd61c5da9c01e26d00951cae2a02544`,
  registry.js:115): **53 active pools, ~476.5 BCH TVL, 8.83M base units, $0.99944 AT PEG,
  decimals 2** (on-chain BCMR "ParyonUSD", paryonusd.com) — the auto-swap target has live
  liquidity TODAY. `/cauldron/pool/active?token=<cat>` returns the pool UTXOs
  `{sats, tokens, txid, tx_pos, owner_pkh}`.
- Token metadata carries `price_now_usd` per token (PUSD $0.99944; implied BCH ≈ $185).

**CashLab** (`@cashlab/cauldron` + `@cashlab/common`, ISC, browser+node, third-party —
hosseinzoda) exists as a client-side trade-construction alternative. NOT used in v1 (the
Router builds; we verify + sign) — noted as the fallback path if the beta Router ever
degrades.

## 3. THE CMM CORRECTION + THE BYTE-ORDER LANDMINES

**The docs' formula does NOT reproduce the chain.** docs.riftenlabs.com/cauldron/swap/
says `kOutput = tokens × (satoshis − fee)`, `fee = |Δsats| × 0.03`, `kOutput ≥ kInput` —
the live trade fails that test 0/41 (and with `× 0.003` still 23/41). The EMPIRICAL truth,
machine-verified against the routed trade + its prevout `5a8f91d9…` (both decoded from
blockchair):

- **THE RAW CONSTANT PRODUCT NEVER DECREASES: `outTokens × outSats ≥ inTokens × inSats`**
  — per pool-UTXO pair **41/41** AND per-pool aggregate **31/31**. The 0.3% LP fee
  accrues TO the pool (its product grows with every trade); a bought-token output is
  `floor(inT − 0.997 × inT×ΔS/outS)` (hand-verified on three live hops).
- verify.js implements the raw-product invariant (never the docs' prose form).

**Byte-order landmines (both settled EMPIRICALLY, 2026-12-12):**
- `hash256(raw_tx_bytes)` = the internal order; the DISPLAY txid = its byte-reversal
  (pinned: hash256 of the blockchair raw for `668ae5ef…` = `ac2599da…`, reversed = the
  display id).
- **libauth's decoded `outpointTransactionHash` is DISPLAY order** (the recorded AGENTS
  landmine confirmed against chain: `hexToBin(displayTxid)` feeds libauth outpoints with
  NO reversal).
- **The Cauldron indexer's `txid` fields MIX conventions PER ENDPOINT**: pool/active
  returns display order; tx/latest returns the INTERNAL (hash256-as-is) form (its trade
  "b52f792b…" is the internal form of display txid `5a8f91d9…`). NEVER join indexer txids
  against explorer/Fulcrum ids without normalizing. The engine avoids the problem: the
  Router's `source_outputs` are index-aligned, and txid-critical paths go through our own
  Fulcrum.

## 4. TRANCHE A — SHIPPED (`be83577`, CI-gated, 9 files / 1,652 insertions)

All NEW files — zero existing code touched:

- `apps/web/src/lib/cauldron/router.js` — the wss JSON-RPC client (the nostr relay.js
  pattern: per-id pending map, notifications aside, documented error shapes, timeouts,
  transport-injectable for specs). `ROUTER_URL` pinned.
- `apps/web/src/lib/cauldron/indexer.js` — the REST display client (active pools, BCMR
  metadata + USD prices, current price) — fail-closed everywhere; the mixed-txid
  landmine documented at the top of the file.
- `apps/web/src/lib/cauldron/verify.js` — **THE VERIFY-BEFORE-SIGN GATE**: same-index
  recreation + category match; the raw-product CMM; `inputs_to_sign` ⊆ OUR funding
  (outpoint-exact: value, lock, token); prefilled covenant scriptSigs required; the
  OUTPUT WHITELIST (pool recreations + our receive + our change + exactly the reported
  fee output — nothing else; unrequested affiliates rejected); the bought-asset promise
  (buy ≥ amount net of fees / sell ≥ min_output); miner fee actual==reported + the
  size-bounded ceiling; the router-fee bps ceiling; token conservation (no minting).
  Also exports `toLibauthSourceOutputs` (the wire→libauth prevout conversion, NFT data
  included).
- `apps/web/src/lib/cauldron/swap.js` — the orchestrator: `tx.build → verify → sign →
  broadcast`. The funding-input signer: sighash **0x61 = SIGHASH_ALL|FORKID|SIGHASH_UTXOS**
  (the vault-tx pattern; the Router's docs: a SIGHASH_UTXOS signature commits to every
  prevout — pass the complete ordered sourceOutputs, token/NFT data included) producing
  the canonical 100-B P2PKH Schnorr unlock (the exact shape the Router prices by default).
  Broadcast via the injected seam (our Fulcrum in the store wiring). `quoteSwap` helper.
  MAINNET-only note + the PUSD-only whitelist documented at the top.
- `apps/web/tests/unit/cauldron-fixture.js` — the live-oracle fixture: a 1-pool swap
  whose EVERY number is the routed trade `668ae5ef…`'s own (the real pool pair
  182,791,763/33,945 → 182,980,998/33,910; the real covenant lock `aa20a64a6530…` + the
  real 69-B redeem-push shape; the trader's 657-sat dust output).
- `apps/web/tests/unit/cauldron-{router,verify,swap,indexer}.spec.js` — **38 tests**: the
  LIVE quote/build/broadcast wire shapes pinned; **12 rejection paths** (one per broken
  invariant); a REAL end-to-end swap (real golden-key signing; the covenant scriptSig
  byte-identical post-sign; the broadcast hex decodes with the 100-B 0x61 unlock); the
  fail-closed paths.

**THE GATE: 131 files / 1,299 tests ALL PASSED on apecsdev-namecheap (144 s, load 0.01) —
statements 89.74% / lines 91.76%, above the 89% floor.** The scratch probes
(`apps/web/.cauldron-*.mjs`) are untracked ON PURPOSE — do not commit them.

## 5. THE RECEIVE-PAGE D-SERIES RULINGS (the §13.24 mission, interleaved)

- **D1 — RULED + SIGNED OFF.** No 4th BCH tab; BCH hidden from the main UI; an opt-in
  "expanded" reveal. The exact signed-off copy:
  - Collapsed (default): *"Send {{ParyonUSD (PUSD) / Moria USD (MUSD)}} to this address —
    there is no separate {{PUSD/MUSD}} address."*
  - Affordance: *"Also want to accept BCH? ▾"*
  - Reveal: *"This ONE address receives BOTH Bitcoin Cash (BCH) and {{PUSD/MUSD}} — send
    either to it. By default, incoming BCH is auto-swapped into {{PUSD}} (coming with the
    Cauldron integration — disable in Settings; for advanced users only). Swapping between
    BCH and {{PUSD}}? cauldron.quest"* (anchor).
  - With MUSD deferred (§6), the MUSD TAB itself is a T-C decision (keep with a
    "Coming soon (v2)" chip vs drop until v2 is live) — take it with the owner at T-C.
- **D2 — RULED: MUSD DEFERRED** (v2 not live; v0/v1 forbidden). The tab question above is
  the only residue.
- **D3 (the testnet additional-assets list), D4 (the Send rail order), D5 (the SHIELD
  prominence) — NOT YET RULED.** Take them LIVE at T-C. (My recorded leans: D4 keep BCH
  default — Send answers "what do I have to spend"; D5 elevate the shield CONTEXTUALLY
  only, never standing chrome.)

## 6. THE MUSD DEFERRAL RECORD (all sources verified 2026-12-12)

| Token | Category | Status (its own on-chain BCMR) | Cauldron liquidity |
|---|---|---|---|
| MUSDv0 | `4046913cba6b70b2214a048a3df92252849f481ffa1455ed7faf17243c36bf67` | "experimental run… ending May 30th 2025" | 3.09 BCH TVL |
| MUSDv1 | `b38a33f750f84c5c169a6f23cb873e6e79605021585d4f3408789689ed87f366` | "MUSD v1. **Ended April 26, 2026.**" — **HACKED per the owner** | 48 pools, 84.2 BCH TVL, $1.0074 |
| MUSDv2 | — | **NOT FOUND** — zero hits: the indexer (musd/moria/v2 searches), the Riften docs, moria.money's own 197-KB bundle (zero "v2" strings; the only category referenced is v1's; links to v1.moria.money, no v2 subdomain) | — |

The X post (2026-12-10, @MoriaMoney, via the syndication API): *"🛠️ Staking in V2:
@moriamoney ($MUSD) can be staked permissionless for Staked MUSD (sMUSD) that
continuously earns yield from loan interest paid into the Moria Protocol."* — a
construction-emoji FEATURE TEASER (the account rebranded "Moria Ⓜ️ V2"), NOT a launch.
**The owner's rule applied: v2 not live → MUSD integration DEFERRED.** Re-open when a v2
category exists on-chain (and pool it on Cauldron — note Riften = the Moria team, and
moria.money already deep-links Cauldron swaps: `app.cauldron.quest/swap/<category>`).

## 7. THE PLAN — T-B → T-C → T-D

- **T-B — the store + the three legs** (`src/store/modules/cauldron.js`, the metamask/aleo
  session-store pattern; the flag in `profile.f.*`): init (lazy, mainnet-only), the
  receipt trigger (off the EXISTING `blockchain.address.subscribe` notifications —
  openConn.js), the send-shortfall flow, the gas-guard swap, the FUNDING SELECTION (the
  sendCrypto input-selection seam: tokenless UTXOs for buys; sold-token UTXOs + plain
  sats for sells), the dust threshold (do not auto-swap amounts the fee eats), the
  broadcast seam (our Fulcrum `provider.js`), ALL gated by the Settings flag. The
  auto-swap legs stay code-disabled until the T-D acceptance passes.
- **T-C — the UI**: D1's signed-off reveal (Receive.vue's PUSD/MUSD template), the
  Settings toggle (default ON; the disable labeled "Advanced Users ONLY"; the honest
  engine-status note), Send's BCH-swap assist (the shortfall affordance + the slippage
  line), the swap progress rail (the Send USDCx staged-rail pattern), + the D3/D4/D5
  rulings taken LIVE. Tailwind/M3 only; the receive-assets.spec family extended.
- **T-D — the mainnet acceptance** (§8).

## 8. THE MAINNET-SAFETY PROTOCOL (the owner's "EXTRA CAREFUL" order)

- Every swap tx passes **verify.js BEFORE signing** — and the acceptance adds the
  **pre-broadcast BCH-2026 VM gate** (the pool pattern) as a second opinion.
- A **fresh dedicated acceptance wallet** (CSPRNG; the record outside the repo at
  `/Workspace/apecsdev/.secrets/`); the owner funds it with ~$2–3 of BCH; the first live
  swaps are ~$1.
- Keys never leave the device; the Router receives only outpoints + scripts + addresses;
  broadcast via our own Fulcrum.
- The auto-swap legs ship DISABLED until the manual acceptance passes; the flag default
  flips ON only in the release that ships the engine.
- Every acceptance txid decoded from chain + recorded (the byte-oracle pattern; the first
  real `tx.build` becomes a golden fixture — `tests/unit/cauldron-fixture.js` gains the
  live pair).
- Explicit-path staging only (the shared tree); one task = one commit + push.

## 9. THE STANDING DISCIPLINES + BOX STATE

- The clean gate = `apecsdev-namecheap` (uptime-check first; 131 files / 1,299 tests /
  144 s this session). The VM stays the build host + visual-baseline host.
- The frozen lockfile (NO new deps in T-A — zero manifest changes); CI (Node 24 + pnpm 10)
  is the deploy gate; unhandled rejections kill the whole vitest run.
- The wallet discipline: credits contextual; persistent banners never toasts; the QR plate
  native black-on-white; direct-path imports for header/popup children; the coverage
  ratchet 89%.
- GIT AT THIS HANDOFF: HEAD `be83577` (T-A), on top of the parallel team's `f0cbda0`
  (their quantum-vault v2 item 2 — their ONLY remaining workstream; never stage their
  files).

## 10. STATUS UPDATE (2026-12-14, mid-mission — supersedes the plan in §7)

**T-B SHIPPED (`2826fe0`)** — the store + the three legs: `store/modules/cauldron.js`
(the metamask/aleo session class, state in the FUNCTION form — the quantumvault
precedent), LEG 2 `maybeSwapReceipt` wired into openConn's live `address.subscribe`
path (the `as` profile flag, DEFAULT ON — only `false` disables; the dust guard
10,000 sats; the 3% slippage floor), LEG 3 `quoteSendAssist`/`performSendAssist`,
LEG 1 `ensureGas` (the public seam for the OTHER workstreams — the Quantum Vault's
deposit is the first mainnet caller; THEIR module wires it). The PUSD-only whitelist
at the store layer; the v1 one-key rule (the biggest-PUSD single address); the whole
`cauldron` key in persist.omit; App.vue initCauldron at boot. 21 spec tests. ALL
code-disabled behind `CAULDRON_ENGINE_ENABLED = false` (pinned by its own spec) until
T-D.

**T-C SHIPPED (`fe11204`)** — the UI: D1's receive reveal (the collapsed line
stablecoin-only + the opt-in "Also want to accept BCH? ▾" card with the signed-off
copy + the cauldron.quest anchor), the Settings → Wallet "AUTO-SWAP INCOMING BCH INTO
PUSD" toggle (default ON, "ADVANCED USERS ONLY", the honest coming note), Send's
shortfall assist (gated invisible until the engine flip), +35 tests, AND THE VISUAL-GATE
HARNESS FIX: the M3-era 10s facade wait in `scripts/visual-baseline.mjs` had gone STALE
(the entry graph grew — quantum-vault + aleo + cauldron libs — and a COLD first chrome
boot on the capped VM parses past 10s; the harness silently died at the first wait).
Fixed to 45s; the baseline RE-CAPTURED (28 PNGs, 14 routes × light/dark — the route set
grew with the concierge doors); the M3 probe 12/13 + zero pageerrors (the one failing
probe assertion — ".input-base on Send" — PRE-EXISTES T-C, proven identical on the
T-B dist).

**THE MUSD COPY (the owner, 2026-12-14: `8b0a753`)** — the MUSD tab's collapsed line
is now exactly "MUSD v2 is coming soon" (the rest dropped). **T-D DEFERRED (the
owner, 2026-12-14: no BCH available at this time — a future session).**

**THE CI RACE (found by the red-master investigation, fixed in `8b0a753`)** — the
T-C send-assist spec raced the view's created()-balance refresh: on NETWORK-LESS CI
the CoinGecko fetch hangs, the refresh lands AFTER the test seeds walletBalance, and
the seeded value is OVERWRITTEN. Fix: the fast-resolving fetch stub (the
metamask-settings pattern) in the spec's bootStore. THE LESSON: never rely on
created()-async fetches settling before assertions on a network-less runner.

**THE SESSION PIVOT (the owner, 2026-12-14)** — the fund-raise prep: "Chipnet must
perform 100% perfectly" + **UI/UX ONLY** for the remainder. T-D stays deferred. THE
HUSH PQAI PHASE-1 REVIEW (docs in THEIR checkout:
`../hushyourmoney/docs/PQAI-PHASE1-REVIEW-2026-12-14-NITO.md`) is the GATE — the
owner ordered ALL findings + concerns resolved BEFORE anything else proceeds. The
open items for Hush: F1 (tierCanWithdraw vs the documented tiers-1-4 rule — tier 4
500,000 > PHI 210,000 says TRUE), F2 (lastFlushHeight reports the genesis height with
zero flushes), C1 (the queue-count drift invariants — always-exactly-BATCH flushes,
misdirected-deposit handling), C3 (the per-note withdrawable source of truth), C4 (the
mainnet-entry shape), F3 (specs with every tranche — their 4c23929 shipped zero specs
+ turned master red; our `ad72fbd` backfilled +19 tests + fixed their sha256.hash bug
(F0 — the queue indicator was dead code as shipped). The chipnet UI build (the PQAI
fleet surface + the full-app chipnet audit) starts the moment the review is answered.

## 11. THE GATE RESOLVED + THE NEXT-SESSION MISSION (2026-12-14, session end — read this FIRST)

**THE HUSH REVIEW CYCLE IS CLOSED**: our review → their response (their `72dafc9` —
every ask answered with covenant citations, ALL VERIFIED against the engine source)
→ our landing `e44a5f2` (F1 prose tiers 1-3 + the tier-4 ~44% fee disclosure; F2 the
genesis-by-txid exclusion — VERIFIED LIVE, the zero-flush tiers read null; C4 the
network-keyed `PQAI_POOLS = { chipnet: [...] }` seam LOCKED) → the closing records
(`../hushyourmoney/docs/PQAI-PHASE1-REVIEW-RESPONSE-2026-12-14.md` theirs +
PQAI-PHASE1-REVIEW-RESOLVED-2026-12-14-NITO.md ours, both pushed). GATE: 136 files /
1,356 tests, 89.82% statements, CI + deploy green through `d8d03ea`.

**THE RULINGS THAT BIND THE UI:** tiers 1-3 = deposits only; tier 4 (500k) =
withdrawable BUT ~44% net cost — the card must disclose the fee; every mainnet tier
(>= 10M) runs PHI at 2.1%. Flushes are ALWAYS exactly BATCH=8; a misdirected D-locked
payment is tokenless + unconsumable — the wallet filter (folds in with the UI wiring):
count only D-history txs whose output at the D locking carries the pool-category NFT
(category = the pool's genesis txid). Phase 2's note record: `{ nk, r, C,
queuePosition, depositTxid:vout }` → on the landing flush `{ leafIndex, withdrawable:
true }` with `leafIndex = flushes_before x BATCH + queuePosition` (position captured at
deposit; verified by walking the public deposit chain — the walk is the truth on
disagreement); the notes ride OUR seal.js stack (Hush ships no wallet-side storage).

**THE NEXT-SESSION WORK PLAN (in order):** (1) the full-app chipnet UI/UX audit (every
view, the visual harness + the M3 probe as the gates — the baseline is fresh, 28
PNGs); (2) the PQAI fleet surface (the tier cards over the fixed queue indicator — the
live fleet: tiers 1/2/3/5 flushed, 4/6/7 fresh; C1's NFT filter + C5's Promise.all
fold into queue.js with the wiring; tier-4 fee disclosure; lastFlushHeight renders
only when flushes > 0); (3) Phase 2 deposits; (4) the Cauldron T-D acceptance when the
owner has BCH (the engine flip ships after it passes).

**TEST-CRAFT LANDMINES (this window):** the Button STUB + Vue-3 `@click.native`
DOUBLE-FIRE (an undeclared-emits stub invokes the handler via BOTH the $emit AND the
attrs fallthrough — count-sensitive pipeline tests call the VIEW METHOD directly, the
send-assets house pattern); a created()-hook's async refresh can OVERWRITE a test's
seeded component state on NETWORK-LESS CI (stub the fetch — the metamask-settings
pattern, shipped in 8b0a753); the dev-host node_modules is STILL STALE (now also
missing `@ledgerhq/hw-transport-webhid` — views.spec + store-facade.spec fail locally
PROVEN pre-existing; namecheap is the authority).

## 12. THE FULL-APP CHIPNET AUDIT — RUN + CLEAN (2026-12-14, session end)

**The audit's two halves are DONE and the findings are ALL SHIPPED CI-green**
(a25cc7b → 219f9c9 → 1e4a5e9 → 7d83224 → 9da8a46, all pushed):

**(1) THE SOURCE SWEEP — five findings:** A1+A2 the STALE pool gate copy (the
multi6 "Awaiting the multi6 browser acceptance" line — that acceptance PASSED
2026-12-11, so the line only ever rendered on MAINNET where it was wrong; the role2
"proving-asset release is being finalized" line was the awaiting-assets era — both
now honest, specs re-pinned); A3 the WizardConnect explorer link hardcoded MAINNET
chaingraph.cash (now networks.js-aware, +the chipnet spec case); A4 the Settings
chipnet row TOLD the user to use the faucet with NO link anywhere (now linked to
https://chipnet.bch.ninja — verified serving a human PoW claim page); A5 **THE
CROSS-NETWORK RECEIVER HOLE** — libauth's CashAddress parser is CONTEXT-FREE
(bitcoincash: parses fine on chipnet and vice versa; the P2PKH lock is the same
bytes), so a cross-network paste built + BROADCAST silently — sendCrypto now pins the
active prefix + rejects with the honest reason (+2 rejection specs, both asserting
the rejection lands BEFORE any chain IO).

**(2) THE LIVE WALK — the new `apps/web/scripts/chipnet-audit.mjs`** (the m6
machinery: chipnet-first restore, domcontentloaded gotos, the graceful-close rule;
a REAL restored wallet on the REAL network; PNGs + report.json under
scripts/.chipnet-audit/, gitignored): **28/28 assertions · 0 pageerrors · 0
unexpected console errors — CLEAN.** THE FINDINGS IT FLUSHED OUT: A6 the Send
camera re-throw (a PAGEERROR on every camera-less device — the catch set the graceful
cameraError fallback THEN re-threw "GlitchTip alert"; re-throw removed, +2 specs);
A7 **THE ALEO RECORD SCANNER WAS CORS-DEAD IN EVERY BROWSER** — edge.provable.com
serves NO access-control-allow-origin (measured: HTTP 200 with Origin set, zero CORS
headers), so the in-app USDCx record scan could NEVER have worked (the earlier
acceptances ran node-side, no CORS; the EXPLORER is CORS-open, only the scanner is
closed). THE FIX: our own Worker proxy — `/scanner/*` on prover.nito.cash forwards
to edge.provable.com/api/scanner/* byte-for-byte + answers the preflight + CORS *;
DEPLOYED (Worker caf9a6ee) + VERIFIED LIVE (the real scanner payload: key_id +
public_key; the full preflight headers); account.js both networks re-pinned + the
constants spec. The traffic is OPAQUE ciphertexts to the Worker (the scan protocol
encrypts to the scanner's ephemeral pubkey — the same bytes Provable already sees).

**CATALOG ITEM A8 (the owner's keep/kill DECISION — NOT auto-removed):** the Wallet
view's NAKED VAULT section derives a SOLANA account from the BCH seed + fetches
api.mainnet-beta.solana.com (the rate-limited PUBLIC mainnet RPC — it 403'd during
the walk; caught + balanced as null; graceful). A legacy surface with no roadmap
feature behind it — keep it or kill it, the owner's call.

**ALSO SHIPPED WITH THE AUDIT:** the deploy-prover.sh rsync --delete HARDENED (it
would have WIPED the VM's gitignored artifacts — the visual baseline PNGs, the
.secrets wallet copies, NOTES/, the .m6-accept/.qv-accept/.chipnet-audit dirs —
excluded now); the visual baseline RE-CAPTURED after the intentional settings drift
(0.028%/0.010% settings-only, every other route 0.000%); the M3 probe 12/13 (the
documented pre-existing input-base nit). **GATE:** 137 files / 1,361 tests, 89.83%
statements / 91.75% lines on apecsdev-namecheap.

**A8 RESOLVED — KILLED (the owner's ruling, 2026-12-14, commit `19f3c04`):**
"we have NO intention of supporting Solana at this time" — the surface fully
removed: src/lib/solana.js DELETED (the 103-line SLIP-0010 derivation + the
public-RPC balance), the naked-vault wallet's SOL row, Wallet.vue's SOL
display + created() fetch + import + data fields, the 5 lib tests + the
vi.mock blocks across 16 spec files, and the audit driver's 403 ENV entry (a
403 is UNEXPECTED again). VERIFIED: 137 files / 1,356 tests green
(89.55%/91.46%), the VM dist rebuilt, the LIVE audit re-run CLEAN with the
console total 2 → 1 (the designed camera trail only — the Solana 403 is gone).

**THE FORUM RECOVERY CONCERN (thread 2666 post #2 — the owner flagged it as
CRITICAL to the final delivery):** seed-only restore vs note data. The full
record + the W1-W3 work items (the note-backup/export UX, the chain-replay
maximization, the support copy) live in AGENTS.md's CURRENT MISSION; the
forum-reply draft for the owner is in the session record.

**THE ROLE-2 GENERATION IS ARCHIVED (the owner's ruling, 2026-12-14):** the
product line is MULTI6, full stop — role-2 is never again a work item or a
build target (the mainnet v4h note state stays PARKED per the standing order).
The one survivor is the NP01 carrier MECHANISM — the template for the multi6
envelope (which multi6 needs for BOTH delivery + recovery: its statement-only
shape carries no note openings on-chain at all — verified, no decrypt path in
the multi6 scan — so cross-user multi6 transfers are unusable today; the
envelope fixes delivery AND makes the seed-only replay work for received
notes). **THE RECOVERY PLAN — FINAL + FEASIBILITY CONFIRMED FROM SOURCE
(2026-12-14):** the owner's binding ruling — "YES! THIS IS THE ONLY PATH WE
WILL PURSUE — FORGET ABOUT EVERYTHING ELSE" — the COVENANT-REVISION IN-ACTION
ENVELOPE, built by US: the program is category-parametric + built from our
tree, the ceremony + proving assets are complete and ours, a multi6 pool has no
operator/guard/post-genesis roles — a revision is a DEPLOYMENT, not a
negotiation. THE CONFIRMATION (read before building, per the owner's order):
pusd-shielded-pool, MULTI6-ENVELOPE-CARRIER-DESIGN.md — **v2, REVISED the same day**
after two measured facts killed the first-draft bare-leg placement (the walk
scriptSigs are already ~9.7 KB of the 10,000-B unlocking cap — no headroom;
and a bare covenant output is outside the standard-template set the mempool
relays). THE V2 CARRIER: the packets ride the BCH-FLOAT input 6's unlocking
— `scriptSig = pushData(pk) ‖ pushData(H-redeem)`, the float being the one
input present in EVERY class with only 42 B used of the 10,000-B cap. The
H-redeem gains a 6-B prefix (`OP_INPUTINDEX <6> NUMEQUAL IF DROP ENDIF`) so
the float's redeem drops the packet push; the tokH input 7 (same redeem, no
push) is untouched. The packets are in the SAME tx (atomic; no
quiescent-pool gap — a P2SH32-redeem leg reveals one action late and was
REJECTED). Every alternative died on MEASURED facts (the 223-B OP_RETURN
limit is TRANSACTION-TOTAL — 13 B headroom; the state commitment is
proof-pinned; the walk scriptSigs are full; the program-dust scriptSigs ARE
the proof witness — untouchable without surgery on the 7,563-B program).
NO count changes, NO POOL_TXIN_RANGE change, NO new outputs, NO genesis
changes, NO standardness questions (all logic stays inside P2SH32 redeems —
the proven live context). THE WITNESS IS ENVELOPE-BLIND, verified
field-by-field (gen-our-fixtures-multi6.mjs:196-217 = pure note algebra) → the
circuit, the ceremony, the zkey/wasm/VK + the Worker mirror carry over
BYTE-IDENTICAL. The walks + every output stay byte-identical. Revision scope:
the env H-redeem (the 6-B prefix), the hook's M-env block (INPUTBYTECODE(6):
exact size + header + magic + version + the redeem-tail byte-compare; the
packet CONTENT never hashed — opaque), the float's unlocking in the build/op
tools, the client packet format + the scan read. TRANCHE ORDER:
bench-verify (the pinned g16cs-bench tree on namecheap) → chipnet deploy →
the five-class matrix → the DESTRUCTIVE-RESTORE
acceptance (the proof: fund → shield → transfer → wipe everything → seed-only
restore → every note back → spend) → notify Hush AFTER with receipts. Layer-2
deterministic secrets are SUPERSEDED (the envelope's self-carriers subsume
them). NO manual backups (the owner's ruling), NO dedicated-infra envelope
(HARD NO — recovery rides the existing Fulcrum infra), NO legacy-note caveats
(nothing has been released), and the companion-delivery-tx variant stays VETOED
("ABSOLUTELY NOT!!!") — no separate delivery tx EVER.

**THE NEXT TRANCHES:** the PQAI fleet surface (§11's plan — the tier cards, the
F1 fee disclosure, the C1 NFT filter + the C5 Promise.all folded into queue.js
with the wiring), then Phase 2 deposits, then the note-recovery items above,
then the deferred Cauldron T-D acceptance when the owner has BCH.

## 11. T-D — PASSED COMPLETE (2026-12-15) — THE ENGINE IS FLIPPED LIVE (`8da2e71`)

**ALL FIVE TXS CONFIRMED ON-CHAIN (the acceptance wallet
`bitcoincash:qqq4wrcdv8hcqwevhtk4ufqdgvptks4l4vs7x5mjg4`):**

| Step | Tx | Block | The ledger (decoded from chain) |
|---|---|---|---|
| Funding | `412e6874…:0` | 981,737 | the owner funded the computed MINIMUM: 60,000 sats |
| **LEG 2** | `a16b0155…` | 981,738 | receipt auto-swap: 54,614 traded → **10 PUSD base units**; fee 2,171; carrier 1,000; change 2,215 — **exact** |
| **LEG 1** | `48a190f3…` | 981,741 | gas top-up: 2 PUSD → **10,548 sats** (11,000 request − 452 netted fee) |
| **LEG 3** | `280f27fb…` | 981,742 | send assist: 1 PUSD → **2,785 sats at the wallet** (3,237 − 452) |
| Payout | `e1da40ba…` | 981,742 | the plain app send: **15,000 sats to the wallet's next address**, fee 548 |

The arc demonstrated the north star on mainnet with real money: BCH in → PUSD (auto) → BCH bought back for gas + send → **the user never held BCH unless they chose to**. Total engine fees: 3,623 sats. Final wallet state: 7 PUSD base units + the 1,000-sat carrier at addr0; 15,000 sats at addr1.

**THE ACCEPTANCE'S TWO REAL FINDINGS (both shipped, `9dda678`):**

1. **THE ROUTER NETS THE MINER FEE FROM THE BOUGHT BCH** (measured twice, deterministic: target 10,000 → 9,548; target 4,000 → 3,548 — a constant 452; the router's own fields declare it: `expected_output 10000 / miner_fee_sats 452`). The shipped strict buy-promise made the LEG 1/3 store path structurally unpassable — **the verify gate refused to sign both times, funds unchanged, exactly as designed**. THE FIX: the buy-promise accepts the gross form (proceeds + the ACTUAL, reported-and-ceiling-checked miner fee ≥ the request) while the live-trade fees-ON-TOP fixture keeps passing; + `CAULDRON_SWAP_FEE_PAD_SATS = 1000n` on the store's three stable→BCH amounts so the arriving BCH covers the shortfall.
2. **THE VM-GATE ORDERING** (the first LEG-1 run): the §8 BCH-2026 gate must run POST-SIGN — the signature-free covenant inputs verify unsigned, but our P2PKH funding input fails with "empty stack" until its unlockingBytecode is filled. The driver's order is now quote → build → verify → SIGN → VM gate → broadcast.

**THE FLIP (`8da2e71`):** `CAULDRON_ENGINE_ENABLED = true` — the standing order executed ("the engine flip ships after it passes"). The north-star rails are LIVE for mainnet users: LEG 2 receipt auto-swaps (default ON), LEG 1 gas, LEG 3 send assist — mainnet-only, PUSD-whitelist-only, dust-guarded, verify-before-sign + VM gated, per-DEX Settings kill-switches. The specs re-pinned to the shipped reality (fresh-boot mirror + initCauldron re-sync + Settings default-ON all assert LIVE; the disabled-path tests force the gate OFF).

**G2 IS NEXT** (the Guanaco client-side builder — the same driver shape, `a9fac41e…`'s byte shapes captured, `feeLevel ≠ null` tier table the one unknown), then the Guanaco micro-swap acceptance, then the f.dx-dispatch flip across providers.

## 12. G2 — SHIPPED COMPLETE (2026-12-15/16): the client-side builder + BOTH live swaps confirmed + THE f.dx DISPATCH IS LIVE IN THE STORE

**Tranche 1 (`c34295a`) — THE BUILDER** (`src/lib/cauldron/guanaco-build.js`): there is no Guanaco router — the wallet assembles the swap ITSELF and emits the Router build shape, so verify.js (provider-agnostic) gates it unchanged: build → THE SAME gate → signFundingInput → broadcast.

- **THE POOL MATH, derived + confirmed byte-exact against BOTH live oracles**: per-pool constant-product with the 0.3% fee-on-input, integer-safe both directions — the sell payout floor'd below the CMM bound, the buy payment ceil'd above it. `buyPayment` reproduces our own accepted LEG-2 router build POOL BY POOL (±1 sat; Σ 54,618 vs the live 54,614).
- **THE ALLOCATION**: largest-remainder integer split — for the LEG-2 shape it reproduces the live router's exact 1-from-each draw.
- **THE LAYOUT** (the live a9fac41e shape): pools at in/out 0..P-1, same-index, the 69-B bare covenant push, the 1,000-sat carrier, ALL BCH leftovers folded into the proceeds (the live 27-sat fold), fee = 1 sat/B (the live protocol's own sizing: 973 B → 973 sats).
- **THE FEE-LEVEL POLICY**: routes EXCLUSIVELY through feeLevel-null pools (live census: 56 null + ONE tier-1 of 57 PUSD pools; no published tier table), fails closed otherwise; the CMM gate bounds tier drift at spend time regardless.
- **THE SPECS** (cauldron-guanaco-build.spec.js): both live oracles decoded from chain (a9fac41e + our LEG-2 a16b0155); THE PROOF STACK per §8: build → the gate → sign → the BCH-2026 VM accepts EVERY input in BOTH modes, sell shape AND buy shape. **A G1 fact bug found + fixed**: the spec's LIVE_HOPS carried two 41-hex owners (the `8` of `88ac` absorbed — never exercised; corrected from the live wire).

**Tranche 2 (`660277e`) — THE LIVE ACCEPTANCE, both directions CONFIRMED on mainnet** (the T-D wallet, self-funded from its 7-base-unit PUSD coin — addr1 was found EMPTY, the 15,000-sat payout already spent elsewhere, so the arc ran S-then-B):

| Leg | Tx | Block | The ledger |
|---|---|---|---|
| **S** (PUSD→BCH arrival) | `d7253464…` | 981,749 / pos 138 | 1,026 B, 4 pools, fee 1,026 (1 sat/B); sold 3 base units → **15,616-sat arrival** at addr1; the 4-unit change on the carrier at addr0 — the ledger closes EXACTLY |
| **B** (BCH→PUSD buy) | `79f9f513…` | 981,750 / pos 148 | 1,026 B, 4 pools; 5,570 sats into the pools → **1 PUSD base unit** on the 1,000-sat carrier + 8,020 change — the probe's unit-cost prediction EXACT |

Every stage of both swaps: the verify gate PASS, the BCH-2026 VM gate PASS (both modes), chain-decoded, merkle-confirmed. Final wallet: 5 base units on 2 coins + 8,020 sats.

**Tranche 3 (`6107e8d`) — THE f.dx DISPATCH IS LIVE IN THE STORE**: the static preference order per the owner's ruling (no failover in v1): **Cauldron first, Guanaco when Cauldron is toggled off, both-OFF = provider-disabled**. All three legs branch: LEG 2 via the NEW sats-driven build (spend UP TO the receipt — the fee + the 1,000-sat carrier + the dust reserve come off the top inside the fee fixed point); LEG 3's quote via the shared arrival solve; LEG 1/3 perform via performGuanacoSwap. The toasts + the Send card name the ACTIVE rail.

- **THE ADAPTIVE ROUTE** (the measured truth): a 20,000-sat micro-trade spread across the live LEG-2 pools floors EVERY per-pool take to ZERO (the pools sit at ~5,440 sats/token; no pool's share reaches one token) — the single deepest pool takes 3. `selectGuanacoRoute` starts with the deepest pool and widens only while the trade exceeds 1% of the running depth.
- Suite: **143 files / 1,439 tests green, 91.8% lines**; the vite build clean.

**THE MIGRATION ORDER IS COMPLETE** — T-D ✓ → G2 builder ✓ → the Guanaco acceptance ✓ → the f.dx dispatch ✓. No further code flag remains: the engine routes Cauldron-first with the Guanaco client-side rail live behind its kill-switch.

**The acceptance wallet** (the §8 protocol — fresh CSPRNG 24-word, app-exact derivation, the
record OUTSIDE the repo at `/Workspace/apecsdev/.secrets/cauldron-acceptance-wallet.json`,
staged on the clean box at `/root/.td-accept-wallet.json`):
`bitcoincash:qqq4wrcdv8hcqwevhtk4ufqdgvptks4l4vs7x5mjg4`. The owner funded it with the
computed MINIMUM: **60,000 sats** (tx `412e6874…:0`, confirmed @ 981,737) — BCH only; the
acceptance bootstraps its own PUSD through LEG 2 itself.

**The driver:** `apps/web/scripts/td-accept.mjs` (committed `1fd4196`) — runs the engine's
EXACT lib path: `CauldronRouter.txBuild → verifySwapBuild → signFundingInput → THE
PRE-BROADCAST BCH-2026 VM GATE (every input, BOTH standard modes) → our own electrum
broadcast`, with every txid decoded back from the chain. **THE ORDERING LANDMINE (measured
live):** the VM gate must run POST-SIGN — the signature-free covenant inputs (prefilled bare
redeem pushes) verify unsigned, but OUR P2PKH funding input fails the VM with "empty stack"
until its unlockingBytecode is filled. The first gate run caught exactly this.

**LEG 2 — THE RECEIPT AUTO-SWAP: BROADCAST + CHAIN-DECODED (confirmation pending at
record time):** tx `a16b015548c82000c0e060eae3eee71f5f17cab6b59ec514c32c8bf680c8207b`
(2,164 B, 11 in / 12 out, miner fee 2,171 sats, router fee 0). The route traded 54,614 of
the 60,000 sats across the pools; **THE LEDGER CLOSES EXACTLY: 54,614 traded + 2,171 miner
fee + 1,000 token-carrier + 2,215 BCH change = 60,000 sats in.** The bought stable:
**10 PUSD base units (0.10 PUSD)** at the wallet address (out10, the 1000-sat carrier);
ten pool recreations (outs 0-9). The quote→fill→verify→VM→sign→broadcast pipeline passed
every gate first-try after the ordering fix.

**LEG 2 was the first leg run** (the section above was written mid-acceptance; the
complete final record — LEGs 1 + 3 + the payout + the two findings + the flip — is the
PASSED-COMPLETE section at this header). The LEG-2 build/tx pair also became the live
reference for the netted-fee fix's synthetic spec (cauldron-verify.spec.js' T-D shape).
