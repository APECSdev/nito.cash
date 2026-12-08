# SESSION HANDOFF — the BLS12-381 §8 browser acceptance (2026-12-09, session end)

**For: the next session. The client port is CODE-COMPLETE (commit `37ec75b`); the
ONE remaining gate is the §8 browser acceptance — blocked ONLY on the Hush funding.
Read the predecessor FIRST: `docs/SESSION-HANDOFF-2026-12-08-BLS12-381-CLIENT-PORT.md`
(the verified-facts table §1 + the landmines §4 still govern).**

## 1. What landed this session (commit `37ec75b`, CI-green + deployed)

| item | state |
|---|---|
| the scan decode | `decodeBlsAction` (decode.js) + the scan's BLS branch (scan.js) — the 3 live actions reproduce the Hush state file EXACTLY (the 9 leaves, the 6 nullSet keys, the root, the balance 600); the walk-blob tamper + carrier tamper HALT |
| the orchestrator | `bls-actions.js` — buildBlsWitness (the op-tooling recipe) / buildBlsOp / submitBlsAction (prove → tag → lock → build → the VM gate BOTH modes → broadcast together → saveNotes) |
| the witness oracle | the transfer + unshield circuit inputs reproduce the REGENERATED live ops BYTE-EXACT (fixtures: bls-op-{deposit,transfer,unshield}-input.json + .full — regenerated on the ceremony VPS with the deterministic rng, chain-verified) |
| the store | submitRole2Action's BLS branch (the deposit IS the shield — phantom in-notes); recordRole2Notes' BLS cm/nf; the standing sweep refused for BLS |
| the assets release | **`role2-proving-assets-bls12381-v1` SHIPPED** on APECSdev/pusd-shielded-pool (zkey 168,510,746 B / 757882be… + wasm 369ae198… + VK c30cf2f0… + the deployed 5-fixture set + SHA256SUMS) |
| the Worker mirror | prover.nito.cash/assets/{pool4bls.wasm, pool4bls_final.zkey, verification_key_bls.json} — DEPLOYED (version 0a8b230c), LIVE-VERIFIED byte-exact (the zkey streams in ~15 s, CORS *) |
| the BN254 labeling | every live BN254 pool carries curve:'bn254' + BN254_SECURITY_NOTE; the Wallet selector badges the curve + surfaces the note |
| the registry | `chipnet-pusd-role2-bls12381` → `status: 'awaiting-acceptance'` (walletProverCompatible still FALSE — flips ONLY after the §8 run) |
| tests | 100 files / 922 green on the apecsdev VM; coverage 89.00% stmts / 90.95% lines (above the 88.9/89 ratchet) |

## 2. THE REMAINING MISSION — the §8 browser acceptance (the registry flip)

### (0) THE FINAL PIVOT (the user's FINAL order 2026-12-09) — THE SINGLE PERMISSIONLESS VENDING MACHINE. Everyone — including us — uses the SAME machine on HUSH'S live pool. WE DO NOT DEPLOY OUR OWN ANYTHING.

**ALL prior pivots are DEAD** (the v2 self-deployment, our own machine, the blank tranches,
the born-permissionless guard build, the 1M-FT faucet — v1–v3 of the handoff superseded
ENTIRELY by **handoff v4** `../hushyourmoney/docs/CHIPNET-FULL-SETUP-HANDOFF-2026-12-09-NITO.md`;
the ops key `bchtest:qz5n5ryk…` is demoted to a plain test wallet). The consensus truth
(recorded, unchanged): a category's only mint authority is its minting NFT — Hush's sits
inside their immortal self-pinned guard (`aa20023b…`), so minting category `56f3a4e1…`
blanks is permanently THEIRS; **the machine is what makes ACQUISITION permissionless** —
proven live on chain (the stranger's self-service buys `bc2c326e…` + `49b184f5…`, blocks
345,664/666; the only signature in each buy tx the buyer's own; no daemon, no operator
signature at sale time, the operator only loads stock).

