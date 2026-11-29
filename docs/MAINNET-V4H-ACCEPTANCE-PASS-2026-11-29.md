# THE MAINNET v4H ACCEPTANCE — PASS (2026-11-29, ~03:07 EST)

**THE FIRST END-TO-END MAINNET SHIELDED-POOL LIFECYCLE THROUGH THE REAL NITO WALLET UI —
THE Preview v0 POOL (Option C), REAL PARYONUSD, TWO WALLETS, ALL LEGS LIVE.**

## The run (harness `role2-browser-accept.mjs b3`, ACCEPT_NETWORK=mainnet, ACCEPT_ALL="5,2")

| Leg | Result |
|---|---|
| SHIELD 5 | broadcast `0fcd02b6169e933dfcb63cdf6643247c80382d24fdbbbb229dcac0dbb1da6bda` at [99s], **confirmed h979458** |
| TRANSFER 2 (A → B, delivery point `5d281726fb8f424b04f8c71110a3e9fb120ba399c38c9946d6ae72d4d1242a84`) | broadcast `acdd681f4830adb5e2c8a0ceb529b5e5a7ebbcd395c0fef6ca454af4be25f46a`, confirmed |
| B RECEIVES | the passive scan + the mailbox fetch → **value 2, txid-matched `acdd681f…`, bNotes 1, bBalance "2"** |
| RECEIPTS | B's receipt published → **A's outbox cleared (aOutboxCleared: true)** |
| **VERDICT** | **B3 ACCEPTANCE PASS** |

## The fix chain that got here (all committed tonight)

1. **The v4h Shield verb** (`7385332`) — the Wallet dispatched 'shield' on v4h; the v4h shield IS the deposit.
2. **The category-bytes freeze** (`5b43050`) — hex strings fed `new Uint8Array(x)` → 64 zero bytes → the
   fill-sizing evals failed EVERY iteration → the 40-iteration × 3-eval browser grind (the multi-hour
   "freeze"). FIX: hexToBytes at the store's scenarioArgs. Measured: converges ~18s post-prove.
3. **The corrupt registry `categoryOnChain`** (`5b43050`) — a hand-mangled LE form built a DIFFERENT
   program → every program-locked input failed P2SH32 (VM-measured: in0–in4 FAIL, the H inputs ACCEPT).
   FIX: the correct byte-reverse + the registry-integrity spec (every pool, both categories).
4. **The mainnet confirm window + ACCEPT_SKIP** (`0f469c5`) — the 5-min chipnet-sized window abandoned
   run 3's COMPLETED shield (it confirmed at h979442 two minutes past the deadline).
5. **The chipnet v4h testbed wired** (`97b8bae`, order (b)) + the deposit SELF-DELIVERY (the B3-restore
   machinery extended to deposits).
6. **The buy-blanks machine fix** (`d75a960`) — the chipnet hardcode bought v3-category blanks.
7. **THE CONFIRM RACE** (`1816762`) — a back-to-back action's scan runs while the user's previous
   action is still in the mempool → the tip's state output is already mempool-spent → "state UTXO not
   found". FIX: the state lookup RE-SCANS (the tip advances on confirm). Chipnet-proven: the transfer
   `52eedf41…` landed the very next run.
8. **THE BOUNDED CONNECT SWEEP** (`ad90cff`) — `request()` opened with an UNBOUNDED
   `Promise.allSettled(connect())`; one stalled TCP/WebSocket connect (the VM's ERR_CONNECTION_RESET
   storm) wedged the submit forever — measured twice (the chipnet harness "hang" + mainnet run 6).
   FIX: the 30s race discipline at all three sweep sites.
9. **THE DP-KEYED DEPOSIT NOTES** (`41d3bdd`) — selfNote minted RANDOM per-note keys while the
   received-note path uses the deterministic pool spend key → the deposit's notes could never ride the
   NP01 mailbox packet (schema-complete only for dp-keyed notes) → every pre-fix deposit died with its
   browser session (three frozen deposits tonight: 5 + 10 mainnet PUSD + 1000 chipnet tPUSD).
   FIX: nk = the pool spend key → the owner pub IS the delivery-point pub → the self-delivery finds +
   publishes → ANY wallet restore recovers through the mailbox.

## The honest ledger

- **Frozen/burned tonight**: 20 PUSD (run 2's lock-before-validate lesson — the action pipeline died
  after the lock landed) + 5 + 10 (pre-fix restore-orphaned deposits) + ~4× 51.6k sats + 8 blanks
  (standing locks whose fuel tags bind dead-session nullifiers — unrecoverable by design).
- The v4h browser path had NEVER run end-to-end before tonight (its unit tests mocked the prover, the
  builder, and the UTXO layer); every seam was crossed live. The chipnet v4h testbed (order (b))
  carried the dangerous iterations at zero cost.
- **The chipnet v4h lifecycle** (all three verbs, the real UI): SHIELD ✓ · TRANSFER `52eedf41…` ✓ ·
  UNSHIELD `f658433b…` ✓.
- The scan's action count oscillated 6↔7 across calls during run 6's diagnosis — a nondeterministic
  action-chain validation worth a follow-up (the run 7 PASS saw a stable chain).

## The state after the PASS

- **A**: shielded balance 3 (5 − 2), ~385k sats, 2 blanks, transparent 95 PUSD + the user's 5-PUSD
  re-up (the 100-unit video fund, untouched per the user's order).
- **B**: shielded balance 2, one received note (the mailbox delivery, receipt published).
- **The video** (the user's mandate: proceed on a PASS): the recording session follows with the
  100-unit video fund — Shield-first UX, Preview v0 naming, the real UI, mainnet.
