# ZANO / fUSD INTEGRATION RESEARCH — HANDOFF 2026-12-11 (NITO SESSION)

**Deliverable of the 2026-12-11 session. NO CODE was written this session (user order).**
This document is the session's only artifact: the "HOW can we integrate Zano" research,
the MUSD decision record, and the answers to the two standing questions. All external
facts below were fetched live from the cited URLs on 2026-12-11 (host curl, IPv4); all
repo facts cite file:line or commit.

## 0. THE USER'S SESSION ORDERS (verbatim effect)

1. **MUSD / Moria v2** — the user announced Moria v2 is READY, and we are READY to add
   MUSD as a **2nd Bitcoin Cash stablecoin option** — "whenever you're ready". This
   RESOLVES the pending "Coming Soon" decision in the roadmap (AGENTS.md:263-266 —
   MUSD was already the recommended pick; fUSD was the alternative under evaluation).
   NO MUSD code today; the work items are recorded in §1.
2. **MAIN TASK:** determine **HOW** we can integrate Zano (fUSD / Freedom Dollar).
3. **At session end: NO CODE — save this handoff for a future session.**

**ROUND 2 (same session, later — see §10 for the verified answers):**
4. **USDCx scope:** "we ONLY plan to offer USDCx on Aleo" — the wanted surfaces are
   **RECEIVE + SEND** (Aleo-native; the privacy lives on Aleo, per the quoted caveat).
5. **WalletConnect v2 must ship WITHOUT a dedicated library/package** — the user does NOT
   want any new packages specifically for WC v2. Feasibility verdict: **YES** (§10.2).
6. **MUSD v2** — "okay, we will add MUSD v2 in the next round of updates."
7. **Zano/fUSD:** NOT concerned with a BCH↔Zano rail; just support fUSD — **can we do it
   NATIVELY from our wallet, WITHOUT a 3rd-party extension?** User's pre-set rule: if not,
   we do NOT implement Zano at this time. Verdict: **NOT possible natively today → Zano is
   NOT implemented at this time** (§10.4).

## 1. THE STABLECOIN-RAIL STATE TODAY (the four assets)

| Rail | Asset | State | Source |
|---|---|---|---|
| BCH pool (shielded) | PUSD | The multi6 pool generation supports PUSD + **ANY fungible CashToken** + a BCH sentinel, one tree, category hidden in the note commitment (AGENTS.md:1194). Mainnet multi6 `depCategory` = the real PUSD `2469acc5…` (AGENTS.md, commit `c744fe2` tranche 4). PUSD itself is PARKED per the 2026-12-08 order. | repo |
| BCH (2nd stablecoin) | **MUSD (Moria)** | **USER GO: "we will add MUSD v2 in the next round of updates" (round-2 order).** Standing recommendation: same chain / same CashTokens standard as PUSD (AGENTS.md:263-266). moria.money's own meta description: "Moria is a stablecoin protocol for secure, oracle-based borrowing against BCH collateral with 100% transparency" (fetched 2026-12-11; the site is a JS SPA — content not readable server-side). Work items: pin the v2 MUSD **category ID + decimals**, the oracle/redemption path, then a `wallets.js` row + the multi6 pool acceptance (the pool is category-agnostic by design). | user order + moria.money |
| Aleo rail | USDCx | ADOPTED 2026-12-04 (commit `cf20309`); MetaMask v1 SHIPPED (`9e4a859` + `f246fea`) = the xReserve bridge SOURCE side only. Open milestones: Aleo account/view-key, xReserve bridging, client-side SnarkVM proving (AGENTS.md:267-272). UI today: `apps/web/src/lib/wallets.js:52` — USDCx under Naked Cash, status `'exploring'`. | repo |
| Zano rail | **fUSD (Freedom Dollar)** | **RESEARCHED THIS SESSION (this doc).** Not adopted; no code. | this doc |

## 2. THE TWO STANDING QUESTIONS — ANSWERED FROM THE RECORD

### 2.1 Why is Aleo/USDCx listed under "Naked" Cash?

- The 2×2 model defines the axes: `'nito'` = "shielded — sender, receiver & amount are
  hidden" via **our** Groth16 covenant pool; `'naked'` = "transparent — public on-chain";
  `'exploring'` = "under evaluation (e.g. a foreign-chain asset)" (`apps/web/src/lib/wallets.js:12-18`).
- USDCx was placed under **Naked Cash** at the model's introduction — commit `58099ab`
  (2026-10-21, "feat(wallet): 4-wallet UI"), with status `'exploring'` (verified via
  `git show 58099ab:apps/web/src/lib/wallets.js`). No commit has moved it since; the
  ADOPTION order (2026-12-04) postdates the placement by ~6 weeks.
- Why it fits "naked": our Nito privacy is OUR BCH pool — it can only hold BCH
  CashTokens, so a non-BCH asset cannot be shielded by us. And per our own research
  dossier: "USDCx is private ONLY on Aleo. Transactions involving USDCx on non-Aleo
  chains are not private by default" (`docs/USDCX-ALEO.md:24-26`). Anything we can wire
  today (MetaMask = EVM = transparent) is naked by default.
- **RESOLVED by the round-2 order (§0.4):** USDCx is offered **ONLY on Aleo** — the wanted
  surfaces are **RECEIVE + SEND**, i.e. Aleo-native (where the privacy actually lives).
  The MetaMask v1 door stays what AGENTS.md:269-272 says it is: the xReserve bridge's
  SOURCE side (USDC on Ethereum), never for holding/using USDCx. The remaining design
  question for the build session is only the taxonomy/placement of an Aleo-native panel
  (it is neither our-pool-shielded nor EVM-naked — same class of question as fUSD, §6).

### 2.2 Why do we need WalletConnect for Aleo?

**We don't — nothing in the record requires WalletConnect for Aleo.**
- WalletConnect v2 is noted in the roadmap for **mobile EVM-wallet reach** (MetaMask
  mobile, Trust — no desktop extension exists on phones), explicitly DEFERRED by the
  user's own 2026-12-04 order, slotted AFTER the ETH send flow, with CAIP namespaces
  `eip155` — i.e. it is about the **ETH side** (AGENTS.md:275-279;
  `docs/SESSION-HANDOFF-2026-12-04-CHIPNET-WALLET-TESTING.md:176-178`).
- The Aleo milestones are Aleo account/view-key support, xReserve bridging, client-side
  SnarkVM proving (AGENTS.md:271-272) — no WC anywhere.
- Aleo's own USDCx page lists the wallets that hold USDCx: **Alcove** (consumer app,
  iOS/Android), **Shield** (privacy-first Aleo wallet from Provable, mobile + Chrome),
  **Ledger** (via the Ledger Wallet app) — fetched live from `https://aleo.org/usdcx/`
  2026-12-11. MetaMask only ever serves the bridge's source side (USDC on Ethereum).
- If mobile Aleo-wallet reach is ever wanted via WC, whether Alcove/Shield expose a
  dApp-connect surface is UNVERIFIED — listed as an open item (§7).

## 3. ZANO — THE CHAIN (verified facts)

Sources: `https://zano.org/` (homepage, fetched 2026-12-11), `https://docs.zano.org/docs/learn/how-zano-works/`,
`https://docs.zano.org/docs/learn/what-is-zano/`, `https://docs.zano.org/docs/learn/frequently-asked-questions/`.

- **Private-by-default UTXO chain.** Five-layer privacy stack (zano.org homepage):
  stealth addresses (one-time output addresses); **d/v-CLSAG ring signatures**
  (peer-reviewed; hides sender via decoys); **Pedersen commitments + Bulletproofs+**
  (hides amounts); **Confidential Assets** (blinds the asset ID — observers can't tell
  ZANO from a stablecoin or wrapped BTC); **Zarcanum** (PoS with hidden staked amounts).
- **Consensus:** hybrid PoW (ProgPowZ) + PoS (Zarcanum); blocks ~1/minute; 100% of the
  block reward goes to the finder (docs how-zano-works).
- **Confidential Assets:** anyone can issue tokens with the same privacy as native ZANO
  (hidden addresses, amounts, asset type). fUSD, BTCX/ETHX/BCHX… are Confidential Assets.
- **Aliases:** on-chain `@username` registrations used for payments, dApp auth, identity.
- **Auditable wallets:** opt-in transparency — balance/history verifiable by anyone via a
  **tracking seed** (address:viewkey:timestamp), spending stays with the owner. (This is
  how fUSD publishes its reserves — §4.)
- **Wallets** (`https://zano.org/wallets`): official **Full Wallet** (full node, 20+ GB,
  staking), official **Mobile** (iOS/Android), **Lite Wallet** (beta; desktop; connects
  to a **remote node** — no full chain download); third-party **Freedom Wallet**
  (iOS/Android/desktop), **Edge**, **Bitcoin.com**, **Unstoppable**; **Cake Wallet**
  supports native ZANO (FAQ). (m24: Companion 1.3.3/1.3.4 for the extension.)
- **Node/RPC model** (docs `build/rpc-api/overview`): JSON-RPC 2.0 over HTTP; daemon
  (`zanod`, default :11211) + wallet (`simplewallet`, :11212) run as local processes.
- **Public nodes** (docs `build/public-nodes`): mainnet `http://37.27.100.59:10500/json_rpc`,
  testnet `http://37.27.100.59:10505/json_rpc` — **development tools only, plaintext
  HTTP, not for production**; the docs tell production services to run their own node.
- **Explorer + public REST API** (`https://explorer.zano.org/zano_api`): endpoint
  `https://explorer.zano.org/api/{method}/…` with `get_info`, `price?asset_id=`,
  `get_asset_supply?asset_id=` (**BROKEN today** — "Internal server error" for fUSD,
  "Server misconfiguration" on the path form — recorded as-is), `get_total_coins`
  (works: 15537682.56 ZANO), `get_blocks_details/{offset}/{count}`,
  `get_main_block_details/{hash}`, `get_tx_details/{tx_hash}`,
  `get_pool_txs_details`, and **`find_outs_in_recent_blocks?address={address}&viewkey={viewkey}&limit={limit}`**
  — a view-key output-scan primitive (privacy note: it takes an address+viewkey).
- **Deeplinks** (docs `build/deeplinks`): URI scheme
  `zano:action=send&address=…&amount=…&asset_id=…&comment=…` (BIP21-style handoff).
- **ZEL — Zano Execution Layer** (docs `build/zel/overview`): an EVM-compatible L1
  connected to Zano (Zano = confidential base layer, ZEL = public smart contracts, with
  a Zano↔ZEL bridge). **TESTNET ONLY — mainnet not live**; validators/bridge signers
  are team-managed. Not usable today.
- **Roadmap:** "Zenith" — a planned move to pure PoS with ~15-second blocks (blog post
  "Zenith: Zano's Move to Pure Proof of Stake" + Jul 2026 media coverage). Not live.
- Market snapshot (zano.org homepage stats JSON, 2026-12-11): ZANO 1-year change
  **-84.26%**; staked 67.83%, APY 2.49%; 8 whitelisted assets / 999 all assets.

## 4. fUSD — FREEDOM DOLLAR (the asset we'd integrate)

Sources: Zano FAQ (docs.zano.org `learn/frequently-asked-questions`), `https://www.freedomdollar.com/en/how-it-works`,
`https://www.freedomdollar.com/en/verify-reserves`, zano.org homepage stats JSON, Zano blog.

- **Asset ID (chain):** `86143388bd056a8f0bab669f78f14873fac8e2dd8d57898cdb725a2d5e2e4f8f`
  (identical in zano.org's stats JSON and freedomdollar.com's footer).
- **What it is (Zano FAQ, verbatim effect):** "fUSD (Freedom Dollar), the first private
  stablecoin launched on Zano… backed by Zano and overcollateralized… All the Zano that
  is swapped into fUSD goes straight to collateral reserves, and this amount is also
  being staked, increasing the reserve every day."
- **Mechanism (freedomdollar.com/how-it-works):** elastic supply — users swap ZANO →
  fUSD at the $1 target through the protocol (new fUSD minted 1:1 by value; reserves and
  supply rise together); fUSD ↔ ZANO redemption anytime; the peg is maintained by
  automatic market-making bots on the Zano DEX (mint-if-above-$1 / redeem-if-below
  arbitrage); the market-making node is open source
  (`https://github.com/freedomdollar/market-making-node`); positioning: no issuer
  blacklist/freeze function (their "fUSD vs USDT" page), "unfreezable, private,
  decentralized".
