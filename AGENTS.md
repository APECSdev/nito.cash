<!-- AGENTS.md -->

# AGENTS.md

Guidance for AI coding agents (and humans) working in this repository.
**LEAN OPERATIONAL FILE (the owner's order, 2026-12-16): only the live state + the
standing rules live here.** Every completed mission's full dossier is archived in
`docs/AGENTS-ARCHIVE-2026-12.md` — history there, never a work item. If a fact is not in
this file, verify it against the code/chain before acting — never against memory or a
session summary.

## Project Overview

**Nito.cash** (`package.json` name: `nito.cash`, version `20.4.18`) is a Bitcoin Cash (BCH)
privacy-focused wallet, built as a client-side **Single Page Application (SPA)**. There is no
backend server — the app runs entirely in the browser and talks to the BCH network directly.

- **Repository:** `git@github.com:APECSdev/nito.cash.git`
- **Owner / context:** APECSdev.
- **Runtime:** Node `v24.18.1` (development/build only; the shipped app is static).

## Tech Stack (current state)

| Concern        | Package / version                          | Notes                                             |
| -------------- | ------------------------------------------ | ------------------------------------------------- |
| Framework      | `vue@3.5.43` (Vue 3)                        | Migrated from Vue 2.                              |
| Build tool     | `vite@8` + `@vitejs/plugin-vue@6`           | **Production build**. Output `apps/web/dist-vite/`. |
| Styling        | `tailwindcss@4` + `@tailwindcss/vite`       | Tailwind-ONLY (the standing order — see the rules). |
| State          | `pinia@4.0.3` + `pinia-plugin-persistedstate@4.7.1` | Single store + Vuex-shaped facade (`store/index.js` + `vuex-shim.js`). |
| Routing        | `vue-router@4.6.4` (hash mode)              | `createWebHashHistory` — same `#/...` URLs.        |
| i18n           | `vue-i18n@11.4.14` (`legacy: true`)         | Locales in `src/i18n/`; **ON HOLD** (see the rules). |
| Icons          | Global `<svgicon>` plugin (`src/plugins/svgicon.js`) + `src/compiled-icons/` | Generated — regenerate, never hand-edit. |
| Errors         | `@sentry/vue@11`                            | GlitchTip — `src/plugins/glitchtip.js`.            |
| Node polyfill  | `vite-plugin-node-polyfills` + `buffer`     | Needed for Ledger + Node-style blockchain deps.   |
| Ledger (HW)    | `@ledgerhq/hw-app-btc@11.6.0` + webhid/webusb transports | See the live state below. |
| Aleo (USDCx)   | `@provablehq/sdk` + `@provablehq/wasm` (LITERAL per-network specifiers — rolldown rejects the alias forms; NEVER swap) | The 21.8 MB wasm is fetched LAZILY, never in the initial bundle. |
| Testing        | **Vitest** `@5.0.4` + `@vue/test-utils@2.5.1` + jsdom | **145 files / 1,493 tests; 91.86% lines.** Coverage ratchet **89% lines/statements** hard floor (`vitest.config.js:78-81`), 90% target in `codecov.yml`. |

Full dependency list lives in `package.json`; the authoritative lockfile is `pnpm-lock.yaml`.

## Blockchain Backend — Fulcrum + libauth/scure (client-side, no backend)

| Concern             | Package / module                                    | Notes |
| ------------------- | --------------------------------------------------- | ----- |
| Network provider    | `@electrum-cash/network@4` (Fulcrum/Electrum proto) | `src/lib/bch/provider.js` — `FulcrumCluster`. |
| Keys / HD / signing | `@scure/bip39` + `@scure/bip32` + `@bitauth/libauth` | `src/lib/bch/crypto.js` — all LOCAL. |
| Network defs        | `src/lib/bch/networks.js`                           | mainnet (4 servers/quorum 2) + chipnet (2 servers/quorum 2). |

- **`FulcrumCluster`** connects to ALL of a network's servers; a response is accepted only
  once `quorum` servers return an IDENTICAL result. `getCluster(network)` returns a cached,
  connected cluster.
- **Crypto is local**: scure bip39 + bip32 (`m/44'/145'/0'/0/N`, coin type 145 on BOTH
  networks) + libauth (P2PKH CashAddress, Schnorr signing — BIP143 `SIGHASH_ALL|FORKID`).
- **Mainnet/Chipnet toggle** in Settings (persisted `profile.net`; full-app reload on switch).
- **Real-time payment notifications** (Receive) via `blockchain.address.subscribe`
  (`blockchain/actions/openConn.js`). **Fiat ticker** = CoinGecko; **explorer** = chaingraph.cash.
- Send path: `wallets/actions/sendCrypto.js` + `getSignedInput.js` (pins the active
  network's CashAddress prefix — the cross-network receiver hole is closed).

## Package Management — PNPM ONLY

- Install: `pnpm install` · CI: `pnpm install --frozen-lockfile` (lockfile/manifest
  disagreement fails the build — always commit the regenerated `pnpm-lock.yaml` with any
  `package.json` change). Never hand-edit the lockfile.
- Repo-local `.npmrc` (`blockExoticSubdeps=false`) and `pnpm-workspace.yaml` `allowBuilds`
  keep installs deterministic — leave both in place.
- **Dev-host quirk:** no IPv6 route — pnpm needs the IPv4-forcing preload
  (`NODE_OPTIONS="--require ~/.local/force-ipv4.cjs"` with the nvm Node + the pnpm 11 dist;
  the default bun-bundled pnpm ignores `NODE_OPTIONS`).
- **The dev-host `apps/web/node_modules` is STALE** — local suite failures on unresolvable
  imports are environmental, never chase them; the gate box is the authority.

## Repository Layout (pnpm monorepo)

```
apps/web/              @nito.cash/web — the Vue 3 SPA, deployed to Cloudflare Pages
    public/  src/ (api, assets, compiled-icons, components, i18n, media, plugins,
             router, store/ (index.js facade + modules), lib/ (bch, pool, cauldron,
             hardware, aleo, quantum-vault, nostr, cashshuffle), views/)
    tests/unit/        Vitest suites  ·  scripts/  (acceptance drivers)
workers/prover/        @nito.cash/prover — the prover/zkey/key-mirror Cloudflare Worker
                       (prover.nito.cash — serves the BCH pool assets, the Aleo keys,
                       the /scanner/* CORS proxy)
pnpm-workspace.yaml  package.json  scripts/deploy-prover.sh  .github/workflows/ci.yml
```

- **Prover deploys** run from the `apecsdev` VM: `pnpm run prover:deploy`
  (rsync → frozen install → `wrangler deploy`; needs `CLOUDFLARE_API_TOKEN` there).
- **VM policy:** APECS capped at 4 CPUs / 8 GB; only ONE VM runs at a time.

### CI / CD (GitHub Actions → Cloudflare Pages Direct Upload)

`ci.yml` on every push to `master` + PRs (Node 24 + pnpm 10): `build-test`
(frozen install → `pnpm build` → `pnpm test:unit` **with coverage** → Codecov → artifact) →
`deploy` (**only** on master after build-test passes: `wrangler pages deploy dist
--project-name=nitocash`). **Pages never builds from git** — a failing test or a broken
build blocks the deploy. Production: `nito.cash` / `www.nito.cash`.

### Routes (apps/web/src/router/index.js)

`/` Splash · `/setup` · `/dashboard` · `/send` · `/receive` · `/history` · `/settings` ·
`/concierge` · `/concierge/spend/advanced` · `/wallets/:walletId?` (`/connect` →
`/dashboard?connect=1`; `/private` → `/wallets/nito-cash`)

## Commands

| Task            | Command                                              |
| --------------- | ---------------------------------------------------- |
| Install deps    | `pnpm install`                                       |
| Dev server      | `pnpm dev`                                           |
| Build           | `pnpm build`                                         |
| Lint (separate; never gates the build) | `pnpm run lint`                     |
| Unit tests      | `pnpm run test:unit`                                 |
| Regen icons     | `pnpm --filter @nito.cash/web run generate-icons`    |
| Prover deploy   | `pnpm run prover:deploy`                             |

## Build & Verify — THE GATES (never skip)

> **NEVER BUILD ON THE DEV HOST.** The build host is the **`apecsdev` VM**; the
> **clean gate box is `apecsdev-namecheap`** (root, 153.79.252.163, pnpm 9 + node 22 —
> `uptime` FIRST before trusting a suite there); **heavy compute** (circuit compile,
> setups, proving) only on `bch-infra`. **ALWAYS run the full vite build after touching
> sources** — rolldown rejects some acorn-valid syntax that `node --check` passes.

```bash
# sync PER-DIR (multi-source rsync FLATTENS sources into one dir — silent stale code):
rsync -az apps/web/src/  <box>:/root/nito.cash/apps/web/src/
rsync -az apps/web/tests/ <box>:/root/nito.cash/apps/web/tests/
rsync -az apps/web/scripts/ <box>:/root/nito.cash/apps/web/scripts/
# then on the box, from apps/web (the suite is ~360s now — the Quantum Vault's SLHDSA
# spec alone is 147s — so LAUNCH IT DETACHED and POLL; a blocking `timeout 178` kills
# it before the summary, which reads like a hang with nothing printed):
nohup timeout 600 node node_modules/vitest/vitest.mjs run --coverage > /tmp/vitest.log 2>&1 &   # poll: sed "s/\x1b\[[0-9;]*m//g" /tmp/vitest.log | strings | grep -aE "Test Files|Tests|Lines|Statements"
PATH=$HOME/bin:$PATH timeout 170 node node_modules/vite/bin/vite.js build
```

- **The coverage ratchet is a hard floor (89%)** — every test can pass and the job still
  fails. **Commit the tests WITH the feature.** `vitest --coverage` fails the run on ANY
  unhandled rejection (created-hook awaits need try/catch — the Amount.vue lesson).
- Browser-acceptance drivers use the portable Chrome on the VM
  (`~/apps/chrome-portable/opt/google/chrome/chrome`); the visual gate:
  `scripts/visual-baseline.mjs capture|compare` (re-capture on intentional CSS drift).

---

## THE STANDING OWNER RULES — never violate

1. **TAILWIND ONLY, no native/hand-rolled CSS** (the M3 order). `src/assets/tailwind.css`
   is the ONLY CSS file: keyframes live inside `@theme`; `@layer base` is token
   infrastructure only; the ONE `.input-base` lives in `@layer components` via `@apply`.
   **The color tokens live on `body` / `body.dark`** — teleported content (WizardConnect)
   sits outside `.app`; NEVER move them back onto `.app`. `dark:` is rebound to the
   `.dark` class (`@custom-variant`).
2. **i18n ON HOLD** until the owner calls END OF SESSION — new copy ships English-only.
   The Language dropdown is live; the body strings wait.
3. **THE DEV-CONTENT RULE:** anything geared toward developers/debugging goes BEHIND
   ADVANCED.
4. **One task = one commit + push** — the owner reviews LIVE on nito.cash; pushes
   auto-deploy via CI.
5. **NO model attribution in docs** — the build tool is never documented.
6. **THE SEED PHRASE IS A COMPLETE BACKUP** — the shipped product fact, proven live by the
   2026-12-15 destructive-restore acceptance (the whole store wiped; seed-only restore;
   every note back). Shielded note delivery is ATOMIC (on-chain) and recovery is
   SEED-ONLY. Never re-introduce note export/import UX (W1 is dropped by the owner's ruling).
7. **NO GUESSING.** Verify every claim against the actual files or the chain; cite
   `path:line`. Read the CURRENT file — never a session summary's stale "NEXT" lines.
8. **Minimum-diff, logic-preserving edits** — 1:1 parity; never delete comments, FIXMEs,
   debug blocks, or fallbacks for brevity. Don't hand-edit generated/lock files.
9. **Secrets never in the repo** — acceptance wallets live in
   `/Workspace/apecsdev/.secrets/` (staged per-box as needed); a client-side DSN is
   public by design (don't rotate needlessly).
10. **The finance-rail discipline:** a swap/engine flag flips only after a REAL-MONEY
    acceptance passes (the T-D precedent), and engine state changes are ONE-constant
    release commits — never runtime flippable.

---

## THE LIVE PRODUCT STATE

### The stablecoin DEX engine (Cauldron + Guanaco) — LIVE

**The engine is LIVE since `8da2e71`** (`CAULDRON_ENGINE_ENABLED = true` in
`store/modules/cauldron.js` — mainnet-only, PUSD-whitelist-only, dust-guarded,
verify-before-sign + VM-gated). The north star shipped and was proven on-chain (T-D,
2026-12-15): **the user never holds BCH unless they choose to** — LEG 2 receipts auto-swap
to PUSD (default ON, the Settings disable is Advanced-Users-ONLY), LEG 1 buys gas, LEG 3
assists sends.

- **The dispatch (the owner's ruling — NO failover in v1):** Cauldron first, the Guanaco
  client-side rail when Cauldron is toggled off, both-OFF = the honest provider-disabled
  no-op. Per-DEX Settings kill-switches: `f.dxOn = { cauldron, guanaco }` (both ON by
  default; a missing key = enabled). Toasts + the Send card name the ACTIVE rail.
- **Cauldron** = the Router (`wss://router.riften.net/v1/route`): quote → build → verify →
  sign → VM-gate → broadcast. **The router NETS the miner fee from the bought BCH** — the
  verify gate accepts the gross form + the store pads by `CAULDRON_SWAP_FEE_PAD_SATS`
  (1000 sats).
- **Guanaco** (`src/lib/cauldron/guanaco-build.js` + `guanaco.js`): NO router — the wallet
  assembles the swap itself through the SAME verify gate. feeLevel-null pools only
  (fail-closed otherwise); the adaptive route (the deepest pool first; a 20k-sat
  micro-trade across pools floors every take to zero); the sats-driven LEG-2 shape.
- **`indexer.cauldron.quest` must NEVER return** (removed 2026-12-15; a future client-side
  Cauldron pool source is OUR OWN Fulcrum scripthash scans).
- **GUA is dead to the product** — buyback-only utility, treasury-held 81.6%; no
  acquire/hold/price/surface anywhere in the wallet.
- The authoritative dossier: `docs/CAULDRON-ENGINE-HANDOFF-2026-12-12.md` (§11 T-D, §12 G2).

### The shielded pool (multi6, generation 4) — the flagship

- **The chipnet writable pool is `chipnet-multi6-env`** (registry authority:
  `src/lib/pool/registry.js`) — the ENVELOPE revision: every out-note's opening rides the
  action tx itself (ECDH-encrypted to the delivery point) — **delivery is ATOMIC, recovery
  is SEED-ONLY**. Proven live 2026-12-15 (the eight-leg acceptance incl. the destructive
  restore). The five classes: DS · DE · T · E · U — the Wallet view's pool surface.
- **Mainnet = `mainnet-multi6`, READ-ONLY** (`walletProverCompatible: false` until the
  per-pool program constants land AND an owner-gated funded acceptance runs). **A mainnet
  envelope deployment is DEFERRED FOR FUNDS** (the owner's condition: "ONLY if you have
  enough funds" — the recipe is archived).
- PUSD displays as a 2-decimal stablecoin (`src/lib/pusd.js` — 1 PUSD = 100 base units).
- The shielded receive address = the bech32m **`hush` / `hushtest`** code
  (`src/lib/pool/receive-code.js`; BIP-350; v2-unified additive as version 0x02).
- The sealed note store (`src/lib/pool/seal.js`) persists the notes (AES-GCM keyed by the
  seed); the scan's trial-decrypt recovery is the restore path. Role-2 is ARCHIVED —
  never a work item again.
- Proving assets serve from `prover.nito.cash/assets/` (the Worker mirror).

### The Quantum Vault — v5 (rev-5.0) LIVE on nito.cash — THE UPGRADE MISSION IS COMPLETE (both acceptances + the @bca proof post, all 2026-12-17)

The scheme-100′ `Schnorr + SLH-DSA (Q-Day Escape)` vault, live at Concierge Door 01
over `src/lib/quantum-vault/` + `store/modules/quantumvault.js`. **THE v5 UPGRADE
SHIPPED (2026-12-17): `QV_TEMPLATE = 'v5'` is the product default** (the flag flip
`6e3dd22`, the ONE-constant release after the finance-rail gate) — nito.cash runs the
upstream rev-5.0 template (MIT-0 declared in the rev-5.0 readme) in production, the
FIRST production v5 deployment anywhere. The rev-3.0 rail stays fully spendable: the
scan probe binds the session to whichever template's lock holds the index's funds.
**THE CHIPNET v5 ACCEPTANCE — ALL CONFIRMED ON-CHAIN:** the first v5-class spend ever
(`c7f42a9a…` @375,379, the 9,644-B escape unlock accepted by consensus) + the full
product-panel lifecycle (withdraw `2ad749e1…`, token deposit `bafef485…`, escape
`d1d955bd…`, **THE FIRST TOKEN-AWARE Q-DAY ESCAPE EVER `f9af1feb…` @375,393** — sats
AND payload WHOLE through the ephemeral-key path) + the boundary-crossing rekey
(`69903304…` @375,421: a rev-3.0-bound session re-keyed into the v5 flag lock).
**THE MAINNET v5 LIFECYCLE — COMPLETE (2026-12-17, ledger exact, map §10):** the
self-funded wallet (`qr9ayewl…` — no external funding) ran the full five-leg arc
through the product panel, template v5 @index 0: deposit `51bdb7c3…` @981,780 →
withdraw `8e5aec88…` @981,781 → token deposit `71d751ff…` @981,783 (the whole
1M-unit self-minted proof category `590b3043…`) → escape `2077b410…` @981,784 →
**THE FIRST TOKEN-AWARE Q-DAY ESCAPE ON MAINNET `d698a5d7…` @981,785** (sats AND
payload WHOLE through the ephemeral-key path). Every fee arithmetic exact to the
sat. **The @bca proof post is LIVE (2026-12-17, the owner's wording, topic 2796
post #8 — the direct reply to @bitcoincashautist): the v5 mission is COMPLETE
end-to-end; post drafts live only in /tmp, never committed.** The full dossier:
`docs/PQVAULT-V5-MODULE-MAP.md` (the port
map, §9 the chipnet ledger, §10 the mainnet ledger + the session landmines incl.
THE APOSTROPHE — `m/44'/145'/0'/0/0` hardened-account is the wallet's funding
path; the wrong node fails OP_EQUALVERIFY).
**The naming rule:** "Quantum Vault" everywhere — NONE of the upstream's identifiers
anywhere, internal paths included.
**Upstream has since moved on (2026-12-17, forum):** rev-6.0 was tagged + archived
within days; rev-7.0 is the new Specification Freeze (post #13 of the spec thread —
slhdsa_cds 570B→575B, hybrid_cds_prefix 36B→29B, 33B 0x08-tagged keys, new branch
commitments/vault addresses). Our v5 rail is UNAFFECTED (single-owner bytecode was
byte-for-byte rev-6.0-identical; existing UTXOs spend under their original templates —
their own compatibility ruling + our scan-probe seam). A v7 port = a NEW owner-gated
mission with new module constants + the tagged-key encoding; NEVER assume v5 is the
latest upstream.

### Ledger (BCH) — v1.1 shipped

Connect + derive + balance + verify-on-device + on-device plain-BCH sends + broadcast
(`src/lib/hardware/` + `store/modules/ledger.js`, SESSION-ONLY persist-omit, the lazy SDK
chunk). **The physical device test is THE OWNER'S** — never schedule work assuming it.
**Token sends from a Ledger are UPSTREAM-BLOCKED** (Ledger's app refuses 0xEF-prefixed
outputs) — what shipped instead: token visibility + THE BURN GUARD; the sighash side is
already token-correct, so local code needs ZERO changes the day Ledger ships it.

### The Aleo USDCx rail — engineering-complete

USDCx (Aleo-native ZK records) send + SHIELD surfaces are LIVE (`src/lib/aleo/` + the
`aleo` store module); BOTH networks' proving keys are mirrored on `prover.nito.cash`
(fetched lazily, persisted). **Literal SDK specifiers — never swap.** The scanner is OUR
`/scanner/*` Worker proxy (edge.provable.com serves no CORS). Deferred (the owner):
the first REAL mainnet send/shield, the receive-page redesign D1–D5
(`docs/ZANO-FUSD-INTEGRATION-HANDOFF-2026-12-11-NITO.md` §13.24).

### The PQAI fleet — the display is live; Phase 2 is the next tranche

`src/lib/pool/pqai/` (hash/registry/queue — the public flush-queue indicator, C1/C5/F1
shipped) + the Earn tab's FLEET BOARD (live per-tier cards; tier-4's ~44% fee disclosed;
tiers 1-3 deposit-only; mainnet shows the staged-ladder note). **Phase 2 deposits** (the
C2 seal.js note routing + the C3 note record; deposit = a plain D-covenant spend) build out
WHEN THE OWNER CALLS IT. The Hush review cycle is CLOSED.

### The Concierge — per-tab state

- **Desk:** CashShuffle (03) REAL (protocol + NIP-59/NIP-44 transport + NIP-42 + the relay
  opt-in); the Quantum Vault (01) LIVE in-wallet; CashFusion (02) a design preview.
- **Persona:** CashCode + CashID LIVE; registration/Nostr = preview.
- **Earn:** the pool record (the live multi6 suite) + the PQAI fleet board.
- **Spend:** the paste-drop REAL; the shielded-addresses + CoinJoin suites = previews.

### The UI

M3 complete (the standing rules above); the language dropdown live; the 24-word seed is
the default (256-bit; Restore accepts 12/15/18/21/24); token-aware `z…` receive forms;
**the responsive question is CLOSED** (the owner: table-width, exactly as asked).

### The PWA — install-to-homescreen + the OFFLINE display (LIVE 2026-12-18)

**Installable on iOS + Android** (`745a92e` + same-session follow-ups): the manifest
carries `id`, a maskable icon (the diamond at **64%** of canvas — the owner's
launcher-circle ruling; 80% clipped the tips) and relative icon paths; the OPAQUE
`apple-touch-icon` (180px flattened onto brand ivory — iOS composites transparency
over a solid backing); 7 modern-iPhone startup screens (`1170x2532`…`1320x2868`).
`public/sw.js` registers PRODUCTION-ONLY from `main.js` (BASE_URL-relative).

**The owner's SW contracts (confirmed 2026-12-17, never violate):** cached code loads
ONLY when actually offline — navigations are NETWORK-FIRST (fresh code on every online
launch), hashed `/assets/*` are cache-first (immutable names), other same-origin statics
stale-while-revalidate, and **ZERO api/data caching**. WebSockets never reach the
fetch handler.

**The offline display:** balances were never stored (live Fulcrum getters), so the
`offline` store module persists TWO snapshots — `bal` (Dashboard totals) and `wbal`
(the per-wallet Wallet view) — each painted INSTANTLY on mount, overwritten when live
figures land, served when a fetch fails. Every PUSD amount is its DECIMAL STRING (the
serializer THROWS on BigInt); `offline.stale` is RUNTIME-ONLY (persist-omitted). The
global `OfflineBanner` states **"CURRENTLY OFFLINE!"** on `!navigator.onLine` or
`stale` — mounted in `App.vue` outside the scroll wrapper.

**The branding ruling (2026-12-18):** the app NAME renders as **"Nito Cash"** wherever
it is not a URL (browser title, og/twitter titles, the loading screen, Setup copy,
manifest `name` + `short_name` — Android's launcher label reads `short_name` — and the
poster's retypeset wordmark); every URL stays `nito.cash`.

---

## WHAT REMAINS (all owner-gated — confirm before starting)

1. **PQAI Phase 2 deposits** — when the owner calls it.
2. **The 2026-12-04 chipnet multi-wallet test mission** (WizardConnect NULLFAIL re-verify
   first) — `docs/SESSION-HANDOFF-2026-12-04-CHIPNET-WALLET-TESTING.md`.
3. **A mainnet multi6 envelope deployment** — DEFERRED FOR FUNDS (never start without the
   owner's GO + the funding).
4. **The Ledger physical device test** — the owner runs it.
5. **The standing deferrals** (the owner, 2026-12-16: "keep deferring"): i18n ×5 (until
   END OF SESSION), the naked-vault dev-content pass, the Aleo mainnet first run, the
   optional Cauldron golden fixture.
6. **The Concierge previews** (CashFusion, Persona registration, the Spend suites) — real
   features behind them, unprioritized.

---

## THE OPERATIONAL LANDMINES (the ones that bite)

- **rsync PER-DIR** — multi-source rsync flattens; a flattened sync made the box run stale
  code and nearly burned an acceptance.
- **Vitest output is ANSI/binary-noisy** — pipe through `sed "s/\x1b\[[0-9;]*m//g"` +
  `strings`/`grep -a`. `coverage.reportOnFailure` defaults FALSE (a failed suite silently
  suppresses the coverage report).
- **The Button STUB must declare + render its `label` PROP** — an undeclared-emits stub
  double-fires `@click.native` (the $emit AND the attrs fallthrough); count-sensitive
  tests call view methods directly.
- **`components-misc.spec.js` has its OWN local `mount` helper** that shadows VTU's —
  importing the VTU binding breaks the whole file's `$router` mocks; always use the
  file's helper.
- **The pool store's `state` is a SHARED LITERAL** — nested arrays are the same reference
  across store instances; tests assert on deltas. **persistedstate hydrate leaks across
  "fresh" pinia boots** via jsdom localStorage — `localStorage.removeItem('vuex')` in
  beforeEach.
- **CDP/puppeteer:** a returned reactive array is NOT an array (JSON.stringify in-page);
  BigInt cannot cross the evaluate boundary; a waitForFunction bound across an app reload
  throws 'detached Frame' — retry the wait; `pkill -f` matches your own ssh command (the
  bracket trick).
- **electrum-cash:** JSON-RPC errors RESOLVE as values (an unconfirmed `get_merkle` returns
  a truthy `{}`); raw-tx responses can be a BOXED String (typeof 'object' — pass straight
  to `hexToBin`); the electrum EMPTY-ADDRESS response is a truthy `{}` (Array.isArray);
  WSS is port 50004 (50002 is raw TCP, node-probes only).
- **libauth:** decoded outpoint hashes are ALREADY DISPLAY ORDER (never reverse);
  `sha256` is the hash OBJECT (`sha256.hash(...)`); `hexToBin` (NOT hexToBytes);
  P2SH32 locking = `aa20` + 64-hex + `87`; token categories are DISPLAY order on outputs.
- **Timing-marginal specs starve under parallel load** — the namecheap box is the clean
  gate box (`uptime` first); a post-run components-misc teardown trace there is the known
  environmental flake.
- **The suite is ~360s now** (the SLHDSA spec alone is 147s) — the old blocking
  `timeout 178` recipe kills it before the summary; run detached + poll. And ALWAYS gate
  the FINAL tree: a box run that started before a later edit synced passed while CI
  failed on a stale brand assertion (`Splash.spec.js` expected the old "Nito.cash") —
  sweep **tests/** on any rename.
- **Pinia persist subscriptions flush ASYNC** — `await nextTick()` before reading
  `localStorage` in persistence specs (the cauldron-store pattern).
- **The vuex-shim's `mapState` resolves through the GLOBAL facade, NOT `this.$store`**
  — component specs using mapState must boot a REAL store; a `$store` mock is ignored.
- **`getTokenBalance` returns NULL on error** (its own catch: an em-dash rather than a
  misleading 0) — offline fallbacks must treat the null as the failure signal, not
  just a throw.

## Conventions & Rules for Agents

- **No guessing** (rule 7 above). **Minimum-diff, logic-preserving edits.**
- Don't hand-edit generated/lock files (`pnpm-lock.yaml`, `src/compiled-icons/*`).
- Relative base path — the app serves from any sub-path (Vite `base: './'`).
- Stage explicit paths only (never `git add -A`); re-read `git status` before committing.

## The Archive

Every completed mission's full dossier — the pool generations (BN254 → BLS12-381 →
multi6 → the envelope), the ceremony records, the Cauldron/T-D/G2 arc, the Quantum Vault
build, the Ledger + Aleo integrations, the Vue3/M3/Concierge histories, every
2026-12 session record — lives in **`docs/AGENTS-ARCHIVE-2026-12.md`** (the per-topic
handoffs live in `docs/`). It is history: true when written, superseded now. **Do not
treat anything there as a work item.** The live state lives HERE.
