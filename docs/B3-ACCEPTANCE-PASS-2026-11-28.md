# B3 — THE OFF-CHAIN NOTE DELIVERY ACCEPTANCE: PASS (2026-11-28, run 37)

The complete B3 acceptance — SHIELD → TRANSFER (with the off-chain encrypted note
delivery over the Nostr mailbox) → B RECEIVES → the receipt sweep clears A's outbox —
**PASSED end-to-end in the browser harness against live chipnet, run 37, 2026-11-28
22:05 EST.** This closes mission blocker **B3** from HANDOFF-2026-11-27-NEXT-MISSION.md.

## The PASS record

```
A: Shield confirmed at 352242
A: Transfer confirmed at 352243
B RECEIVED THE TRANSFER ✓ — value 200 txid 7adfae9075ba9977860697397500c6ad1b7a80055493755d0f81eb7431869f92
B3 ACCEPTANCE PASS {"shieldAmount":"1000","transferAmount":"200",
  "transferTxid":"7adfae9075ba9977860697397500c6ad1b7a80055493755d0f81eb7431869f92",
  "bDeliveryPoint":"5d281726fb8f424b04f8c71110a3e9fb120ba399c38c9946d6ae72d4d1242a84",
  "bBalance":"2,600","bNotes":13,"aOutboxCleared":true}
```

- Pool `chipnet-role2-pool4-v3` (the v3 nullifier-SMT + deposit path).
- A's Shield 1000 (supply from the standing tPUSD) → confirmed block 352242.
- A's Transfer **200 → B's delivery point `5d281726…`** → confirmed block 352243.
- **B received the transfer note** — the txid-matched note (never a same-value stale
  note), one of **13 notes now recorded** in B's wallet (balance 2,600 — the
  accumulated transfers of runs 26–37, ALL of them now recording thanks to the
  decimal-string fix; before it, exactly ONE note per scan ever survived).
- **A's outbox CLEARED by the receipt sweep** (`aOutboxCleared: true`) — B's mailbox
  scan published the kind-4322 receipts, A's re-open sweep fetched them, and the
  outbox entry for `7adfae90…` was marked seen + swept.
- Harness: `apps/web/scripts/role2-browser-accept.mjs b3`, `ACCEPT_POOL="v4"`,
  `ACCEPT_ALL="1000,200"`, ~28 min wall (the zkey staging ~8 min + the phases).
  Log + 7 screenshots preserved in `NOTES/b3-pass37/` (gitignored; the PASS record
  here is the canonical evidence).

## The seven-bug chain that stood between run 26 and this PASS

1. `002e350` — the mount-scan scanned the WRONG POOL (the registry default was the
   old 2-out). Fix: pool4 v3 leads the chipnet registry; the mount-scan passes the
   selected pool.
2. `2fd95e0` — the single-flight reused a STALE in-flight scan across B's re-open
   (its fetch predated the transfer). Fix: the `fetchPackets` seam (the mailbox
   fetch runs AFTER the chain walk) + the harness matches THE TRANSFER'S TXID.
3. `9481e24` — the in-run mailbox fetch came back EMPTY under harness load (9
   packets on scan 1, 0 on every later one). Fix: `fetchNotePacketsWithRetry`
   (3 × 8 s + 4 s backoffs, stops at the first non-empty).
4. `6e23088` — the receipt loop re-bursted EVERY historical packet as brand-new
   events on every scan → nostr.mom 429s (measured live). Fix: `_receiptsSent` —
   ONE receipt per packet per session; undelivered ones retry next scan.
5. `4773f6c` — THE PARAM-ONLY HOP: `/wallets/naked-cash` → `/wallets/nito-cash` is
   the SAME Vue Router route record — `created()` never re-runs and NO watcher
   existed, so the whole 25-min receive loop dispatched ZERO scans. Fix: the
   `$route.params.walletId` watcher + the harness hops to `/dashboard`. Proven by
   the calm-page mini-probe (`.mini-b3-probe2.mjs` on the VM: the fetch itself
   delivered ALL 12 packets, one shot, on a fresh chipnet mount).
6. `0392059` — THE BIGINT SEAL THROW: `decryptPacket`'s `fromBEBytes` fields
   (value/ownerPub/rho/r/cm) + the scan's own `nf`/`nk` were raw BigInts in the
   received note; `recordNote → reseal → sealJSON → JSON.stringify` THREW on the
   FIRST note — one note lands in memory, the record loop dies, the scan aborts,
   and THE RECEIPT BLOCK (which sits after the loop) NEVER RUNS — B published no
   receipts, A's outbox could never clear (run 35's exact failure). Fix: every
   received-note field is stored in the note store's decimal-STRING convention
   (the registry bootstrapNotes' own shape); every consumer already coerces.
7. `062c8b4` — THE FULCRUM REQUEST TIMEOUT: run 36's transfer stalled 45+ min in
   its pre-action scan — chipnet is 2 servers / quorum 2, ONE unresponsive server
   means quorum can never form, and `@electrum-cash`'s client has NO deadline —
   `Promise.allSettled` waited forever. Fix: `_dispatch` races every request
   against a 30 s deadline, force-drops the poisoned socket (subscriptions
   retained) so the retry sweep reconnects; requests now fail CLEANLY instead of
   hanging (`tests/unit/lib/bch-provider-timeout.spec.js`, 5 specs).

Also measured this arc: the scan itself is FAST (~60 s for ~40 actions,
`.v3-scan-probe.mjs`) — every historical "slow scan" theory was wrong; the
failures were the fetch/route/BigInt/timeout bugs above.

## What this means for the mission

B3 is CLOSED. The note delivery (the 169/201-B carrier + the NP01 encrypted packet
over the mailbox relays + the receipts + the sweep) is fully live in the wallet.
Remaining before the video (per the 2026-11-27 handoff): the MAINNET acceptance
(funded: A holds 25 real ParyonUSD + 201,000 sats; the v4h pool + the post-MPC
proving trio are staged), then the walkthrough rehearsal — **the video is LAST.**