**WHAT NEEDS TO HAPPEN (the definitive 7):**

HUSH'S FOUR (one message):
1. Deploy THE machine — the published 18/18 chain-proven blank-vending covenant re-pinned
to category `56f3a4e1…`, their payment P2PKH, price 1,000 sats (the precedent);
2. LOAD it — their 58 + fresh guard batches as standing stock ("issue new blanks" = feed
the machine);
3. SEND the machine descriptor — locking hex, redeem hex, price, pinned P2PKH, load
   txid(s) — the only fact we need;
4. Transfer 5,000 FT to wallet A `bchtest:qzzu85xnl99u534d9z40yu7c494hknppx5lu29gl8t`
   (the machine vends blanks only; the SHIELD needs tPUSD; sats = the public chipnet
   faucet, nobody's ask).

OUR THREE (the moment the descriptor lands):
5. The wallet buyer port (the blanks.js pattern for BLS: the machine-locking recognizer,
the on-chain stock display, the held-blank "actions remaining" inventory, the purchase
builder — buyer-side self-service, source-drift refusal, both-mode VM pre-broadcast gate;
the blank-buy.mjs discipline);
6. The §8 acceptance BELOW **with blanks BOUGHT FROM THE MACHINE in the wallet UI**
(SHIELD → TRANSFER → UNSHIELD → the txids to Hush);
7. The registry flip (`chipnet-pusd-role2-bls12381` → `walletProverCompatible: true` /
`status: 'live'`).

RECORDED (same day): their M1 mirror finding is RESOLVED — the bytes were live + byte-exact
all along (zkey `757882be…` 168,510,746 B / wasm `369ae198…` / VK `c30cf2f0…`, full-hash
verified); the 404s were the ceremony-package underscore spellings, now served (Worker
version `0fc6abb6`, commit `dabb92f`; all six spellings 200, identical bytes; legacy
pool4_final.zkey = the deliberate chipnet v3.1 BN254 pool pin, documented in-source).

**Re-check live before anything** (plain node, read-only, from apps/web on the dev host):

```js
// wallet A's history tail (any NEW entry after 352,486 = the funding landing):
import { ElectrumClient } from '@electrum-cash/network'
const c = new ElectrumClient('nito.cash', '1.5', 'chipnet.bch.ninja', { port: 50004, encrypted: true })
await c.connect()
const h = await c.request('blockchain.address.get_history', 'bchtest:qzzu85xnl99u534d9z40yu7c494hknppx5lu29gl8t')
console.log(h.slice(-5))  // + listunspent for the blank/sat/FT inventory (the {}-empty flake: retry)
```

NOTE the electrum-cash `listunspent` `{}`-empty flake (measured this session —
3 retries all `{}`; history is the reliable signal). Wallet B needs NOTHING
(the TRANSFER uses its delivery point only:
`5d281726fb8f424b04f8c71110a3e9fb120ba399c38c9946d6ae72d4d1242a84`).

If the funding has NOT landed, the session's remaining work is: chase Hush (their
AGENTS `43dc390` is the current state — F1 re-run green, the MAINNET BLS pool
deployed anchor `49d9b3ee…`, the chipnet state-clobber RECOVERED), and optionally
pre-wire the acceptance harness (below).

### (1) The acceptance run (once funded)

The `role2-browser-accept.mjs` pattern (the 3-out acceptance, 2026-11-26) against
the BLS pool — everything the harness needs is now LIVE:

1. wallet A restore (the e2e demo wallets: `NOTES/pool-e2e-demo-wallets.md`), the
   portable Chrome on the VM (`~/apps/chrome-portable`), the Wallet view with the
   pool selector on **chipnet-pusd-role2-bls12381**;
2. **SHIELD** = the DEPOSIT verb (the UI maps Shield→deposit for variant bls12381;
   the phantom in-notes need NO held notes) — enter 10 PUSD (1,000 base) — the
   flow: scan → witness → fullProve (the 168.5-MB zkey from the mirror, cold ~
   minutes-class on the VM Chrome) → the lock (2 blanks + ~67k sats) → the
   six-input action → the VM gate → broadcast;
