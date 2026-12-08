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

### (0) THE PIVOT (same day, the user's order: 100% OUR OWN BLANKS FROM THE 1ST TEST —
no dependence on a central operator) — SELF-DEPLOY OUR OWN CHIPNET INSTANCE

**The Hush resource asks (v1 handoff, `dccdc11` + the full-setup Items A–D) are ALL WITHDRAWN**
(handoff v2, their commit `1e6f897`:
`../hushyourmoney/docs/CHIPNET-FULL-SETUP-HANDOFF-2026-12-09-NITO.md`). The WHY (consensus
physics): a category's only mint authority is its minting NFT; Hush's lives inside their
immortal self-pinned guard (`aa20023b…`) which hard-pins every batch blank to THEIR P2PKH —
nobody else can ever mint category `56f3a4e1…`. THE FIX (verified in the repo):
`pusd-shielded-pool/bls12-381/op-tooling/` holds the complete self-deployment chain —
`keygen-bls.mjs` → `faucet-claim-bls.mjs` (the public PoW faucet — sats with no person in
the loop) → `pool-deploy-role2-bls.mjs` (anchor=category → mint → the state NFT born inside
the guard; keyed by OUR secrets file) → `minting-guard.mjs` **parameterized
`{categoryDisplayHex, K, operatorLocking, operatorPubkey}`** → `pool-tagbatch-role2-bls.mjs`
(K blanks through OUR guard to OUR key, at will) → `blank-vending.mjs` re-pinned to OUR
category (the published 18/18 covenant; we deploy + load + operate the machine — mainnet v4h
parity, we operate `aa2073ad` there).

**The run order (the ceremony VPS, /root/bls-test — the bench env):**
1. ops key: `bchtest:qz5n5ryk9kflc92pz8fekyzq4nah0npzhcl9vn9y3c` (`/Workspace/apecsdev/.secrets/pusd-chipnet-bls-ops.json`) — faucet-claim until funded for deploy+fees;
2. `pool-deploy-role2-bls.mjs` → OUR category (its txid) + mint (NFT + 100M FT at OUR key) + the state NFT; the tool writes the state file;
3. `pool-tagbatch-role2-bls.mjs` → K=64 blanks through OUR guard → OUR ops P2PKH;
4. the vending machine: rebuild `blank-vending.mjs` pinned to OUR category + ops P2PKH, load ≥16;
5. the GATES on OUR deployed build FIRST (the F1 lesson applied to ourselves): the red-team + funded-sweep suites in `verifier-build/` against OUR deployment;
6. the wallet registry entry for OUR pool (per-pool facts: category, anchor/mint/deploy txids, OUR guard locking, the state outpoint; the program/trampoline/walk lockings + blob + the genesis noteRoot LE32(zh_bls[20]) ‖ EMPTY_NULL_ROOT are circuit-fixed, byte-identical);
7. the §8 acceptance BELOW against OUR pool → the flip.

Hush's instance (category `56f3a4e1…`) stands UNTOUCHED as the independent cross-check —
no funding, no blanks, no dependence either way. Hush's only item: acknowledge the second
instance (PLUS, same day: their M1 review finding on OUR prover mirror — "the BLS-named
paths 404; only the VK path is the BLS file" — was a SPELLING mismatch, not missing
bytes: the full-hash re-verification proved the mirror byte-exact under our pin names
(zkey 757882be… 168,510,746 B / wasm 369ae198… / VK c30cf2f0…), but the ceremony package
spells the trio pool4_bls_final.zkey (underscore) — the review probed those. FIXED:
the Worker now serves BOTH spellings + the raw release wasm name (version 0fc6abb6, commit
`dabb92f`; all six spellings 200, head-hash-identical; legacy pool4_final.zkey documented
in-source as the deliberate chipnet v3.1 BN254 pool pin — NOT a mis-serve). Their
position on the vending handoff: "we simply want to issue new blanks" — handoff v3
(`../hushyourmoney/docs/CHIPNET-FULL-SETUP-HANDOFF-2026-12-09-NITO.md`, their `85c21d8`)
is the issuance→machine recipe + the ONE remaining ask: the machine descriptor + load
txids, which gates our wallet buyer port). The electrum history probe below stays useful for OUR ops key's faucet funding.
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
