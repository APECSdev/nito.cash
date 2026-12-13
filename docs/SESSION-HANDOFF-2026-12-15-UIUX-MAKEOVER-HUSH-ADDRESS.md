# SESSION HANDOFF — 2026-12-15
# The UI/UX Makeover (the owner's 9 rulings) + THE HUSH SHIELDED RECEIVING ADDRESS (v1)

**READ THIS FIRST in every session that touches the web UI, the pool receive UX, or i18n.**
It carries: the makeover's commit chain + design language, the complete Hush address format
spec (a sender-facing format others may implement against), the role-2 UI retirement record,
the i18n wiring pattern, the Cashonize "two formats" research answer, the v2 unified-address
design + the rulings it owes, and the next-session queue.

---

## 1. The mission — the owner's 9 rulings (2026-12-15)

1. Replace the inherited `rocketman` motif with ORIGINAL SVG art.
2. Ban ALL sub-10px text (11px floor).
3. Persistent navigation.
4. Fully wire i18n across all 5 locales (en-US, de, fr, zh-CN, zh-HK).
5. Tokenize all hardcoded colors.
6. Update Wallet.vue to the multi6 pool design — "BLANKS DO NOT EXIST ANYMORE".
7. Commit + push EACH cycle — the owner reviews LIVE on nito.cash.
8. Wallet.vue is safe to touch.
9. Originally no `.vue <script>`/`.js` edits until the parallel team finished — **LIFTED**
   (their work is COMPLETE: the envelope mission + the registry flip `115504c` + the
   mainnet deferral `f893579`).

The "UI/UX is handed off to the other team" line from 2026-12-15's `f893579` is SUPERSEDED:
after their completion, ALL UI/UX is THIS lane's again.

## 2. The commit chain (all CI-green, all live on nito.cash)

| Commit | What shipped |
| --- | --- |
| `eb5e171` | Persistent M3 bottom nav (Dashboard/Send/Receive/History/Concierge) + History flex-scroll fix + nav i18n keys ×5 |
| `9b1252c` | Rocketman RETIRED → the original masquerade-mask hero; brand-teal/gold/coral + `.brand-canvas` tokens; real dark-mode Splash contrast fix |
| `c9de8bd` | All 89 sub-10px sites raised (min 11px, Concierge wing) |
| `e3a791f` | History rebuilt as the M3 list |
| `edbcf92` | Wallet tranche 1 — the legacy "Shielded balance" header + note/leaf dump retired (one muted pre-multi6 fallback line) |
| `3dd4f4a` | Dashboard hero — 11 hardcoded whites → `primary-fg` tokens (real dark-mode contrast bug); quick-action ⚡✦≡ → SVG icons; Send `bg-[#000]` → `bg-scrim` |
| `a44855a` | Setup 🔐🕶️⚡ + Restore 🔑⚠️ → the inline-SVG family |
| `2d213f1` | Send's inherited `president` Lottie → the original send-flight hero |
| `2007cf7` | **Concierge scroll bug** (user-reported): the App.vue page wrapper had `flex-1` but was NOT a flex container → block layout → content clipped. Fix: the Concierge branch is `flex flex-col flex-1 min-h-0 overflow-hidden` |
| `8ea7d3d` | T6 motion: M3 dialog entrance (`dialogIn`, 240ms, one CSS rule keyed off `.popup.active`, reduced-motion safe) + nav-icon micro-motion + ONE label language (base 500) |
| `a216e0a` | T7: Lobby doors + Earn/Spend cards `animate-rise` 60ms stagger + hover elevation |
| `c27f025`/`f893579` | The OTHER team's docs: the envelope mission COMPLETE (blocks 372,651–372,665), the registry flip `115504c`, **mainnet DEFERRED FOR FUNDS** (no funded wallet; ~660k sats + 1,500 PUSD needed) |
| `1200a9f` | **The role-2 UI fully RETIRED (ruling 6 complete, −669 lines)** — §3 |
| `5492950` | **i18n tranche 1 — the language selector is LIVE** — §4 |
| `15dc44b` | **THE HUSH SHIELDED RECEIVING ADDRESS (v1)** — §5 |

## 3. The role-2 UI retirement (ruling 6 COMPLETE — `1200a9f`, −669 lines)

