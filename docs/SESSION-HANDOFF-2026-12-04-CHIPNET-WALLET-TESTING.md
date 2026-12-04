# SESSION HANDOFF — 2026-12-04 (session end)
# NEXT MISSION: THE CHIPNET MULTI-WALLET TEST

> **The user's directive (2026-12-04, session end):** *"In the next session, we will test the
> various wallets on Chipnet by using multiple devices and self-generated CashTokens."*
>
> Read this handoff FIRST, then the repo AGENTS.md. Everything below is sourced from the
> current tree (commit `f246fea`, CI green, production live at nito.cash).

---

## 1. Where we are (this session's end state)

**Commit chain this session (all pushed, all CI-green, all deployed):**
`ffdb8f3` (BCH Blaze 2026 fully retired — repo-wide + the CF Pages project deleted) →
`541327f` (Backup dialog M3 conformance — title case + the 8dp action-row gap) →
`03c6644` (the app shell width fix — `#app { width: 100% }`) →
`d5542ad` (the stuck-toast fix — toasts never persist) →
`9e4a859` (**MetaMask v1**) → `cf20309` (USDCx adopted as the 2nd privacy rail + WC v2 deferred) →
`f246fea` (Receive QR fix + the REAL Help popup + MetaMask in "Connect your wallet").

**Test count:** 874/874 · coverage 90.5% lines (floor 89) · visual baseline fresh (VM-only).

**The app today (all live):**
- The M3 makeover + this session's UI fixes on nito.cash.
- **MetaMask v1** — EIP-1193 client: Settings → Wallet → CONNECT METAMASK (ETHEREUM), and the
  WizardConnect modal's "Or connect with — MetaMask (Ethereum)" row. BOTH surfaces share ONE
  session store (`src/store/modules/metamask.js` — detection single+multi-injection, connect,
  live `accountsChanged`/`chainChanged`/`disconnect` events, app-side disconnect; never
  persisted). ZERO new dependencies (raw `window.ethereum`). NOT yet built: the ETH SEND flow
  (`eth_sendTransaction`) — the natural v2 — and WalletConnect v2 (DEFERRED by the user's
  explicit order 2026-12-04; noted in the AGENTS roadmap for a future integration).
- **The Receive QR** now renders its NATIVE black-on-white in BOTH themes (the legacy
  path-fill override had darkened the white PLATE to `var(--bg)` while the stroked modules
  stayed black — black-on-black in dark mode).
- **The (info) button** on Receive/Wallet opens the REAL Help dialog (Receiving / the
  shielded pool / Backups / active network). NOTE the circular-import trap recorded in
  AGENTS: header/popup children MUST be imported by DIRECT PATH, never via '@/components'.
- **Help.vue** content + close wiring is pinned by `tests/unit/components/header-help.spec.js`
  — kept in its OWN file: a `shallowMount(Help, {Popup:false})` in the same FILE poisons
  VTU's stub machinery for a later real-Popup mount there (empirically isolated).

---

## 2. THE TEST MATRIX for the next session (Chipnet, multiple devices)

### 2.0 FIRST — re-verify the known blocker: the WizardConnect wallet-side signature NULLFAIL

