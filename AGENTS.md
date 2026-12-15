<!-- AGENTS.md -->

# AGENTS.md

Guidance for AI coding agents (and humans) working in this repository.

## Project Overview

**Nito.cash** (`package.json` name: `nito.cash`, version `20.4.18`) is a Bitcoin Cash (BCH)
privacy-focused wallet, built as a client-side **Single Page Application (SPA)**. There is no
backend server — the app runs entirely in the browser and talks to the BCH network directly.

- **Repository:** `git@github.com:APECSdev/nito.cash.git`
- **Owner / context:** Sansbank / APECSdev.
- **Runtime:** Node `v24.18.1` (development/build only; the shipped app is static).

## Tech Stack (current state)

| Concern        | Package / version                          | Notes                                             |
| -------------- | ------------------------------------------ | ------------------------------------------------- |
| Framework      | `vue@3.5.43` (Vue 3)                        | Migrated from Vue 2 (Phase B done).                |
| Build tool     | `vite@8` + `@vitejs/plugin-vue@6`           | **Production build** (replaces webpack/cli-service). Output `apps/web/dist-vite/`. |
| Styling        | `tailwindcss@4` + `@tailwindcss/vite`       | Utility layer; component `<style>` blocks remain until Phase D. |
| State          | `pinia@4.0.3` + `pinia-plugin-persistedstate@4.7.1` | Single store + Vuex-shaped facade (Phase B-half-2). Persisted to cookies (nito)/localStorage. |
| Routing        | `vue-router@4.6.4` (hash mode)              | `createWebHashHistory` — same `#/...` URLs.        |
| i18n           | `vue-i18n@11.4.14` (`legacy: true`)         | Locales in `src/i18n/`.                            |
| Icons          | Global `<svgicon>` plugin (`src/plugins/svgicon.js`) + `src/compiled-icons/` | Replaces `vue-svgicon`; generated files re-pointed via `compiled-icons/register.js`. |
| Errors         | `@sentry/vue@11`                            | GlitchTip (Sentry-protocol) — `src/plugins/glitchtip.js`; tracing at 1%, `attachProps: false` (wallet privacy), BrowserSession integration filtered out. |
| Node polyfill  | `vite-plugin-node-polyfills` + `buffer`     | webpack 4 auto-polyfilled `Buffer`/`process`; Vite needs this for Ledger (+ any Node builtins in blockchain deps). |
| Ledger (HW)    | `@ledgerhq/hw-app-btc@11.6.0`, `@ledgerhq/hw-transport-webusb@6.35.0` | See "Ledger Integration" below. |
| Aleo (USDCx)   | `@provablehq/sdk` + `@provablehq/wasm` (LITERAL per-network specifiers — rolldown rejects the alias forms) | The 2nd privacy-stablecoin rail — see "The Aleo USDCx Rail" below. The 21.8 MB SnarkVM wasm is fetched LAZILY (first USDCx surface open), never in the initial bundle. |
| Testing        | **Vitest** `@5.0.4` + `@vue/test-utils@2.5.1` + jsdom | 127 suites / 1,243 tests; coverage ratchet **89% lines/statements** hard floor (`vitest.config.js:78-81`), 90% TARGET in `codecov.yml` (measured 89.83% statements / 91.86% lines after the USDCx rail). Jest + `@vue/cli-plugin-unit-jest` REMOVED (Phase C). |

Full dependency list lives in `package.json`; the authoritative lockfile is `pnpm-lock.yaml`.

## Blockchain Backend — Fulcrum + libauth/scure (Phase F, COMPLETE)

The wallet talks to the BCH network directly (no backend server). The legacy
`window.BITBOX` REST/socket bundle (defunct REST API + `wss://ws.bitcoin.com` socket)
has been **fully removed** — zero `window.BITBOX` usage remains (only doc comments).

| Concern             | Package / module                                    | Notes |
| ------------------- | --------------------------------------------------- | ----- |
| Network provider    | `@electrum-cash/network@4` (Fulcrum/Electrum proto) | `src/lib/bch/provider.js` — `FulcrumCluster`. |
| Keys / HD / signing | `@scure/bip39` + `@scure/bip32` + `@bitauth/libauth` | `src/lib/bch/crypto.js` — all LOCAL. |
| Network defs        | `src/lib/bch/networks.js`                           | mainnet (4 servers/quorum 2) + chipnet (2 servers/quorum 2). |

- **`FulcrumCluster`** connects to ALL of a network's servers and broadcasts every
  request; a response is only accepted once `quorum` servers return an IDENTICAL
  (JSON-serialized) result — no single endpoint is trusted (the user does NOT rely on
  one Fulcrum server). `getCluster(network)` returns a cached, connected cluster.
- **Crypto is local** (never leaves the device): scure bip39 (mnemonic→seed) + bip32
  (`m/44'/145'/0'/0/N`) + libauth (P2PKH CashAddress via `publicKeyToP2pkhCashAddress`,
  Schnorr signing — BIP143-style `SIGHASH_ALL|FORKID`, proven on-chain via a live
  chipnet broadcast). Address parity with bitbox was verified byte-identical (16/16).
- **Chipnet support**: same BCH keys (coin type 145) on both networks; only the
  CashAddress prefix differs (`bitcoincash:` vs `bchtest:`). A Mainnet/Chipnet toggle
  lives in Settings (persisted `profile.net`; full-app reload on switch).
- **Real-time payment notifications** (Receive screen) use server-side-filtered
  `blockchain.address.subscribe` (`blockchain/actions/openConn.js`). The initial-status
  baseline is skipped so Receive doesn't alert on pre-existing history.
- **Fiat ticker** = CoinGecko (`blockchain/getters/getTicker.js`); **explorer** =
  chaingraph.cash. Send path: `wallets/actions/sendCrypto.js` + `getSignedInput.js`.

## Package Management — PNPM ONLY

**This project uses pnpm. Do NOT use npm or yarn.**

- Lockfile: `pnpm-lock.yaml` (committed). There is no `yarn.lock` / `package-lock.json`.
- Install: `pnpm install`
- CI / reproducible install: `pnpm install --frozen-lockfile`
- Add: `pnpm add <pkg>` (runtime) · `pnpm add -D <pkg>` (dev)
- Remove: `pnpm remove <pkg>`
- **Never** hand-edit `pnpm-lock.yaml`. Regenerate it via `pnpm install` after manifest changes.
- A repo-local `.npmrc` sets `blockExoticSubdeps=false` to tolerate a legacy git-based
  transitive dep; leave it in place until the dependency tree is fully modernized.
- `pnpm-workspace.yaml` sets `allowBuilds` (core-js, deasync, ejs, yorkie, esbuild, sharp,
  workerd approved; blake-hash explicitly skipped) so `pnpm install` is deterministic across
  pnpm 10 (warns) and pnpm 11 (errors on ignored build scripts).

### Prune unused dependencies

Remove packages that have **zero** real usage. Before removing, verify with a grep over `src/`
and distinguish *actual imports/calls* from *comment mentions* (e.g. `ipfs`, `moment` were only
referenced in comments and were safe to drop).

## Repository Layout (pnpm monorepo)

This is a pnpm workspace with three packages:

```
apps/
  web/                  @nito.cash/web — the Vue 3 SPA (the Nito.cash wallet), deployed to
                        Cloudflare Pages. All web-app sources/config live here now:
    public/             Static assets + index.html
    src/
      api/              External API helpers (e.g. telr.js)
      assets/           Styles / images
      compiled-icons/   vue-svgicon icon modules (GENERATED — regenerate, don't hand-edit)
      components/       Reusable UI (inputs/, popups/, etc.)
      i18n/             Locale JSON (en-US, de, fr, zh-CN, zh-HK)
      media/            Audio / media assets
      plugins/          Vue plugins (bugsnag.js, i18n.js)
      router/           vue-router routes
      store/            Pinia store (index.js facade + vuex-shim.js) + modules (blockchain,
                        concierge, profile, system, utils, wallets)
      views/            Route-level views (Splash, Setup, Dashboard, Send, Receive, History,
                        Settings, Concierge/*)
      App.vue  main.js
    svg-icons/          Source SVGs for generate-icons
    tests/unit/         Vitest unit tests (41 suites / 373 tests)
    vitest.config.js    Vitest config (jsdom, `@` alias, v8 coverage -> coverage/lcov.info)
    package.json  vite.config.js  vitest.config.js  eslint.config.js
workers/
  prover/               @nito.cash/prover — Halo 2 / Orchard ZK prover, a Cloudflare Worker
                        (Rust→WASM). Vendored from the Sansbank `wasm-prover` project (history
                        dropped). Deployed to the custom domain `prover.nito.cash`.
    src/index.js        Worker entry (imports src/orchard.wasm as a static module)
    src/lib.rs          Rust crate (cdylib) — the prover
    src/orchard.wasm    Committed build artifact (rebuild via workers/prover/scripts/build-wasm.sh)
    wrangler.jsonc      Worker config (name `nito-prover`, route `prover.nito.cash`)
    Cargo.toml          Rust deps (orchard / halo2 fork, getrandom custom, sha2)
pnpm-workspace.yaml     packages globs + allowBuilds
package.json            private workspace root (delegating scripts via `pnpm --filter`)
scripts/deploy-prover.sh  Deploys workers/prover to Cloudflare via the apecsdev VM
.github/workflows/ci.yml  GitHub Actions CI (build + test + Codecov) and the
                          test-gated Cloudflare Pages deploy (see "CI / CD" below)
```

### Prover deployment (via the apecsdev VM)

Deploys run from the **`apecsdev` VirtualBox VM** (ssh alias `apecsdev` = 127.0.0.1:2222,
user `apecs`; node v24 via nvm, pnpm via corepack). `scripts/deploy-prover.sh` rsyncs the
workspace to `apecsdev:~/apps/nito.cash`, installs only the prover's deps
(`pnpm install --frozen-lockfile --filter @nito.cash/prover`), and runs `wrangler deploy`
there. The committed `workers/prover/src/orchard.wasm` means no Rust toolchain is needed
to deploy. Cloudflare auth on the VM is required (`CLOUDFLARE_API_TOKEN` or a prior
`wrangler login`).

VM resource policy (host has 8 CPUs / 31 GB): **APECS is capped at 4 CPUs / 8 GB RAM**, and
**only ONE VM runs at a time** (the `Sansbank` VM stays powered off while APECS runs, and
vice versa). Do not raise APECS's allocation or run both VMs simultaneously without an
explicit instruction.

### CI / CD (GitHub Actions → Cloudflare Pages)

