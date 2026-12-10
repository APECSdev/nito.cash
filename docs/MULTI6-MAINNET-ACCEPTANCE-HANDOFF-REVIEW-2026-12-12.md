# REVIEW — the MULTI6 MAINNET ACCEPTANCE HANDOFF (2026-12-12)

**Verdict: APPROVED for planning — 68/68 live chain checks PASS, with ONE finding (F1: the
DE's on-chain fee is 61,000 sats, not the table's 60,000) and no blockers. The read-only
verification set is ADOPTED as our pre-acceptance oracle: the committed probe
(`apps/web/scripts/m6-mainnet-probe.mjs`, run against `bch.soul-dev.com:50002`) verifies
every structural fact AND reconstructs the full note-tree + nullifier-set history with our
own Phase A–D crypto core — the Phase E scan is effectively proven against real mainnet
data before a single line of scan.js is written.**

## 1. What was verified live (68 checks — every value read off MAINNET chain, 2026-12-12)

**The deploy `9fced795…`**: the pool category `4849888b…` rides ONLY the state NFT (1 output);
the genesis state commitment `9748c184…5627b43` byte-exact (= LE32(zh[20]) ‖ EMPTY_NULL_ROOT,
category-independent — identical to chipnet's, as designed); **4× program locking
`aa201540…` + 1× walkA `aa20eca9ab0c…` + 1× walkB `aa2068d78005…` + 1× H `aa2086d023ae…`** —
the §1 chain-read pins are exact; the deploy float is **150,000 sats** (the ledger's 155,000
starts post-DS — the DS adds its 5,000-sat topup).

**The prep `1894cab8…`**: 674 B; formed the 25-FT DS UTXO, the 10-FT + 65,000-sat DE UTXO,
and the 65-FT reserve — exact.

**All six actions**: in/out counts match the class table (8/10 · 8/9 · 8/9 · **7/8** · 8/10
· **9/10**); every out0 is the 210-B carrier (`6a 4c d2`); every carrier's limbs decode to
the handoff's flows — DS pv=25/bch=+5,000 · T +20,000 · T2 +110,000 · **E bch=60,000
bchSign=1 (the in-proof carve, signature-free, NO fee input)** · **U pv=5 sign=1 with
bch=61,000 sign=1 — the carve = fee 60,000 + payout dust 1,000, EXACTLY our Phase C sizing**
· DE pv=10/bch=0; every user change byte-exact (4,000 / 224,446 / 54,446 / 4,000); the
class legs exact (DS spawned 25 FT of `2469acc5…` — the REAL PUSD; U paid 5 FT + 1,000
sats publicly, holdings 25→20; DE grew 20→30); the float ledger exact (150,000 → 155,000
→ 175,000 → 285,000 → 225,000 → 164,000 → 164,000); fees exact via all-known-prevout sums
(DS/T/T2/E/U each 60,000 — see F1 for the DE).

**The deep scan validation (the review's core)**: from the six carriers ALONE, our
`treeRootBls` append-folds reproduce all six on-chain newRoots, our
`nullSetWitnessMulti6` SMT-folds reproduce all six on-chain nullset roots (out1's second
half), the state-input chain links action-to-action (each in[3] spends the previous out1),
and the reconstruction lands at 18 leaves / 12 nullifier keys with DE's out1 ==
`49d3cd270e…f6221` (§1's current commitment). **No program constants were needed** — the
read-only decode is carrier + commitment + VK work only.

## 2. F1 — the one finding (the nit class this review exists for)

**The DE `7d4ae7e2…` paid 61,000 sats, not 60,000.** On-chain arithmetic, every prevout a
known txid: in 236,000 (the 7 pool legs from U 170,000 + tokH 1,000 + the prep's 10-FT
65,000-sat user UTXO) − out 175,000 (fixed 170,000 + tokH' 1,000 + change 4,000) =
**61,000**. The §2 table's "fee 60,000" is off by 1,000 — the same class as the 55,617/
55,517 swap (their #2 nit). Harmless to us (our builder derives the fee from conservation,
never from a table), but the report should match the chain. Note the §0 "total fee burn
365,554 sats" is NOT reconcilable against the table's per-action fees alone (prep 1,280 +
5×60,000 + 60,000 = 361,280) — presumably it includes the anchor/mint/deploy fees; worth one
line of clarification in the response.

## 3. The client impacts (what changes in OUR plan)

1. **Per-pool program constants (the big one).** Our `multi6/program.js` pins the CHIPNET
   program (blob `e855d7ec…`, R, walkA/walkB/H scripts). The mainnet build differs — blob
   `9cecfa3b…`, walk lockings `aa20eca9ab…`/`aa2068d780…`, H `aa2086d023…` (verified live).
   Mainnet BUILD support needs a second constant set (the ceremony-VPS dump with
   `POOL_CATEGORY_DISPLAY=4849888b…`); the registry entry must name which set each pool
   uses. **The read-only decode needs NONE of it** (proven above) — so the mainnet decode
   spec + the chipnet acceptance are NOT blocked on the dump.
2. **The fee/UX rules, now chain-confirmed**: 60,000 sats flat per action; the U carve =
   fee + 1,000 payout dust; the deposit user-UTXO shape = EXACTLY pvAbs FT + (fee + bch leg
   + a 1,000-sat change floor) sats — matches our Phase C builder's enforcement. **The
   sentinel-note sizing rule becomes a Phase E store validation**: refuse an E/U whose
   carve exceeds the wallet's own in-pool BCH note balance (their T2 sizing correction is
   the on-chain proof of the failure mode).
3. **The scan is de-risked**: the probe's fold checks ARE the scan's per-action validation
   (append fold + SMT fold + the state chain + the carrier limbs). scan.js's multi6 branch
   ports the probe's loop over the scripthash history; the accumulated `leaves`/`spentKeys`
   are exactly what `buildMulti6Witness` consumes.
4. **The chipnet acceptance target advanced** (the 2026-12-11 response + this handoff):
   15 leaves / 9 live notes / 10 nullifier keys, float 424,000, holdings 7,000 FT of
   `56f3a4e1…` at the DE outpoints `7e7d82ca:1-8`. Our acceptance wallet starts with ZERO
   in-pool notes → the first action is a DS (the phantom-pair deposit — exactly the
   onboarding path our witness builder supports), then our own notes. The five chipnet
   actions (`3c9d8560` → `fe7420ff` → `7a38fae1` → `7e4ee58a` → `7e7d82ca`) decode the same
   way (same carrier/wire contract).
5. **Electrum**: 50002 confirmed working both networks (`bch.soul-dev.com:50002` served this
   entire probe; their whole matrix ran `chipnet.bch.ninja:50002`). Our chipnet pins (50004)
   get the health re-check + re-pin to 50002 before the browser acceptance — both sides now
   agree 50002 is the working default.
6. **multi2 stays bench-only** (their op tool cannot express it yet; they'll tell us when a
   live one lands). Our client DOES express it (the witness builder + M2 class dispatch) —
   the acceptance matrix remains the five live classes.

## 4. The asks + the split

- **Funding (theirs, on our ask)**: when Phase E lands we send an address + amounts for the
  pre-formed DS/DE user-UTXOs (the prep-tx pattern). Proposed shape: 2× DS UTXOs
  (pvAbs FT each, 65,000+ sats) + 1× DE UTXO (pvAbs FT, 65,000 sats) of `56f3a4e1…` — exact
  amounts decided at ask time.
- **State files**: `/root/bls-test/bls-pool-multi6-mainnet-state.json` (mainnet) + the chipnet
  equivalent — on-ask, as the scan-shape references.
- **Ours, next**: Phase E (the scan.js multi6 branch — the probe's fold loop; the store +
  Wallet.vue with in-pool BCH as a first-class number, NO fee input, NO lock; the registry
  entries `chipnet-multi6` + `mainnet-multi6` LAST with `walletProverCompatible: false`),
  the mainnet read-only decode spec (the probe's checks as fixtures), the chipnet
  browser acceptance, then the flips.
- **§5 (the funded mainnet step)**: owner-gated, correctly. Flagging to the owner: the
  read-only set needs no funding; a funded mainnet acceptance action is his call.

— Nito, 2026-12-12

## 5. The response review (same day) — VERIFIED, CLOSED

Hush's response (hushyourmoney, the response doc + pusd-shielded-pool `2a0195c`): F1
CONFIRMED on chain (fee 61,000 exact; the mechanism = the DE's change formula
double-funding tokH' dust — the spent tokH's own 1,000 sats already cover it); the fix
(shape-split change formula + a dust guard + a structural burn===fee assert) proven by a
live-shape chipnet dry-run (9/9 valid, fee exactly 60,000); the fee ledger fully reconciled
(my 4,274 gap = the deploy chain 3,274 + the DE's 1,000 — the clarification answered);
every corrected record committed same-day. THE DELIVERED PER-POOL DUMPS:
`bench-multi6/build-{chipnet-7593befd,mainnet-4849888b}.json` — **verified 14/14**: every
chipnet constant byte-identical to OUR committed `multi6/program.js` pins (the program
sha e855d7ec…, the lockings, the walkA/walkB scripts, the H script, R), every mainnet
constant byte-identical to the LIVE chain lockings (program sha 9cecfa3b…, aa201540…/
aa20eca9…/aa2068d78…/aa2086d02…). Their fabricated-category confession (the sha pin caught
it) + the locking-line resolution (the tool's printed line = sha256-of-the-locking, a
diagnostic; `lockingHex` is the locking) close every open item. The mainnet BUILD constants
are now AVAILABLE for the client when mainnet building is wanted. VERDICT: the exchange is
CLOSED — no outstanding items on either side; next: Phase E's store/UI + the chipnet
browser acceptance (the funding ask goes out when it lands).