3. **TRANSFER** to wallet B's delivery point (out-notes: recipient + the self
   change pair; the B3 mailbox delivery publishes the NP01 packet);
4. **UNSHIELD** back to wallet A's transparent address (the 1,000-sat + FT payout);
5. verify each action via the scan (the actionHash + root + nullSet + balance
   chains all re-validated) + chaingraph.cash.

HARNESS LANDMINES (inherited + measured):
- the per-action wait is a **NODE POLL loop** — a single long `waitForFunction`
  trips puppeteer's 180-s protocol timeout (the cold zkey download + the prove);
- `ACCEPT_NOTES` / the imported-notes pattern does NOT apply — the BLS deposit
  is the phantom path (no imported notes, no bootstrap);
- the wallet needs ~70k sats + 2 blanks per action (+ the 1,000-FT supply for
  the shield) — the funding math above;
- if a broadcast is rejected, capture `window.__lastBroadcastHex` (the store's
  acceptance debug) for the offline VM eval.

### (2) The flip + the closeout

1. Forward the three txids to Hush (they verify the shape on chain);
2. registry: `chipnet-pusd-role2-bls12381` → `walletProverCompatible: true` +
   `status: 'live'` (the ONE-flag flip — getProverPool lights the flows);
3. the session-record commits (AGENTS + this doc's successor);
4. the carried queue: the 2026-12-04 chipnet multi-wallet mission (WizardConnect
   NULLFAIL re-verify) stays QUEUED behind this one.

## 3. The new landmines this session (append to the §4 table)

11. **The op-tooling's rng seed includes the AMOUNT for EVERY action** —
    `bls-op-<deployTxid>-<ACTION>-<AMOUNT>`; a transfer's AMOUNT defaults to
    `1000` (the tool's `--amount` default), so the transfer seed is
    `-transfer-1000`, NOT `-transfer` (bit me live: the out-notes mismatched
    until the seed was fixed).
12. **The deposit's rng burns 8 phantom-pair calls BEFORE the out-notes' 12**
    (ownerPub, rho, r, nk per phantom ×2; then nk, ownerPub, rho, r per
    out-note ×3) — reproducing the deposit op's out-notes requires skipping 8.
13. **The lock-oracle fixture stores TRUNCATED display fields** (12-char tags,
    14-char lockings) — assert full tags against the computed SHA256, prefix-match
    against the oracle.
14. **A raw-hex marker is NOT a unique locator inside a live action tx** —
    `6a4cc9` (the 201-B carrier prefix) appears 4× per action (coincidental
    matches inside the 8-kB walk blobs); tamper tests must decode → flip →
    re-encode, not hex-splice.
15. **nohup-over-ssh needs a SCRIPT FILE + the log written by the script** — a
    bare `ssh host 'nohup cmd > log &'` dies with the channel (the coverage step
    of the first full-suite run was lost this way; `/tmp/run-full-suite.sh` is
    the working pattern).
16. **The BLS state file's `pool.notes` are the POST-action set** — the op
    fixtures' IN-note secrets live in the PRIOR op's `.full` record (chain them:
    deposit.full → the transfer's in-notes; transfer.full → the unshield's).

## 4. Commit chains

- **nito.cash**: `37ec75b` (the port completion: the scan + the orchestrator +
  the store + the pins + the release/mirror + the BN254 labeling; 100 files/922
  tests, coverage above the ratchet) — CI-green → Pages auto-deployed.
- **APECSdev/pusd-shielded-pool** (releases): `role2-proving-assets-bls12381-v1`
  (shipped from the ceremony VPS assets, sha256-verified pre-upload).
- **workers/prover**: version `0a8b230c` (the three BLS mirror pins), deployed
  via `pnpm run prover:deploy` from the apecsdev VM.

— end of session 2026-12-09. The client is DONE and oracle-pinned end-to-end; the
next session is the funding check → the browser run → the flip.