- **LIVE metrics (freedomdollar.com, server-rendered, "Last updated: 12/11/2026,
  12:18:48 AM"):** circulating **5.4M** fUSD; minted **12M**; public reserves
  **$3,020,588.26 = $1.911 × 1,581,006.54 ZANO**; "fUSD held $6,554,462";
  **COVERAGE RATIO 0.55x** — "Value backing circulating fUSD". ⚠️ **The site's own live
  counter shows the ZANO-collateral coverage at 0.55x — i.e. UNDER 1:1 by value today**
  (the "overcollateralized" claim was written at launch; ZANO's -84%/yr drew it down).
  The reserves are STAKED (~2.5% APR — matches the chain's 2.49% APY, §3).
- **Price TODAY (live-verified):** explorer API
  `https://explorer.zano.org/api/price?asset_id=86143388…` →
  `{"success":true,"data":{"name":"Freedom Dollar","usd":0.999332,"zano_price":0.52321…,
  "usd_24h_change":-0.0492…,"fiat_prices":{"usd":0.999332,"aed":3.67,"ars":1626.49,…}}}`
  (fetched 2026-12-11). This is a working read-only price endpoint for our app.
- **Reserve verification:** freedomdollar.com publishes a **view-only tracking seed**
  (auditable-wallet restore string `address:viewkey:timestamp`,
  `aZxbBFeEHN3bKH9rWC2ZawUByTNkC5At42PCJpcNYUszCudjaWVP5XSLcPuPAQWcqo7mbjfv98Wq38Mstddu5aAQUhRjtehuAoN:c30679d04138975093fcdc69cbd277d65f8b75b3f6522a7ae55ce761e97ae802:1745476991`)
  restorable in the official wallet — anyone can audit the reserve balance on-chain.
- **Utility/ecosystem:** load fUSD to a **Zebec Mastercard** (blog m12, Sept 2025);
  **ZanoZon** private shopping with ZANO+fUSD (blog m11, Aug 2025); **Zano Trade DEX**
  (private swaps via Ionic Swaps; REST API at `https://api.trade.zano.org/` per docs
  `build/zano-trade-api/overview`); **Freedom Swap** (`https://freedomswap.com/` —
  "Swap ZANO, fUSD and supported crypto across Zano, Ethereum and Tron").
- **⚠️ THE SEPTEMBER 2026 INCIDENT (mandatory due diligence).** From Zano's own blog
  (Monthly Update #24, Nov 5, 2026: `https://blog.zano.org/zano-monthly-project-update-24-september-october-2026/`):
  - **Gateway Addresses** (an account-model, transparent-at-the-gateway address class
    for services, shipped with **Hard Fork 6 in August 2026**) had a missing asset-ID
    verification; an attacker minted **illicit $ZANO and $fUSD** from ~Aug 29, 2026.
  - Discovered **Sept 25, 2026**; emergency release v2.2.3.600 on **Sept 27** activated
    **HF7 and ROLLED THE CHAIN BACK to block 3,833,000** (the HF6 activation height),
    erasing the illicit supply. Team states no user funds or privacy were compromised
    and spend keys were safe.
  - **Gateway Addresses remain DISABLED until an independent audit is complete.**
  - Post-incident (blog "Zano's Path Forward", Nov 12, 2026): the chain has been stable
    since Sept 27 and "every service and exchange has reopened ZANO and fUSD deposits
    and withdrawals".
  - **Consequences for any Nito integration:** (1) any wallet restore must treat block
    3,833,000 (2026-09-27 restart) as the chain's effective history floor — pre-restart
    history is from the abandoned fork; (2) do NOT build on Gateway Addresses (disabled);
    (3) the incident + 0.55x coverage must be reflected honestly in product framing.
- **Access/liquidity today (blog m24):** buying ZANO is CEX-centric and narrowing —
  CoinEx announced wind-down Sept 15, 2026 (trading stopped Sept 29; withdrawal
  deadline **Dec 22, 2026**). A **THORChain** integration is the team's stated
  permissionless-access route but is FUTURE and gated on the Gateway Addresses audit
  (THORChain cannot verify Zano's hidden balances today).

## 5. THE BCH ↔ ZANO RAILS (how value moves between our chain and theirs)

> **ROUND-2 ORDER (§0.7): "WE ARE NOT CONCERNED WITH A BCH<=>ZANO RAIL AT THIS TIME —
> WE JUST WANT TO SUPPORT fUSD."** This section is kept as research archive only.

- **Confidential Layer** (Zano FAQ, "Can I bridge assets like BTC or ETH to Zano?"):
  a protocol **built on the Bridgeless L1 blockchain** enabling "decentralized,
  non-custodial bridging" that moves "assets like **BTC, BCH**, and EVM tokens" into
  Zano; you receive a wrapped Confidential Asset "trustlessly pegged 1:1", secured by
  a validator network — **no custodian** (their explicit WBTC contrast); unwrap anytime
  by sending the wrapped coins back to the protocol, **no KYC**; fee **0.1%** + tx fees.
- **BCHX — wrapped BCH — EXISTS ON ZANO TODAY** (zano.org homepage stats JSON,
  2026-12-11): asset_id `3de9ad7243afa49e0ade6839e97a9f10a527c4958ece2fc9cb1b87a44032167d`,
  name "BCHX", type "Wrapped asset", supply **27.64331547 BCH** (plus BTCX 8.92 BTC,
  ETHX 21.28 ETH, BNBX, SOLX, TONX). Small — but the rail is live.
- **Wrapped Zano (WZANO):** ERC-20 on Ethereum, **custodial** 1:1 (team custodial wallet
  + proof-of-assets page), wrap from any official client, unwrap via MetaMask connect
  (`https://wrapped.zano.org/`).
- **Freedom Swap:** Zano ↔ fUSD ↔ crypto across **Zano, Ethereum and Tron** (frontend at
  freedomswap.com; its /docs is a JS SPA — content unverified, open item §7).
- **ZEL bridge:** Zano↔ZEL exists but ZEL is testnet-only (§3) — unusable.

## 6. THE "HOW" — INTEGRATION OPTIONS (research archive; the round-2 verdict is §10.4)

> **ROUND-2 OUTCOME:** the user's constraint — fUSD natively, WITHOUT a 3rd-party
> extension — is NOT achievable today, so **Zano is not implemented at this time**
> (§10.4). Options A–C below survive only as the re-open paths.

Our hard constraints (repo): client-side SPA, **no backend server** (AGENTS.md project
overview), keys stay local, 4-wallet model, 100% Tailwind/M3, tests+coverage ratchet.

### Option A — Zano Companion connect (the MetaMask-pattern; smallest first step)
- **The pieces exist:** `zano_web3` is a TypeScript npm package (latest **10.3.0**, 82
  versions; registry.npmjs.org, fetched 2026-12-11) — "a TypeScript library for
  interacting with the ZanoWallet extension in the browser. It allows you to connect to
  a user's ZanoWallet, handle authentication, and manage wallet credentials"
  (npm + `https://github.com/hyle-team/zano_web3`). The **Zano Companion** is the
  Chrome extension (Chrome Web Store; v1.3.3 2026-10-14 / 1.3.4 2026-10-26; the blog
  notes it moved to the stable zano_web3 10.3.0 SDK). Web API surface per the README:
  `import ZanoWallet from 'zano_web3/web'`, `new ZanoWallet()`, `await zanoWallet.getWallet()`,
  typed errors (`ZANO_WALLET_NOT_AVAILABLE`).
- **The pattern:** mirrors our shipped MetaMask module exactly (`src/store/modules/metamask.js`
  — session-only, never persisted; detection → connect → live session; Settings →
  Wallet → CONNECT ZANO row + a 'Connect your wallet' modal row). The extension signs;
  **we never touch keys** — consistent with the no-backend, keys-local architecture.
- **Surfaces it lights up:** fUSD balance (by asset ID) + ZANO balance, alias/address
  display, send via the extension (deeplink `zano:action=send&asset_id=fUSD…` as the
  mobile/other-wallet handoff), price card via the explorer API (live-verified, §4).
- **Open items before building:** the web API's full method list (the README documents
  mostly the *server* API — the extension-side methods beyond `getWallet` need pinning
  from the SDK types / Companion docs); extension availability + minimum Chrome version;
  testnet config + whether fUSD exists on testnet (§7).

### Option B — Full client-side Zano wallet (the sovereign path; heavy)
- Zano is CryptoNote-lineage (address + view key + spend key; tracking seeds = view-key
  wallets; ring signatures with decoy selection; Bulletproofs+ range proofs; encrypted
  amounts and blinded asset IDs). A browser wallet needs: key derivation, view-key chain
  scanning, ring-sig tx construction, and a reachable HTTPS daemon RPC. The only public
  node is a **dev-only plaintext-HTTP endpoint** (§3) — production would require us to
  host a node/relayer = **a backend**, which violates the architecture (or a
  prover.nito.cash-style infra Worker, which is a new trust surface).
- **No JS/wasm light-wallet library exists in Zano's official library list** (docs
  `build/libraries/overview`: the TS lib is extension-glue; the others are C++/Dart
  native mobile libs + a mining-pool util). The Lite Wallet is a remote-node *desktop
  app*, not a reusable lib.
- **Feasibility: LOW today.** Revisit if Zano ships a light-client stack (or a wasm
  wallet core). Note the explorer's `find_outs_in_recent_blocks?address&viewkey` scan
  primitive (§3) — interesting for read-only tracking (e.g. following the fUSD reserve
  auditable wallet) but NOT a wallet scan, and it ships a viewkey to a third party.

### Option C — Bridge/exposure-first (no Zano wallet in the app at all)
- Use the rails of §5 to expose fUSD as an **external asset**: price card (explorer
  API), educational/integration surface, and handoffs — `zano:` deeplinks for
  receive/send requests into the user's own Zano wallet (official/Freedom/Edge/
  Bitcoin.com/Unstoppable), plus optionally a BCH→BCHX wrap entry (Confidential Layer
  frontend) and Zano Trade/Freedom Swap links for fUSD acquisition.
- Honest product copy required: fUSD is ZANO-collateral (0.55x coverage today), private
  ON Zano only; the bridge is non-custodial (validator network, 0.1%) — the fUSD asset
  itself is protocol-issued, not custodial-USD-backed (contrast with USDCx's Circle
  1:1). This is the cheapest honest v1.
- In the 4-wallet model this lands as a Naked Cash `'exploring'` row promotion or an
  "external rail" card — the taxonomy question from §2.1 applies.

### Option D — ZEL/EVM side — **NOT AVAILABLE** (testnet-only, §3). Out.

### Sequencing suggestion (for the future session to confirm; nothing committed today)
**A** (Companion connect, mirroring MetaMask v1 — the proven pattern) → explorer-API
price/asset surface → **C** deeplink handoffs for the other wallets → **B** only if a
real light-client stack appears. Any build follows the house discipline: testnet
acceptance first (Zano testnet: public node + explorer + faucet — docs
`build/testnet-resources`), pre-flight the lockfile regen on the apecsdev VM
(`zano_web3` would be a NEW dependency — frozen-lockfile + allowBuilds rules apply),
tests+coverage with the feature, 100% Tailwind/M3 UI.

## 7. OPEN FACTS TO VERIFY NEXT SESSION (the checklist)

**Zano items 1–6 are RE-OPEN-CONDITIONALS ONLY** (per the round-2 verdict, §10.4 — skip
them unless Zano is ever re-opened):

1. **zano_web3 WEB API method surface** (connect/auth/transfer/balance) — from the SDK
   types (npm tarball) and the Companion docs (docs.zano.org `build/zano-companion/*`;
   the `/overview` path 404s — find the real index). Also: is there an event API
   (accountsChanged-alike)? Session persistence? Firefox support?
2. **Extension availability:** Zano Companion on the Chrome Web Store (version, rating,
   install count), minimum Chrome version.
3. **fUSD swap protocol mechanics:** freedomswap.com/docs (JS SPA — render it), the
   white paper (freedomdollar.com links one), mint/redeem fees, and fUSD's registered
   metadata (decimal_point) via `get_asset_info`/explorer once `get_asset_supply` is
   fixed upstream.
4. **Confidential Layer BCH→BCHX flow:** the actual frontend/API for wrapping BCH
   (Bridgeless L1), fees/timing, and BCHX pair liquidity on Zano Trade — needed for any
   Option-C productization.
5. **Zano testnet:** faucet (docs `build/testnet-resources/testnet-builds`), testnet
   explorer (`testnet.explorer.zano.org`), Companion testnet config; whether a testnet
   fUSD analog exists (asset IDs will differ — pin them).
6. **Chain-restart discipline:** treat block **3,833,000** / 2026-09-27 as the history
   floor for any restore; confirm current HF status (HF7 live; Gateway disabled pending
   audit — recheck the audit status before building anything service-side).

**ACTIVE items (the real next-session checklist):**

7. **MUSD v2 (moria.money):** render the SPA (portable Chrome on the apecsdev VM or
   their docs), pin the v2 category ID + decimals + oracle/redemption path; then the
   `wallets.js` row (2nd BCH stablecoin — the user GO, §0.6) + the multi6-pool test
   (the pool is category-agnostic: AGENTS.md:1194). **Next round of updates** per the
   user (round 2).
8. **Aleo (USDCx receive+send, §10.1):** pin the Aleo account derivation scheme
   (private key → view key → address), the credits/token program + client-side SnarkVM
   proving options (wasm/SDK availability WITHOUT new packages? — the same question WC
   was asked in §10.2, now for SnarkVM; if a package is required, that is a user
   decision), and the USDCx program ID on mainnet; the aleo.org-listed wallets
   (Alcove/Shield/Ledger) remain the reference.
9. **WC v2 (when ordered, §10.2):** confirm the live relay's DID-JWT acceptance vs the
   spec, interop-test against MetaMask mobile/Trust, and design the pairing UX.
   ZERO new packages (user order).

## 8. DO-NOTs (recorded)

- **No server-side custody** of Zano keys anywhere — the app has no backend (AGENTS.md).
- Do **not** build on the public dev node (plaintext HTTP, explicitly not production).
- Do **not** integrate Gateway Addresses (disabled pending the independent audit).
- Do **not** touch ZEL (testnet-only).
- Do **not** copy fUSD's "overcollateralized" claim — the live counter reads 0.55x.
- **DO NOT IMPLEMENT ZANO AT THIS TIME** (the round-2 verdict, §10.4) — re-open only per
  the §10.4 conditions.
- **NO new packages for WalletConnect v2** (user order, §0.5) — if/when WC v2 is ordered,
  it ships as a hand-rolled protocol module over the in-tree @noble/* primitives (§10.2).
- **No code this session** (user order) — this doc is the only artifact.

## 10. ROUND 2 — THE NEW ORDERS + THE VERIFIED ANSWERS (2026-12-11, same session)

*(Note: §11 is the consolidated source index covering both rounds.)*

### 10.1 USDCx: Aleo-ONLY, RECEIVE + SEND (scope recorded; no code today)

The user confirmed the framing ("USDCx is private ONLY on Aleo") and set the scope: we offer
USDCx **on Aleo only**, as a **RECEIVE + SEND** option. What that means against the recorded
milestones (AGENTS.md:271-272 — unchanged, now with explicit scope):
- **RECEIVE** = an Aleo account/address in our wallet (Aleo account + view-key support; the
  aleo.org/usdcx page lists the current USDCx-holding wallets: Alcove, Shield, Ledger — §2.2).
- **SEND** = a USDCx record transfer = client-side SnarkVM program execution + proof
  (the "client-side SnarkVM proving" milestone).
No Aleo code exists in the repo today; this is the next Aleo build session's mission spec.

### 10.2 WalletConnect v2 WITHOUT a dedicated library/package — YES, POSSIBLE

User constraint: NO new packages specifically for WC v2. Verified feasibility (all sources
fetched 2026-12-11):

**Every crypto primitive WC v2 needs is already in our tree** — the same @noble family the
official SDK itself uses. From the OFFICIAL specs (github.com/WalletConnect/walletconnect-specs,
`docs/specs/clients/core/`):
- **crypto-keys.md**: Ed25519 (authentication keypairs), Curve25519/**X25519** (ephemeral
  encryption + Diffie-Hellman), **HKDF** (symmetric key derivation from the DH secret),
  **ChaCha20-Poly1305** (message encryption), **SHA-256** (topic hashing).
- **crypto-envelopes.md**: Type 0 (`tp+iv+sealbox`) and Type 1 (`tp+pk+iv+sb`) envelopes,
  ChaCha20-Poly1305, 12-byte IV, 16-byte tag.
- **crypto-authentication.md**: DID-JWT, alg **EdDSA (Ed25519)**, did:key `iss`,
  act/iat/exp/iss/aud/sub claims, base64url.
- **pairing-uri.md**: `wc:<topic>@2?symKey=…&methods=[wc_sessionPropose]&relay-protocol=irn&expiryTimestamp=…`
  (EIP-1328 schema).
- **relay-server-rpc.md**: plain JSON-RPC over wss — `irn_publish` / `irn_batchPublish` /
  `irn_subscribe` / `irn_batchSubscribe` / `irn_unsubscribe` / `irn_subscription`.

In-tree coverage (`apps/web/package.json`): `@noble/curves ^2.4.0` (x25519 + ed25519),
`@noble/hashes ^2.4.0` (sha256/hkdf/hmac), `@noble/ciphers ^2.1.1` (chacha20poly1305),
`@noble/secp256k1 ^2.3.0`, `@bitauth/libauth` — plus native WebSocket/WebCrypto/JSON.
(The official `@walletconnect/crypto@1.1.0` deps are exactly `@noble/hashes + @noble/ciphers`;
`@walletconnect/relay-auth@1.1.0` deps are `@noble/curves + @noble/hashes` — verified via
registry.npmjs.org. We would use OUR noble versions, not add theirs.)

**What we would hand-roll** (precedent: the in-repo hand-rolled `src/lib/nostr/` stack —
canonical event id + BIP-340 schnorr `event.js`, official NIP-44 v2 padding `nip44.js`,
NIP-59 gift wrap `nip59.js`, wss relay client `relay.js`):
1. a wss relay client (JSON-RPC publish/subscribe + the DID-JWT auth),
2. pairing URI generation + the pairing settle handshake,
3. the envelope codec (type 0/1, x25519+HKDF keys, chacha20-poly1305),
4. the Sign-client session lifecycle (wc_sessionPropose → settle; ping/extend/events),
5. request/response for the methods we need (eip155: eth_sendTransaction / personal_sign …).
Open items when ordered: confirm the live relay's current DID-JWT acceptance against the
spec, interop-test against real wallets (MetaMask mobile, Trust), and the session-persist
UX (QR/pairing copy). NOTE: WC v2 remains DEFERRED per the standing 2026-12-04 order and
slots AFTER the ETH send flow (AGENTS.md:275-279) — this section is the feasibility record
only; zero packages confirmed possible.

### 10.3 MUSD v2 — "we will add MUSD v2 in the next round of updates" (recorded)

Timing confirmed by the user (round 2). Work items unchanged from §1.

### 10.4 ZANO VERDICT — NOT natively possible today → NOT IMPLEMENTED AT THIS TIME

The user's question: can we support fUSD NATIVELY from our wallet, WITHOUT a 3rd-party
extension? **Verified answer: NO — not today.** Therefore, per the user's pre-set rule,
**we do NOT implement Zano at this time.** The evidence (all fetched 2026-12-11):

1. **No browser-native wallet library exists.** The complete hyle-team GitHub org listing
   (41 repos, via api.github.com): the C++ core (`zano`), the browser extension
   (`zano-extension`), the extension-glue TS lib (`zano_web3`), the C++ mobile wallet lib
   (`zano_native_lib`), a Dart/Flutter plugin, a react-native wrapper, and `zano-utils-js`
   ("helpers and tools for JS developers" — bn.js/elliptic/keccak utilities, NOT wallet
   crypto), plus mining pools/explorers/docs. **No JS/wasm wallet core anywhere.**
2. **Zano's own flagship web app does not do it natively either:** `zano_trade_frontend`
   (the source of trade.zano.org, package "zano-p2p") depends on `zano_web3 ^10.3.0` —
   their official web DEX signs through the Companion extension.
3. **No usable public transport for a browser wallet:** the only public node is a dev-only
   plaintext-HTTP daemon (docs public-nodes — "not meant for production"); the explorer API
   is read-only with no broadcast method (§3). A native wallet would need an HTTPS RPC we
   would have to host ourselves = a backend — violating the no-backend architecture.
4. **The wallet crypto has no portable implementation to vendor:** stealth-address
   scanning with the view key, d/v-CLSAG ring signatures, Bulletproofs+ range proofs,
   blinded asset IDs — the C++ core is the only reference; an emscripten port of
   `zano_native_lib` would be a new, unproven engineering project.
5. The Lite Wallet is a remote-node **desktop app** (zano.org/wallets), not a reusable JS lib.

**Re-open conditions (any one):** (i) Zano ships an official JS/wasm light-wallet library;
(ii) the user ever accepts the Companion-extension path (§6 Option A — the MetaMask
pattern, fully buildable today); (iii) a hosted-infra model is ever approved. Until then:
no Zano in the app; the fUSD research stays archived in this doc.

### 10.5 Round-2 source additions (fetched 2026-12-11)

- https://api.github.com/orgs/hyle-team/repos (complete org listing) ·
  https://raw.githubusercontent.com/hyle-team/zano_trade_frontend/master/package.json
  (deps: `zano_web3 ^10.3.0`) · https://raw.githubusercontent.com/hyle-team/zano-utils-js/master/package.json
- https://registry.npmjs.org/@walletconnect/{crypto@1.1.0, relay-auth@1.1.0, core@2.26.1,
  relay-api, jsonrpc-utils} (dependency graphs)
- github.com/WalletConnect/walletconnect-specs — docs/specs/clients/core/{crypto-keys,
  crypto-envelopes, crypto-authentication, pairing-uri, pairing-methods}.md and
  docs/specs/servers/relay/relay-server-rpc.md (raw fetches)
- apps/web/package.json:19-49 (the in-tree @noble/* + libauth coverage)

## 11. SOURCE INDEX (all fetched live 2026-12-11 from this host)

- https://zano.org/ (homepage + stats JSON) · https://zano.org/wallets
- https://docs.zano.org/docs/learn/how-zano-works/ · …/learn/what-is-zano/ ·
  …/learn/frequently-asked-questions/
- https://docs.zano.org/docs/build/rpc-api/overview/ · …/build/public-nodes/ ·
  …/build/confidential-assets/overview/ · …/build/libraries/overview/ ·
  …/build/zel/overview/ · …/build/deeplinks · …/build/zano-trade-api/overview/
- https://explorer.zano.org/zano_api (+ live API calls: price, get_total_coins,
  get_asset_supply [broken])
- https://blog.zano.org/zano-monthly-project-update-24-september-october-2026/ ·
  https://blog.zano.org/gateway-addresses-are-coming-the-game-changer-for-zano-adoption/ ·
  https://blog.zano.org/the-path-to-better-accessibility-and-liquidity-for-zano/
- https://www.freedomdollar.com/en/how-it-works · …/en/verify-reserves
- https://freedomswap.com/ · https://wrapped.zano.org/
- https://registry.npmjs.org/zano_web3 (v10.3.0) ·
  https://raw.githubusercontent.com/hyle-team/zano_web3/master/README.md
- https://aleo.org/usdcx/ (USDCx wallets: Alcove, Shield, Ledger)
- https://moria.money (meta description only — JS SPA)
- Repo: AGENTS.md:258-279, 1194 · apps/web/src/lib/wallets.js:12-18,52 ·
  docs/USDCX-ALEO.md · docs/SESSION-HANDOFF-2026-12-04-CHIPNET-WALLET-TESTING.md ·
  commits 58099ab, 9e4a859, cf20309, f246fea, c744fe2

---

## 12. ROUND 3 — THE BUILD ORDERS + THE FINAL VERDICTS (2026-12-11, same session)

### 12.1 The round-3 orders (verbatim effect)

1. **USDCx is Aleo-ONLY** — RECEIVE + SEND surfaces; "I don't mind adding new
   SnarkVM packages, but let's review them 1st."
2. **WalletConnect v2: implement WITHOUT a dedicated package — proceed.**
3. **MUSD in the RECEIVE options, same as USDCx — order: PUSD, MUSD, USDCx.**
4. **Zano/fUSD:** can we extend `prover.nito.cash`? If not and there are NO
   WEB-MOBILE (not Desktop browser) alternatives → **drop it entirely**. If
   extensible → list as Coming Soon. (And: "don't we have prover.nito.cash?" —
   see 12.4.)
5. **MUSD v2** — confirmed "next round of updates".

### 12.2 The SnarkVM/Aleo package REVIEW (for the USDCx receive+send build)

All facts from registry.npmjs.org + the packages' own metadata, fetched
2026-12-11. Provable = the Aleo company (aleo.org/usdcx lists Shield as
"from Provable") — this is the OFFICIAL first-party stack:

| Package | Latest | Published | Deps | Purpose |
|---|---|---|---|---|
| `@provablehq/wasm` | 0.13.2 | 2026-12-06 | **none** | "SnarkVM WASM binaries with javascript bindings" — the proving core. |
| `@provablehq/sdk` | 0.13.2 | 2026-12-06 | mime, comlink, core-js, **@scure/base** (already in-tree), @provablehq/wasm, xmlhttprequest-ssl, @serenity-kit/noble-sodium | "low level tools… re-exports core protocol objects from SnarkVM via wasm… build wallets… entirely in JS/TS". |
| `@provablehq/veil-core` (Veil) | — | — | — | The NEW higher-level toolkit: "Viem-like clients, actions, transports" for browser/mobile dapps. |
| `@provablehq/veil-aleo-sdk` | 0.17.2 | — | — | "Local signing and proving for the Veil Aleo SDK, backed by the Provable SDK." |
| `@provablehq/veil-aleo-wallet-adapter` | — | — | — | "Build Aleo browser and mobile dapps using a viem-like interface." |
| `@provablehq/aleo-wallet-standard` | 1.6.0 | 2026-10-27 | eventemitter3, @provablehq/aleo-types | "TypeScript type definitions and interfaces for Aleo wallets (StandardWallet interface is **experimental/work-in-progress**)" — the dApp↔wallet surface (how Alcove/Shield/Ledger expose themselves). |
| `@provablehq/aleo-wallet-adapter-shield` | 1.6.0 | — | — | The Shield wallet adapter. |
| `@ledgerhq/coin-aleo` / `device-signer-kit-aleo` | 2.13.0 / 0.4.1 | — | — | The Ledger hardware path (matches aleo.org's Ledger listing). |

**Recommendation for the Aleo session (the review verdict):** the official
`@provablehq/wasm` + `@provablehq/sdk` are the candidates (low-level,
keys-local, client-side proving — matches our no-backend architecture);
consider `veil-core` + the wallet adapter as the ergonomic layer IF the bundle
cost is acceptable. The FINAL review happens at install time on the VM: pin
the wasm's ACTUAL byte size, audit the legacy `xmlhttprequest-ssl`/`core-js`
deps (Node-era packaging — confirm they never load in the browser bundle), and
regen the lockfile frozen. The build needs: account derivation (private key →
view key → address) + record scanning for **RECEIVE**, and SnarkVM program
execution/proving for **SEND** (§10.1). No Aleo code exists in the repo yet —
this is the next Aleo session's mission, spec'd.

### 12.3 WC v2 WITHOUT packages — PROCEEDED; the foundation is BUILT

**Shipped this session (41/41 spec tests passing locally; the full VM suite +
build VERIFIED GREEN — see 12.6; commits `3e16d5c` + `86840aa`):**
- `apps/web/src/lib/wc2/crypto.js` — the envelope codec pinned BYTE-FOR-BYTE
  against the DEPLOYED SDK (@walletconnect/utils@2.26.1 + relay-auth@1.1.0
  tarballs, fetched + inspected today): chacha20poly1305 envelopes, type
  0/1/2 (the type byte is the ASCII DIGIT — an SDK quirk), x25519+HKDF
  (salt=undefined, info=undefined, 32B) key derivation, sha256 topics,
  Ed25519 DID-JWT + did:key (K36 multicodec — 'K36' IS the base58btc of
  [0xed, 0x01], verified). ZERO new packages: @noble/ciphers, @noble/hashes,
  @noble/curves, @scure/base — all already in-tree (the same library family
  the official SDK itself uses).
- `apps/web/src/lib/wc2/pairing.js` — the EIP-1328 pairing URI, byte-compatible
  with utils formatUri (alphabetically sorted params; `methods` comma-joined);
  createPairing (random symKey → sha256 topic).
- `apps/web/src/lib/wc2/relay.js` — the wss JSON-RPC relay client (irn_publish
  / irn_subscribe / irn_subscription routing / irn_unsubscribe; 19-digit ids;
  auth+ua+projectId URL params per formatRelayRpcUrl; transport-injectable for
  tests — the src/lib/nostr/relay.js pattern).
- Specs: `tests/unit/wc2-crypto.spec.js` (incl. the official spec's own
  DID-JWT sample as a format oracle), `tests/unit/wc2-pairing-relay.spec.js`
  (MockWebSocket JSON-RPC contract), `tests/unit/receive-assets.spec.js` (12.5).

**The SignClient IS included in this session's build** (`wc2/sign.js`): the
full dApp-side connect flow per session-proposal.md (propose → responder key →
derived session topic → settle → ACK) + wc_sessionRequest / wc_sessionPing /
wc_sessionDelete with the IRN ttl/tags from rpc-methods.md — pinned by
`wc2-sign.spec.js` (a protocol-level scripted-wallet simulation).

**The next WC v2 increment (recorded):** the store module + QR pairing UI
(the metamask.js pattern — session-only, never persisted), a FREE WalletConnect
Cloud projectId (cloud.walletconnect.com — the current relay infra expects
one; whether it connects without one is UNVERIFIED), and LIVE interop (scan
the pairing QR with MetaMask mobile — needs a phone; the codec is SDK-pinned
so risk is bounded to protocol details).

### 12.4 The FINAL Zano verdict — DROPPED ENTIRELY (the owner's round-3 rule)

1. **Can `prover.nito.cash` be extended for Zano? NO.** `prover.nito.cash` IS
   ours — it is the Cloudflare Worker (`workers/prover`) that serves OUR
   proving assets (zkey/wasm) with CORS for the client-side provers, plus the
   release mirror. It is a static-asset server. A Zano wallet needs a FULL
   Zano daemon (C++, 20+ GB chain) + the wallet stack (view-key scanning,
   d/v-CLSAG ring signatures, Bulletproofs+) — impossible on a Cloudflare
   Worker, and hosting one anywhere = the hosted-backend model the
   no-backend architecture forbids. The owner's own read is correct: "this
   sounds like MUCH MORE THAN our prover.nito.cash can handle" — confirmed.
2. **Are there WEB-MOBILE alternatives? NO.** The Companion extension is
   desktop-Chrome-only (mobile browsers have no extensions); **no Zano mobile
   wallet supports WalletConnect** (checked 2026-12-11: zano.org/wallets, the
   Zano docs + blog, the zano_web3 + zano-extension READMEs, and
   freedomwallet.com — zero WalletConnect/dApp-connect mentions anywhere);
   the `zano:` deeplink scheme merely hands off to their native apps.
3. **Therefore, per the owner's rule: Zano/fUSD is DROPPED ENTIRELY.** No
   Coming Soon, no row, nothing. Re-open only if Zano ships an official
   JS/wasm wallet core AND a web-mobile connect surface (12.4.2 would have to
   change chain-wide).

### 12.5 MUSD + USDCx in the RECEIVE options — BUILT (owner order: PUSD, MUSD, USDCx)

- `apps/web/src/views/Receive.vue` gained the M3 segmented-rail picker
  (the existing `Tabs` component): **PUSD → MUSD → USDCx** in exactly that
  order. PUSD + MUSD are BCH CashTokens riding the SAME address — the QR,
  address display, and copy-link behavior are unchanged for both (only the
  note text names the right token). **USDCx shows the honest not-yet state**
  ("COMING SOON" + the Aleo explanation, no address surfaces) until the Aleo
  account build (12.2) lands.
- Pinned by `tests/unit/receive-assets.spec.js` (5 tests: the exact tab
  order, the shared-address behavior, the MUSD note, the USDCx empty state,
  and the copy action).
- MUSD's chain-side recognition (category ID pin, balance labeling) is the
  "next round of updates" work (12.1.5 + §1) — the receive surface ships now.

### 12.6 Verification — GREEN (the honest record, updated at session end)

- First VM attempt: a NICED 2-worker full-suite run while the other team's
  multi6 browser acceptance was LIVE (load ~13/4 CPUs) — **7 files / 13
  tests failed, ALL CPU-starvation flakes**: identical file checksums VM↔dev
  host, and every one of the 5 affected non-multi6 spec files passed 109/109
  locally with the same code (the timing-marginal specs the AGENTS itself
  warns about + the heavy multi6 VM-gate tests). The multi6 failures belong
  to the other team's WIP specs under load, not to this session's files.
- Clean re-run on the quiet VM: **112 files / 1017 tests PASSED ·
  coverage 89.53% statements / 91.94% lines (above the 88.9% ratchet) ·
  `vite build` clean (2020 modules, 10.51s)**.
- Committed: `3e16d5c` (the Receive picker + its 5-test spec) and `86840aa`
  (the wc2 protocol core: crypto/pairing/relay/sign + the 3 wc2 specs, 41
  tests total across this session's four new spec files).

### 12.7 Round-3 source additions (fetched 2026-12-11)

- registry.npmjs.org: `@provablehq/{wasm@0.13.2, sdk@0.13.2,
  aleo-wallet-standard@1.6.0, aleo-wallet-adapter-shield@1.6.0,
  veil-aleo-sdk@0.17.2}`, `@walletconnect/utils@2.26.1` (tarball, envelope
  codec), `@walletconnect/relay-auth@1.1.0` (tarball, DID-JWT codec).
- npm search: "aleo" / "snarkvm" / "provable" (the package landscape).
- github.com/WalletConnect/walletconnect-specs: relay-server-rpc.md,
  relay-server-api.md, crypto-{keys,envelopes,authentication}.md,
  pairing-{uri,methods}.md, docs/specs/clients/sign (listing).
- VM live state: `ps` on apecsdev (the other team's m6 acceptance + pq-pool
  prover + fusion-coord players), /tmp/m6-demo.log (an ERR_AMBIGUOUS_MODULE_
  SYNTAX crash from an earlier attempt of theirs — their business, untouched).


---

## 13. THE ALEO/USDCx INTEGRATION — PHASE 1 SHIPPED (2026-12-11, the follow-up session)

The owner approved the packages ("you are approved to add the new packages")
and ordered the USDCx integration to proceed. PHASE 1 — the Aleo ACCOUNT +
the RECEIVE surface — is the session's build; the SEND path (transfer_private
with freezelist proofs) is spec'd below for the next Aleo session.

### 13.1 The packages (installed, pinned, reviewed at install time per 12.2)

- `@provablehq/wasm@0.13.2` (EXACT pin) — the SnarkVM wasm (21.8 MB per
  network; the browser entry runs a TOP-LEVEL-AWAIT init that fetches it via
  `new URL("aleo_wasm.wasm", import.meta.url)`).
- `@provablehq/sdk@0.13.2` (EXACT pin) — the low-level toolkit over it:
  Account/keys, RecordScanner, AleoNetworkClient, ProgramManager. Its
  browser entry re-exports from `@provablehq/wasm/mainnet.js` (the DEFAULT
  package entry is the TESTNET build — the explicit subpath is REQUIRED).
- Install-time review verdict (the 12.2 checklist, executed): the legacy
  `xmlhttprequest-ssl` + `node:fs` deps live ONLY in the node entry (grep-
  verified absent from browser.js — they never enter the browser bundle);
  `core-js/proposals/json-parse-with-source.js` is the only core-js import
  in the browser path (a single proposal polyfill, acceptable);
  `@serenity-kit/noble-sodium` = the CryptoBox sealing for scanner
  registration. Lockfile regenerated on the VM (pnpm 11.21.0, +57 lines,
  `pnpm install --frozen-lockfile` re-verified on the dev host).

### 13.2 The verified-live Aleo/USDCx facts (this session's live research)

- MAINNET explorer `https://api.explorer.provable.com/v1/mainnet` — OPEN,
  no API key (height ~24.7M).
- **`usdcx_stablecoin.aleo` IS the deployed USDCx program** (found via the
  ProvableHQ/sdk repo's own test fixture name, then verified live on the
  explorer): full source pulled (1,815 lines); Token record
  `{ owner, amount u128 }`; `token_info` mapping read live → **decimals 6,
  supply 6,348,550,918,994 micro ≈ 6.35M USDCx**; imports
  merkle_tree.aleo + usdcx_multisig_core.aleo + usdcx_freezelist.aleo.
- The Record Scanner Service `https://edge.provable.com/api/scanner` —
  OPEN, no API key: `/mainnet/pubkey` 200 (ephemeral CryptoBox key),
  `register/encrypted` ACCEPTED (idempotent — "view key already
  registered" → ok), `records/owned` queried. This is the SAME hosted scan
  service the official Aleo wallets (Shield, Alcove — aleo.org/usdcx lists
  exactly these + Ledger) use; a client-side full-chain scan is infeasible
  (24M+ blocks). Trust note: the VIEW key is CryptoBox-SEALED to the
  service's ephemeral key at registration (never plaintext on the wire)
  and the SPEND key never leaves the device.
- The SDK derivation API verified live on the VM:
  `PrivateKey.from_seed_unchecked(32-byte seed)` → deterministic
  APrivateKey1…/AViewKey1…/aleo1… (63-char bech32m).

### 13.3 What shipped (the account + the receive surface)

- `apps/web/src/lib/aleo/account.js` — the account core: deterministic
  derivation from the wallet's OWN master seed (domain-separated exactly
  like the pool seal key: sha256('nito-aleo/v1/account' ‖ accountLE32 ‖
  entropy) → SnarkVM PrivateKey), the memoized `loadAleoSdk()` DYNAMIC
  import (the wasm is NEVER in the initial bundle), the pure edges
  (formatUsdcx 2-decimal display, isAleoAddress 63-char shape check) +
  the verified-live constants.
- `apps/web/src/lib/aleo/scan.js` — the receive-side record scan: the
  RecordScanner protocol (CryptoBox-sealed registration, startBlock 0 =
  full history, owned records → client-side decryption → the Token-amount
  parse). PURE `parseTokenRecords` exported for direct testing.
- `apps/web/src/store/modules/aleo.js` — the session store (the metamask
  pattern): initAleo (no-op without a seed, idempotent, errors through
  displayError), scanUsdcx (busy state, rethrow after displayError),
  resetAleo. The whole module is in the persist omit list — the account
  RE-DERIVES from the seed (nothing new to back up).
- `apps/web/src/views/Receive.vue` — the USDCx tab is REAL: the aleo1
  address + QR + copy link + the balance row + a manual "Check for incoming
  USDCx" button (the scanner is a PULL index — no push subscription), the
  honest NO WALLET FOUND state without a seed, and the honest busy state on
  the first open (the one-time ~12 MB gzip wasm fetch).
- Build verified on the VM: vite 8/rolldown emitted the wasm as a LAZY
  chunk asset (`aleo_wasm-*.wasm` 21.8 MB, 12.3 MB gz) + a separate
  `browser-*.js` SDK chunk + a `scan-*.js` chunk — the main bundle is
  UNCHANGED; a non-USDCx user never downloads any of it.

### 13.4 The tests (26 new)

- `aleo-account.spec.js` (8) — THE REAL SDK: the golden vectors captured
  from the live mainnet build (entropy 'ab'×32 → the exact
  APrivateKey1…/AViewKey1…/aleo1… strings), determinism, entropy-uniqueness,
  the canonical formats, the pure edges + the live-verified constants. The
  only spec that loads the wasm (one 22 MB load per run, node entry).
- `aleo-store.spec.js` (10) — the store wiring with the lib mocked at the
  boundary: derivation wiring, the no-seed no-op, idempotence, error paths
  (displayError + system.em), the scan happy/error/busy paths, the reset,
  + a REAL persistence assertion (the module never lands in localStorage —
  piniaPersist registered in the harness, the system-persist pattern).
- `receive-assets.spec.js` (8, extended) — the USDCx tab: the real
  address/QR/copy/balance-check surfaces, the scan-informed balance row,
  the caught scan failure, the honest no-seed state.

### 13.5 What is NOT in this build (the honest scope line)

- **SEND** — `transfer_private` needs `[MerkleProof; 2]` inputs: sender +
  recipient NON-membership proofs against `usdcx_freezelist.aleo/
  freeze_list_root` (recomputed in finalize against the live mapping
  root) + a SnarkVM execution proof + the fee (public credits or a fee
  record). The ProgramManager.execute path exists in the SDK; the proof
  construction + the freezelist state fetch are the next Aleo session.
- **xReserve bridging** (USDC-on-Ethereum → USDCx) — the MetaMask v1
  integration is the EVM side door; the actual bridge UX is not specced.
- The record scan is a PULL (no push notifications) — the honest UI answer
  is the manual check button (shipped); a background poll is a future UX
  decision.
- `aleo1` address QR deep-linking (wallet-intent URIs) — not standardized
  yet; the plain address QR is what Shield/Alcove accept.


### 13.6 OWNER Q1 ANSWERED (2026-12-11): "can we clean up the legacy deps?"

The grep-verified audit of what ACTUALLY ships vs what merely installs:

| Legacy item | Where it lives | Ships to users? | Verdict |
|---|---|---|---|
| `xmlhttprequest-ssl@4.0.0` | ONLY the SDK's node entry (`dist/*/node.js` line 12, a bare side-effect `import 'xmlhttprequest-ssl'`) | **NEVER** — zero browser chunks reference it (the ONLY 'xmlhttprequest' string in the shipped JS is the browser's own Resource-Timing API `initiatorType` constant, grep-proved) | KEEP — it is the official package's own Node tooling; our vitest golden spec exercises the node entry; a pnpm-override stub would diverge the lockfile from the official package for zero shipping benefit |
| `node:fs` / node polyfills | the node entry only | **NEVER** (grep-proved absent from every browser chunk) | KEEP — same reasoning |
| `core-js` (full package) | ONE browser import: `core-js/proposals/json-parse-with-source.js` (a functional SDK dependency — JSON.parse source-text access) | Only the single proposal module (~KBs), inside the LAZY aleo chunk — a non-USDCx user never downloads it | KEEP — functional, tiny, tree-shaken |
| `comlink`, `mime`, `@serenity-kit/noble-sodium`, `@scure/base` | modern deps | only as used in the lazy chunk | none are legacy |

CONCLUSION: the browser path was ALREADY as clean as it can get without
forking the SDK; the "legacy" bits are dev/test-install only. 0.13.2 is the
LATEST SDK (published 2026-12-06) — there is no newer release to move to.

### 13.7 OWNER Q2 ANSWERED (2026-12-11): "is there a Testnet for this?"

**YES — and it is now WIRED (commit `f17ac3b`).** Circle's own xReserve
supported-blockchains reference (developers.circle.com, fetched live) lists
the testnet domains:

| Side | Testnet | Contract/program |
|---|---|---|
| SOURCE (USDC) | **Ethereum Sepolia** | USDC test token `0x1c7D4B196Cb0C7B01d743Fbc6116a902379C7238` + the Circle xReserve testnet contract `0x008888878f94C0d87defdf0B07f46B93C1934442` |
| REMOTE (USDCx) | **Aleo Testnet** | **`test_usdcx_stablecoin.aleo`** (verified live: deployed, Token record shape identical, decimals 6, ~836K test units circulating — the testnet bridge is actively used) |

Also on testnet: Arc Testnet (the other source), Canton TestNet, Movement
Bardock, Stacks Testnet. The remote-chain BRIDGE UIs listed are
mainnet-only (usdcx.aleo.org for Aleo); testnet deposits go through
Circle's quickstart/API flow (a free Circle dev API key works on testnet).

**What shipped (`f17ac3b`):** `ALEO_NETWORKS` (per-network SDK build + API +
scanner base + program id) with `getAleoNetwork` mapping the app's BCH
network to the Aleo network — **chipnet ⇒ Aleo Testnet** (one toggle,
whole-app test mode, the exact chipnet-tPUSD pattern); network threading
through `initAleo`/`scanUsdcx`; the honest ALEO TESTNET badge on the receive
surface. Aleo keys are NETWORK-AGNOSTIC (the same seed derives the same
account on both networks — verified live against both wasm builds, pinned
in the golden spec).

**THE BUILD LANDMINE (recorded for every future Vite/dynamic-import
session):** the SDK dynamic import MUST carry a LITERAL specifier per
network (`SDK_LOADERS` with `import('@provablehq/sdk/mainnet.js')` inline).
The first cut assigned `network.sdk` to a const and imported THAT — rolldown
treated the SDK as EXTERNAL: the wasm chunks SILENTLY VANISHED from the
build (assets/ had zero .wasm files; the browser would have
runtime-imported the unresolvable bare specifier). Caught by the
build-output audit (`ls assets | grep wasm`), fixed with per-network literal
loaders; both wasm chunks now emit (12.3 MB gz each; only the active
network's ever loads).

**The testnet E2E recipe (for the send-path session):** (1) switch the app
to Chipnet (Settings — full-app reload); (2) the USDCx tab now derives the
SAME account against Aleo testnet (badge: ALEO TESTNET); (3) fund test USDCx
via Sepolia USDC → Circle's xReserve testnet deposit (free Circle dev key)
to the derived aleo1 address, or get any existing test-USDCx holder to
transfer_private to it; (4) the "Check for incoming USDCx" button scans the
TESTNET scanner gateway (verified live: /api/scanner/testnet/pubkey 200).
Testnet CREDITS for future send-path fees: the Aleo faucet
(faucet.aleo.org).


### 13.8 THE DEPS VERDICT, FINAL (owner follow-up: "move them to devDependencies?")

**Answer: the operation does not exist for these deps — and the only removal
lever is provably unsafe. Verified facts:**

- `xmlhttprequest-ssl` is NOT in our package.json at all. It is declared in
  **@provablehq/sdk's own `dependencies`** (their manifest: `@provablehq/wasm`,
  `@scure/base`, `@serenity-kit/noble-sodium`, `comlink`, `core-js`, `mime`,
  `xmlhttprequest-ssl`). A transitive dep's prod/dev classification belongs
  to ITS declaring package — we have no declaration to move.
- Our own two aleo deps (`@provablehq/sdk`, `@provablehq/wasm`) are genuinely
  RUNTIME — the user's browser executes the wasm — so they cannot move to
  devDependencies either (that would be manifest-lying with zero effect: the
  SPA never installs prod-only).
- The removal lever (a pnpm override stub) is UNSAFE, mechanically: the SDK's
  node entry line 1 is `import './node-polyfill.js'`, and the polyfill does
  `globalThis.XMLHttpRequest = class extends $xmlhttprequest.XMLHttpRequest`
  AT MODULE LOAD, guarded only by native-XHR-missing — and **Node 24 has no
  native XHR** (`typeof globalThis.XMLHttpRequest === 'undefined'` on
  v24.18.1, verified). A stub therefore throws at import → the golden spec
  and every node-side tool dies. A "safe" shim means re-implementing XHR.
- Payoff of removal: zero — grep-proved it never reaches the browser bundle.
- **DECISION: keep. (The owner's "if so, then proceed" condition failed.)**

### 13.9 LIVE TESTNET VERIFICATION of the RECEIVE RAIL (2026-12-11)

Probe: the app's EXACT derivation preimage + scan flow, run against the LIVE
testnet scanner (node, @provablehq/sdk/testnet.js):

```
address : aleo1ja4vpq9q4wjws3tkwdwxcd0hvudyaake978lr5lg99lfzv3d5g8qwg9e9v   (== golden vector ✓)
registration RAW: {"ok":true,"data":{"uuid":"5923929857295209163119872765451427618031183655894797464348794619895423877752field","status":"accepted"}}
re-run (idempotent):   {"ok":true,"data":{same uuid,"status":"view key already registered"}}   ✓ both shapes pass the app's registration.ok check
owned RAW: {"ok":true,"data":[]}    ✓ the envelope shape the committed scan.js already handles (owned.ok + owned.data)
balance: 0 (fresh account, correct)
```

The whole phase-1 pipeline (derive → CryptoBox-sealed registration → owned
query → parse) is proven against the live testnet service. Funding recipe
for REAL test USDCx (needs the FREE Circle dev API key): Sepolia USDC →
xReserve testnet deposit → our derived aleo1 address; or any existing
test-USDCx holder `transfer_private`s to us.

### 13.10 THE SEND-PATH BLUEPRINT (from the LIVE testnet bytecode)

The full `test_usdcx_stablecoin.aleo` AVM bytecode is fetched and read.
`transfer_private`:
- inputs: recipient `address.private`, amount `u128.private`, the sender's
  `Token.record`, and `[MerkleProof; 2].private` — the freezelist
  NON-MEMBERSHIP proofs for (a) the record owner (sender) and (b) the
  recipient. Proof shape: `{ leaf_index: u32, siblings: [field; 16] }`
  (2^15 sparse tree); both proofs must fold to the SAME (root, depth).
- outputs: a ComplianceRecord to the compliance address
  (`aleo1mnldqs…`), sender change Token, recipient Token.
- finalize: pause must be false + the proven root must equal
  `test_usdcx_freezelist.aleo/freeze_list_root[1u8]` — with a `[2u8]`
  fallback inside `block_height_window` after a root rotation (testnet
  `root_updated_height` is currently `null` — never rotated).
- LIVE testnet root (verified): `freeze_list_root[1u8]` =
  `3642222252059314292809609689035560016959342421640560347114299934615987159853field`.
- WORK ITEM #1 (the open feasibility gate): freezelist tree acquisition for
  proof generation. The explorer API has NO mapping-key enumeration (4
  route shapes tried, all 404). Candidates, in order: (a) if the testnet
  freezelist is EMPTY, the empty-tree root should equal the live root and
  proofs are computable with ZERO tree data (reconstruct the empty root from
  `test_usdcx_freezelist.aleo` + its `merkle_tree.aleo` import and compare);
  (b) inspect how the official usdcx.aleo.org bridge frontend obtains its
  proofs (a Circle-hosted proof endpoint?); (c) block-scan mirror. The SDK
  ships a `SealanceMerkleTree` sparse-merkle helper — evaluate it against
  the freezelist's scheme.
- WORK ITEM #2: the SnarkVM execution request + fee (SDK exports:
  ProgramManager, PreparedProcess, buildExecutionRequestFromExternallySignedData,
  encryptProvingRequest, ProgramManagerBase in the wasm; fees = credits —
  the Aleo faucet faucet.aleo.org for testnet credits).
- WORK ITEM #3: the input record comes from our own scanner's
  `record_plaintext` (decryptEnabled) — the wasm consumes it as the
  Token.record input.


### 13.11 THE FREEZELIST PROOF GATE: PASSED + SHIPPED (2026-12-11, second session)

**THE SDK ALREADY SHIPS THE ENTIRE USDCx FREEZELIST MACHINERY** — under the
(misnamed) `SealanceMerkleTree` class (dist/*/browser.js:5843): sorted-leaf
generation over address-as-field (`generateLeaves` — bech32m decode → LE
BigInt, ascending sort, 0field padding), Poseidon4 hashing with the EXACT
on-chain domains (`1field` leaf prefix / `0field` node prefix), the
adjacent-bracket non-membership finder (`getLeafIndices`), the depth-15
sibling path (`getSiblingPath`) and the Leo `[MerkleProof; 2]` formatter.
The SDK even ships `generateHookData` for Circle's shielded-mint flow.

**THE EMPIRICAL GATE — PASSED:** the SDK's tree over ZERO members folds to
EXACTLY the LIVE on-chain testnet `freeze_list_root[1u8]`:
```
sdk empty root : 3642222252059314292809609689035560016959342421640560347114299934615987159853
live root      : 3642222252059314292809609689035560016959342421640560347114299934615987159853   ✓ IDENTICAL
```
**Root equality IS the proof of emptiness** — on testnet the wallet needs NO
freezelist data source at all: it builds proofs from `[]` and the on-chain
root pins it (fail-closed gate before every proof build). The mainnet
frozen-list acquisition (a non-empty root cannot be inverted) remains the
§13.10 work item.

**WHAT SHIPPED — `src/lib/aleo/freezelist.js`:** `buildFreezelistTree`
(the SDK wrapper), `fetchFreezelistRoot` (the live explorer GET of the
active [1u8] slot), `verifyFreezelistRoot` (the fail-closed gate),
`refoldFreezelistProof` (an independent client-side re-fold implementing
the EXACT on-chain compact semantics — decoded from the live bytecode: the
root = the fold through the HIGHEST non-default sibling slot, collapsing to
the leaf-pair hash psd4(1, lo, hi) at depth 1 when the chain is all
defaults), and `buildUsdcxFreezelistProofs` (the gated bracket-pair
generator returning the Leo literal). `ALEO_NETWORKS` gained the
`freezelist` program id per network.

**THE SDK OFF-BY-ONE (found + fixed in our wrapper):** `getSiblingPath`
pads shallow trees to only 15 sibling slots (the pad loop stops at
`level < depth`), but the on-chain `MerkleProof` struct is `[field; 16]`
and the circuit reads `siblings[15]` — our wrapper pads to the exact 16.
Verified: the raw empty-tree path is 15 long, all zeros.

**THE EMPTY-TREE BRACKET SHAPE (SDK truth, circuit-verified by assert
walk):** every real address field sorts ABOVE the zero leaves, so
`getLeafIndices` returns `[1, 1]` (the same leaf twice — the circuit's
equal-index path, assert r404). All six on-chain bracket assertions were
hand-verified to pass for both the [1,1] empty case and the [2,3] 3-member
case.

**THE SPEC (11 tests, real wasm):** the empty root == the LIVE root pin, the
3-member golden tree (probe values), both bracket shapes, the re-fold
round-trip (both proofs collapse to the same (root, depth) exactly as the
circuit asserts), the fail-closed gates, the malformed-proof rejection, and
the fetch mock (URL + payload + error paths).

**LANDMINE (vitest/jsdom):** the wasm `Field.toString()` carries the
"field" suffix — the psd4 helper must strip it from OUTPUTS while appending
it to any element feeding back INTO the plaintext array parser.

### 13.12 THE SEND-PATH EXECUTION MACHINERY (read from the SDK 0.13.2 source)

`ProgramManager.execute(options)` → `buildExecutionTransaction(options)` →
`networkClient.submitTransaction(tx)`:
- `programName: 'test_usdcx_stablecoin.aleo'` + `functionName:
  'transfer_private'` + `inputs: [recipientAddress, amountu128,
  tokenRecordLiteral, merkleProofsLiteral]` (the record comes from OUR
  scanner's `record_plaintext`; the proofs from §13.11).
- `privateKey`: our seed-derived APrivateKey; `privateFee: true` + a
  credits.aleo fee record (`getCreditsRecord` via the
  NetworkRecordProvider — our own scanner machinery) or `privateFee:
  false` (public-fee path with `checkFee`).
- **THE PROVING-KEY QUESTION (the main UX unknown):** without
  proving/verifying keys the SDK "synthesizes" them in-wasm (potentially
  minutes in a browser for transfer_private) OR resolves them via the key
  provider (AleoKeyProvider/IndexedDBKeyStore/provingKeyLocator). **The SDK
  ALSO ships a REMOTE ENCRYPTED-PROVING path** —
  `networkClient.setProverUri(...)`, proving requests CryptoBox-sealed to
  the prover service's public key (`encryptProvingRequest`) — the same
  trust-class decision as our BCH prover.nito.cash (local slow wasm vs
  outsourced sealed proving). OWNER DECISION for the send-path session.
- The fee estimate: `estimateExecutionFee({ programName, functionName })`.
- Credits for fees: the Aleo faucet (faucet.aleo.org — Cloudflare-protected,
  browser-only).

**FOUND + FIXED (commit `1a02710`, pushed after the other team flagged the
red CI):** the seedless Receive mounts' unawaited `openConn` address scan
reached `wallets/getHDNode` with NO master seed → `hdNodeFromEntropy(null)`
threw INSIDE the getter → an UNHANDLED REJECTION that vitest flags → the CI
job failed and the Pages deploy was blocked (ordering-dependent — the VM
full-suite runs never surfaced it; CI's worker layout did). MY earlier
"pre-existing, not mine, deferred" call in this very handoff was WRONG —
the failing mount is my receive-assets spec. THE FIX (1:1 parity):
`getHDNode` returns null for a seedless wallet (a documented no-op) +
`getAddresses` folds a null HD node to [] (the callers' `|| []` defense);
the wallets-store spec pin updated (toBeNull, was toThrow) + the
live-failure shape asserted. CI GREEN on `1a02710`. LESSON RECORDED: an
unhandled rejection in a spec run is NEVER background noise to defer —
it is a red-CI seed; fix it in the same session it appears.


### 13.13 THE SEND PATH SHIPPED (send.js) + THE LIVE EXECUTION PROBE (2026-12-11, third session)

**THE PROBE (offline build against the LIVE testnet program, the golden
entropy account):** `buildExecutionTransaction(transfer_private)` with our
freezelist proofs + a synthetic Token record. THREE findings:
1. **The record literal REQUIRES the `_nonce`** —
   `{ owner: aleo1….private, amount: 1000u128.private }` fails 'Failed to
   parse input #2'; the wasm plaintext parser wants the on-chain shape
   WITH `_nonce: …group.public` (the scanner's record_plaintext carries it).
2. **The execution builder queries the chain for the input record's
   STATE PATH** (`/testnet/statePaths?commitments=…`) — Aleo executions
   prove record INCLUSION at synthesis time. A synthetic record can never
   have one (the probe's endpoint 502s — the ONLY failure in an otherwise
   complete build chain); a REAL record's commitment is on-chain and the
   path serves in seconds. THE REAL SEND IS NOT BUILDABLE OFFLINE — it
   needs the scanner's real record first.
3. **The measured phase cost: ~15 MINUTES single-threaded (node) for
   `ensureInclusionKeys`** (the inclusion/fee proving keys — one-time per
   session, `inclusionKeysLoaded` caches them) — the phase where the probe
   lives longest. The transfer_private function-key synthesis + proof is
   UNMEASURED (only reachable with a real record — the funded test
   measures it). Browser wasm multi-threads via initThreadPool (faster);
   the DELEGATED prover (Provable's encrypted `/prove/request` — the
   witness CryptoBox-sealed to the service's ephemeral `/pubkey` key) is
   the fast path at the cost of the same trust class as the scanner
   service — OWNER DECISION, not wired.

**THE SHIP — `src/lib/aleo/send.js`:** `parseTokenRecord` (the scanner
record_plaintext → { owner, amountMicro } pre-flight parse),
`buildUsdcxTransfer` (the fail-closed build: recipient validation, positive
bigint amount, the record-owner-must-match-the-signing-key check, the
amount-cover check, the LIVE freezelist root fetch + the record OWNER's
bracket proofs, then `buildExecutionTransaction` with the EXACT four
inputs `[recipient, amountu128, recordPlaintext, proofs]`, public-fee mode
`privateFee: false` + `priorityFee` passthrough) and
`submitUsdcxTransaction` (broadcast via the network client). The
ProgramManager is CACHED per network (the synthesized keys ride it) and is
constructed on the UNSCOPED `apiBase` — the ProgramManager's NetworkClient
appends the `/testnet` segment ITSELF; passing the network-scoped url
DOUBLES it (a live-caught 404) — `apiBase` added to ALEO_NETWORKS.
Spec `aleo-send.spec.js`: 10 tests (the record parse + the fail-closed
gates + the exact wiring + the apiBase pin + the manager cache + the
submit path), SDK + freezelist mocked at their boundaries.

**THE FUNDED-TEST RECIPE (the next live milestone):** the golden account
`aleo1ja4vpq…` needs testnet CREDITS (faucet.aleo.org — Cloudflare-
protected, browser-only; drive it with the VM's portable Chrome if the
direct API fails) → a `credits.aleo/transfer_private` measures the FULL
local-proving pipeline with a REAL record (state path + function keys +
proof) → then a REAL USDCx record (the xReserve Sepolia bridge with a
free Circle dev key, or an existing holder's transfer) exercises
`buildUsdcxTransfer` end-to-end. The send-path UI (the Send surface) is
deliberately NOT wired yet — the funded testnet test first proves the lib,
then the store action + the Send panel follow.


### 13.14 THE GAS MODEL RULING + THE DEX-WATCH STANDING GOAL (owner orders, 2026-12-11)

**THE GAS TOKEN: `credits`** — Aleo's native fee token (the `credits.aleo`
program, microcredits; 1M = 1 credit). Every Aleo transaction consumes a
fee: publicly (the account's public credit balance — send.js v1's
`privateFee: false`) or privately (a credits record spent into the fee).

**THE ACQUISITION REALITY (researched live, 2026-12-11):**
- NO instant-swap DEX carries ALEO: ChangeNOW (1,337 currencies — BCH
  listed, ALEO ABSENT), SimpleSwap (absent), SideShift (none).
- NO trustless BCH↔Aleo bridge exists (unrelated chains, no shared trust
  root; nothing found on either network).
- What EXISTS: CEX listings — **Gate.io (ALEO spot ACTIVE + NATIVE Aleo
  credits withdrawals: deposit/withdraw/trade all enabled — verified via
  the public API)** and **MEXC (ALEOUSDT — verified)**. The ecosystem's
  actual gas-acquisition rail today.
- NO on-chain conversion inside USDCx: the full function list
  (mint/burn/transfers/approve/pause/join/split/token_info) has NO
  credits-conversion function; credits.aleo is transfers/fees/bonding
  only. USDCx cannot be swapped for gas on-chain.

**THE MAINNET MODEL (the owner's ruling): `PUSD`|`MUSD` → `BCH` → `ALEO`**
— Cauldron.Quest for the stable→BCH leg (non-custodial, in-wallet), then
the CEX hop (custodial: sell BCH for ALEO, withdraw credits to the
wallet's aleo1 address). The CEX hop is unavoidable today; the wallet
deep-links + instructs it and is HONEST that it is a third-party rail.

**⭐ STANDING GOAL FOR THIS INTEGRATION (the owner's NOTE, verbatim
order 2026-12-11): keep a lookout AND inquire about DEX options for
ALEO.** A non-CEX (ideally non-custodial) BCH→ALEO rail replaces the CEX
hop in the model above. Check: new instant-swap listings (ChangeNOW/
SimpleSwap/SideShift pairs), Aleo-native DEX programs (a credits↔token
swap program on-chain), and the official ecosystem (Circle/Provable
announcements). Re-verify at every Aleo session.

**THE RECEIVE-PAGE DESIGN RULING (the owner's model, for the upcoming
UI/UX discussion):** the default list = the STABLECOINS ONLY (PUSD, MUSD,
USDCx); BCH hidden (Cauldron swap exists), credits hidden (the CEX
acquisition route exists) — receiving USDCx costs ZERO credits (verified:
the scanner is passive, the SENDER pays), so hiding gas breaks nothing on
the receive rail. The gas token is surfaced CONTEXTUALLY on the SEND
side (the fee row + the insufficient-gas state with the acquire flow) —
hiding ≠ never showing; every mainnet send/bridge-out consumes real
credits. Testnet/Sepolia: an "additional assets" list/search covers the
long tail.

**THE FUNDED TEST (the owner sent 10 testnet credits, public):** balance
10,000,000u64 microcredits verified at the golden address. PHASE 1
CONFIRMED ON-CHAIN: `transfer_public_to_private` 1,000,000u64 → the
private record (balance mapping 10,000,000 → 8,997,696 = the conversion
+ **2,304 micro FEE — the measured execution fee**); the full build ran
fee execution → inclusion proofs → proof → broadcast in 458s
single-threaded node (including the one-time credits function-key
synthesis). PHASE 2: the production RecordScanner found the record
(1,000,000 microcredits + the real _nonce) in 0.9s. PHASE 3 CONFIRMED
ON-CHAIN: the REAL record spend — the state-path inclusion proof fetched
for the record's live commitment, the proof ground out, and the tx
`at1lsatt58a4ksuj2x2lvfgljmm2nvp5p8d5wjluhwk7r8ejvt835xq8cmh83`
FINALIZED (public balance 8,997,696 → 8,995,388 = exactly the **2,308
micro FEE — the measured transfer_private record-spend fee**, vs 2,304 for
the simple public transfer: THE ALEO FEE IS FLAT ACROSS EXECUTION
COMPLEXITY at ~2.3k micro ≈ 0.0023 ALEO).

**THE PIPELINE COST TABLE (single-threaded node, cold keys):** phase 1
458s (key synthesis + fee machinery + broadcast) · phase 2 record scan
0.9s · phase 3 1,447s (~22 min of it the proof grind — CPU 99.5%
throughout). THE UX READ: local single-thread proving of a record spend
is ~24 min cold; the browser multi-threads via initThreadPool + the
synthesized keys cache after first use, but the FIRST send stays heavy —
the delegated /prove/request prover (the owner trust decision) is the
fast path for production UX. THE GAS THRESHOLDS VALIDATED: fees are flat
~2.3k micro, so the provisional 25,000 (insufficient) / 250,000 (low)
floors cover ~10 / ~108 transactions — conservative, kept as shipped.


### 13.15 THE KEY-MIRROR (the owner-approved plan, 2026-12-11 fourth session)

**THE DELEGATED-PROVER DEAD END (verified live):** the SDK 0.13.2 ships the
full encrypted-delegated-proving PROTOCOL (`setProverUri` +
`submitProvingRequest` → GET /pubkey → CryptoBox-sealed POST /prove/request
with broadcast) — but the SERVICE does not exist publicly:
`prover.provable.prove` is NXDOMAIN and no /pubkey route exists on any
Provable host (403/404). The official wallets prove on their own infra.

**THE REFRAME — the official parameters CDN exists:**
`https://parameters.provable.com/testnet/` (the wasm's baked-in baseUrl; S3
origin `testnet.parameters`, no listing, checksum-suffixed file names via
the wasm's `Metadata` table — the wasm's internal fetch FAILED in node both
bare and SDK-loaded; in the BROWSER it works). The CDN serves ALL the core
credits.aleo keys INCLUDING the inclusion key (`Metadata.inclusion()`) —
`AleoKeyProvider.fetchCreditsKeys(CREDITS_PROGRAM_KEYS.<fn>)` /
`inclusionKeys()` fetch them by URL. CONSEQUENCE: the node-probe
"synthesis" times (~15 min inclusion, the 22-min credits proof) were NODE
artifacts — in the browser the wasm fetches the CDN keys itself; ONLY the
USDCx keys (a non-core program, NOT on any CDN) need synthesis — and those
are PUBLIC DETERMINISTIC circuit artifacts: synthesize ONCE, mirror, fetch.
**The 0.0023-ALEO fee is ~$0.000041** (ALEO ≈ $0.018, Gate+MEXC verified).

**THE SHIP:**
- `src/lib/aleo/send.js`: `USDCX_KEY_MIRROR` (the prover.nito.cash
  /assets/ URLs per network) + `loadUsdcxKeys(networkKey)` (a standalone
  `AleoKeyProvider.fetchKeys({proverUri, verifierUri, cacheKey})` → the
  [pk, vk] pair) + `buildUsdcxTransfer({ keyMode: 'mirror' | 'local' })` —
  mirror DEFAULT ON, the keys ride `buildExecutionTransaction({ provingKey,
  verifyingKey })` (skips in-wasm synthesis), a mirror outage WARNs + falls
  back to in-wasm synthesis (never blocks).
- `workers/prover/src/index.js`: the two testnet key pins →
  the `aleo-keys-testnet-v1` GitHub release (the BCH zkey pattern — raw
  byte bodies; `ProvingKey.fromBytes` / `VerifyingKey.fromBytes` feed
  straight in).
- Spec: +3 (the mirror URLs + cache key, the keyMode 'local' opt-out, the
  outage fallback) — 13 tests.

**THE SYNTHESIS PROBES (the landmine trail):**
1. `ProgramManager.synthesizeKeyPair` (the wasm base — the SDK's own
   `ProgramManager` class SHADOWS it; import from `@provablehq/wasm`) runs
   the FULL TRACE — it fetched the state path for the synthetic record's
   commitment and died (682s) exactly like the online execution build.
2. `ProgramManager.executeFunctionOffline(pk, program, fn, inputs,
   prove_execution=false, cache=true, imports, ..., QueryOption.offlineQuery(
   new OfflineQuery(blockHeight, stateRoot)))` — the OFFLINE path: no
   network; `response.getKeys()` returns the synthesized KeyPair. The
   stateRoot must be a REAL parseable field — the API's bech32m form
   (`sr1…` from /stateRoot/latest) works; a bare `1field` throws
   'Invalid byte size for a bech32m hash'.
3. The wasm package imports in node REQUIRE the SDK imported first (its
   node-polyfill); bare wasm-only imports die 'not implemented... yet...'
   in undici.

**THE SYNTHESIS RESULT + THE LIVE VALIDATION (the capstone numbers):**
- The synthesized pair: proving key **271,585,052 B (272 MB!)** sha256
  `3c2f8dc9…a12` / verifying key 673 B sha256 `cfc3efec…b70` — synthesized
  in 1,171.5s (~19.5 min single-threaded). THE 272 MB KEY WAS THE ENTIRE
  COLD-SEND GRIND.
- Published: GitHub release `aleo-keys-testnet-v1` (nito.cash repo) →
  served LIVE from the Worker (version a4a45cdb) at
  `https://prover.nito.cash/assets/usdcx-transfer_private-testnet.prover`
  + `.verifier` — byte-exact (sha256-matched through the proxy).
- THE VALIDATION: the build with the keys PRE-LOADED (the exact
  `fetchRemoteKeys` path) reached the synthetic record's state-path
  failure in **54.7s vs ~919s cold** — the in-wasm synthesis is GONE;
  the remaining ~55s is the program/imports fetch + witness setup (and a
  REAL record's state-path fetch serves in seconds). THE WALLET UX: a
  ONE-TIME 272 MB key download (HTTP-cached + persisted in the
  keyProvider's IndexedDB store across sessions) → every send ~1 min.
- SDK LANDMINE: the docstring says `keyProvider.fetchKeys(...)` — the
  REAL method is `fetchRemoteKeys(proverUrl, verifierUrl, cacheKey)`,
  POSITIONAL (a docstring-vs-API mismatch in 0.13.2).


### 13.16 THE SESSION STATE AT COMPACTION (2026-12-11, fourth session end — READ FIRST next session)

**HEAD = `5e51611` (CI-green). THE SESSION'S COMMIT CHAIN (all pushed, all
CI-green):**
- `1a02710` — the seedless getHDNode/getAddresses guards (the CI unblock —
  the OTHER team's deploy was red on my receive-assets mount's unhandled
  rejection; owned + fixed; the wallets-store spec pin updated toBeNull).
- `edf5181` — the freezelist proof gate (freezelist.js + 11 golden tests;
  the SDK empty-tree root == the live on-chain testnet root).
- `5283c4d` — the send path v1 (send.js: parseTokenRecord +
  buildUsdcxTransfer + submitUsdcxTransaction; the apiBase pin; 10 tests).
- `26e80d4` — THE GAS NOTICES (scanAleoCredits both sides → the store's
  fetchCredits (NO displayError — the aux-state deviation) → getGasState →
  the two persistent M3 banners on Receive.vue) + §13.13-13.14 (the
  gas-token ruling + the DEX-watch goal + the funded-pipeline results).
- `1ee34a1` — docs: the funded pipeline COMPLETE (the flat ~2.3k-micro fee
  measurement).
- `5e51611` — THE KEY MIRROR (§13.15): send.js keyMode mirror (default) +
  the 272 MB testnet key LIVE at prover.nito.cash + the 54.7s-vs-919s
  validation.
(The parallel team's ledger/Sidecoin workstream landed interleaved:
`e06bc55`, `0bcc00d`, `eb59021`, `9ee200e`, `3020612` — their files, never
touched by the aleo commits; STAGE EXPLICIT PATHS ALWAYS.)

**THE GOLDEN TESTNET ACCOUNT (funded by the owner, 2026-12-11):**
`aleo1ja4vpq9q4wjws3tkwdwxcd0hvudyaake978lr5lg99lfzv3d5g8qwg9e9v` —
public balance **8,995,388 microcredits (~9 credits)** + private credits
records (100,000 + 900,000 micro, both ours, unspent). The keys derive
from entropy 'ab'×32 via the production chain (src/lib/aleo/account.js).
PLENTY for thousands more testnet transactions.

**WHAT IS LIVE (all verified on-chain this session):** the full credits
pipeline — transfer_public_to_private CONFIRMED (fee 2,304), the
RecordScanner record scan (0.9s), transfer_private the REAL record spend
CONFIRMED (tx at1lsatt…q8cmh83, fee 2,308) — plus the freezelist proofs
(empty root == live root), the key mirror (byte-exact through the Worker),
and the gas notices in the product UI.

**THE NEXT SESSION'S MISSION — in order:**
1. **THE USDCx END-TO-END ACCEPTANCE** (blocked on the owner's Circle dev
   key → Sepolia test-USDC → the xReserve testnet bridge → mint test-USDCx
   to the golden address; OR any existing holder sends us some). Then:
   the scanner finds the USDCx record → buildUsdcxTransfer (the key
   mirror on) → submit → CONFIRMED — the product-path proof + the
   USDCx-specific fee measurement (expected ~flat ~2.3k micro).
2. **THE SEND-UI WIRING** (after the acceptance): the store action
   (submitUsdcxAction mirroring scanUsdcx's pattern) + the Send.vue USDCx
   panel (the recipient field, the amount in USDCx 6-decimal units, the
   gas-state display, the onStage-style progress for the ~1-min build).
3. **THE MAINNET KEYS**: mirror the mainnet usdcx_stablecoin.aleo pair the
   same way (synthesize once via executeFunctionOffline → release
   `aleo-keys-mainnet-v1` → the Worker pins + USDCX_KEY_MIRROR.mainnet
   already points at the names).
4. ⭐ **THE DEX-WATCH** (the standing goal): re-check for ALEO on
   ChangeNOW/SimpleSwap/side-shift/Aleo-native swap programs; today only
   Gate.io (native withdrawals) + MEXC.
5. **THE RECEIVE-PAGE REDESIGN DISCUSSION** (the owner's model):
   default = PUSD, MUSD, USDCx; BCH hidden (Cauldron swap); credits hidden
   (CEX acquire) but surfaced contextually on send.

**THE LANDMINES THAT MATTER (this session's crop):** the SDK docstring's
`fetchKeys` does not exist (use `fetchRemoteKeys`, POSITIONAL); the wasm
package needs the SDK imported FIRST in node (the polyfill);
`synthesizeKeyPair` runs the full trace (needs a live state path — use
`executeFunctionOffline` + `QueryOption.offlineQuery(new OfflineQuery(h,
sr1…))` with prove=false + cache=true → response.getKeys()); the
OfflineQuery stateRoot must be the bech32m `sr1…` form from
/stateRoot/latest; the record literal REQUIRES `_nonce`; the
ProgramManager host is the UNSCOPED apiBase; pkill -f self-matches your own
command line; vitest vi.hoisted factories TDZ on self-reference (factory
locals only); an unhandled rejection in a spec run is a red-CI seed — fix
it the session it appears.

**THE STANDING TRUST/UX RULINGS (owner, 2026-12-11):** the delegated
prover service is DEAD (NXDOMAIN — the key mirror replaces it); gas =
credits, fees FLAT ~2.3k micro ≈ $0.000041 (ALEO ≈ $0.018, Gate+MEXC); the
mainnet acquire model PUSD|MUSD→BCH→ALEO with the CEX hop; the thresholds
25k/250k validated conservative; receive is always free (senders pay).


### 13.17 THE FUNDED USDCx END-TO-END ACCEPTANCE — COMPLETE (2026-12-11, fifth session)

**THE OWNER FUNDED THE RAIL LIVE:** the Circle xReserve bridge (the corrected,
CURRENT flow — xreserve.xyz is an EXPIRED parked domain; the live bridge UI is
usdcx.aleo.org, and Circle's own docs developers.circle.com/xreserve pin the
whole procedure): Sepolia test-USDC (faucet.circle.com) → depositToRemote on
the xReserve contract 0x008888878f94C0d87defdf0B07f46B93C1934442, domain
10002 (Aleo), recipient = our bytes32 → **the mint is AUTOMATIC** (~15 min):
**10 USDCx PUBLIC** at aleo1ja4… (deposit tx 0x10b5e72f…, block 12,317,091;
the testnet supply moved +46.5 USDCx the same window).

**THE FULL LIFECYCLE, ALL CONFIRMED ON-CHAIN (the product path end-to-end):**
1. **transfer_public_to_private** (the 76 MB mirrored key, the production
   ProgramManager path): public 10 USDCx → a private Token record. Build
   449s in node (proof grind; the CDN fee_public + inclusion keys loaded
   from parameters.provable.com via the SDK's JS-side fetch — node-safe).
   Tx `at17chvgn…r8dy` CONFIRMED (~7 min; balances[aleo1ja4…]: 10,000,000
   → 0u128). THE CONVERSION IS A PRODUCT SURFACE: the bridge delivers
   PUBLIC — users must convert to enter the private rail.
2. **transfer_private — the REAL production buildUsdcxTransfer** (the
   272 MB mirrored key + the freezelist proofs vs the live empty root;
   frozenAddresses: []): 3 USDCx from the golden account to the account-#1
   sibling `aleo1psuefm2s98s2s4wjfg4p5ax5n6xpu2t0672ru9sfygzaeq8mfupsczf2sq`
   (same entropy, account index 1). Build 2,985s in node (55s key fetch +
   ~45-min single-threaded proof). Tx `at192nxe…pfp3x` **CONFIRMED**.
3. **THE DELIVERY VERIFIED BOTH SIDES** (the production scanUsdcxRecords):
   sender = one 7,000,000 unspent change record; recipient = one
   **3,000,000 unspent Token record owned by aleo1psue…** — the
   cross-account PRIVATE delivery, decrypted by the recipient's view key.

**THE FEE LEDGER (all measured):** conversion ~2,304 · USDCx transfer_private
**4,611 micro base** (the heavyweight circuit, ~2x a credits transfer,
≈ $0.00008) — flat, value-independent. The gas thresholds (25k/250k) hold.

**THE STARVATION EVENT + THE WEIGHT-MULTIPLIER LANDMINE:** the zero-priority
transfer sat "pending" ~2h while blocks ran mostly EMPTY (1 tx per ~24
blocks; the tx was consensus-valid — check_transaction=true PASS on both
gateways — it simply starved). A priority rebuild (priorityFee 50,000) was
BROADCAST-REJECTED: "Fee verification failed: insufficient balance" against
a 8.99M-micro balance — **Aleo's priority fee is PER WEIGHT UNIT** (50,000 ×
~180 weight ≈ 9M > balance). The first tx landed on its own before the
third rebuild broadcast (no fee was ever lost — a rejected broadcast costs
nothing). PRODUCT RULES: (a) heavy-circuit priority fees must be sized
per-weight (1,000-5,000 ≈ 0.2-0.9 credits total — dominant; 50,000 on a
heavy tx ≈ 9 credits — REJECTED); (b) zero-priority lands eventually
(hours) — the UI should offer a small default priority on sends.

**THE SCANNER LAG LANDMINE:** a record for a FRESHLY-registered view key
took ~10 min to surface (the sender's same-transition change record showed
immediately — the recipient's needed the indexer's pass). The product's
receive UX (the check-incoming button) should hint at this window. Also:
the explorer API's execute-tx JSON carries NO block field ever — state
changes (mapping balances / record scans) are the confirmation oracle.

**BALANCES AT SESSION END:** golden account = 7 USDCx private + ~8.99M
microcredits public (+ the old private credits records); account #1 =
3 USDCx private. Test-USDCx acquisition is SOLVED (faucet → bridge →
mint; repeatable at will).


### 13.18 THE FINAL SESSION STATE (2026-12-11, fifth session end) — **SUPERSEDED: the queue below is EXECUTED — see §13.19–§13.22**

**STATUS MARKER (added 2026-12-12):** every open item this section lists is DONE — the send-UI
wiring (§13.19, commit `026fd01`), the receive-side conversion surface (§13.20, `026fd01`), the
mainnet key pair mirror + the frozen-list discovery (§13.21, `1df4df5`), and the DEX-watch sweep
(§13.22, `a1f94e5`; plus the Amount.vue CI-killer fix `4b3565f` between them). The standing
disciplines + the landmine lists below REMAIN authoritative; the mission queue is history.

**HEAD = `d8079e3` (pushed). This window's commits:** `5e51611` (the key
mirror — send.js mirror mode + the 272 MB/76 MB testnet keys live on
prover.nito.cash + the 54.7s-vs-919s validation) · `8d6c5ac` (docs §13.16)
· `d8079e3` (docs §13.17 — the funded acceptance). The AGENTS.md now carries
a dedicated Aleo USDCx rail section (the shipped state, the key mirror, the
fees, the landmines, the remaining work) + the roadmap bullet is updated
(all milestones SHIPPED); docs/USDCX-ALEO.md carries the verified CURRENT
acquisition flow + the integration status.

**THE MISSION IS COMPLETE — every acceptance gate passed on-chain:**
- The Circle rail acquisition: faucet → usdcx.aleo.org testnet bridge →
  the AUTOMATIC ~15-min mint (PUBLIC USDCx). Repeatable at will.
- The full private lifecycle with the PRODUCTION lib: conversion (76 MB
  key) → masked cross-account transfer (272 MB key + freezelist proofs)
  → both sides' production scans (§13.17).
- The key mirror: the design, the synthesis path, the live byte-exact
  serving, the warm-key validation (§13.15).

**THE NEXT SESSION'S ALEO WORK, in order:**
1. **THE SEND-UI WIRING** — the store action (submitUsdcxAction mirroring
   the scan wiring; gas-state display; the onStage-style progress for the
   ~1-2-min browser build) + the Send.vue USDCx panel (recipient, amount
   in USDCx 6-decimal units, a SMALL per-weight priority fee default
   per §13.17's landmine, the gas surfaced contextually per the owner's
   receive-page ruling).
2. **THE RECEIVE-SIDE CONVERSION surface** — bridge funds arrive PUBLIC;
   surface the shield-into-the-private-rail action (the 76 MB key is
   already mirrored; add its USDCX_KEY_MIRROR entry when the lib lands).
3. **THE MAINNET MIRROR** — synthesize the usdcx_stablecoin.aleo pairs via
   executeFunctionOffline (same recipe, the mainnet wasm import), release
   aleo-keys-mainnet-v1, the Worker pins, `USDCX_KEY_MIRROR.mainnet`.
4. **THE MAINNET FROZEN-LIST ACQUISITION** (§13.10's open item — the
   rotation-window handling).
5. **THE RECEIVE-PAGE REDESIGN** (the owner's model: stablecoins default
   — PUSD, MUSD, USDCx; BCH hidden behind the Cauldron swap; credits
   surfaced contextually; testnet/Sepolia gets the additional-assets
   list).
6. ⭐ **THE DEX-WATCH** (the standing owner goal): re-check ALEO carriers
   on ChangeNOW/SimpleSwap/SideShift + Aleo-native swap programs.

**THE STANDING DISCIPLINES (unchanged + the new ones):** the literal SDK
specifiers; the unscoped apiBase; the scanner as the PULL index; the
per-weight priority-fee rule; the fresh-view-key ~10-min scanner lag in
the receive UX; state changes (not the explorer's tx JSON) as the
confirmation oracle; frozen lockfile; VM for builds/tests; stage explicit
paths (the parallel team's Ledger/PQAI work shares the tree).


### 13.19 THE SEND-UI WIRING — SHIPPED (2026-12-11, sixth session)

**The masked transfer is a first-class product surface now** (the §13.18
mission item 1): `Send.vue` carries the M3 asset rail (BCH default — the
existing flow byte-for-byte unchanged — | USDCx) and the USDCx panel: the
balance line, the TESTNET badge (chipnet-pattern), the CONTEXTUAL gas
banners (the same M3 pair as Receive — surfaced ON SEND per the owner's
ruling), the aleo1 recipient + 2-decimal USDCx amount fields, and the
STAGED progress rail ('scanning' → 'proving' → 'broadcasting' → 'sent')
under the existing sending state + the txid on the done screen.

**The store action `aleo/sendUsdcx`** (the submitPoolAction pattern):
fresh `scanUsdcxRecords` EVERY send (the scanner is a PULL index — a
cached plaintext would race a spend) → the LARGEST single covering
record (the circuit takes ONE input; the change computes in-circuit;
foreign/garbage plaintexts skipped, never a crash) → the gas pre-flight
(a FRESH credits scan via the lib — no nested dispatch, so the shared
busy flag never flickers; below ALEO_GAS_INSUFFICIENT_MICRO it FAILS
CLOSED BEFORE the multi-minute prove; a FAILED credits scan only warns —
the network's fee verification is the real guard) → `buildUsdcxTransfer`
(mirror keys, `priorityFee: Number(ALEO_PRIORITY_FEE_MICRO)` = 3,000
per weight) → `submitUsdcxTransaction` → displayNotification + rethrow
house pattern. `onStage` drives the view rail.

**The lib edges** (`account.js`): `parseUsdcx` (2-decimal input → micro
BigInt — the parsePusd reject shape: garbage/>2 decimals/zero throw) +
`ALEO_PRIORITY_FEE_MICRO = '3000'` (the §13.17 per-weight rule as a
constant; a naive 50,000 ≈ 9 credits = broadcast-rejected).

**`workers/prover/src/index.js`** also lands its pending pin pair in
this tranche: `usdcx-transfer_public_to_private-testnet.{prover,verifier}`
(the 76 MB conversion keys — the receive-side conversion surface's
mirror, LIVE-deployed since the funded acceptance).

**Tests (the gate)**: aleo-store +8 (the pipeline: happy path incl. the
stage order + the largest-record selection; the no-cover fail-closed;
the gas fail-closed BEFORE the prove; the failed-gas-scan PROCEEDS; the
pre-account/validation throws; the build-failure house pattern; the busy
flag), aleo-account +2 (parseUsdcx edges + the priority constant bound),
send-assets.spec.js NEW (10: the rail order + BCH default, the USDCx
panel + the account warm-up, the TESTNET badge + the INSUFFICIENT/LOW
gas banners, the NO WALLET FOUND state, the three validation rejections,
the staged send to done + the txid through the REAL store action, the
failure reset). **THE FULL GATE: 126 files / 1205 tests ALL PASSED on
the UNLOADED 8-core apecsdev-namecheap box, statements 89.67% / lines
91.70% — above the 89 floor.**

**THE BOX LESSON (recorded for future sessions):** the apecsdev VM was
UNUSABLE as a gate this window — the parallel team's PQAI Rust prover
(`pq-pool-prover pair`) held 174% CPU (load 8.1) and starved the
timing-sensitive specs (a 324s known-answer siggen test, the 25s
dashboard mount, the timer tests — 6 spurious failures, 47-min run).
`apecsdev-namecheap` (the shared Namecheap VPS, 8 CPU/11 GB, root,
pnpm 9.15.4 + node v22.23.5 — the warm store installs in 13s) is the
clean gate: rsync the tree (minus .git/node_modules/scratch), frozen
install, full suite in **83 seconds**. ALWAYS check `uptime` on the VM
before trusting a suite run there. The one post-run noise on namecheap =
the recorded environmental components-misc teardown flake (passes on
CI; not app code).

**REMAINING (the updated §13.18 queue):** the receive-side conversion
surface (the 76 MB keys are mirrored + pinned — the lib wiring is next),
the mainnet key pair mirror, the mainnet frozen-list acquisition, the
receive-page redesign, ⭐ the DEX-watch.


### 13.20 THE RECEIVE-SIDE CONVERSION SURFACE — SHIPPED (2026-12-11, sixth session, second tranche)

**The §13.17 product gap is CLOSED**: bridge deposits arrive PUBLIC and
sat unusable on the private rail — the wallet now SHIELDS them in one
button. The full wiring:

· **`src/lib/aleo/convert.js`** (NEW): `fetchPublicUsdcxBalance` (the
  explorer mapping route `GET {api}/program/{program}/mapping/balances/
  {address}` — VERIFIED LIVE: a converted-to-zero key returns "0u128",
  a never-funded key returns null → 0n under the on-chain get.or_use
  semantics; garbage/HTTP fail closed) + `buildUsdcxConversion`
  (transfer_public_to_private — the interface decoded from the LIVE AVM
  bytecode: inputs [receiver address.private, amount u128.public];
  finalize checks freeze_list[self.CALLER] (chain-side — NO freezelist
  proof input) and burns balances[self.caller]; the SELF-SHIELD receiver
  default = the signer; the caller's own public-balance pre-flight
  FAIL-CLOSED — zero → the honest nothing-to-shield, exceeds → rejected,
  BEFORE the multi-minute prove) + `USDCX_CONVERSION_KEY_MIRROR` (the
  send.js pattern; testnet pins LIVE, mainnet pinned ahead of the
  §13.18 synthesis — a mainnet fetch 404s → local-synthesis fallback)
  + `loadUsdcxConversionKeys` (fetchRemoteKeys positional, the
  function-scoped cache key). Shares send.js's ProgramManager cache +
  submit edge (NO separate manager — the key cache rides it).
· **The store**: `usdcxPublicMicro` state + the formatted/raw getters;
  `fetchUsdcxPublic` (the fetchCredits AUX pattern — NO displayError, a
  transient failure never clobbers a real toast); **`convertUsdcx`**
  (the sendUsdcx pipeline shape): fresh public-balance read (the
  pull-index discipline) → **the FULL-BALANCE default** (the
  bridge-delivery case; explicit `amountMicro` = partial) → the gas
  pre-flight **on the PUBLIC credits account specifically**
  (privateFee:false burns PUBLIC credits — the send's gate checks
  total; the shield's checks public; below 25k fails closed BEFORE the
  prove, a failed scan only warns) → build (priority 3,000 per weight)
  → submit → the shield line state updates to (public − amount) — the
  fee burns CREDITS not USDCx → notification + rethrow house pattern.
· **`Receive.vue`** — the SHIELD surface (below the balance line):
  the persistent bridge-explainer card ("Public USDCx (from the
  bridge): N" + the PUBLIC-visibility warning), the Shield button (only
  when > 0), the staged rail (Reading → Shielding → Broadcasting →
  Broadcast complete + txid), the FAILED rail line, and the
  retry/shield-more affordance. **The rail SURVIVES the zeroed balance**
  (a template v-if pitfall the spec caught: the done rail vanished the
  instant the state hit 0.00 — the rail is now gated on the STAGE, the
  button on the balance). The account boot + checkUsdcx both
  fire-and-forget the public-balance fetch alongside the credits fetch.
· **Tests +16 net (127 files / 1242, statements 89.82% / lines 91.85%
  — the gate ran on apecsdev-namecheap, 80s)**: aleo-convert.spec.js
  NEW (the mapping route + the live-verified parse edges, the mirror
  pins, the validation gates, the exact two-input wiring, the
  self-shield default, the mirror-outage fallback, keyMode: local);
  the store convertUsdcx block (the full pipeline + the full-balance
  default + partial passthrough, the zero/exceeds fail-closed, the
  PUBLIC-credits gate, the failed-scan proceed, the initAleo gate, the
  busy flag) + the fetchUsdcxPublic aux block; the receive-assets shield
  surface (the bridge line + button visibility, the checking line, the
  staged shield to the txid through the REAL store action, the failed
  rail, the checkUsdcx public-balance refresh).
· **Landmines**: formatUsdcx TRUNCATES to 2 decimals (12,345,600 →
  '12.34' — never round in an expectation); a vi.fn() defaulting to
  undefined POISONS the store commit path (String(undefined) → the
  getter's BigInt('undefined') throws — the spec's beforeEach must
  default the public-balance mock); the edit-tool literal-`\n` trap
  (a two-char artifact inside a Vue template compiles as text — grep
  after big template edits).

**REMAINING (the §13.18 queue after this)**: the mainnet key pair
mirror (executeFunctionOffline synthesis, release aleo-keys-mainnet-v1,
Worker pins, both mirror tables' mainnet rows go live), the mainnet
frozen-list acquisition (the non-empty root), the receive-page redesign
(the owner's model: stablecoins default; BCH behind the Cauldron swap;
credits contextual), ⭐ the DEX-watch (ALEO carriers on
ChangeNOW/SimpleSwap/SideShift + Aleo-native swap programs).


### 13.21 THE MAINNET KEY MIRROR — COMPLETE (2026-12-11, sixth session, third tranche)

**§13.18 item 3 is DONE: both mainnet key pairs are synthesized,
released, mirrored, and LIVE byte-exact** — the mirror tables' mainnet
rows (lib/aleo/send.js + convert.js, written ahead in §13.19/§13.20) went
live with the Worker pin + deploy, NO app-code change.

· **THE SYNTHESIS (the recorded §13.16 recipe, mainnet build):**
  `ProgramManager.executeFunctionOffline(pk, program, fn, inputs,
  false, true, imports, null, null, url, QueryOption.offlineQuery(new
  OfflineQuery(height, stateRoot)), edition, null)` — OFFLINE (no
  network witness), on the apecsdev-namecheap box (root, node v22.23.5,
  the repo tree copy at /root/nito.cash — the script ran from apps/web so
  the bare @provablehq specifiers resolved; the '@/' ALIAS imports of the
  app's own libs do NOT resolve in plain node — the freezelist proof
  builder was INLINED).
  · The program source: `GET {api}/program/usdcx_stablecoin.aleo
    ?source=true` — a JSON-QUOTED body, LEO headers (imports/records/
    structs) + AVM-instruction function bodies (the wasm's
    Program.fromString accepts it — the conversion synthesis proves the
    whole path). The 3 imports likewise (merkle_tree.aleo,
    usdcx_multisig_core.aleo, usdcx_freezelist.aleo).
  · The OfflineQuery pins (fetched live at run time): height
    /latest/height + stateRoot /stateRoot/latest (the bech32m sr1… form —
    the recorded landmine).
  · The throwaway signer: PrivateKey.from_seed_unchecked(bytes 1..32) —
    the function keys are circuit-deterministic; the signer is
    irrelevant.
· **THE NEW LANDMINE (probe-isolated): the wasm's record parser REJECTS
  small non-zero group literals** — `999987group.public` → 'Failed to
  parse input #2 (Token.record)' while `0group.public` and the
  big-nonce form parse. The synthesis record uses the
  acceptance-proven nonce shape.
· **THE ARTIFACTS (both pairs synthesized in ONE script run):**
  · transfer_private: .prover **271,594,300 B sha256
    3333240fbc673dfac306306a0bba166f220c61ccb461142880f543bf3f378526**
    (333s single-threaded on namecheap vs 1,171.5s for the testnet
    analog on the VM — the box is ~3.5x faster) + .verifier 673 B
    sha256 de12f565d673d347ae7396793515e0875a99eaa93a9223ae9218f4d05a006128.
  · transfer_public_to_private: .prover **76,368,364 B sha256
    5d31cceae3d5f142dbd828a80aa0eca74c2ba61a739d13011fa1bed26d9a73b9**
    (115s) + .verifier 673 B sha256
    6eecf9c191247399c565aaad75200dcfb39bb0532d4599fcf3d273af844b8f78.
  Both size-match their testnet analogs (271,585,052 / 76,377,660).
· **THE RELEASE:** `aleo-keys-mainnet-v1` (id 479074176) — the 4 assets
  uploaded from namecheap via the GitHub API (datacenter-to-datacenter;
  the dev host's gh token passed one-shot, deleted immediately after).
  Both .verifier downloads verified byte-exact.
· **THE MIRROR:** workers/prover/src/index.js + the 4 mainnet pins →
  deployed from the apecsdev VM (wrangler, Worker version
  **e7cf5d30**) → LIVE-VERIFIED byte-exact at
  https://prover.nito.cash/assets/ (both verifiers + the FULL 272 MB
  prover hashed through the mirror).

**§13.18 ITEM 4 EFFECTIVELY CLOSED FOR THE CURRENT STATE — the MAINNET
freezelist is EMPTY, proven from the root alone:** the live mainnet
`freeze_list_root[1u8]` reads
`3642222252059314292809609689035560016959342421640560347114299934615987159853field`
— EXACTLY the SDK empty-tree fold (== the testnet root, §13.11) — and
the synthesis run re-verified it live (the empty-fold gate passed +
`getLeafIndices` returned the [1,1] bracket). The wallet's
buildUsdcxFreezelistProofs([], …) path works on mainnet TODAY with no
tree data. THE CAVEAT: when Circle ADDS the first frozen address the
root CHANGES — the offline-from-empty proof breaks and the wallet needs
the tree acquisition path (the §13.10 work item re-opens; the
finalize's block_height_window + [2u8] rotation slot is the chain-side
mitigation window).

**REMAINING (the §13.18 queue):** the receive-page redesign (the owner's
model: stablecoins default; BCH behind the Cauldron swap; credits
contextual), ⭐ the DEX-watch (ALEO carriers on ChangeNOW/SimpleSwap/
SideShift + Aleo-native swap programs), and the eventual first REAL
mainnet send/shield (the funded-mainnet milestone — needs mainnet ALEO
credits + the USDCx bridge).


### 13.22 THE DEX-WATCH RESULT (2026-12-12, the §13.18 item 6 sweep)

**NO ALEO CARRIER ON ANY OF THE THREE INSTANT-SWAP SERVICES** (live
probes, 2026-12-12):
· **ChangeNOW**: the v1 currency list (1,337 entries) carries ZERO aleo
  tickers; the pair route (from_currency=aleo) 404s. NOT listed.
· **SideShift**: the /api/v2/coins list (197 coins) — ZERO aleo entries.
  NOT listed.
· **SimpleSwap**: no public currency-list API (all candidate routes 404);
  the coins page carries no aleo text; the market pair route 404s. No
  positive evidence of listing — treat as NOT listed.

CONSEQUENCE: the wallet's gas-acquisition copy stays correct — ALEO
credits come from the EXCHANGES (Gate.io, MEXC — the recorded acquire
flow) or the testnet faucet; there is still NO instant-swap rail. The
watch stays OPEN as a standing re-check (re-probe the three carriers +
the Aleo-native swap-program ecosystem — the deeper on-chain leg
remains unexplored) at the next natural session boundary.


### 13.23 THE FINAL SESSION STATE (2026-12-12, sixth session end — READ FIRST next session)

**THE §13.18 MISSION QUEUE IS FULLY EXECUTED.** The commit chain of the
window (all CI-green, all deployed — the Aleo tests rode every run):

· `026fd01` — the SEND UI + the SHIELD surface in ONE commit (§13.19 +
  §13.20: `lib/aleo/convert.js`, the store `convertUsdcx` +
  `fetchUsdcxPublic` + `sendUsdcx`/`parseUsdcx` from the same session,
  Send.vue's asset rail, Receive.vue's SHIELD card; 127 files / 1,242
  tests green).
· `4b3565f` — the Amount.vue created-hook CI-killer fix (the unhandled
  getTicker rejection; the run-48912875063 postmortem + the
  zero-unhandled-rejections regression pin).
· `1df4df5` — the MAINNET KEY MIRROR complete (§13.21: both pairs
  synthesized offline on namecheap, released `aleo-keys-mainnet-v1`,
  Worker `e7cf5d30` serving all four byte-exact; the mainnet-freezelist-
  EMPTY discovery).
· `a1f94e5` — the DEX-watch result (§13.22: no ALEO carrier on any of
  the three instant-swap services).
· `51367a4` — the first docs sync (the AGENTS Aleo-section restructure +
  the namecheap gate-box lesson + the USDCX-ALEO.md status + the §13.18
  marker).

**THE REMAINING QUEUE (the honest list):** (1) the receive-page redesign
(the owner's model: stablecoins default; BCH behind the Cauldron swap;
credits contextual — a design-decision-heavy item, take it fresh with the
owner); (2) the first REAL mainnet send/shield (needs mainnet ALEO
credits + a real USDCx bridge deposit — the golden path is fully wired:
the mainnet mirror rows are LIVE, the freezelist proofs work from the
empty root TODAY); (3) the standing DEX-watch re-check (the Aleo-native
swap-program leg remains unexplored).

**THE STANDING DISCIPLINES (unchanged + the new ones):** the §13.18
discipline list REMAINS in force (the literal SDK specifiers, the
positional fetchRemoteKeys, the per-weight priority rule, the
state-changes-as-oracle confirmation rule, the scanner-lag UX note, the
pull-index scanner). NEW this window: the wasm's record parser REJECTS
small non-zero group literals (999987group fails; 0group + the big-nonce
form parse); the program source route is `?source=true` returning a
JSON-QUOTED body (LEO headers + AVM bodies — Program.fromString accepts
it); the app libs' '@/' ALIAS imports do NOT resolve in plain node
(inline the logic in scratch probes — the script must live INSIDE
apps/web so the bare @provablehq specifiers resolve); a vi.fn() defaulting
to undefined POISONS a store commit path (default the mocks); an
unhandled rejection fails the WHOLE vitest run regardless of the test
count (the Amount.vue lesson — never leave a floating promise in a
created hook).

**THE BOX FACTS (the operational state):** the apecsdev VM was
UNTRUSTABLE this window (the parallel PQAI Rust prover at 174% CPU → 6
spurious timing failures on a 47-min run) — `apecsdev-namecheap`
(153.79.252.163, root, 8 CPU/11 GB, pnpm 9.15.4 + node v22.23.5) is the
CLEAN GATE: tree rsync to /root/nito.cash → frozen install 13s (warm
store) → the full suite + coverage in ~83s. ALWAYS `uptime`-check the VM
before trusting a run there. The namecheap box also carried the mainnet
key synthesis (333s + 115s single-threaded) + the GitHub release upload
(the dev-host gh token passed one-shot via scp + deleted immediately).
The synth scratch lives at /root/nito.cash/apps/web/.synth-mainnet-keys.mjs
+ /root/synth/{aleo-src,out} on namecheap (OUTSIDE the repo; the artifacts
are IN the release, nothing else needed).


### 13.24 THE NEXT SESSION — THE RECEIVE-PAGE REDESIGN, D1–D5 (2026-12-12, the FULL HANDOFF — READ THIS + §13.23 FIRST)

**THE ALEO INTEGRATION IS ENGINEERING-COMPLETE — NOTHING REMAINS ON THE RAIL
ITSELF.** Every engineering surface is built, tested, and live: the account
derivation (account.js + the golden vectors), the record + credit scans
(scan.js, live-verified both sides), the freezelist proof gate (freezelist.js —
BOTH networks' roots proven the EMPTY tree from the root alone), the masked
send (send.js + the Send UI §13.19), the shield (convert.js + the Receive
card §13.20), the key mirror on BOTH networks (aleo-keys-testnet-v1 +
aleo-keys-mainnet-v1 — all four assets live byte-exact at
prover.nito.cash/assets/, Worker `e7cf5d30`), the Amount.vue CI fix, the
DEX sweep, and the full docs sync (§13.23 + AGENTS + README + USDCX-ALEO).
The TWO deferred items are NOT integration work: the first funded MAINNET
send/shield (the owner defers to next week — needs mainnet ALEO credits +
a USDCx bridge deposit; the golden path is fully wired: the mirror rows are
LIVE, the freezelist proofs work from the empty root TODAY) and the standing
DEX-watch re-check (research; the Aleo-native swap-program leg).

**THE NEXT SESSION'S MISSION = THE RECEIVE-PAGE REDESIGN (§13.18 item 5),
items D1–D5 — take the owner's rulings LIVE at the top of the session, then
build.** The owner's recorded model (§13.18): stablecoins default — PUSD,
MUSD, USDCx; BCH hidden behind the Cauldron swap; credits surfaced
contextually; testnet/Sepolia gets the additional-assets list.

**THE CURRENT GROUND TRUTH (apps/web/src/views/Receive.vue, verified
2026-12-12):**
- The rail: `<Tabs :tab="receiveAsset" :tabs="receiveAssets">`, data
  `receiveAsset: 'PUSD'` / `receiveAssets: ['PUSD', 'MUSD', 'USDCx']` —
  stablecoins-first is ALREADY structurally true.
- The PUSD + MUSD tabs share ONE template (`receiveAsset !== 'USDCx'`): the
  BCH-address QR + `getAddress('BCH')` + the explainer "This ONE address
  receives BOTH Bitcoin Cash (BCH) and {{PUSD|MUSD}} — send either to it."
  All BCH CashTokens ride the SAME BCH address; there is NO separate PUSD
  address.
- The USDCx tab: the Aleo testnet chip, the USDCx balance + record count,
  the SHIELD card (§13.20: the public-balance line, the staged rail that
  SURVIVES the zeroed balance, the retry affordance), the CONTEXTUAL gas
  banners (insufficient = error-container; low = secondary-container), the
  "NOT the BCH address" explainer, the Footer copy + check-incoming buttons.
- NO BCH tab; NO Cauldron UI anywhere in the app (the only reference is the
  derivation-path convention comment `src/lib/bch/external-wallet.js:7`).

**THE DECISION MENU (presented to the owner 2026-12-12 — get the rulings,
then execute):**
- **D1 (the core) — the BCH story.** RECOMMENDED: keep the same QR on the
  stablecoin tabs; reframe the explainer as the Cauldron flow ("Paying in
  BCH? Cauldron swaps it to <PUSD> before it lands — same address.") — BCH
  is never a tab, but the physical same-address fact stays STATED (removing
  it is dishonest: BCH does land at that address). Alternatives offered: a
  4th "BCH (via swap)" tab, or removing the BCH mention entirely.
- **D2 — MUSD on the rail:** keep with a "Coming soon" chip (the roadmap
  pick is RECOMMENDED but decision pending) or drop until the owner decides.
- **D3 — the additional-assets list on testnet** (the model's
  "testnet/Sepolia gets the additional-assets list"): the owner names the
  assets (candidates: the chipnet tPUSD stand-in, the Sepolia test-USDC the
  bridge uses).
- **D4 — the Send rail order** (Send.vue = BCH | USDCx, BCH default, its
  flow unchanged): mirror the stablecoin-first model or keep.
- **D5 — the SHIELD card prominence:** keep inside the USDCx tab or elevate.

**THE STANDING RULES THAT GOVERN THE REDESIGN (all recorded, all in force):**
- 100% Tailwind/M3 — zero scoped CSS; the M3 component map + the marker
  classes kept for specs (see the M3 MAKEOVER section in AGENTS.md).
- Credits surface CONTEXTUALLY only (never standing chrome); persistent M3
  banners, NEVER toasts; aux fetches never clobber real toasts.
- The scanner is a PULL index (a fresh scan per action); the receive UX keeps
  the fresh-view-key ~10-min scanner-lag note.
- The QR plate renders native black-on-white in BOTH themes (the f246fea
  fix — never path-fill the plate).
- Direct-path imports for header/popup children (the circular-import trap).
- The visual gate: the baseline lives on the apecsdev VM ONLY (re-capture
  after any intentional change); CHROME_BIN=~/apps/chrome-portable/opt/
  google/chrome/chrome. The dev-host baseline copies were DELETED — never
  rsync them over the VM's.
- The test family: `receive-assets.spec.js` is THE spec (plus views.spec /
  components-misc as touched); the coverage ratchet is the 89% floor; an
  unhandled rejection fails the WHOLE vitest run — never leave a floating
  promise in a created hook (the Amount.vue lesson).

**THE VERIFICATION RECIPE (the box discipline):**
- The CLEAN GATE = `apecsdev-namecheap` (root, 153.79.252.163, 8 CPU/11 GB,
  pnpm 9.15.4 + node v22.23.5): rsync the tree (minus .git/node_modules/
  dist/coverage/NOTES/scratch) → `pnpm install --frozen-lockfile` (13 s) →
  `node node_modules/vitest/vitest.mjs run --coverage` from apps/web (~83 s).
- ALWAYS `uptime`-check the apecsdev VM before trusting a run there (the PQAI
  prover load lesson, §13.23); the VM remains the BUILD host + the
  visual-gate host (the portable Chrome).
- One task = one commit + push; CI (Node 24 + pnpm 10) is the deploy gate;
  the repo is SHARED — stage explicit paths only.

**GIT/RELEASE STATE AT HANDOFF:** HEAD = `982619a` (pushed, CI-green). The
window's chain: `ad63373` (send §13.19) → `026fd01` (shield §13.20) →
`4b3565f` (Amount.vue CI fix) → `1df4df5` (mainnet mirror §13.21) →
`a1f94e5` (DEX sweep §13.22) → `51367a4` + `982619a` (the two docs syncs),
interleaved with the parallel team's `2f4ddba`/`b629266`/`bcb3172`
(quantum-vault — their files in the working tree are THEIRS, never stage
them). Releases: `aleo-keys-testnet-v1` + `aleo-keys-mainnet-v1`; Worker
`e7cf5d30`. The scratch (probe-*.mjs, the .aleo sources,
.synth-mainnet-keys.mjs on namecheap, /root/synth on namecheap) is untracked
ON PURPOSE — do not commit it. Testnet acceptance balances (for any UI
polish runs): golden `aleo1ja4vpq9q4wjws3tkwdwxcd0hvudyaake978lr5lg99lfzv3d5g8qwg9e9v`
= 7 USDCx private + ~8,987,863 microcredits public; account #1
`aleo1psuefm2s98s2s4wjfg4p5ax5n6xpu2t0672ru9sfygzaeq8mfupsczf2sq` = 3 USDCx
private. Acceptance txs: conversion `at17chvgn…r8dy`, private send
`at192nxe…pfp3x` (CONFIRMED).

---

### 13.25 §13.24 STATUS (2026-12-12/13, the Cauldron session — cross-reference)

**THE RECEIVE-PAGE MISSION IS IN FLIGHT, interleaved with the Cauldron DEX engine
build** — the owner reassigned the engine to the same workstream and ruled the D-series
as the UI tranche of that build. The authoritative record is now
**`docs/CAULDRON-ENGINE-HANDOFF-2026-12-12.md`** (the rulings, the signed-off copy,
the plan). Status at this marker:

- **D1 — RULED + SIGNED OFF.** No 4th "BCH (via swap)" tab; BCH is hidden from the MAIN
  UI; an opt-in "expanded" reveal carries the same-address fact + the auto-swap default
  (honestly labeled "coming with the Cauldron integration") + the direction-neutral
  cauldron.quest line. The exact copy is in the Cauldron handoff §5. The owner also
  CORRECTED this handoff's D1 example sentence ("Paying in BCH? Cauldron swaps it to PUSD
  before it lands") as directionally wrong — no copy may assert the un-built in-flight
  conversion.
- **D2 — RULED: MUSD DEFERRED.** MUSDv0/v1 are LEGACY and FORBIDDEN (MUSDv1 WAS HACKED);
  MUSDv2 is NOT LIVE (verified against moria.money's own bundle + the Cauldron indexer +
  their 2026-12-10 X post — a 🛠️ staking teaser, not a launch). The tab KEEPS its place
  (T-C shipped) with the owner's exact collapsed copy: just **"MUSD v2 is coming soon"**
  (the rest dropped, 2026-12-14).
- **D3 / D4 / D5 — OPEN**, to be taken LIVE at the Cauldron T-C (the UI tranche).

**The Aleo rail itself stays ENGINEERING-COMPLETE (§13.23) — unchanged by any of this.**
