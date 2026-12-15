# SESSION HANDOFF — 2026-12-17 — THE PQVAULT v5 MAINNET PROOF RUN (MID-FLIGHT)

**READ THIS FIRST in every continuation session.** The owner's standing order
(2026-12-17): *"we're going 100% thru until we can post to bca that we've run
v5 on Mainnet."* Everything through the mainnet **genesis** is DONE, committed,
and confirmed on-chain; the five product-panel legs on mainnet + the @bca proof
post are the ONLY remaining work.

The full mission dossier (the port map, the architecture, the acceptance
ledger, the build log, the landmines): **`docs/PQVAULT-V5-MODULE-MAP.md`**.
The prior-session dossier (the sources, the license grant, the agreed scope):
`docs/SESSION-HANDOFF-2026-12-14-PQVAULT-V5-UPGRADE.md`.

---

## 1. WHERE THE MISSION STANDS (every claim on-chain/committed)

| Tranche | State | Commit |
|---------|-------|--------|
| 0 — the sources + the module map | DONE | `cabaf4c` |
| 1 — script.js v5 (the template, byte-exact) | DONE | `6ab8785` |
| 2 — vault-tx.js v5 (the builders, VM-gated) | DONE | `53d8b2d` |
| 3 — the store/UI v5 wiring (flag + probe + dispatch) | DONE | `1789d32` |
| 4a — the chipnet acceptance + the driver legs | DONE, ALL CONFIRMED | `2747d60` |
| 4b — **THE FLAG FLIP** `QV_TEMPLATE='v5'` (LIVE on nito.cash) | DONE | `6e3dd22` |
| 5 — the mainnet proof run | **MID-FLIGHT — the genesis is confirmed; the five legs run NEXT** | — |

**The chipnet acceptance ledger (all confirmed, the proof of every claim):**

- Bridge #1 `f1e113cf31119d08412dea5e67c128d06dcedb143aef1888ec60ecc9b475e77d`
  @375,369 — 100,000 sats into the v5 lock (the first v5-class OUTPUT ever).
- **THE FIRST v5-CLASS SPEND ON-CHAIN ANYWHERE**
  `c7f42a9a9c4c594a73d0f4cc727864192f1d52431258262ab3030fa70b90bf71` @375,379
  — the node-side v5 Mode-1 escape: the 9,644-B unlock, the hidden escape key
  alone, P_eph discarded, ACCEPTED BY REAL CHIPNET CONSENSUS.
- Bridge #2 `c2ac542bd0906f234d37fd997bc118fe62e7da90df9bcdeff269599f8efa7a8d`
  @375,380 — 90,000 sats into the v5 lock at account index 2.
- WITHDRAW `2ad749e1fa3c228941320666fea865a63abcfad2656c1193359f519cd8a84a60`
  — the 9,780-B v5 hybrid unlock through the product panel, probe-bound.
- TOKENDEPOSIT `bafef485ecacf81a9152cbc41daa3f4a5a65ed1cbbfc5088955e79d88d99d2ec`
  — 30,000 sats + 100,000-base tPUSD (category `050b5934…`) into the v5 lock.
- ESCAPE `d1d955bd78758eda1c7abd216e8dc4abff4d1e290279718fe68d7acea482c891`
  — the v5 Mode-1 BCH sweep (58,620 − 11,187 = 47,433 out).
- **THE FIRST TOKEN-AWARE Q-DAY ESCAPE IN HISTORY**
  `f9af1febc4a1f188c495e6c445beeca15d666fef2f5ac0ed489c448f4e223382` @375,393
  — through the product panel: the holding swept sats AND payload WHOLE
  (18,813 sats + the full tPUSD) via the ephemeral-key path.
- DEPOSIT `5f5bed70e1eb998d7a88a422b47028afef606647e4023d6819130dd1db2c4bb3`
  @375,416 — post-flip, the panel probe-bound the LEGACY rev-3.0 vault #0.
- **THE BOUNDARY-CROSSING REKEY**
  `69903304c7ad77eae26adcdd5e75d89d0518c7061bf4243620d745e0a4d905d8` @375,421
  — the rev-3.0-bound session swept through the rev3 rail INTO the v5 flag
  lock at index 1 (18,458 sats landed; verified by direct scripthash scan).

**The mainnet state (done, confirmed):**

- The acceptance wallet `bitcoincash:qr9ayewlsdrehrwm2frkst0yj8w3hhyy4cd5g3g9s9`
  (`.secrets/qv-acceptance-wallet-mainnet.json`, VM copy
  `~/apps/qv-accept/wallet-mainnet.json`) held 76,939 sats — **self-funding;
  NO external funding is needed** (the owner's open funding question is
  RESOLVED).