- Template: the pool selector, blank inventory, vending machine + buy button, proving-asset
  gate, the Shield/Transfer/Unshield flow, and the nito-cash footer are ALL deleted (they
  rendered zero pixels since the 2026-12-14 archive — every role-2 registry entry is
  deprecated).
- **`checkIncoming` ("Check for incoming PUSD") SURVIVES** — re-gated to the LIVE multi6
  pool: it is the envelope RECEIVE mechanism (the breceive acceptance proved B recovers by
  scan from the on-chain envelope; the manual re-scan is the recipient's affordance).
- `created()` now runs ONE passive scan against the live pool (was: role-2 selected pool +
  a duplicate multi6 scan that the single-flight map silently deduped).
- Script: all role-2 state/computeds/methods/watcher removed; the `blanks` import +
  `parsePusd` go too.
- Specs: 11 dead role-2 UI tests retired (1,379 → 1,368); the two live-behavior keepers
  retargeted (CHECK FOR INCOMING seeds a multi6 pool + expects the envelope poolId; the B3
  archive test asserts the role-2 selector state is GONE).
- Verified on the clean gate box: coverage ROSE to 89.94% statements / 91.82% lines
  (dead-code removal raises it).

## 4. i18n (ruling 4) — tranche 1 LIVE (`5492950`); the pattern is established

- **The seam the original devs built, finally wired**: the profile module has carried a
  `setLocale` mutation (state `l`) + the i18n plugin all five locales since the fork — the
  Settings selector was hardcoded-disabled and nothing used `$t()` beyond view titles.
- Settings → Language is LIVE (English / Deutsch / Français / 简体中文 / 繁體中文):
  switching flips the vue-i18n locale in place (legacy mode) AND persists via `profile.l`;
  **App.vue re-applies the saved locale at boot** (guarded — absent store/`$i18n` no-ops).
- First surfaces wired ×5: the Dashboard quick actions + the Settings Basic rows
  (Language/Currency/Dark mode/Notifications/Chipnet + explainer paragraphs).
- **THE WIRING PATTERN**: `$t('ns.key')` in the template; en-US carries the exact current
  English; de/fr/zh-CN/zh-HK translated; **the suite's `$t` mock is IDENTITY — spec
  assertions must expect the KEY, not the English** (e.g. views.spec asserts
  `'dashboard.connect'`).
- REMAINING: Send/Receive/History bodies, the popup dialogs, the Concierge wing's hotel
  copy (script data too — now editable post-freeze).

## 5. THE HUSH SHIELDED RECEIVING ADDRESS (v1) — `15dc44b` — THE FORMAT SPEC

### 5.1 Why it exists (the loss vector it kills)

The raw delivery point was 64 hex chars with NO checksum. The send-side regex accepted any
64-hex; a mistyped character that still decodes as a BabyJub point → the E-class transfer
**confirms on-chain addressed to a key nobody holds** → the recipient can NEVER decrypt that
note (there is no mailbox — the envelope rides the action tx itself). bech32m's checksum
kills the entire transcription-error class; wrong-pastes fail loudly at the prefix.

### 5.2 The format

- **bech32m** (BIP-350) — the checksum-hardened constant; a brand-new format uses the
  stronger checksum. bech32 and bech32m are mutually exclusive by construction (verified +
  spec-pinned via the old-constant twin of our own payload).
- **HRP `hush` (mainnet) / `hushtest` (chipnet)** — the network TAG (the Zcash
  `zs1`/`ztestsapling1`, `u1`/`utest1` convention). The dp BYTES are network-agnostic
  (`notes.js deriveSpendKey` takes no network), so the tag guards the HUMAN: a wrong-network
  code fails with a NAMED error ("That is a mainnet shielded receiving address — you are on
  chipnet."), never a silent wrong-chain scan.
- **Version byte `0x01`** — the segwit-witness/ZIP-316-typecode pattern. Unknown versions
  fail LOUDLY ("unsupported address version — update Nito Cash") instead of silently
  misreading future receiver bytes as a dp. **v2 (the unified address) ships as version
  `0x02` under the SAME `hush` HRP — purely additive; no shared code ever breaks.**
- **TLV payload**: `[version][type][len][bytes]`. v1 carries exactly one item:
  type `0x02` (shielded delivery point), len `0x20` (32 bytes).
  **Type `0x01` is RESERVED for the v2 unified transparent P2PKH leg.**
- v1 string length: **67 chars** mainnet / **71** chipnet (the old hex was 64 — comparable
  QR density).

### 5.3 Golden examples (REAL payloads — wallet B's acceptance dp; verified byte-exact)

```
mainnet : hush1qypzp88dv0nn9cqfyr2new7ar52y79l8n99kykd89ppzcusr4a386aurr3z3sh
chipnet : hushtest1qypzp88dv0nn9cqfyr2new7ar52y79l8n99kykd89ppzcusr4a386aurq4pmzz
```

### 5.4 The codec + the surface

- `src/lib/pool/receive-code.js` (~150 lines, **ZERO new dependencies** — verified no
  bech32 package in node_modules): `encodeReceiveCode(dp, network)` /
  `decodeReceiveCode(code)` (strict: checksum, known HRP, known version, exact TLV,
  canonical length) / `verifyBech32m` (generic, exported for the standard's vectors).
- **Bytes in the core, encoding at the UI boundary** — carrier.js, the envelope, and the
  store seam are UNTOUCHED; the store still receives hex dp bytes (its existing contract).
- Wallet.vue: the display + Copy show ONLY the code; the label is the ruled verbiage
  **"Your shielded receiving address"** (i18n ×5) + the recipient-field label + explainer.
- E-class send: `decodeReceiveCode` ONLY — **HEX IS TERMINATED (the owner's order): raw
  64-hex is rejected** with the clear message; the network tag enforced; the decoded dp
  flows to the store seam as hex.
- Specs (`tests/unit/pool-receive-code.spec.js`): all SEVEN official BIP-350 valid vectors
  + all FOURTEEN invalid vectors (each with the BIP's documented reason — including the
  out-of-range-HRP prefix bytes); golden v1 codes pinned byte-exact on both networks;
  round-trips; every checksum-char flip rejected; the old-constant twin rejected; hex and
  foreign prefixes rejected. The wallet spec pins the hex-rejection + the named wrong-network
  error + the envelope E-action feeding the encoded chipnet code.
- Suite at ship: **140 files / 1,382 tests PASSED; coverage 89.91% statements / 91.82%
  lines (above the ratchet)**.

## 6. The "two formats" answer (the Cashonize question — resolved, cited)

The owner: "almost every native BCH wallet displays TWO FORMATS." VERIFIED from Cashonize
source + libauth + a live encode of our own acceptance address:

- It is **ONE address, ONE bit**: the CashAddress version byte's type bits.
  `p2pkh` (type `0000` → `bitcoincash:q…`) vs `p2pkhWithTokens` (type `0010`, libauth
  version-byte 16 → `bitcoincash:z…`). **Same hash160, byte-identical** — only the first
  character (`q`→`z`) + the checksum differ.
  Live proof pair (the acceptance wallet A):
  ```
  plain : bchtest:qqntm6ckq9r87v47xsjwnddxqha4slm63v2u67zf0x
  token : bchtest:zqntm6ckq9r87v47xsjwnddxqha4slm63vdkfqv0s4
  ```
- Cashonize implements it as the receive-page mode toggle
  (`src/components/receivePayment.vue`: `mode = ref<'bch' | 'token'>` — "Which of the
  wallet's two address forms is shown, the plain one or the token-aware one") +
  `toTokenAddress()` (`src/utils/addressValidation.ts` — a decode→re-encode with
  `type: 'p2pkhWithTokens'`).
- **WHY it exists**: a SENDER-SIDE safety signal carried inside the address — a `z…`-form
  tells the sending wallet "this recipient is token-aware," so token sends to a plain
  `q…` can warn while a `z…` is machine-readable proof. It has **ZERO consensus meaning**
  (the chain validates locking scripts only; both forms lock to the identical P2PKH
  script). Same key, same derivation, same wallet.
- (The SLP `simpleledger:` namespace was the PRE-CashTokens extreme of the same worry — a
  whole separate address namespace + separate wallet + coin-type 245 because off-chain
  tokens could be silently burned. CashTokens made burning consensus-impossible; the
  ecosystem kept only this lightweight signal bit.)

## 7. The v2 UNIFIED address (designed — deferred to the receive-redesign cycle)

One string bundling the **transparent P2PKH receiver (covers BCH AND CashTokens together —
CT has no separate receiver)** + the **shielded dp**; version `0x02` under the same `hush`
HRP; ~103 chars; TLV `[01][14]h160[20B] [02][20]dp[32B]`. Physical sample (real payloads):

```
hush1qgq3gf4aavtqz3nlx2lrgf8fkknqt76c0aagkq3qnnkk8eejuqyjp4fuh0w369z0zlnejjmztxnjss3vwgp67cnaw7ps40hxjy
```

**THE THREE RULINGS OWED BY THE OWNER before the build:**
1. **Which transparent leg** — our transparent wallet ROTATES receive addresses; a unified
   code freezes one address into every shared string (Zcash accepts this). Dedicated account
   index for the unified code vs. pinning a normal receive address?
2. **Send-side receiver selection** — a unified code pasted into the plain BCH send form →
   transparent leg; into the pool transfer form → shielded leg; clear errors when the code
   lacks the receiver a flow needs. Both forms change.
3. **The token-aware form** — the transparent leg should carry `p2pkhWithTokens` (the `z…`
   form): we ARE a token-aware wallet, and CT senders read it as such. (Recommended YES.)

## 8. The next-session queue (in order)

1. **i18n remaining tranches** (ruling 4) — Send/Receive/History bodies, the popup dialogs,
   the Concierge wing (template + script data; the §4 pattern).
2. **THE D1–D5 RECEIVE-PAGE RULINGS** (owner, live — §13.24 of
   `docs/ZANO-FUSD-INTEGRATION-HANDOFF-2026-12-11-NITO.md`, lines ~1663–1730): the
   decision menu (stablecoins default / BCH behind the Cauldron swap framing; MUSD "coming
   soon" chip; testnet additional-assets list; Send-rail order; SHIELD card placement) +
   **the new question**: for transparent token receives, display the plain `q…` or the
   ecosystem token-aware `z…` form? (Recommended `z…` for token requests — Cashonize's
   precedent, §6.)
3. **v2 unified** — after the D-rulings (its natural home is the receive redesign).
4. **The PQAI fleet surface tranche** (Concierge Earn): the tier cards, the tier-4 ~44% fee
   disclosure (the F1 ruling), `lastFlushHeight` rendered only when `flushes > 0`, the C1
   NFT-misdirect filter + C5 Promise.all folded into queue.js, withdrawable tiers 1-3 =
   false.
5. **The Ledger physical device test** (owner runs it when the device is in hand — the
   checklist is in AGENTS.md's Ledger section).

## 9. Landmines recorded this session

- **The `$t` identity mock**: specs assert the i18n KEY, not the English text.
- **BIP-350 vector text must be copied EXACTLY** — a hand-typed vector with 7 extra `l`s
  (107 vs the official 90 chars) failed conformance; extract vectors from the BIP file.
- The app copy uses the CURLY apostrophe (`’`, U+2019); spec `toContain` must match it (a
  straight `'` assertion fails).
- Mixed-case bech32/bech32m is invalid (BIP-350 rule); all-upper accepted, normalized.
- The CashAddr polymod is NOT bech32's (own generators, shift 35, low-5-bits HRP expansion
  only) — do not decode CashAddresses with a bech32 polymod.
- Stale dev-host `node_modules`: verify libauth behavior on `apecsdev-namecheap`, never
  locally (the standing AGENTS warning; re-hit this session).
- A Concierge-class fixed-height flex page needs every `overflow-hidden` child `shrink-0`,
  and the App.vue page wrapper MUST BE a flex column (`flex flex-col`) — `flex-1` alone
  reverts children to block layout.
- Visual baseline lives on the apecsdev VM ONLY (`scripts/visual-baseline.mjs capture`,
  CHROME_BIN= the portable Chrome); re-capture when pixels intentionally change.

## 10. Verification recipes

- **Suite (the clean gate box)**: rsync the tree to `apecsdev-namecheap:/root/nito.cash` →
  `cd apps/web && timeout 160 node node_modules/vitest/vitest.mjs run` (add `--coverage`
  for the 89% ratchet check; ~170s).
- **Live review**: push to master → CI (build+test → Cloudflare Pages Direct Upload) →
  nito.cash. Current UI review points: the bottom nav, the masquerade Splash, the History
  M3 list, the Dashboard hero, Settings → Language, Wallet → Nito Cash → the `hush1…` /
  `hushtest1…` shielded receiving address (+ Copy), and the multi6 pool panel as the only
  pool surface.