**State (from the BLAZE-era sessions, still true unless the wallets updated):** the dApp side
of WizardConnect is COMPLETE and verified end-to-end — connect ✓ → xpubs ✓ → address
derivation ✓ (both chains, indexes 0–19 — wallets rotate deposit addresses) → UTXO scan ✓ →
fee ✓ → tx build ✓ → wire serialization ✓ (tx as HEX + sourceOutputs in the TAGGED
extended-JSON form; Cashonize's signer parses with its OWN parseExtendedJson) → published to
relays ✓ → the wallet signs ✓ → response matched ✓ — **and then the broadcast FAILS
consensus (NULLFAIL)** for Cashonize AND Paytaca. CORRECTION on record: Schnorr signatures
ARE consensus-valid in plain OP_CHECKSIG on BCH — the NULLFAIL is a **sighash
preimage/context mismatch** (the wallet signs bytes that differ from the broadcast tx's
sighash preimage), NOT an invalid algorithm.

**The re-test procedure (before anything else):** connect each wallet on chipnet, run one
small payment, then FIELD-DIFF the wallet's returned `signedTransaction` hex against the
dApp's unsigned bytes — inputs order/count/sequence, locktime, version, values, sourceOutputs.
The debug instrumentation is STILL LIVE in the WC flow (funded-UTXO set, unsigned hex,
signed hex + hash console logs) — use it; remove it once the wallet signing is fixed.
The sigcheck/sigsweep methodology lives in `NOTES/` (gitignored — session-local). Candidate
outcomes: Selene wallet works (was the candidate alternative), a Paytaca/Cashonize fix
landed, or the bug persists → update the upstream-report evidence pack.

### 2.1 nito.cash itself, on Chipnet, on multiple devices
- **Network switch:** Settings → Basic → the Mainnet/Chipnet toggle → the app RELOADS and
  re-derives every address against chipnet (persisted `profile.net`). The toast bug is fixed
  (d5542ad) — the "Switched to Chipnet — reloading…" toast now clears.
- **Multiple devices / profiles:** the wallet is client-side (mnemonic → localStorage/cookie)
  — on each device: fresh wallet (Setup), or restore via `#/restore`. TWO nito wallets =
  two delivery points for cross-wallet pool TRANSFERs.
- **On-device checklist:** Receive (the QR renders in dark mode now — test BOTH themes on a
  phone), the (info) Help dialog, Send, History, the Wallet view's pool actions, the
  Dashboard tiles, the network toggle round-trip.
- **Chipnet cluster:** `src/lib/bch/networks.js` — chipnet servers `chipnet.bch.ninja:50004`
  + `chipnet.imaginary.cash:50004`, quorum 2. Explorer: `https://chipnet.chaingraph.cash`.
  Faucet: `https://chipnet.bch.ninja`.

### 2.2 The external BCH wallets via WizardConnect (the QR/paste-URI dApp connect)
- **Wallets:** Selene, Paytaca, Cashonize (the documented WizardConnect-compatible set).
  Desktop wallets paste the Connection URI (Cashonize → Connect to dApp); phones scan the QR.
- **Entry point:** Dashboard → "Connect a 3rd-party wallet" tile → the modal (WizardConnect |
  CashConnect | MetaMask).
- **On chipnet:** the dApp builds + the wallet signs — do the wallets' CHIPNET modes derive
  the right network (bchtest: prefix)? Same question for the UTXO scan + the sighash.
  This is exactly what the multi-device test surfaces.

### 2.3 MetaMask (EVM side — desktop browser)
- Install the extension, then BOTH surfaces: Settings → Wallet → Connect MetaMask, and the
  Connect-modal row. Verify: the not-detected state (extension off), connect, the live
  status line (chain chip + short address + ETH balance), account/chain switch events, the
  app-side Disconnect, and that a page reload does NOT resurrect the session.
- Rejection path: decline the prompt in MetaMask → the inline error (Connect modal) / the
  error toast (Settings).
- NOTE: MetaMask CANNOT hold BCH CashTokens (no EVM on BCH) — chipnet CashTokens testing is
  the BCH wallets + nito.cash. MetaMask is the EVM side door (USDCx xReserve bridge source
  side, per docs/USDCX-ALEO.md).

---

## 3. THE CHIPNET TOOLING (recipes, all verified this arc)

### 3.1 Funding plain sats — the PoW faucet + `faucet-claim.mjs`
`chipnet.bch.ninja` hosts the PoW faucet. From `apps/web/`:
`node scripts/faucet-claim.mjs --address bchtest:… --sats 100000`
NOTE (measured 2026-11-28): the claim POST needs the FULL challenge object + the nonce AS A
STRING — the id-only forms fail with "Invalid proof format".

### 3.2 The tPUSD stand-in token + `send-tpusd.mjs`
- Chipnet PUSD = the chipnet-pusd-v3 stand-in (category/anchor `09268d21…1dbf`, mint
  `32f84b41…adab` — see `src/lib/bch/networks.js` + `src/lib/pool/registry.js`).
- The MINT KEY is on the dev host only: `/Workspace/apecsdev/.secrets/pusd-shielded-pool-chipnet-mint.json`
  (address `bchtest:qpt2lckk5ck5x7rwcnl6ucj6z0h9njm0pvy5nudg50`, path m/44'/145'/0'/0/0,
  test funds only, no value).
- `node scripts/send-tpusd.mjs` funds a wallet with tPUSD + the BCH its first pool action
  needs in ONE tx (the SAME address must hold the pool-category CashTokens AND ≥50,000
  plain sats — `selectFunding()` accumulates both from ONE address).
- The E2E demo wallets (chipnet, funded 2026-11-23): A `bchtest:qzzu85xnl99u534d9z40yu7c494hknppx5lu29gl8t`,
  B `bchtest:qza5uut0cg0aan2g8jetn68zrrmssvanluzm364c4d` — mnemonics in
  `NOTES/pool-e2e-demo-wallets.md` (gitignored).

### 3.3 SELF-GENERATED CashTokens (the user's ask — mint FRESH categories)
- The mint key above can mint more of the EXISTING stand-in category, but "self-generated"
  means FRESH valueless categories for the test: use the mint recipe from the pool deploy
  work — a genesis mint is a P2PKH spend whose output carries `token_data` (a minting NFT
  or fungible amount) — the reference implementations are the pool deploy/mint scripts
  (registry `mintTxid`s record the shapes) and the libauth signing pattern in
  `src/lib/bch/crypto.js` (Schnorr + SIGHASH_ALL|FORKID) + `send-tpusd.mjs`'s tx assembly.
  Scratch tools are dotfile-`.mjs` in `apps/web/` (gitignored) — write a `.mint-tokens.mjs`
  per the standing "standalone scratch over in-place patch surgery" rule.
- LESSONS on record (AGENTS): electrum txid hex is DISPLAY order — `hexToBin(u.tx_hash)`
  needs NO `.reverse()` for libauth outpoints; a token input's sourceOutput MUST carry the
  token prefix or the input NULLFAILs; token dust minimum 1,000 sats; Fulcrum
  listunspent/get_balance HIDE token UTXOs unless `include_tokens`/`tokens_only` is passed.

### 3.4 The chipnet v4h pool + the vending machine (the C-architecture testbed)
- Registry: `chipnet-role2-pool4-v4h` — `walletProverCompatible: true`, `status: 'live'`;
  the pool's own category `42365282…`, deploy `a97b754a…`, mint `f6ea2959…`.
- The chipnet vending machine `aa206ae5…` was loaded with 16 blanks (load `5f82d7c0…`,
  1,000 sats each) — buy permissionlessly via `node scripts/buy-blanks.mjs` (ONE blank per
  run — double-spend hazard; re-run after each confirmation).
- Pool actions on chipnet from the Wallet view (Shield verb dispatches `deposit` on v4h);
  expect ~20s/client-side proving; proving assets fetch from prover.nito.cash (CORS *).

---

## 4. THE VERIFICATION DISCIPLINE (standing orders — unchanged)

- **NEVER build/test/heavy-compute on the dev host.** The build host is the `apecsdev`
  VirtualBox VM (ssh alias `apecsdev`; node v24.18.1 via nvm). Sync:
  `rsync -az --exclude node_modules --exclude .git --exclude dist-vite --exclude coverage
  /Workspace/apecsdev/nito.cash/ apecsdev:~/apps/nito.cash/` (the baseline PNGs live on the
  VM ONLY — a stale dev-host .baseline once got rsynced over the fresh one and faked 40% drift).
- Full suite: `setsid nohup npx vitest run --coverage > /tmp/x.log 2>&1 < /dev/null &` on the
  VM, poll ≤180s per ssh; local gate 89% lines/statements (measured 90.5%).
- Build: `timeout 160 npx vite build` on the VM. Visual gate:
  `CHROME_BIN=$HOME/apps/chrome-portable/opt/google/chrome/chrome node scripts/visual-baseline.mjs
  capture|compare` — re-capture whenever intentional CSS changes (compare must be 0.000%).
- E2E probes: the `.ui-probe.mjs` / `.mm-probe.mjs` / `.bk-probe.mjs` / `.w-probe*.mjs`
  patterns in apps/web/ (gitignored scratch; fake provider via evaluateOnNewDocument; seed
  the wallet with the harness's seedWallet recipe; NOTE the Popup renders its slot
  UNCONDITIONALLY — open state is the `.popup.active` class, not existence).
- **Commit + push VERY often; one task = one commit; NEVER `git add -A`** (concurrent-session
  hazard) — stage explicit paths. `git fetch` before pushing.
- Frozen installs only (`--frozen-lockfile`); lockfile changes regenerate on the VM.
- ALL timeouts ≤180s; never pkill in the same ssh command that launches.

---

## 5. Deferred / backlog (NOT this session)

1. **WalletConnect v2** — DEFERRED by the user's explicit order (2026-12-04). The
   mobile-wallet reach. Needs the @walletconnect SDK + relay + pairing + session lifecycle.
   Slot AFTER the ETH send flow.
2. **The ETH send flow** (`eth_sendTransaction`) — MetaMask v2; the natural next build.
3. **MUSD vs fUSD "Coming Soon" stablecoin** — decision still pending (AGENTS roadmap).
4. Mainnet leftovers (prior sessions): ~0.95 PUSD permanently lost (dead-session note
   secrets — documented in the 2026-12-01 AGENTS section); B's 0.02 shielded PUSD left in the
   pool (recovery costs more in sats than it's worth); the chipnet machine low (~16 blanks
   were loaded 2026-11-28 — check + reload via buy-blanks/pool-vend-load if the test drains them).
5. The scan's 6↔7 action-count oscillation; video time-compression re-cut (both prior-session
   notes).

---

## 6. Sources (verify everything against these)

- Repo AGENTS.md — the 2026-12-04 session record + all standing rules; the WizardConnect
  NULLFAIL + its CORRECTION; the chipnet caveats.
- `apps/web/src/lib/pool/registry.js` — the chipnet v4h pool entry (category/deploy/mint/vending).
- `apps/web/src/lib/bch/networks.js` — chipnet servers/quorum/faucet/explorer/stand-in token.
- `apps/web/src/store/modules/metamask.js` + `src/lib/ethereum.js` — the MetaMask v1 surface.
- `apps/web/scripts/{faucet-claim,send-tpusd,buy-blanks}.mjs` — the chipnet tooling.
- `NOTES/pool-e2e-demo-wallets.md` — the funded chipnet demo wallets (gitignored, local).
- This session's commits: `ffdb8f3`…`f246fea` (the messages carry the full engineering logs).