`.github/workflows/ci.yml` runs on every push to `master` and on PRs, on Node 24 + pnpm 10
(matching Cloudflare's build env). It has two jobs:

1. **`build-test`** — `pnpm install --frozen-lockfile` → `pnpm build` (apps/web) →
   `pnpm test:unit` (Vitest) → upload coverage to **Codecov** (`apps/web/coverage/lcov.info`,
   via `codecov/codecov-action@v4`, secret `CODECOV_TOKEN`) → save `apps/web/dist-vite` as an
   artifact (`web-dist`).
2. **`deploy`** — runs **only** `needs: build-test` succeeds **and** on `push` to `master`
   (PRs never deploy). Downloads `web-dist` and pushes it to Cloudflare Pages **`nitocash`**
   via `cloudflare/wrangler-action@v3` → `wrangler pages deploy dist --project-name=nitocash`
   (**Direct Upload**). Secrets: `CLOUDFLARE_API_TOKEN`; account id `38907316ed118886fa8035039f92056d`.

**Cloudflare Pages does NOT auto-build from git** — the Git integration was disconnected.
Pages only ever receives a pre-built, pre-tested `dist/`, so a failing test or broken build
blocks the deploy. The CF-side "output dir" setting is now moot (Direct Upload bypasses CF's
build config). Production domains `nito.cash` / `www.nito.cash`; deploy previews at
`<hash>.nitocash.pages.dev`.

The **prover Worker** (`workers/prover`) is deployed separately/manually via the `apecsdev` VM
(`pnpm run prover:deploy` = `bash scripts/deploy-prover.sh`), not by this CI workflow.

The **docs site** (`apps/docs`, VitePress, `docs.nito.cash`) was **DEPRECATED 2026-11-13** — the
`nito-cash-docs` Pages project was deleted on the CF side and `apps/docs` was removed from the
repo (content survives in git history); the docs build/deploy CI steps are gone.

### Routes (apps/web/src/router/index.js)

`/` Splash · `/setup` · `/dashboard` · `/send` · `/receive` · `/history` · `/settings` ·
`/concierge` · `/concierge/spend/advanced` · `/wallets/:walletId?` (4-wallet
model; `/connect` redirects to `/dashboard?connect=1` and `/private` to
`/wallets/nito-cash`)

## Commands

| Task            | Command                                              |
| --------------- | ---------------------------------------------------- |
| Install deps    | `pnpm install`                                       |
| Dev server      | `pnpm dev`            (delegates to apps/web `serve`) |
| Build (all)     | `pnpm build`          (→ apps/web `build-for-all`)   |
| Build (nito)    | `pnpm --filter @nito.cash/web run build-for-nito`    |
| Lint            | `pnpm run lint`                                      |
| Unit tests      | `pnpm run test:unit`                                 |
| Regen icons     | `pnpm --filter @nito.cash/web run generate-icons`    |
| Prover deploy   | `pnpm run prover:deploy`                             |

## Build & Verify

After any dependency or source change, verify before pushing:

```bash
pnpm install --frozen-lockfile --ignore-scripts   # lockfile must be in sync
pnpm build                                        # must compile cleanly
pnpm run test:unit                                # unit tests must pass
```

> **CI runs `vitest run --coverage`, not plain `vitest run`** — every test can pass and the
> job still fail on the coverage ratchet. Measured 2026-11-22: a feature commit of ~750
> lines shipped without tests → `376/376 tests passed` but `ERR_PNPM_RECURSIVE_RUN_FIRST_FAIL`
> from the threshold (run 45028769839). **Commit the tests with the feature** (or in the same
> push), or master goes red and the `deploy` job never runs. The local gate is 89% lines /
> 89% statements (`apps/web/vitest.config.js:78-81`); `codecov.yml` targets 90% ±1%.
>
> **The build host for the web app is the `apecsdev` VM** (ssh alias `apecsdev`, `~/apps/nito.cash`,
> rsynced from the dev host). It has node v24.18.1 + pnpm 11.21.0 and a warm `node_modules`.
> It has a **portable (no-root) Chrome** for the visual gate since 2026-11-22 — see the
> verification notes under Phase D / the Concierge sections.
>
> **THE CLEAN GATE BOX — `apecsdev-namecheap`** (ssh alias `apecsdev-namecheap`, root,
> 153.79.252.163, 8 CPU / 11 GB, pnpm 9.15.4 + node v22.23.5; the shared APECS Namecheap VPS,
> owner order 2026-12-03). USE IT when the VM is under parallel-team load: the 2026-12-11 window
> had the PQAI Rust prover holding 174% CPU (load 8.1) on the VM — timing-sensitive specs starved
> (6 spurious failures, a 47-min run) and its results were UNTRUSTABLE. The namecheap recipe:
> rsync the tree (minus .git/node_modules/dist/coverage/NOTES/scratch) to /root/nito.cash →
> `pnpm install --frozen-lockfile` (13s — the pnpm store is warm) → `node
> node_modules/vitest/vitest.mjs run --coverage` from apps/web (**~83 s, 127 files / 1243 tests,
> statements 89.8%**). ALWAYS `uptime` on the VM before trusting a suite run there; a post-run
> components-misc teardown trace can appear on namecheap (the known environmental flake — passes
> on CI). NOTE the two env deltas vs CI/VM: pnpm 9 (not 10/11) + node 22 (not 24) — both
> accepted by the engines ranges, the lockfile resolves identically (verified 2026-12-11).

CI runs `pnpm install --frozen-lockfile`; if `package.json` and `pnpm-lock.yaml` disagree,
the build fails with "The lockfile would have been modified by this install." Always commit an
updated `pnpm-lock.yaml` alongside any `package.json` change. (Cloudflare Pages no longer
builds from source — see "CI / CD" — but CI enforces the same frozen-lockfile guarantee.)

> **Note — lint is a separate step:** the Vite build does not run eslint; `pnpm run lint`
> uses eslint 9 flat config (`apps/web/eslint.config.js`). The app intentionally uses
> `console.*` debug logging, so lint is not wired into (and must not gate) the build.

## Ledger Integration (V1 SHIPPED 2026-12-11 — the FULL integration, the Sidecoin port)

Ledger hardware-wallet support is a FULL FEATURE: connect + derive + balance + verify-on-device
+ on-device signing + broadcast, listed among the CONNECT options (the owner's order: alongside
WizardConnect + WalletConnect v2 + MetaMask).

**THE REFERENCE** (the owner's pointer): the Sidecoin team's production-tested implementation at
`../sidecoin/apps/wallet/src/hardware/` — their transport strategy (WebHID FIRST — the interface
Ledger Live uses; WebUSB only as the no-WebHID fallback), the "Ledger Live must be CLOSED" UX
errors, the in-flight guards, and the disconnect hygiene are carried over; their segwit/PSBT
signing is replaced by the BCH specialization (their product signs BTC-style txs).

**The shipped architecture** (mirrors `store/modules/metamask.js` — session store + connect
rows sharing it):
- `src/lib/hardware/types.js` — the pure helpers: `ledgerAccountPath` (mainnet `m/44'/145'/0'/0/N`;
  chipnet `m/44'/1'/0'/0/N` — Ledger's TESTNET apps follow the testnet coin-type convention,
  same as Ledger Live), `pathForDevice` (the old-style API takes NO `m/` prefix),
  `lockingForAddress` (libauth `.bytecode`), `buildOutputScriptHex` (the sidecoin serializer),
  `txidOfHex`, `formatBchSats`, `hardwareTransportSupported` (WebHID/WebUSB presence).
- `src/lib/hardware/ledger.js` — `LedgerHardwareWallet` (the adapter): WebHID-first transport,
  `BtcOld` + `splitTransaction` from `@ledgerhq/hw-app-btc/lib/*` (the BCH device apps are
  OLD-STYLE — the new app-bitcoin-new PSBT flow does NOT apply to BCH),
  `getWalletPublicKey(path, { format: 'cashaddr' })` for addresses, and
  `createPaymentTransaction({ inputs, associatedKeysets, changePath, outputScriptHex,
  additionals: ['abc'] })` for signing — the SDK sets `useBip143` and the BCH app computes the
  BIP143 SIGHASH_ALL|FORKID digest ON DEVICE; the returned tx carries ECDSA-DER scriptSigs
  (consensus-valid for BCH P2PKH alongside 64-byte Schnorr since the 2019 upgrade). Every
  input needs its RAW previous tx (old-style trusted inputs) — the send builder fetches them
  from Fulcrum. In-flight guards + the full disconnect hygiene.
- `src/lib/hardware/ledger-send.js` — the plain-BCH send flow: Fulcrum `getUtxosWithTokens`
  → tokenless-only selection (largest-first, fee-grows-with-inputs two-pass), raw txs per
  input, on-device sign, Fulcrum broadcast. v1 scope: PLAIN BCH only — token-bearing UTXOs
  are never selected (a CashToken-aware Ledger send is a v2).
- `src/lib/hardware/index.js` — the barrel + `makeWallet('ledger')` factory (the multi-vendor
  seam: Trezor/OneKey slot in beside it) + `hardwareTransportSupported` re-export.
- `src/store/modules/ledger.js` — the SESSION store (the metamask pattern): transport-support
  init at every boot (`App.vue` dispatches `ledger/init`), `connect` (device address + balance),
  `verifyOnDevice`, `refreshBalance` (Fulcrum `getBalance`), `sendBch`, `disconnect` (closes the
  transport). SESSION-ONLY: `persist.omit` carries the whole `ledger` key (a USB device cannot
  survive a reload; a persisted "connected" would resurrect a phantom session). The adapter
  is a LAZY dynamic-import chunk — the Ledger SDK stays OUT of the main bundle until connect.
- **The connect surfaces** (all sharing the one store): the WizardConnect modal's "Or connect
  with" section gains the **Ledger (BCH)** row (not-supported → connect → the connected pill,
  the MetaMask row's exact contract); Settings → Wallet gains the **CONNECT LEDGER (BCH)**
  section — the panel with the address + balance + **Verify on Device** (the anti-exfil receive
  confirmation) + **the on-device send panel** (recipient + BCH amount → sign → broadcast →
  the txid line); the Dashboard tile subtitle reads "WizardConnect | CashConnect | MetaMask |
  Ledger".
- `Advanced.vue`'s dev button now rides the SAME module (its ad-hoc static
  `@ledgerhq/hw-app-btc` import is GONE — the main bundle no longer carries the SDK at all;
  the 99.5 KB SDK+adapter ships as the lazy `ledger-*.js` chunk loaded only on connect).

**Deps**: `@ledgerhq/hw-app-btc@11.6.0` + `@ledgerhq/hw-transport-webusb@6.35.0` (both
pre-existing) + **NEW `@ledgerhq/hw-transport-webhid@6.36.0`** (the owner-cleared install;
lockfile regenerated on the VM, frozen-verified).

**Tests** (shipped WITH the feature — the coverage ratchet): `lib-hardware-ledger.spec.js`
(path/locking/varint/serializer byte-exact vectors; the txid edge pinned against a REAL chipnet
txid/hex pair fetched from chain — 3221e712…; the adapter's device-call shapes incl. the
`additionals: ['abc']` + the change-dust drop; the transport fallback order; the Ledger-Live
UX errors; the send builder), `ledger-store.spec.js` (the module incl. the chipnet path branch
+ the SESSION-ONLY persist-omit via the real persistedstate plugin), `wizard-connect-ledger.spec.js`
+ `ledger-settings.spec.js` (the surfaces). 120 files / 1,113 tests / statements 89.08% /
lines 91.28% — above the ratchet; build clean.

**THE HONEST DEVICE-TEST STATUS** (no hidden blockages): this integration follows the
production-tested Sidecoin patterns + the SDK's documented BCH API (`format: 'cashaddr'` +
`additionals: ['abc']` are confirmed in the installed 11.6.0 sources), and every code path is
unit-tested at the module boundary — but NO PHYSICAL LEDGER has been connected to it yet.
**THE PHYSICAL DEVICE TEST IS DELAYED TO A FUTURE SESSION (owner's order, 2026-12-11) — the
owner will run it when they have the device in hand; do NOT schedule other work assuming the
device confirmation.** The first live device test needs: a Ledger with the **"Bitcoin Cash"**
app installed (chipnet: **"Bitcoin Cash Test"** — Ledger Live → My Ledger, Developer mode for
the test app), Ledger Live CLOSED, a Chromium desktop browser over HTTPS/localhost. Two
device-side unknowns the test must confirm: (1) the Bitcoin Cash Test app's path acceptance
(mainnet 44'/145' is the app's standard; the TEST app may expect 44'/1' — `ledgerAccountPath`
already derives exactly that per network, but it is unconfirmed against hardware), and (2)
the cashaddr display form the test app returns (`bchtest:` prefix expected). Everything
else — transport, protocol, sighash, output serialization — is the sidecoin-proven path.

**The original full-integration plan** (transport/connection/derivation/UTXO/signing/UI/error
handling) is COMPLETE in v1 above; v2 candidates: CashToken-aware sends, multiple account
indexes (the store takes an addressIndex), change-chain derivation (44'/145'/0'/1/N — v1
returns change to the same address), and device-event subscriptions.

**THE v2 TOKEN RULING (2026-12-11, VERIFIED against Ledger's shipping app source — token SENDS
from a Ledger are UPSTREAM-BLOCKED; what shipped instead):**

- **THE VERIFIED FACTS (no device needed — read from Ledger's own source):** the Ledger
  "Bitcoin Cash" app is built from `LedgerHQ/app-bitcoin-legacy` (current 2.4.15, 2026-11-13)
  over `LedgerHQ/lib-app-bitcoin` (main, 2026-11-16). Its output review REFUSES every output
  script that is not plain P2PKH / P2SH / null-OP_RETURN — `hash_input_finalize_full.c` →
  `check_output_displayable` → "Error : Unrecognized output script" (SW refuse). A CashToken
  output's script starts with the 0xEF token prefix → BOTH the recipient token output AND the
  token change would be refused → the device will not sign ANY token transaction. The INPUT
  side has NO whitelist (the per-input scriptCode — the full raw prevout script incl. the token
  prefix — is hashed VERBATIM into the forkid sighash, `transaction.c` `transaction_offset`),
  so the sighash math is ALREADY CashToken-correct; the block is purely the output whitelist.
  Meanwhile spending a token input WITHOUT re-emitting it to a token output is a consensus-legal
  BURN — the app does not know tokens exist and would sign it. (The SDK side was verified
  pass-through too: `@ledgerhq/hw-app-btc@11.6.0` `splitTransaction` preserves raw output
  scripts; `createTransaction` sends `regularOutputs[i].script` — the full prevout script — per
  input; outputs serialize verbatim from `outputScriptHex`.)
- **WHAT SHIPPED (v1.1):** (1) **Token VISIBILITY** — `groupTokenBalances` (types.js: Fulcrum
  `token_data` UTXOs grouped by category, NFT-carrying UTXOs counted) + `fetchTokenBalances`
  (ledger-send.js) + the store's `tokens` state + `refreshTokens` action (wired into connect);
  the Settings Ledger panel renders the holdings rows (short category + grouped amount + UTXO
  count) with the honest note. (2) **THE BURN GUARD** — `selectInputs` census-counts token UTXOs
  (`tokenUtxoCount`, never selects them) and the shortfall error SAYS it: tokens are never spent
  from the device and spending without re-emitting would BURN them. (3) The honest UI note:
  token sends are not supported yet; tokens received at the Ledger address accrue safely.
- **THE UPSTREAM PATH (when token sends are wanted):** Ledger's lib-app-bitcoin needs CashTokens
  awareness in the output review (accept 0xEF-prefixed P2PKH, display "token output") — the
  sighash side already works. That is a LedgerHQ PR (open-source, review cycle out of our
  hands); the local code needs ZERO changes the day the app ships it (the send builder's
  output serialization is already verbatim).
- **THE LANDED LANDMINE:** `encodeTokenPrefix` IS an exported libauth function (the exact CHIP
  encoder — takes the category in DISPLAY order, reverses it on-chain; verified byte-exact vs
  the real 3221e712… out0). Keep it in mind for any future token-output construction.

## The Aleo USDCx Rail (the 2nd privacy stablecoin — THE FULL PRODUCT RAIL IS LIVE: send + shield + the mainnet key mirror, 2026-12-12)

**The complete state, verified live on Aleo testnet + the mainnet key/freezelist facts verified
live. The full session-by-session dossier is
`docs/ZANO-FUSD-INTEGRATION-HANDOFF-2026-12-11-NITO.md` (§13.6–§13.24) — READ §13.24 (the next
session's mission: the receive-page redesign D1–D5) + §13.23 FIRST in any Aleo session (§13.18
is the superseded mission queue — its items are DONE).**

- **Architecture**: same client-side-SPA discipline as the rest of the app — the Aleo keys derive
  LOCALLY from the wallet entropy (domain `nito-aleo/v1/account`, account index — `src/lib/aleo/account.js`),
  the `@provablehq/wasm` SDK does the SnarkVM proving IN THE BROWSER, and the public explorer
  (`api.explorer.provable.com/v1/{network}`) + the record scanner (`edge.provable.com/api/scanner`)
  are read-only indexers. **Literal SDK specifiers** (`@provablehq/sdk/testnet.js` etc.) — rolldown
  rejects the alias forms; NEVER swap them.
- **Programs (pinned)**: testnet `test_usdcx_stablecoin.aleo` (+ `test_usdcx_freezelist.aleo`,
  `test_usdcx_multisig_core.aleo`, `merkle_tree.aleo`) / mainnet `usdcx_stablecoin.aleo` —
  USDCx is Circle-issued via xReserve (the mint authority is their multisig; NOBODY else can mint).
  6 decimals. **BOTH networks' freezelist roots are the EMPTY tree (everyone permitted; provable
  from the root alone — the live MAINNET root == the SDK empty-tree fold == the testnet root,
  §13.21); `buildUsdcxFreezelistProofs` works on mainnet TODAY. The acquisition work item re-opens
  only when Circle freezes the first address (the chain's block_height_window + [2u8] rotation
  slot is the mitigation window).**
- **THE KEY MIRROR (the perf design — BOTH networks live)**: the USDCx proving keys are NOT on
  Circle's CDN — the wallet FETCHES our pre-synthesized pairs from `prover.nito.cash/assets/`
  (releases `aleo-keys-testnet-v1` + **`aleo-keys-mainnet-v1`**; the BCH zkey pattern):
  testnet `transfer_private` 272 MB (3c2f8dc9…) + conversion 76 MB (188e44aa…); **mainnet
  `transfer_private` 271,594,300 B (3333240f…) + conversion 76,368,364 B (5d31ccea…), both
  verifiers 673 B** — synthesized OFFLINE (executeFunctionOffline + OfflineQuery) and served
  byte-exact by Worker `e7cf5d30`. One-time download, persisted in the keyProvider store; sends
  then skip the ~20-min in-wasm synthesis. `src/lib/aleo/send.js` (`USDCX_KEY_MIRROR` +
  `loadUsdcxKeys` + `keyMode: 'mirror'|'local'`, mirror default, outage → in-wasm fallback) +
  `src/lib/aleo/convert.js` (`USDCX_CONVERSION_KEY_MIRROR` + `loadUsdcxConversionKeys`, same
  pattern). The credits.aleo + inclusion keys come from Provable's official CDN
  (parameters.provable.com — the SDK fetches them natively in the browser).
- **THE ACCEPTANCE (all on-chain, §13.17)**: the owner bridged 10 test-USDCx via the CURRENT
  Circle flow → **public balance** → `transfer_public_to_private` (our 76 MB key) → **private Token
  record** → the production `buildUsdcxTransfer` (the 272 MB key + the freezelist proofs) → **3 USDCx
  delivered MASKED cross-account** (7 change back) → the recipient's production scan DECRYPTED its
  record. Fees: conversion ~2,304 · USDCx transfer_private **4,611 micro** (≈ $0.00008) — flat.
- **The shipped lib surface** (`src/lib/aleo/`): `account.js` (derivation + `formatCredits` +
  `formatUsdcx`/`parseUsdcx` + the gas constants + `ALEO_PRIORITY_FEE_MICRO` = 3000 per weight),
  `scan.js` (`scanAleoCredits` + `scanUsdcxRecords` — the RecordScanner, both verified live),
  `freezelist.js` (the root-pinned proof gate), `send.js` (`parseTokenRecord`,
  `buildUsdcxTransfer`, `submitUsdcxTransaction`, the shared per-network ProgramManager on the
  UNSCOPED `apiBase`), **`convert.js` (`fetchPublicUsdcxBalance` — the explorer balances-mapping
  route + `buildUsdcxConversion` — transfer_public_to_private, the self-shield default, the
  fail-closed public-balance pre-flight)**. Store: the `aleo` module (`initAleo`, `scanUsdcx`,
  `fetchCredits`, `sendUsdcx`, `fetchUsdcxPublic`, `convertUsdcx`, `getGasState` — thresholds
  25k/250k) + the persistent M3 gas banners (the owner order: never toasts).
- **The golden testnet account**: `aleo1ja4vpq9q4wjws3tkwdwxcd0hvudyaake978lr5lg99lfzv3d5g8qwg9e9v`
  (entropy `ab`×32) — ~8.99M microcredits public + 7 USDCx private; the account-#1 sibling
  `aleo1psuefm…` holds 3 USDCx. Acquisition is SOLVED + repeatable: faucet.circle.com → the
  xReserve bridge (usdcx.aleo.org / developers.circle.com/xreserve — **xreserve.xyz is an EXPIRED
  parked domain**) → ~15-min automatic mint. The bridge delivers PUBLIC — the conversion is part of
  the product surface.
- **The landmines (§13.15–13.22)**: Aleo's priority fee is **PER WEIGHT UNIT** (a naive 50,000 on
  the heavy transfer = 9 credits = broadcast-REJECTED "insufficient balance"; sized 1,000–5,000
  it is ~0.2–0.9 credits and dominant — the send UI must size it per-weight); zero-priority heavy txs
  can starve ~2h on mostly-empty testnet blocks; a fresh view key's records take ~10 min to surface
  in the scanner; the explorer's execute-tx JSON NEVER carries a block field (state changes are the
  confirmation oracle); `synthesizeKeyPair` runs the full trace (use `executeFunctionOffline` +
  `QueryOption.offlineQuery(new OfflineQuery(h, sr1…))`, prove=false + cache=true → `getKeys()`);
  the SDK docstring's `fetchKeys` does not exist (the real API is `fetchRemoteKeys(proverUrl,
  verifierUrl, cacheKey)`, POSITIONAL); the record plaintext REQUIRES `_nonce` — and the wasm's
  record parser **REJECTS small non-zero group literals** (`999987group` fails; `0group` + the
  big-nonce form parse); `formatUsdcx` TRUNCATES to 2 decimals (never round in an expectation); the
  explorer's program-source route is `GET …/program/{name}?source=true` returning a JSON-QUOTED
  body (LEO headers + AVM-instruction bodies — `Program.fromString` accepts it); the app libs' '@/'
  ALIAS imports do NOT resolve in plain node (inline the logic in scratch probes); a vi.fn() defaulting
  to undefined POISONS a store commit (String(undefined) → the getter's BigInt('undefined') throws
  — default the public-balance mock in the specs' beforeEach).
- **THE PRODUCT SURFACES (all shipped 2026-12-11/12, commits `026fd01` → `4b3565f` → `1df4df5` →
  `a1f94e5`, all CI-green)**:
  · **Send (§13.19)**: Send.vue's BCH|USDCx asset rail (BCH default, its flow unchanged) + the
    USDCx masked-transfer panel (the staged progress rail, the CONTEXTUAL gas banners, the aleo1
    recipient + 2-decimal fields) + the store action `aleo/sendUsdcx` (fresh scan → the LARGEST
    single covering record → gas fail-closed pre-flight → the mirror-key build → broadcast).
  · **SHIELD (§13.20)**: the receive-side conversion — `lib/aleo/convert.js` + the store actions
    `fetchUsdcxPublic` (the fetchCredits aux pattern) + `convertUsdcx` (the FULL-BALANCE default;
    the gas gate on the PUBLIC credits account specifically) + Receive.vue's SHIELD card (the
    bridge explainer, the staged rail that SURVIVES the zeroed balance, the retry affordance).
  · **The mainnet key mirror (§13.21)**: both pairs synthesized OFFLINE on the apecsdev-namecheap
    box (333s + 115s), released `aleo-keys-mainnet-v1`, Worker `e7cf5d30` serving all four
    byte-exact — the lib mirror tables' mainnet rows went LIVE with no app-code change.
  · **The Amount.vue CI-killer fix (commit `4b3565f`)**: the created-hook getTicker await had NO
    catch — on a CoinGecko rate-limited CI run, 1244/1244 tests passed but 2 unhandled rejections
    failed the job + the Pages deploy never ran (vitest fails the run on ANY unhandled rejection).
    The History.vue pattern applied; getBalance already caught internally — Amount was the last
    leak; components-misc.spec.js pins zero node-level unhandled rejections.
- **Remaining — the rail is ENGINEERING-COMPLETE; nothing integration-shaped is open.** (1) The
  receive-page redesign per the owner's model (stablecoins default; BCH hidden behind the
  Cauldron swap; credits surfaced contextually; testnet/Sepolia gets the additional-assets list)
  — the decision menu D1–D5 + the full next-session handoff is **handoff §13.24**; (2) the first
  REAL mainnet send/shield (the owner defers to the week of 2026-12-15; needs mainnet ALEO
  credits + the USDCx bridge deposit — the golden path is fully wired: the mirror rows are LIVE,
  the freezelist proofs work from the empty root TODAY); (3) the standing DEX-watch re-check (the
  2026-12-12 sweep found **NO ALEO carrier on ChangeNOW/SimpleSwap/SideShift** — §13.22; the
  Aleo-native swap-program leg remains unexplored).

## Responsive UI (RESOLVED, per the owner 2026-12-16)

The app was designed mobile-first; a responsive pass for larger screens was once planned. **The
owner's ruling (2026-12-16): the app renders at table-width — "exactly what i asked for" — the
responsive workstream is CLOSED.** The stale "fund-raise prep" framing on the old mission line
was the owner's own recorded context, not a standing requirement.

## Product Roadmap (post-hackathon)

Items on the **immediate roadmap** (informed by a feature-parity review of the Selene wallet):

- **Stablecoin mode** — hold incoming BCH as a USD stablecoin (PUSD, and later MUSD) and pay out
  as plain BCH. Builds directly on the shielded-pool work below.
- **WizardConnect** — an HD-wallet-aware BCH dApp-connect standard (the wallet answers dApp
  connection / signing requests). Closely related: **Cauldron in-wallet token swaps** and
  **multi-fiat pricing** (144 currencies).
- **THE BCH REQUIREMENT GETS ABSTRACTED — auto-swap via the Cauldron.Quest DEX** (owner's
  direction 2026-12-11; REASSIGNED + EXTENDED 2026-12-12 — see the Cauldron CURRENT
  MISSION section + `docs/CAULDRON-ENGINE-HANDOFF-2026-12-12.md`): the wallet swaps
  stablecoin → BCH via https://Cauldron.Quest for fees/fuel AND at send time, and
  auto-swaps ALL non-stablecoin receipts into stables (default ON; the disable is for
  advanced users only) — the user never holds BCH unless they choose to. THE ENGINE CORE
  IS BUILT + CI-GREEN (tranche A, `be83577`): the Router client, the verify-before-sign
  gate, the swap orchestrator. Target whitelist: PUSD-only (MUSD deferred — v1 was
  hacked, v2 not live).
- **"Coming Soon" stablecoin — MUSD, DEFERRED (ruled 2026-12-12):** MUSDv0/v1 are LEGACY
  and FORBIDDEN as integration targets (**MUSDv1 WAS HACKED**; both protocol runs ended
  per their own on-chain BCMRs). MUSDv2 is NOT LIVE (verified: moria.money's bundle
  references only v1's category; the Cauldron indexer has no v2 token/pool; the
  2026-12-10 X post is a 🛠️ staking teaser). Per the owner's rule, the integration DEFERS
  to a future session — re-open when a v2 category exists on-chain. (fUSD/Zano: dropped
  entirely — the ZANO handoff §12.4.)
- **USDCx (Aleo) ADOPTED as the 2nd privacy stablecoin rail** (user's order, 2026-12-04):
  COMPLEMENTARY to the BCH-native pool — USDCx for mainstream private-USD, the BCH pool for
  BCH-native privacy (the framing in docs/USDCX-ALEO.md). It is an Aleo-NATIVE ZK asset
  (SnarkVM records — NOT an EVM asset): MetaMask only serves the xReserve bridge's SOURCE side
  (USDC on Ethereum), never for holding/using USDCx. **ALL original integration milestones are
  SHIPPED (2026-12-11) — the funded end-to-end acceptance PASSED on-chain: bridge → public
  balance → private conversion → masked cross-account transfer → recipient-side record decrypt
  (§13.17 of docs/ZANO-FUSD-INTEGRATION-HANDOFF-2026-12-11-NITO.md) — AND the product surfaces
  are LIVE in the app (the Send masked-transfer panel §13.19 + the Receive SHIELD card §13.20)
  with BOTH networks' proving keys mirrored (§13.21). See the dedicated section below for the
  current state.** MetaMask integration v1 SHIPPED (commits 9e4a859 + f246fea):
  EIP-1193 connect + live session + Settings UI + the 'Connect your wallet' modal row — the EVM
  side door for bridged assets.
- **WalletConnect v2 — NOTED FOR A FUTURE INTEGRATION** (user's order, 2026-12-04, explicitly
  deferred, NOT today): the mobile-wallet reach (MetaMask mobile, Trust, … — no browser
  extension exists on phones). When it lands it needs: the @walletconnect SDK dependency
  (lockfile regen on the VM + the frozen-install discipline), the wss relay + pairing-URI UX,
  session lifecycle (propose/approve/sign), CAIP namespaces (eip155 for the ETH side). Slot it
  AFTER the ETH send flow (eth_sendTransaction — the natural v2 of the MetaMask integration).


## CURRENT MISSION (2026-12-16b, session end) — THE OWNER CORRECTION SESSION: W3 + THE PQAI FLEET SURFACE SHIPPED; the envelope record CORRECTED (CLOSED since 2026-12-15 — never "remaining"); W1 dropped; the responsive workstream CLOSED

**THE ENVELOPE — CLOSED, AND MY RECOMMENDATION ERROR CORRECTED (the owner: "this was ALREADY DONE! WHY ARE YOU SAYING IT STILL REMAINS???").** The envelope arc is FULLY SHIPPED + recorded in the 2026-12-14 section below (tranches 4-9: the chipnet deploy `a7c68a3c…`/`a606d2be…` @372,625, the eight-leg acceptance ALL GREEN incl. breceive-by-scan + THE DESTRUCTIVE-RESTORE (the store wiped 14,111 B → 0, seed-only restore, EVERY note back), the flip `115504c`) and in the registry (`chipnet-multi6-env` = the live writable pool). **THE LESSON (recorded so the next session does not repeat it): read the CURRENT FILE, not the compacted-summary's stale 'NEXT' lines — the summary froze mid-2026-12-14, before tranches 4-9.** The mainnet env pool is DEFERRED FOR FUNDS (the owner's condition, 2026-12-15). **The owner's standing product fact: EVERYTHING IS DETERMINISTIC FROM THE SEED — the seed phrase is a complete backup.**

**W1 — DROPPED (the owner's ruling, 2026-12-16: "why do we need import/export, if EVERYTHING is now deterministic from our seed").** The note-store export/import UX is OBSOLETE — the envelope's on-chain delivery + seed-only recovery supersedes it (proven by the destructive-restore leg above).

**W3 — SHIPPED (`f783f93`):** the Help dialog's Backups section now states the honest answer: the seed phrase is a COMPLETE backup — shielded PUSD notes are delivered on-chain and replay when a restored wallet scans; no separate note files are ever needed. Spec-pinned (components-misc; the file's LOCAL mount helper shadows VTU's `mount` — importing the VTU binding breaks the whole file's $router mocks; always use the file's own helper).

**THE PQAI FLEET SURFACE — SHIPPED (`bc85a33`, the recorded next-in-order tranche, now OFF the list):** the three review folds in `queue.js` (C1: the deposit count EXCLUDES tokenless misdirects — a real deposit's D-locked output carries the note NFT; unresolvable candidates still count so the queue never under-reports. C5: the fleet scan is Promise.all. F1: `withdrawable = flushes > 0 && tierCanWithdraw` — the chipnet tiers 1-3 are deposit-only even when flushed) + THE FLEET BOARD in the Earn tab (the third vault-services wing): the live per-tier cards over the public flush-queue read — the queue line, lastFlushHeight only when `flushes > 0`, the all-in deposit cost, and **the tier-4 fee disclosure ("Yes — but ~44% net cost — the chipnet-only awkward band")**; tiers 1-3 read "Deposits only"; mainnet sessions show the staged-ladder note (no empty cluster read). The boundaries list re-pinned to the SHIPPED envelope. 143 files / 1,447 tests green; 91.81% lines; the vite build clean.

**THE OWNER'S OTHER RULINGS THIS SESSION:** the Aleo mainnet send/shield, i18n ×5, the naked-vault dev-content pass, and the Cauldron golden fixture ALL STAY DEFERRED ("YES! keep deferring this"). The responsive pass is CLOSED (the section above). **What remains, honestly:** the PQAI Phase 2 deposit tranche (the C2/C3 note-record + seal.js routing — when the owner calls it), the 2026-12-04 chipnet multi-wallet test mission (still queued), a mainnet envelope deployment (owner-gated, NOT started), the Ledger physical device test (the owner runs it).

## CURRENT MISSION (2026-12-16, session end) — **GUANACO G2 IS SHIPPED COMPLETE + LIVE**: the client-side builder (`c34295a`), BOTH live swaps CONFIRMED on mainnet (`660277e`), and THE f.dx DISPATCH live in the store's three legs (`6107e8d`) — the Cauldron migration order is COMPLETE

**THE G2 LEDGER (all three tranches CI-green + pushed):**

- **THE BUILDER** (`src/lib/cauldron/guanaco-build.js` — there is no Guanaco router; the wallet assembles the swap itself and emits the Router build shape so verify.js gates it unchanged): per-pool constant-product with the 0.3% fee-on-input, integer-safe BOTH directions (sell payout floor'd below the CMM bound; buy payment ceil'd above it) — `buyPayment` reproduces our own accepted LEG-2 router build POOL BY POOL (±1 sat). Largest-remainder allocation (the live router's exact 1-from-each for the LEG-2 shape). The live a9fac41e layout: same-index pools, the 69-B covenant push, the 1,000-sat carrier, ALL BCH leftovers folded into the proceeds, fee = 1 sat/B. THE SPECS run the §8 stack: build → the gate → sign → the BCH-2026 VM accepts EVERY input BOTH modes, sell AND buy shapes. **THE FEE-LEVEL POLICY**: feeLevel-null pools only (56/57; no published tier table), fail-closed otherwise.
- **THE LIVE ACCEPTANCE, both directions CONFIRMED**: LEG S `d7253464…` @ 981,749 (3 PUSD base → a 15,616-sat arrival; the ledger closes EXACTLY) + LEG B `79f9f513…` @ 981,750 (5,570 sats → 1 base unit + 8,020 change; the probe's unit-cost prediction EXACT). Both: gate PASS, VM PASS, chain-decoded, merkle-confirmed. Self-funded from the T-D wallet's 7-unit coin (addr1's 15,000-sat payout was already spent elsewhere — the arc ran S-then-B).
- **THE f.dx DISPATCH (the store)**: the static preference per the owner's ruling (no failover in v1): **Cauldron first, Guanaco when Cauldron is toggled off, both-OFF = provider-disabled**. LEG 2 via the NEW sats-driven build (spend UP TO the receipt — the fee + carrier + dust reserve come off inside the fee fixed point, the re-trade BEFORE the re-assembly); LEG 3's quote via the shared `solveSellForArrival`; LEG 1/3 perform via `performGuanacoSwap`. Toasts + the Send card name the ACTIVE rail.
- **THE ADAPTIVE ROUTE (the measured truth)**: a 20,000-sat micro-trade spread across the live LEG-2 pools floors EVERY per-pool take to ZERO (~5,440 sats/token pools; no share reaches one token) — the single deepest pool takes 3. `selectGuanacoRoute` widens only while the trade exceeds 1% of the running depth.
- **A G1 FACT BUG FOUND + FIXED**: the guanaco spec's LIVE_HOPS carried two 41-hex owners (the `8` of `88ac` absorbed — never exercised by G1's tests).
- **SUITE: 143 files / 1,439 tests green, 91.8% lines; the vite build clean.**

**THE CAULDRON MIGRATION ORDER IS COMPLETE** — T-D ✓ → G2 builder ✓ → the Guanaco acceptance ✓ → the f.dx dispatch ✓. The engine (LIVE since `8da2e71`) routes Cauldron-first with the Guanaco client-side rail live behind its kill-switch. NOTHING code-shaped remains on this workstream.

## CURRENT MISSION (2026-12-15e, session end) — **T-D PASSED COMPLETE + THE ENGINE IS FLIPPED LIVE** (`8da2e71`): ALL FIVE TXS CONFIRMED ON-CHAIN; the netted-miner-fee finding shipped (`9dda678`); G2 (the Guanaco client-side builder) is the next tranche

**THE COMPLETE ACCEPTANCE LEDGER** (the wallet `bitcoincash:qqq4wrcdv8hcqwevhtk4ufqdgvptks4l4vs7x5mjg4`, every tx decoded from chain — the full record: docs/CAULDRON-ENGINE-HANDOFF-2026-12-12.md §11):

| Step | Tx | Block | The ledger |
|---|---|---|---|
| Funding | `412e6874…:0` | 981,737 | the owner funded the computed MINIMUM: 60,000 sats |
| LEG 2 | `a16b0155…` | 981,738 | 54,614 traded → 10 PUSD base units; fee 2,171; carrier 1,000; change 2,215 — EXACT |
| LEG 1 | `48a190f3…` | 981,741 | 2 PUSD → 10,548 sats gas (11,000 − 452 netted fee) |
| LEG 3 | `280f27fb…` | 981,742 | 1 PUSD → 2,785 sats at the wallet (the send-assist shape) |
| Payout | `e1da40ba…` | 981,742 | the plain app send: 15,000 sats to the wallet's next address, fee 548 |

The north star DEMONSTRATED on mainnet: BCH in → PUSD (auto) → BCH bought for gas + send → **the user never held BCH unless they chose to**. Total engine fees 3,623 sats. Final wallet: 7 PUSD base units + the 1,000-sat carrier; 15,000 sats at addr1.

**THE TWO ACCEPTANCE FINDINGS (both shipped, `9dda678`):**

1. **THE ROUTER NETS THE MINER FEE FROM THE BOUGHT BCH** — measured twice (10,000 → 9,548; 4,000 → 3,548: a CONSTANT 452 = the miner fee; the router's own fields declare it: `expected_output`/`miner_fee_sats`). The strict shipped gate made LEG 1/3 structurally unpassable — **and refused to sign both times, funds unchanged (the gate's first two live catches)**. THE FIX: the buy-promise accepts the gross form (proceeds + the ACTUAL fee ≥ request; the fee pinned to the reported value + the ceiling in step 7) + `CAULDRON_SWAP_FEE_PAD_SATS = 1000n` on the store's three stable→BCH amounts (quote + quoteSendAssist + performSwap) so the arriving BCH covers the shortfall.
2. **THE VM-GATE ORDERING**: the §8 gate must run POST-SIGN — the covenant inputs verify unsigned, our P2PKH input fails "empty stack" until signed. Driver order: quote → build → verify → SIGN → VM gate → broadcast.

**THE FLIP (`8da2e71`)**: `CAULDRON_ENGINE_ENABLED = true` — the standing order executed ("the flip ships after it passes"). ALL rails LIVE for mainnet users: LEG 2 receipt auto-swaps (default ON), LEG 1 gas, LEG 3 send assist — mainnet-only, PUSD-whitelist-only, dust-guarded, verify + VM gated, per-DEX Settings kill-switches. Specs re-pinned: fresh-boot mirror + initCauldron re-sync + Settings default-ON all assert LIVE; the disabled-path tests force the gate OFF. **142 files / 1,407 tests green; 91.8% lines.**

**SESSION LANDMINES:** the multi-source rsync FLATTENS all sources into one dir (the per-dir rsync + per-file scp is the only safe sync — a flattened sync made the box run stale code and nearly burned the acceptance); the electrum error-as-value (`{}` from get_merkle = unconfirmed); GUA utility = the buyback ONLY (verified — zero DEX functions; our product never touches it); GUA treasury: 100% of the genesis mint → ONE address holding 815,707 GUA (81.6%) + 3,074 GUA in their pools — all public on-chain.

**NEXT: G2** (the Guanaco client-side builder — `a9fac41e…`'s byte shapes captured, the `feeLevel ≠ null` tier table the one unknown) → the Guanaco micro-swap acceptance → the f.dx-dispatch flip across providers.

## CURRENT MISSION (2026-12-15d, mid-T-D) — THE ACCEPTANCE IS LIVE: **LEG 2 IS BROADCAST + CHAIN-DECODED** (tx `a16b0155…`, the conservation ledger closes exactly); indexer.cauldron.quest is REMOVED 100%; BOTH DEXs ship ON BY DEFAULT with per-provider Settings kill-switches; THE GUANACO OWNERSHIP + GUA TREASURY ARE MEASURED ON-CHAIN

**The state (this window):**

- **`1fd4196` — THE OWNER'S CLEANUP + CHOICE RULINGS:** indexer.cauldron.quest GONE from the codebase (the lib + spec deleted — ZERO importers existed; a future client-side Cauldron pool source is OUR OWN Fulcrum scripthash scans, never a third-party indexer); **BOTH DEXs ON BY DEFAULT** with per-provider Settings toggles (`f.dxOn = { cauldron, guanaco }`, missing key = enabled; the store legs gate on `cauldronProviderEnabled` with the honest 'provider-disabled' reason — v1's rail is the Cauldron router until G2).
- **T-D LEG 2 (the receipt auto-swap) BROADCAST + DECODED:** `a16b015548c82000c0e060eae3eee71f5f17cab6b59ec514c32c8bf680c8207b` — 60,000 sats in → 54,614 traded + 2,171 miner fee + 1,000 carrier + 2,215 change **EXACT**; the wallet now holds 10 PUSD base units (0.10 PUSD) + 2,215 sats. THE VM-GATE ORDERING LANDMINE (measured live): the §8 BCH-2026 gate must run POST-SIGN — the signature-free covenant inputs verify unsigned, our P2PKH funding input fails with 'empty stack' until its unlockingBytecode is filled. Driver: `scripts/td-accept.mjs` (committed). **REMAINING: LEG 1 + LEG 3** (the driver runs them; LEG 2's confirmation + the golden fixture + the flag-flip decision after).
- **THE GUANACO OWNERSHIP + GUA ANSWERS (all measured on-chain, this window):** Guanaco's Terms of Service name **ANTAR LABS INC.** (dba Guanaco DEX, Oceania Business Plaza, Punta Pacifica, **Panama City, Republic of Panama** — no named individuals anywhere; no /team, no /about; **ZERO audit mentions site-wide**). **GUA: 100% of the 1,000,000-GUA genesis mint went to ONE P2PKH treasury** `bitcoincash:qrxx5qdnmewzx8vesmmtvz30xvdwk4jpug0xxnealu` (hash160 cc6a01b3…; genesis `b218c0ff…`); **that address currently holds 815,707 GUA unspent = 81.6% of the total supply** (+ 439,507 sats BCH); their own AMM pools lock only 3,074 GUA (7 pools / 62.4 BCH). **ALL of this is PUBLIC — BCH CashTokens have zero ledger privacy; only address ATTRIBUTION is unlabeled, and the genesis address is self-evidently theirs.** The ~181k GUA that left the treasury = launchpad sales + burns + operational moves (the exact burn total needs the full category walk — their /gua page shows it live as on-chain-verified).
- **The Guanaco TVL correction stands** (`9314dfb`): 484.36 BCH / 57 PUSD pools — parity with Cauldron's ~476.5, NOT deeper (the owner caught a ~40× sats→BCH arithmetic error; biggest pool 271.40 BCH = 56% of TVL).

**GUA'S UTILITY = THE BUYBACK, PERIOD (verified, the owner's ruling confirmed):** GUA has ZERO functional use on the DEX — no discounts, no fee tiers, no governance, no staking, no LP rewards in GUA, no launchpad gating for holders (site + bundle + terms + launchpad swept — zero hits; LPs earn the 0.3% pool fee ON-CHAIN, covenant-enforced, nothing to do with GUA). The ONLY attachment: buybacks funded by **10% of swap fees + 1% of Launchpad BCH** — a TREASURY POLICY, not a covenant (the buys/burns are discretionary; nothing on-chain obligates continuation). Every burn concentrates value into the treasury's own 81.6% stack; the 'public sales' are the financing. **OUR PRODUCT NEVER TOUCHES GUA** — no acquire/hold/price/surface anywhere in the wallet; the G2 builder trusts the pool covenants (BCH consensus), and Antar's financing token is irrelevant to us.

**Session landmine addendum:** the electrum-cash client RESOLVES JSON-RPC errors as VALUES (a get_merkle for an unconfirmed tx returns a truthy `{}` — never trust shape without Array.isArray); the §8 flow order is quote → build → verify → SIGN → VM-gate → broadcast.

## CURRENT MISSION (2026-12-15c, session end — THE FIVE FOLLOW-UP RULINGS ALL EXECUTED) — THE SEED DEFAULT REVERSED TO 24-WORDS; THE T-D ACCEPTANCE WALLET IS GENERATED (awaiting ~$0.30 of BCH); THE GUANACO INTEGRATION'S TRANCHE G1 IS SHIPPED — **GUANACO POOLS ARE CAULDRON-PROTOCOL POOLS, PROVEN ON-CHAIN**

**The five rulings (the owner, this session) → all executed:**

1. **SEED DEFAULT = 24 WORDS (`a0320d7`)** — the owner REVERSED the 12-word default after the entropy math (12 words = 128 bits under Grover → ~64-bit; 24 words = 256 → the whole stack stays ~128-bit, level with SLH-DSA-128s). Setup's picker: 24 = "Default — 256-bit", 12 = "Lighter — 128-bit"; the card STATES CLEARLY: "Restoring accepts 12, 15, 18, 21 or 24-word phrases from any BIP39 wallet" (Restore already accepts all five lengths).
2. **T-D — THE MINIMUM (from the engine's own code, no guessing):** the ONE hard floor is LEG 2's own dust guard `CAULDRON_MIN_AUTO_SWAP_SATS = 10,000n` sats (~$0.05) — and the acceptance BOOTSTRAPS ITS OWN PUSD through that very leg. **MINIMUM: ~60,000 sats of BCH ONLY (~$0.30); recommended 100,000 sats (~$0.50, retries + the golden-fixture margin). NOTHING ELSE NEEDED.** The fresh acceptance wallet (the §8 protocol, CSPRNG 24-word, app-exact derivation) is generated + stored OUTSIDE the repo at `/Workspace/apecsdev/.secrets/cauldron-acceptance-wallet.json` — **fund `bitcoincash:qqq4wrcdv8hcqwevhtk4ufqdgvptks4l4vs7x5mjg4` and the T-D session runs it** (sequencing note: the funding receipt IS the LEG-2 test input; sweep the BCH away before the LEG-3 "send BCH without holding" test).
3. **THE DEV-CONTENT RULE (standing):** ANYTHING geared towards developers/debugging MUST GO BEHIND ADVANCED — the general rule for every surface; the naked-vault asset-list + the remaining "overwhelming text" get their dedicated pass next (the owner: "we will iterate").
4. **i18n ON HOLD** until the owner calls the END OF SESSION — the new copy (strength picker, DEX section, token-aware lines) stays English-only for now.
5. **GUANACO INTEGRATION — G1 SHIPPED (`800443c`), the big finding:** **GUANACO IS THE CAULDRON PROTOCOL** — their own indexer labels every pool `"protocol": "cauldron"`; the live swap a9fac41e@981733 spends pools with the BYTE-IDENTICAL 68-B two-branch redeem (only the 20-B owner hash differs; the introspection tail == every covenant input of the Cauldron live trade 668ae5ef); the CMM holds 4/4 live hops; the route = an EQUAL-PRICE-IMPACT split across pools (every pool pays the same fraction of its sats reserve to 8 digits; the buyer's single BCH output = the pools' total payout); **PUSD IS LIVE: 57 pools, 484.36 BCH TVL (PARITY with Cauldron's ~476.5 — the owner caught my ~12-BCH arithmetic error; biggest Guanaco pool 271.40 BCH = 56% of the TVL), category 2469acc5**. Shipped: `src/lib/cauldron/guanaco.js` (the REST client, the redeem/scriptSig builders, the 0.3%-conservative equal-impact quotes both directions) + `cauldron-guanaco.spec.js` (every live vector pinned). **G2 (next tranche): the tx builder (the shapes are all in a9fac41e — bare-push covenant inputs + buyer P2PKH + pool-recreation outputs + the equal-impact split), the verify-gate extension, the feeLevel != null tier table (the ONE unknown — more live samples pin it), then the live micro-swap acceptance — ALL behind `CAULDRON_ENGINE_ENABLED` with T-D, per the finance-rail discipline.**

**Session landmines:** the electrum client returns a BOXED String (typeof 'object', Object.keys empty — pass it STRAIGHT to hexToBin; `String()` on the box is fine); libauth 3.1.0-next.8's `decodeTransactionCommon` decodes BCH txs (the plain `decodeTransaction` variant also works — but probe5's String()-wrapper variant failed mysteriously; the direct value never does); libauth's decoded outpoint hashes are ALREADY DISPLAY ORDER (the recorded txidHexOf landmine — NEVER reverse them); P2SH32 locking = `aa20` + 64-hex + `87` = **70 hex chars** (not 68/71 — verify shapes against the chain, not from memory); the @electrum-cash/network constructor = `new ElectrumClient(name, '1.5', host, { port })` + `await client.connect()` (the WSS pins are port 50004 — 50002 is raw TCP and 1006s under the default transport).

## CURRENT MISSION (2026-12-15b, session end — THE FORUM-FEEDBACK TRANCHHE) — ALL SIX OWNER RULINGS FROM bitcoincashresearch 2796/6 SHIPPED CI-GREEN + PUSHED; THE NEXT ITERATION QUEUE IS THE OWNER'S `4→7` UX DEEP CLEAN

**The comment** (bitcoincashresearch.org/t/the-death-of-cashfusion-and-tornado-cash/2796/6, fetched live): the token-aware address ask, the Guanaco.fi suggestion, the 12/24-word question, the "My Treasury" overwhelm + the 4-grid + the multi6 picker. **THE OWNER'S RULINGS → ALL EXECUTED, one task = one commit + push:**

- **`5c9c3cf` TOKEN-AWARE RECEIVE (z…) addresses** — the PUSD/MUSD cards render the CHIP-2022-02 `p2pkhWithTokens` form (ONE address, ONE bit: same hash160, same locking bytecode — verified live on namecheap; the send path accepts both forms unchanged); the classic q… form rides in the accept-BCH reveal; `tokenAwareCashAddress()` in lib/bch/crypto (idempotent on z, null on garbage/P2SH); the live proof pair `bchtest:qqntm6ck…` ↔ `bchtest:zqntm6ck…` pinned byte-exact + locking-bytecode equality in blockchain-and-crypto.spec.
- **`3506d17` SEEDS: 12-WORD DEFAULT, 24-WORD OPTION** — initProfile({words}) (12 → randomHex(16) 128-bit, 24 → randomHex(32) 256-bit); Setup's strength picker + create() regenerates the master seed to the chosen strength (fresh-install path only); Restore ALREADY accepts 12/15/18/21/24 (`entropyFromMnemonic`); every "24-word recovery phrase" copy made honest (Passkey, Help, the QV panel). THE SECURITY ANSWER ON RECORD (the owner's challenge): a 12-word phrase is 128 bits of ENTROPY (not 256 — the PBKDF2-derived 512-bit seed is the same length for both, but the attacker enumerates MNEMONICS: 2^132 12-word phrases vs 2^264 24-word); under Grover a 128-bit seed is ~64-bit while 256-bit stays ~128-bit — 24 words keeps the seed aligned with SLH-DSA-128s's 128-bit level; the owner ruled the UX default 12 anyway (import supports BOTH).
- **`7450ff2` GUANACO IN SETTINGS** — the SWAP PROVIDER (DEX) section: Cauldron default / Guanaco (both BCH L1 DEXs, links live-verified), persisted in the profile flags `f.dx` beside `f.as`; NO failover logic (the owner's order — ONE active provider); governs the auto-swap legs the day the engine flips. **T-D EXPLAINED (the owner's question):** tranche D = the owner-funded ~$1 MAINNET micro-swap acceptance of the Cauldron engine — the standing acceptance discipline (a finance rail flips `CAULDRON_ENGINE_ENABLED` only after ONE real-money run passes); deferred 2026-12-14 for lack of BCH; ask the owner to fund it when ready.
- **`85cccc2` THE WALLET MODAL DECLUTTER** — the 2x2 switcher grid REMOVED (the Dashboard tiles ARE the navigation); wallets.js gains `title` = the Dashboard tile names (clicking "My Treasury" lands on a page TITLED "My Treasury"); the multi6 five-class surface (DS·DE·T·E·U + raw units + gate + submit) collapses behind the "Advanced pool operations ▾" disclosure (balances + fee stay first-class).
- **`2b378a5` THE DASHBOARD FOOTER PAIR REMOVED** — the persistent bottom nav (App.vue: Dashboard · Receive · Send · History · Concierge) already carries them; the Dashboard's own Receive/Send footer was pure duplication (dead methods + Button/Footer imports removed with it).

**Gate:** 142 files / 1,394 tests green; 89.87% stmts / 91.78% lines (namecheap); VM build clean (all features verified in the bundle); baseline RE-CAPTURED (BASELINE_CAPTURED — Setup/Dashboard/Settings PNGs changed intentionally). **THE ITERATION QUEUE (the owner: "we will iterate until it's all resolved"):** the remaining naked-vault asset-list overwhelm (the "OVERWHELMING TEXT AND BUTTONS" after the title fix), the i18n pass for the new copy (the strength picker, the DEX section, the token-aware lines — currently English-only like their sections' siblings), the Guanaco ROUTER integration (after T-D + an API probe), and the D1–D5 receive redesign queue unchanged.

## CURRENT MISSION (2026-12-13c, session end — THE UI/UX MAKEOVER LANE) — the owner's 9-ruling makeover is LIVE ON nito.cash THROUGH CYCLE 8 + THE HUSH SHIELDED RECEIVING ADDRESS (v1) IS SHIPPED (`15dc44b`); the role-2 UI retirement is COMPLETE (`1200a9f`); the language selector is LIVE (`5492950`); NEXT: the i18n tranches, the D1–D5 receive rulings, the PQAI fleet surface

FULL HANDOFF: read `docs/SESSION-HANDOFF-2026-12-13-UIUX-MAKEOVER-HUSH-ADDRESS.md` FIRST in
any session touching the web UI, the pool receive UX, or i18n. It carries the commit chain,
the Hush address format spec (sender-facing), the role-2 retirement record, the i18n wiring
pattern, the Cashonize "two formats" answer, the v2 unified design + its three owed rulings,
and the next-session queue.

- **THE 9 RULINGS** (the owner): original SVG art (rocketman retired); 11px text floor;
  persistent nav; full i18n x5; all colors tokenized; Wallet.vue to the multi6 design
  ("BLANKS DO NOT EXIST ANYMORE"); commit+push per cycle for LIVE review; Wallet.vue safe;
  the script freeze is LIFTED (the envelope lane's work is COMPLETE — their registry flip
  `115504c`, mainnet DEFERRED FOR FUNDS per their `f893579`). All UI/UX is THIS lane's now.
  The chain (all CI-green): `eb5e171` nav -> `9b1252c` masquerade hero + brand tokens ->
  `c9de8bd` 11px floor -> `e3a791f` History M3 -> `edbcf92`/`3dd4f4a` Dashboard hero ->
  `a44855a`/`2d213f1` SVG icon families -> `2007cf7` the Concierge flex-scroll fix (the
  App.vue page wrapper MUST BE `flex flex-col` — `flex-1` alone reverts children to block
  layout and clips) -> `8ea7d3d`/`a216e0a` the motion layer (dialogIn via ONE CSS rule
  keyed off `.popup.active`; rise+stagger, reduced-motion safe).
- **THE HUSH SHIELDED RECEIVING ADDRESS (v1, `15dc44b`)**: the raw 64-hex delivery point is
  RETIRED everywhere (hex TERMINATED by owner order — the E-class send rejects it with a
  named error; the display + Copy show ONLY the code). Format: **bech32m (BIP-350)**, HRP
  **`hush` (mainnet) / `hushtest` (chipnet)** — the network tag (the dp bytes are
  network-agnostic; a wrong-network code fails with a NAMED error), **version byte 0x01**
  (unknown versions fail LOUDLY; **v2 unified ships as 0x02 under the SAME HRP — additive**),
  TLV `[01][02][20]dp(32B)` — type 0x01 reserved for the v2 transparent leg. Codec:
  `apps/web/src/lib/pool/receive-code.js` (ZERO new deps; encode/decode/verifyBech32m);
  bytes in the core — carrier/envelope/store seam UNTOUCHED (the store still takes hex dp).
  Label (ruled verbiage, i18n x5): "Your shielded receiving address". Golden vector:
  `hush1qypzp88dv0nn9cqfyr2new7ar52y79l8n99kykd89ppzcusr4a386aurr3z3sh` (+ the hushtest
  twin) pinned to the real acceptance dp. Spec: all 7 official BIP-350 valid + all 14
  invalid vectors. Suite at ship: **140 files / 1,382 tests; 89.91% statements / 91.82%
  lines** (above the ratchet). LANDMINE: the `$t` spec mock is identity (assert KEYS); the
  curly apostrophe U+2019 in copy; BIP-350 vectors must be byte-exact (a hand-typed extra
  'l' fails conformance).
- **ROLE-2 UI RETIREMENT COMPLETE (`1200a9f`, -669 lines)**: the pool selector, blank
  inventory, vending, prover gate, Shield/Transfer/Unshield flow + the nito-cash footer are
  GONE from template AND script. **`checkIncoming` SURVIVES — re-gated to the live multi6
  pool** (it is the envelope RECEIVE mechanism: the breceive acceptance recovered B's notes
  BY SCAN). `created()` runs ONE passive scan of the live pool. 11 dead spec tests retired;
  coverage ROSE.
- **i18n TRANCHE 1 LIVE (`5492950`)**: Settings -> Language is a LIVE Dropdown (en/de/fr/
  zh-CN/zh-HK) riding the profile module's pre-existing `l` key + setLocale mutation (the
  seam the original devs built but never wired); App.vue re-applies the persisted locale at
  boot. First strings wired x5 (Dashboard quick actions, Settings Basic rows). REMAINING:
  Send/Receive/History bodies, the popups, the Concierge wing (template + script data).
- **THE "TWO FORMATS" ANSWER (verified from Cashonize source + libauth + a live encode)**:
  the BCH wallet q/z pair is ONE address, ONE BIT — CashAddress version-byte type bits
  `p2pkh` (`q...`) vs `p2pkhWithTokens` (`z...`, libauth type 0010): same hash160, a
  sender-side "recipient is token-aware" signal with ZERO consensus meaning (Cashonize's
  receive page `mode: 'bch'|'token'` + `toTokenAddress`). The v2 unified transparent leg
  SHOULD carry the `z...` form (we are token-aware).
- **THE v2 UNIFIED ADDRESS** (transparent P2PKH — covers BCH AND CashTokens — + shielded
  dp, ~103 chars): DEFERRED to the receive-redesign cycle pending the owner's THREE rulings
  (transparent-leg pinning vs rotation; send-side receiver selection per flow; the z-form)
  + the **D1-D5 receive-page rulings** (S13.24 of the Zano handoff) — one NEW D-question:
  transparent token-receive QR in plain `q...` or token-aware `z...` form (rec: `z...`).

## CURRENT MISSION (2026-12-15, the overnight run — COMPLETE: THE ENVELOPE IS LIVE END-TO-END) — THE MULTI6 ENV POOL IS DEPLOYED + THE EIGHT-LEG ACCEPTANCE PASSED ON CHAIN + THE REGISTRY FLIP IS COMMITTED (115504c): every action its own Chrome session; the five-class matrix DS/DE/T/E/U all confirmed (blocks 372,651-372,665), breceive (B recovers BY SCAN from the on-chain envelope), THE DESTRUCTIVE-RESTORE (seed-only, EVERY note back, exact oracle), bcheck (B resumes across sessions). THE WALLET'S CHIPNET POOL IS NOW THE ENVELOPE POOL. Remaining: the Hush notification AFTER the owner reviews (the receipt doc is DRAFTED, not pushed), the mainnet env pool (owner GO), the queued tranches.

**THE ENVELOPE RULING — FINAL (the owner, 2026-12-14: "YES! THIS IS THE ONLY
PATH WE WILL PURSUE — FORGET ABOUT EVERYTHING ELSE"):** THE COVENANT-REVISION
IN-ACTION ENVELOPE IS THE PATH. We build the envelope-tolerant multi6 program
OURSELVES (the program is category-parametric + built from our tree; the
ceremony + proving assets are COMPLETE AND OURS; the circuit does NOT change —
the envelope lives outside the proof; a multi6 pool has NO operator/guard/
post-genesis roles — a revision is a DEPLOYMENT, not a negotiation), deploy it
CHIPNET FIRST, run the FULL five-class matrix + the destructive-restore
acceptance, and notify Hush AFTER with the receipts. The companion-delivery-tx
variant is VETOED ("ABSOLUTELY NOT!!!") — no separate delivery tx ever: non-
atomic + observably a delivery. THE DESIGN (one mechanism, everything): EVERY
out-note's opening (recipient notes AND self-notes) rides the action tx in an
authenticated-encrypted envelope addressed to its owner's delivery point —
DELIVERY is atomic (the payment confirming IS the delivery), RECOVERY is
seed-only (seed → dp key → scan → decrypt → every note back — the existing
carrier.js/decryptPacket trial-decrypt mechanism ported to the multi6 scan).
THE COVENANT enforces the envelope's presence + shape (prefix/length) on every
note-creating action without seeing its content; tampering dies at decryption.
NO manual backups, NO dedicated infra (recovery rides Fulcrum), NO legacy
caveats. NO branch of this work waits on Hush.

**THE V2 CARRIER (the design of record — pusd-shielded-pool
`MULTI6-ENVELOPE-CARRIER-DESIGN.md`):** the first-draft bare-leg placement was
killed by two measured facts (the walk scriptSigs are already ~9.7 KB of the
10,000-B unlocking cap; a bare covenant output is outside the standard-template
set the mempool relays). THE PACKETS RIDE THE BCH-FLOAT INPUT 6's UNLOCKING —
`scriptSig = pushData(pk) ‖ pushData(H-redeem)` (the float = the one input
present in EVERY class, 42 B used of the cap); the H-redeem gains a 6-B prefix
(`OP_INPUTINDEX <6> NUMEQUAL IF DROP ENDIF`) so the float's redeem drops the
packet push while the tokH input 7 (same redeem, no push) is untouched.
`pk = pushdata2(605) : ENV_MAGIC('NE02') ‖ ENV_VER(1) ‖ packets(3 × 200 B)`;
`packet = epk(32) ‖ ct(168)` — the NP01 ECDH/keystream construction over the
168-B seven-field opening (catHi 16 ‖ catLo 16 ‖ value 8 ‖ ownerPub 32 ‖
rho 32 ‖ r 32 ‖ nk 32; NO MAC — the trial-decrypt recomputes
noteCommitmentMulti6 + the known-leaf membership). The covenant pins the push
header + magic + version + the EXACT total unlocking size (653 B) + the
redeem-tail bytes; bytes [8..608) are NEVER hashed (the opacity window —
tampering dies client-side at trial-decrypt). NO count changes, NO
POOL_TXIN_RANGE change, NO new outputs, NO genesis changes, NO standardness
questions. The circuit is UNTOUCHED + the witness is envelope-blind (verified
field-by-field vs gen-our-fixtures-multi6.mjs:196-217) — the ceremony chain +
the proving assets (zkey `f58b336d…` + wasm + VK + the Worker mirror) carry
over BYTE-IDENTICAL.

**THE TRANCHE LEDGER (all GREEN + pushed):**
1. **TRANCHE 1 — the bench smoke (pusd-shielded-pool `e90db78`):** all three
   smoke classes + the envelope accepted on the real bch-2026 VM in BOTH modes
   with the SAME fixtures/proofs; the revised program 7,671 B sha
   `b05052ef…` (+108 B for the Me block); the 6-gate envelope battery: 5
   shape/presence gates REJECTED, the content swap ACCEPTED (the opacity proof).
2. **TRANCHE 1b — the full class matrix (`68a4477`):** all SEVEN positive
   shapes (E transfer-fee, E multi2 zero-flow, T, DS, DS+change, DE, U) with
   the envelope accepted in both modes; the DE shape proves THE TOKH
   SELF-SELECTOR (inputs 6-with-push + 7-without share the same env redeem);
   the 21-gate original rejection battery all bite (byte-stable semantics).
3. **TRANCHE 2 — the sweep + the red team (`f44ddef` + `80bfce6`):** the
   liveness sweep 64/64 (every case's float carries the push; the envelope op
   cost = 0.5% of the float budget, 99.50% margin); the red team 73/73 as
   expected, 45 owner checks 0 missed (the full stock battery re-verified under
   the revised program) + the 5-case envelope section.
4. **TRANCHE 3 — THE CLIENT ENVELOPE PORT (nito.cash `5d848a8`, CI-gated):**
   `carrier.js` + THE NP02 PACKET (encryptNoteMulti6/decryptPacketMulti6, the
   168-B seven-field opening); `multi6-envelope.js` (the payload layer: 'NE02'
   magic, the 605-B payload, the 608-B pushdata2, envelopeFloatUnlocking +
   parseEnvelopeUnlocking with every shape pin); THE PROGRAM-BUNDLE SEAM
   (`multi6/programs.js` — PROGRAM_DEPLOYED default + the resolver; the
   deployed pool is BYTE-IDENTICAL, pinned by the specs; `multi6/program-env.js`
   = the generated-at-deploy placeholder + `scripts/gen-multi6-env-program.mjs`
   the emitter, category-checked); `multi6-action.js` +program/+envelopePackets
   (REFUSES an envelope pool without the packets); `multi6-actions.js` threads
   op.envelopePackets + the bundle; `multi6-scan.js` reads THE ENVELOPE per
   action (rec.envelope; null on the deployed generation); THE STORE
   (submitMulti6Action builds the three REAL packets — own notes to the
   wallet's dp, the recipient's to theirs; saveNotes RETIRES the m6Outbox
   out-of-band export — delivery is ATOMIC; scanPool gains THE TRIAL-DECRYPT
   RECOVERY — every action's packets against the re-derived spend key, dedupe
   by cm, the spentKeys reconcile, the reseal — THE SEED-ONLY-RESTORE PATH).
   GATE (namecheap, idle): 138 files / 1,377 tests GREEN, statements 89.9% /
   lines 91.8%.
5. **TRANCHE 4 — THE CHIPNET DEPLOY (IN FLIGHT, paused at the funding check):**
   `pool-deploy-multi6-env.mjs` (the port of the VPS deploy tool: the SAME
   three-tx shape — anchor → mint → deploy; the ONLY deltas are the env
   H-locking + the envelope-revised hooked program + the env state file +
   THE BUILD-RECORD OUTPUT the client generator consumes) is written + scp'd to
   the pinned bench tree. The funding wallet (bls-wallet.json,
   `bchtest:qze8xcnypjah3zjse30pwrvdq497wlm6ygk7lxlj2u`) holds 502,477 plain
   sats — sufficient for the 300k float + fees. THE DEPLOY HAS NOT RUN.
   Run recipe (VPS): `cd /root/bls-test/g16cs-bench/chunked/bls12-381/
   bls-native-sound && BLS_VK_FIXTURES=/root/bls-test/build_multi/
   our-multi6.fixtures.json node pool-deploy-multi6-env.mjs --network chipnet
   --float 300000` (writes bls-pool-multi6-env-state.json +
   pool-build-multi6-env-<category>.json).
6. **TRANCHE 4 EXECUTED (2026-12-15):** the deploy DRY-RAN green then
   BROADCAST + CONFIRMED — anchor/category
   `a7c68a3ced4e78bb62a847b1a26099e4b596f64f7b25574a8be6338b7c24c26b`,
   mint `2878b8678384b348c42ff048b2aaf363f7f4bdaabcb1c1f70b98e72adec4bddd`,
   deploy `a606d2be06bc371aeb7e0faec308d0550ebd0e73eafbc09162ce68b631a7ca34`
   (733 B) — ALL THREE IN BLOCK 372,625. The funding wallet spent 2 UTXOs
   (372,216 sats), the float landed 300,000 at deploy:6.
7. **TRANCHE 4b — the acceptance driver (`21debdf`):**
   `scripts/env-browser-accept.mjs` (the m6 driver's envelope fork) + the
   two live-run fixes that rode the flip commit (`115504c`): the restore's
   detached-Frame retry (the app reload races the waitForFunction) + the
   static server's decodeURIComponent URIError fallback (a raw-'%' request
   URL killed the first breceive attempt).
8. **THE EIGHT-LEG ACCEPTANCE — ALL GREEN ON CHAIN (the cross matrix, every
   leg its own Chrome session, funding self-serve: the mint key's tPUSD
   sends + the faucet):** DS `b7ac09c4…` @372,651 · DE `5e37bb89…` @372,654 ·
   T `6c678998…` @372,657 · E `1233c076…` @372,661 · U `b01f96ef…` @372,665
   (300 FT paid publicly) · **breceive: B restored seed-only in a FRESH
   session and RECEIVED BY SCAN — the panel's scanPool trial-decrypts the E's
   packet from the CONFIRMED action tx (1 note, 300 FT, sealed present; no
   recordNote, no out-of-band path)** · **wipe: THE DESTRUCTIVE-RESTORE —
   'vuex' wiped whole (14,111 B → 0), a REAL reload, seed-only restore, the
   scan returned EVERY note (14 notes, values + spend-state EXACT vs the
   pre-wipe oracle; in-pool BCH 9,000; sealed re-formed)** · bcheck: B's
   received note resumed across the session break (1 note, 1 unspent). THE
   E's m6Outbox stayed EMPTY ✓ (delivery ATOMIC — the retirement pin held
   live). The envelope byte-verified ON-CHAIN: the DS's input-6 scriptSig is
   exactly 653 B, head `4d5d02` (pushdata2 605), magic `NE02`, ver `01`,
   three packets, the H-redeem embedding the deployed category's LE form.
   The full record: scripts/.env-accept/acceptance.json (VM) — 8 results.
9. **THE FLIP (`115504c`, gated 139 files / 1,379 tests green, statements
   89.89% / lines 91.79% on namecheap-idle):** the chipnet-multi6-env entry
   is FIRST + walletProverCompatible: true + status: 'live' — the panel's
   pool, getDefaultPool + getProverPool. The specs retargeted: the U
   end-to-end test seeds OWN-OWNER notes (the packet builder refuses foreign
   owners — the honest contract), the gate test flips the env pool in-test,
   the envelope + blanks specs pin the LIVE state.

**AFTER THE DEPLOY — ALL DONE (a-e above all executed + green, tranches 6-9).**
The Hush update is DELIVERED (the owner, 2026-12-15). The remaining order:
(1) ~~the MAINNET env pool~~ **DEFERRED FOR FUNDS (the owner's condition
2026-12-15: "ONLY if you have enough funds") — the funds check is FACTUAL:
NO mainnet funding wallet exists (the bench bls-wallet is CHIPNET-ONLY), the
qv-acceptance wallet holds just 76,939 sats, the v4h operator holds 0/0, and
NO spendable mainnet PUSD exists anywhere we hold (the v4h pool's PUSD stays
PARKED per the standing order). The need: ~660k sats + 1,500 PUSD base units
(the recipe below). THE UI/UX WORK IS HANDED OFF TO THE OTHER TEAM (the
owner's order 2026-12-15 — no .vue work from this lane, the handoff is
standing).**; (2) the queued tranches (the PQAI fleet surface, the Aleo
receive-page redesign — the other team's, T-D when the owner has BCH).

**THE MAINNET RECIPE (ready — executes the moment the funds exist):**
1. A mainnet funding wallet: a fresh `{ address: 'bitcoincash:…',
   privateKeyHex }` (the deploy's --secrets shape) funded with ≥ 660k sats
   (deploy ~310k incl. the 300k float + the DS/DE token-sats 2×80k + the
   T-topup ≥191k).
2. The deposit asset: 1,500 base units of mainnet PUSD (2469acc5…) in TWO
   exact-FT UTXOs (1,000 + 500) at the acceptance wallet — must come from a
   PUSD holder (the owner; the 0.40-PUSD recovery + the PARKED v4h pool are
   both short/forbidden).
3. THE CLIENT SEAM FIRST (a real work item the mainnet run needs): the
   program-bundle seam currently resolves ONE MULTI6_ENV_PROGRAM (the chipnet
   category) — the mainnet env pool needs per-network constants (a second
   generated module + the resolver keyed by pool.network, ~30 lines + the
   registry entry + specs; program-env.js REGENERATES under the mainnet
   category after ITS deploy).
4. The deploy: `BLS_VK_FIXTURES=… node pool-deploy-multi6-env.mjs --network
   mainnet --float 300000 --secrets <the-mainnet-wallet.json>` (mainnet
   electrum pin: bch.imaginary.cash; the QV driver's QV_NETWORK=mainnet
   pattern is the per-network driver plumbing reference — 40-min confirm
   budgets, ~10-min blocks, NO faucet: pre-funded wallets only).
5. The same eight-leg acceptance (the driver needs the mainnet electrum pin +
   the funding pre-checks; the 8 sessions ≈ 2.5-4 h of confirm waits).

**THE ENVELOPE LANDMINES (all measured, do not re-learn):**
- `Array.prototype.flat` does NOT flatten TypedArrays (the payload came out 8 B
  — spread each packet explicitly).
- A `retxIn`-style mutator must return COMPLETE input objects
  (`{...i, unlockingBytecode}`) — a bare `{unlockingBytecode}` drops the
  outpoint fields and tx encoding crashes.
- libauth exports `hexToBin` (NOT `hexToBytes`); the envelope push is
  `encodeDataPush`'s OP_PUSHDATA2 (`0x4d ‖ u16LE`) for sizes > 520.
- vitest `coverage.reportOnFailure` defaults FALSE — one failed suite silently
  suppresses the whole coverage report.
- A vi.mock with an EXPLICIT export list must carry every new export the import
  graph touches (the role2-v4h store spec broke on M6_PACKET_SIZE).
- The scan mock's leaves must match the SEEDED notes' cms (ownerPub included —
  the witness checks the in-note commitments against the scan's leaf list).
- `MULTI6_DEBUG_STOP` bisect knob (stages 1-12, 81-83, 101-106, 801-803) +
  `MULTI6_DEBUG_DUMP` trace-dump env; fixdirs `/root/bls-test/fixtures-multi6-bls12381`,
  VK fixtures `/root/bls-test/build_multi/our-multi6.fixtures.json`.
- The shared bench tooling (vm.mjs/protocol.mjs/asm.mjs/math.mjs/layout.json)
  lives pinned on `apecsdev-namecheap:/root/bls-test/g16cs-bench/chunked/
  bls12-381/bls-native-sound/` — the vm.mjs/protocol.mjs pair is CEREMONY-VPS-
  ONLY (never sync it elsewhere); the env-variant harnesses (pool-{build,test,
  sweep,redteam,deploy}-multi6-env.mjs + envelope-multi6.mjs +
  pool-hook-multi6-env.mjs) are committed to the pusd-shielded-pool mirror.
- The deployed-generation oracles stay byte-pinned (the original
  pool-{build,test,sweep,redteam,deploy}-multi6.mjs are never edited — the env
  variants are separate files).
- **The three overnight live-run landmines:** (1) a puppeteer waitForFunction
  bound across the restore's app-RELOAD throws 'detached Frame' — retry the
  wait (it re-binds to the new main frame); (2) decodeURIComponent on a raw-'%'
  request URL throws URIError — the static server must fall back raw; (3) an
  rsync --delete of the tree WIPES the VM's ~/apps/nito.cash/.secrets (it is
  INSIDE the synced path but lives outside the dev-host repo) — the exclude
  '--exclude .secrets' is mandatory + re-copy the files after any miss.
- The funding recipe (all self-serve): the mint key
  (.secrets/pusd-shielded-pool-chipnet-mint.json — ~59.97M tPUSD left) needs a
  faucet claim before the token sends (it was down to 9.8k plain sats);
  send-tpusd.mjs --amount 1000/500 --token-sats 80000 --bch 0 lands the exact
  DS/DE shapes; the T's ≥191k plain UTXO at A came from the old faucet claims.

**Heavy compute** (circuit compile, Groth16 setup, proving, benchmarks) runs ONLY on the
dedicated `bch-infra` VPS — never the dev host.

## COMPLETED SURFACES — STATE OF RECORD (details in docs/AGENTS-ARCHIVE-2026-12.md)

- **The full-app chipnet audit (2026-12-14):** COMPLETE + CLEAN — 28/28
  assertions, 0 pageerrors, 0 unexpected console errors; the findings A1–A8 all
  shipped CI-green (the audit driver `apps/web/scripts/chipnet-audit.mjs`).
- **The Hush PQAI Phase-1 review cycle (2026-12-14):** CLOSED — the response
  verified, the resolution LANDED (`e44a5f2`: F1 tiers 1–3 + tier-4 fee
  disclosure, F2 genesis-excluded-by-txid, C1/C2/C3/C4/C5, F3), the closing
  records pushed both repos. THE PQAI FLEET SURFACE tranche (tier cards, the
  tier-4 fee disclosure, `lastFlushHeight` gating, C1/C5 folds) is QUEUED.
- **The Cauldron DEX engine:** tranches A+B+C COMPLETE + CI-green
  (`be83577`/`2826fe0`/`fe11204`); `CAULDRON_ENGINE_ENABLED = false` until
  T-D (the mainnet acceptance) passes — T-D DEFERRED (the owner has no BCH);
  `docs/CAULDRON-ENGINE-HANDOFF-2026-12-12.md` is the authoritative dossier.
- **The Quantum Vault:** COMPLETE + PRODUCTION-LIVE (chipnet + mainnet
  lifecycles confirmed; the v2 signing-speedup shipped; the naming order
  executed — "Quantum Vault" everywhere). v2 candidates (CashToken holdings,
  multi-account, re-keying) remain queued.
- **Ledger v1 + v1.1:** SHIPPED CI-green (the Sidecoin port + the token
  visibility + THE BURN GUARD). THE PHYSICAL DEVICE TEST IS STILL OWED (owner's
  order 2026-12-11: the owner runs it with the device in hand; the checklist +
  the two device-side unknowns are in the Ledger section above).
- **The Aleo USDCx rail:** ENGINEERING-COMPLETE (send + shield + both key
  mirrors live); the receive-page redesign (§13.24 of
  `docs/ZANO-FUSD-INTEGRATION-HANDOFF-2026-12-11-NITO.md`) is the queued UX
  item; the first REAL mainnet send/shield awaits the owner's window.
- **Role-2: ARCHIVED** (the owner's 2026-12-14 ruling — superseded by the
  multi6 generation; all seven registry entries `deprecated: true`; the
  mainnet v4h note state stays PARKED). Never a work item again. The NP01
  carrier mechanism survives as the envelope's template (now shipped as NP02).
- **The live pool registry state:** chipnet prover pool = `chipnet-multi6`
  (LIVE, the 7593befd generation, `walletProverCompatible: true`); mainnet
  default = `mainnet-multi6` (READ-ONLY); `getProverPool('mainnet')` = null
  until a mainnet multi6 acceptance. The multi6 generation's deployed facts
  (program/walks/H/category) are pinned in `src/lib/pool/multi6/program.js`.
- **The 2026-12-04 chipnet multi-wallet mission (WizardConnect NULLFAIL
  re-verify etc.)** stays QUEUED behind the envelope work.
- **The responsive UI pass (tablet + desktop)** is queued work.

## THE M3 MAKEOVER (2026-12-01) — COMPLETE, LIVE

**The user's order: a FULL Material Design 3 (m3.material.io) makeover of the
entire app + "TAILWIND ONLY, NO NATIVE CSS" (a standing order — same as the
dashusd project).** All 33 component/view files converted; 841/841 tests;
coverage 89.43% stmts / 91.26% lines (above the 89 floor); VM build clean;
14/14 computed-style M3 assertions + ZERO pageerrors; the visual baseline
RE-CAPTURED (deterministic, compare 0.000%). Net −1,332 lines (2,287 lines
of scoped CSS deleted).

**The foundation (`src/assets/tailwind.css`) — the ONLY CSS file:**
- `@theme inline`: every legacy token keeps its `--color-*` utility mapping;
  the full M3 role set added (primary/secondary/tertiary containers, error
  roles, the five surface-container levels, outline/outlineVariant,
  inverseSurface, scrim).
- `@theme`: the COMPLETE M3 type scale as `--text-*` tokens
  (display/headline/title/body/label × L/M/S with per-role line-height +
  letter-spacing + the 500 weights) and the motion tokens (`--animate-rise`,
  `--animate-slide-in`, `--animate-drift[-reverse]`, `--animate-wc-pulse`)
  with their `@keyframes` INSIDE `@theme` (the sanctioned keyframes home).
- `@layer base` = TOKEN INFRASTRUCTURE ONLY: @font-face, the universal reset,
  html/body/#app chrome, element-level typography defaults (h6 = the M3
  label-small overline — note it is NO LONGER red; bare `h6` call sites that
  need emphasis now use `text-fg`), the `.app` LAYOUT tokens
  (--max-width/--header-height/…), and the desktop re-scope.
- `@layer components`: the ONE shared `.input-base` (M3 outlined field,
  12dp corners), built with `@apply` — plus the WizardConnect Vue-transition
  class pair (Vue applies those dynamically; @apply-only is the sanctioned
  exception).
- **THE COLOR TOKENS LIVE ON `body` / `body.dark`** (NOT `.app`!):
  WizardConnect TELEPORTS to <body>, outside `.app` — token utilities on
  teleported content resolve to NOTHING if the vars live on `.app` (that is
  why the old WizardConnect used hardcoded colors). The App.vue watcher
  already toggles `document.body.classList.toggle('dark')` app-wide, so
  `body.dark` re-defines the whole palette for BOTH the shell and any
  teleported layer. NEVER move the color tokens back onto `.app`.
- The M3 palette: brand blue #0B57D0 family (light: P40/90/10 + N98
  surfaces; dark: P80/30/90 + N6); error = the M3 baseline #B3261E/#F9DEDC;
  `--secondary` now = secondaryContainer (the Button `secondary` prop is the
  M3 TONAL button); `--trinary` = tertiaryContainer; `--success` gained
  `--success-fg` (white light / deep-green dark). Contrast pairs verified.
- `@custom-variant dark (&:where(.dark, .dark *))` — Tailwind's `dark:`
  variant is rebound to the app's `.dark` class mechanism; `short:` and
  `xs-mobile:` custom variants unchanged.

**Component map (all utilities, zero scoped CSS):** Button = the 4 canonical
variants (filled/tonal/outlined/error) with state layers (the precomputed
`*-hover` tokens = the 8% on-color overlays; outlined uses `bg-primary/8`),
M3 disabled (bg-fg/12 + text-fg/40), elevation-1 ON HOVER ONLY (filled rest
FLAT — the colored halos are gone), label-large type. Toggle = the true M3
switch (52×32 track, 24/16px thumb, outline unchecked / primary checked,
38% disabled). Tabs = the M3 segmented rail (surfaceContainerHigh pill +
secondaryContainer selected segment). Header = the M3 center-aligned top
app bar (65px — the Modal calc dependency; 48px icon buttons with the
fg/8 state layers; `[&_svg]:fill-current` replaces the `:deep(svg *)`
scoped rule; the hairline divider is DROPPED per M3). Spinner = the M3
circular progress arc (the 8-dot Load-Awesome choreography is retired).
Notification = the role-paired banners (success/error). Popup = the M3
scrim (32% black + blur). ALL popups = M3 dialogs (28dp corners,
surfaceContainerHigh shadow, PLAIN headline headers — the colored bands are
gone; Warning/Concierge use the icon-in-error-container pattern).
WizardConnect = full token theming (light sheet in both themes — it was
dark-only). Dashboard = the solid-primary hero (28dp, onPrimary display
figure) + glass stat chips (the `stat-tile`/`tile-label` marker classes are
KEPT — views.spec asserts them) + the tonal WizardConnect card + filled
action cards. Setup/Restore = primaryContainer onboarding cards. History =
M3 list rows (the tonal icon chip via `before:` utilities + group-hover).
Settings/Advanced = M3 list/section styling. The i18n'd Concierge hub needs
NO template changes — it inherits the palette through the tokens.

**Marker classes kept for specs:** `stat-tile`, `tile-label`, `tooltip`,
`active` (Tabs/Toggle/Popup/History items), `knob`, `disabled`, `error`,
`note`(+`success`/`error`), `seed-warning`/`seed-words`, `date`, `item`,
`incoming`, `pending`, `wc-card`, `.popup .solid`. The invalid-utility bug
`text-muted` (no such token — it generated NOTHING) was fixed app-wide to
`text-fg-muted`, and Wallet's active switcher sub-line white→`text-primary-fg/90`
(white was unreadable on the dark-mode light-blue primary).

**Verification recipe (all on the apecsdev VM — NEVER the dev host):**
rsync the tree → `npx vitest run --coverage` (841) → `npx vite build` →
`node .m3-probe.mjs dist-vite` (14 computed-style assertions) →
`scripts/visual-baseline.mjs capture|compare` (CHROME_BIN= the portable
Chrome). The scratch probe is `apps/web/.m3-probe.mjs` (gitignored).


## Concierge — CURRENT STATE (2026-11-26): the MOCK tags are gone, the video-demo pass is done

The four tabs are `['Desk','Persona','Earn','Spend']` (`Concierge.vue`). Every visible
"Mockup" badge/ribbon/toast was replaced with an accurate status label (labels/toasts
only — 1:1 logic parity; the `concierge-*` specs updated; 73 files / 684 tests green;
build clean):

- **Desk** (`views/Concierge/Lobby.vue`): the landing ribbon reads **"Live desk"**. The
  **CashShuffle** door (03) is REAL — the protocol core + the NIP-59/NIP-44 v2 transport
  + NIP-42 AUTH + the round runner + the live relay opt-in; its card reads
  `Live · NIP-42 relay opt-in`. The **CashFusion** door (02) is a **DESIGN PREVIEW**
  (the round-table simulation; `design preview · no relay contacted`). The
  **Quantum Vault** door (01) is **LIVE · in-wallet** (since 2026-12-12, commit
  `2f4ddba`): the REAL scheme-100′ PQ vault panel over `store/modules/quantumvault.js` —
  deposit / the hybrid withdraw / the Q-Day escape, chipnet-accepted, every spend
  VM-gated (the old third-party Quantumroot preview is gone, spec deleted with its feature).
- **Persona**: **CashCode LIVE** (the resolver + the Fulcrum RPA scan); **CashID LIVE**
  (the challenge → the tweaked-key signature); **registration + the Nostr publish =
  PREVIEW** (the derived commitment + profile OP_RETURN are shown; the broadcast awaits
  the compiled covenant artifact + the pre-broadcast VM gate). The "Register (soon)" /
  "Publish profile (soon)" buttons remain.
- **Earn** (`views/Concierge/Earn.vue`): the ribbon reads **"Pool live"** — suite 01a
  reports the **LIVE role-2 shielded pool** (the web-platform acceptance: SHIELD
  `1ca58773…` → TRANSFER `50644d00…` → UNSHIELD `f52008f4…`); the "In this wallet" note
  says the shield/transfer/unshield flows are LIVE in the Wallet view; suite 05 (the
  Hush Ceremony) is a design preview; the interest counter stays a local demo.
- **Spend** (`views/Concierge/Spend.vue`): the ribbon reads **"Paste-drop live"** — the
  paste-drop is REAL (the bch-rpa CashCode note parse → the Send prefill); the two
  suites (03 shielded addresses, 04 CoinJoin) are design previews.

**WHAT IS LEFT TO COMPLETE THE CONCIERGE** (the real features behind the previews):

1. **Desk** — the CashFusion protocol (the six-phase round + the NIP-59 transport + the
   coordinator election; only the CashShuffle is implemented); the real multi-peer
   CashShuffle round is blocked on the daemons (`blackhost`, Hush-owned). (The Quantumroot
   LM-OTS preview was REPLACED by the live Quantum Vault — that item is DONE.)
2. **Persona** — the registration covenant (the CashScript compile + the pre-broadcast
   VM gate + the deploy) and the Nostr binding (`nostr_seed` + the kind-0 profile).
3. **Earn** — the PUSD Stability Pool (the actual Earn product; the Vault Desk is the
   research display) and the AnyHedge lend side.
4. **Spend** — the CardsRelay card payments; the shielded-addresses scheme (topic 03)
   and the CoinJoin (topic 04) implementations.
5. **The video demo** — DEFERRED by the user's order (2026-11-27): ALL blockers in
   "CURRENT MISSION" must close first. The click-through script + the assets:
   `docs/CONCIERGE-VIDEO-DEMO-HANDOFF-2026-11-26.md`.

The 2026-11-22 sections below are HISTORY where they say "It is a MOCKUP" / "no relay is
contacted" — the CashShuffle transport is now live (opt-in), the role-2 pool is live, and
the labels were re-worded on 2026-11-26.


## Conventions & Rules for Agents

- **No guessing.** Verify every claim against the actual files; cite `path:line`. If a fact
  cannot be confirmed, state that explicitly rather than inferring.
- **Minimum-diff, logic-preserving edits.** Keep 1:1 logic parity; do not delete comments,
  FIXMEs, debug blocks, or fallbacks for brevity. Preserve existing blank lines.
- **Don't hand-edit generated/lock files** (`pnpm-lock.yaml`, `src/compiled-icons/*`).
- **Relative base path** — the app is built for static hosting; keep the relative base so it can
  be served from any sub-path (relevant to the Vite `base: './'` config during migration).
- **Secrets** — the GlitchTip DSN lives in `src/plugins/glitchtip.js`; a Sentry/GlitchTip DSN is a
  client-side (public) event-submission identifier — don't rotate/expose it unnecessarily.

## The Archive

Everything else — every completed mission's full dossier (the pool
generations, the ceremony records, the Vue3/Phase-D/M3 histories, the
Concierge mockup builds, the 2025-11/12 session records) — lives in
**`docs/AGENTS-ARCHIVE-2026-12.md`**. It is history: true when written,
superseded now. Do not treat anything there as a work item.