- **THE MAINNET PROOF CATEGORY — LIVE**: anchor/category
  `590b30430bef0991fc36b0f721f13cf9647dcb96a66821076088094505c85df0`, mint
  `ff037604834a8cfd723cd85b158e1093bbe469cd9c1992b2b4e0eb2b0659939b`, BOTH
  CONFIRMED @ **mainnet block 981,775**. A self-minted TEST-ONLY category (the
  deploy-pool anchor→mint two-tx flow): the minting NFT (1,000 sats, kept at
  the wallet, never spent) + **1,000,000 fungible units on a 20,000-sat
  carrier** at the wallet. DISCLOSED AS OUR OWN CATEGORY in the @bca post.

## 2. THE EXACT CONTINUATION — the five mainnet panel legs

Run on the **apecsdev VM** (`ssh apecsdev`, node at
`~/.nvm/versions/node/v24.18.1/bin`), from `~/apps/nito.cash/apps/web`. The
VM's `dist-vite` is ALREADY BUILT from the flipped code (`6e3dd22`) — do NOT
rebuild unless `apps/web/src` changes. The wallet JSON is staged at
`~/apps/qv-accept/wallet-mainnet.json`.

```bash
export PATH=$HOME/.nvm/versions/node/v24.18.1/bin:$PATH
cd ~/apps/nito.cash/apps/web
QV_WALLET=$HOME/apps/qv-accept/wallet-mainnet.json \
CHROME_BIN=$HOME/apps/chrome-portable/opt/google/chrome/chrome \
QV_NETWORK=mainnet \
QV_DEPOSIT=50000 QV_WITHDRAW=20000 \
QV_WITHDRAW_FEE=11380 QV_ESCAPE_FEE=11187 \
QV_TOKEN_CATEGORY=590b30430bef0991fc36b0f721f13cf9647dcb96a66821076088094505c85df0 \
QV_TOKEN_DEPOSIT=15000 \
QV_LEGS=deposit,withdraw,tokendeposit,escape,tokenescape \
QV_SKIP_FUND=1 \
nohup node scripts/qv-browser-accept.mjs cross > /tmp/qv5-mainnet.log 2>&1 &
```

- **NO `QV_ACCOUNT_INDEX`** — index 0 is correct on mainnet: the rev-3.0
  vault #0 was drained by the v1 acceptance, both locks at index 0 scan EMPTY,
  the post-flip panel stays v5, and the deposit targets the v5 lock directly
  through the product (no node-side bridge needed on mainnet).
- Each leg is its own Chrome session (restore → panel → action → graceful
  close); the parent waits for a block confirmation between legs (mainnet
  ~10 min blocks, 40-min budget per confirm). Total runtime: a few hours —
  poll with `grep -aE "══|BROADCAST|CONFIRMED|FATAL" /tmp/qv5-mainnet.log`.
- **Expected per-leg START balances (the driver gates on them):**
  `deposit 0 → 50,000` · `withdraw 50,000 → 18,620` (50,000−20,000−11,380) ·
  `tokendeposit 18,620` (the 15,000-sat token carrier joins as a HOLDING —
  token-bearing sats NEVER count in the BCH balance) · `escape 18,620` (sweeps
  18,620−11,187 = 7,433 out; the vault keeps the holding) · `tokenescape 0`
  (the holding sweeps 15,000−11,187 = **3,813 sats + the 1,000,000 units
  WHOLE** — THE MAINNET TOKEN-AWARE Q-DAY ESCAPE, the mission's climax).
- The record appends to `scripts/.qv-accept/acceptance-mainnet.json` (VM).
- **Wallet solvency across the legs** (verified arithmetic): post-genesis the
  wallet holds ~74,500 sats + the 20,000-sat token carrier; the deposit (50k)
  + fees are covered; every spend pays change/payouts back to the wallet.

**If a leg fails:** the run is RESUMABLE — each leg is a separate session
writing to the accumulated record; re-run with `QV_LEGS=<the remaining legs>`
(after fixing the cause; see §4 landmines first). A balance-mismatch FATAL
almost always means the prior leg's confirmation did not land before the
next session's scan — wait for the confirm, then resume the remaining legs.

**On-chain verification after the run** (from the dev host, the direct
scripthash pattern — the v5 lock at index 0 derived from the mainnet wallet's
entropy; see `/tmp/qv5-accept/bridge.mjs` for the derivation inline): the v5
lock empty, the wallet holding the swept funds + the full token payload.

## 3. THE @bca PROOF PACKAGE (after the legs land)

Post to the research thread (topic 2745, the cached JSON
`/tmp/t2745.json`; the thread:
`https://bitcoincashresearch.org/t/2745`) — for @bitcoincashautist:
**"we've run v5 on mainnet"**. Contents (all real, nothing promised):

1. The headline: the FIRST production v5 deployment (nito.cash, the flag
   flip commit), the first v5-class spends, and the FIRST TOKEN-AWARE
   Q-DAY ESCAPES (chipnet + mainnet) — their rev-5.0 template works with
   REAL money and REAL CashTokens.
2. The mainnet leg txids + block heights + the byte shapes (the 9,780-B
   hybrid unlock; the 9,644-B escape unlock; the token escape carrying the
   payload whole).
3. The template lineage: the pinned module hashes (the module map §2),
   the MIT-0 grant (the rev-5.0 readme) + @mainnet_pat's 2026-12-12 grant.
4. The honest disclosures: the token category on mainnet is OUR OWN
   self-minted TEST-ONLY category (the anchor/mint txids above), minted for
   this proof; the fees are the byte-oracle constants (1.15 sat/B); the
   upstream oracle (their own test suite) runs 100% green on our pinned
   libauth `3.1.0-next.8`.
5. The pointer to the product (nito.cash — Concierge Door 01, "Quantum
   Vault").
The owner decides the final wording + whether the token-blind-rev3 note to
@mainnet_pat rides in the same post (their open question #3; both templates
remain spendable in the product — the scan-probe binding).

## 4. THE LANDMINES DISCOVERED THIS SESSION (read before touching anything)

- **The driver's expected-balance map** (`EXPECTED_BALANCE` in
  `qv-browser-accept.mjs`): a token deposit's carrier sats are a HOLDING —
  they NEVER count in the panel's BCH balance. The v5 leg map: escape starts
  at `DEPOSIT−WITHDRAW−FEE` (NOT +TOKEN_DEPOSIT), tokenescape starts at **0**.
  (Both were fixed live during the chipnet run — the map is correct now.)
- **Account-index collisions:** v2-era acceptance vaults still hold funds at
  rev3 locks of the indexes you might pick (index 1 on chipnet holds 13,458
  sats + a tPUSD holding from the v2 rekey acceptance). A funded flag-lock
  scan BLOCKS the probe (by design — the flag's lock wins). Pick a CLEAN
  index for v5 acceptance vaults (chipnet used index 2; mainnet index 0 is
  clean because the v1 acceptance drained it).
- **The funding gate in cross mode** counts token-carrying sats and tries the
  faucet — `QV_SKIP_FUND=1` for pre-funded runs (the chipnet faucet's pool
  also now caps claims at 0.1% of pool: 250k claims are rejected).
- **The first v5-class spend** was node-side (a recovery of bridge #1 after
  the index-1 collision) — the node harnesses live at `/tmp/qv5-accept/`
  (`bridge.mjs` with `--account/--deposit`, `escape-v5.mjs` with
  `--account`, `genesis-mainnet.mjs`) — all follow the send-tpusd signing
  conventions (Schnorr P2PKH, `generateSigningSerializationBCH`, signed-size
  fee probing, the VM gate).
- **libauth imports in plain node:** `@bitauth/libauth/build/index.js`,
  `@scure/bip32/index.js`, `@scure/bip39/index.js`,
  `@electrum-cash/network/dist/index.mjs` (absolute paths from /tmp
  harnesses); derivation.js/provider.js still carry the dead `@/` alias.
- The driver's `pickEscapeHolding` takes `select.options[1]` (the first
  holding) — fine for single-holding acceptances; the panel picker renders
  only when the session is v5-bound AND holdings exist.
- The full v5 ENGINEERING landmines (the Mode-2 inline-builder lesson, the VM
  category-order probe, the placeholder validators, the vm.evaluate trace
  semantics, the SLH test timeouts) live in the module map §8's landmine list.

## 5. THE STANDING ORDERS HONORED (the audit trail)

- The finance-rail discipline: the flag flipped ONLY after the REAL-MONEY
  chipnet acceptance passed, as the ONE-constant release commit (`6e3dd22`)
  with the spec retargets — never runtime flippable.
- One task = one commit + push, every tranche gated on the box (the final
  flip gate: **143 files / 1,478 tests GREEN, coverage 89.93% statements /
  91.8% lines, floor 89, vite build PASS**).
- Minimum-diff + logic-preserving: the rev-3.0 rail is INTACT and live (the
  probe-bound boundary crossing proved it on-chain); no comment, fallback, or
  debug path was deleted.
- Secrets stayed in `/Workspace/apecsdev/.secrets/` (staged on the VM as
  `~/apps/qv-accept/`); nothing key-shaped is committed.

## 6. WHAT COMES AFTER THE POST

Nothing is queued behind the @bca post in this lane. The wider WHAT REMAINS
list (owner-gated): PQAI Phase 2, the chipnet multi-wallet mission, the
mainnet multi6 envelope (deferred for funds), the Ledger physical test, the
standing deferrals, the Concierge previews — see AGENTS.md.
