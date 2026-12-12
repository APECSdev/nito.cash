<!-- README.md -->

# Nito.cash — Hush Your Money™

![Nito.cash Poster](https://nito.cash/poster.jpg?1795353457)

[![ci](https://github.com/APECSdev/nito.cash/actions/workflows/ci.yml/badge.svg)](https://github.com/APECSdev/nito.cash/actions/workflows/ci.yml)
[![codecov](https://codecov.io/gh/APECSdev/nito.cash/graph/badge.svg)](https://codecov.io/gh/APECSdev/nito.cash)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)
![Vue](https://img.shields.io/badge/Vue-3.5-4FC08D?logo=vue.js&logoColor=white)
![pnpm](https://img.shields.io/badge/pnpm-workspace-F69220?logo=pnpm&logoColor=white)
![BCH](https://img.shields.io/badge/Bitcoin%20Cash-BCH-0AC18E)

> **Shielded stablecoin payments, made simple.**

A privacy-focused Bitcoin Cash (BCH) wallet and ZK proving stack.

## Nito Cash — Private Payments (flagship feature)

The headline build is the **first shielded pool for ParyonUSD
(PUSD) on BCH Chipnet** — sender, receiver, and amount are all masked. A BN254
Groth16 zero-knowledge proof (split across 5 transaction inputs so it fits the BCH
VM's cost limits) proves each note transition is valid, while a CashToken-aware
**covenant** independently enforces the exact same transition on-chain: the covenant
recomputes the proof's `actionHash` public input from the values it applies and
requires a match, welding the ZK proof to the precise note transition. Pool state
`{merkleRoot, nullifierSetHash}` rides in a mutable CashToken NFT, so value moves
**shielded → shielded** with no public link between deposits and withdrawals.

The full pool lifecycle is **live and confirmed on chipnet** — deploy, shield,
private transfer, and withdraw:

| Step | Tx | Confirmed | What it does | On-chain shape |
| ---- | -- | --------- | ------------ | -------------- |
| **DEPLOY + SHIELD** | TX-D | [block 329722](https://chipnet.imaginary.cash/tx/bd72f1f367cc5e6e8e9f485d84f308ae5e3f80e66b34f82998c7a38eb1698e1a) | pool covenant + 5-chunk verifier deployed; 1,000,000 public PUSD → shielded | 3 in / 9 out · 976 B |
| **TRANSFER** | TX-T | [block 329722](https://chipnet.imaginary.cash/tx/b0a488db5b7e9bac07eebc45977523cd0730ddfe078571f2e17135231e30546b) | pure shielded → shielded: no public value moves, no link in or out | 7 in / 7 out · 36,784 B |
| **UNSHIELD** | TX-U | [block 329736](https://chipnet.imaginary.cash/tx/e90b9a568d6908bf507e3239cde8b5ef055f9377aa95240d14453669f784717d) | 250,000 PUSD back out publicly; 750,000 stays shielded | 7 in / 8 out · 36,859 B |

**⚡ Multiple shielded transfers in ONE block.** The pool supports parallel shielded
spending: three chained shielded→shielded **TRANSFERs** — each spending the previous
transfer's pool output — were confirmed together in a **single block,
[329764](https://chipnet.imaginary.cash/block/00000000000013e42e5d7d9eb402afde2c977b7b688c7aade0633db66d88f668)**
([`60fe613e…`](https://chipnet.imaginary.cash/tx/60fe613ec853043908b8dc83fac8165da5b6b7f0ef3e26a4299fd87560784273) · [`7d89f877…`](https://chipnet.imaginary.cash/tx/7d89f877fe22b6ad6e684b17544aaa9e1dbd688dce812d1ff5e76159773ce9e3) · [`ebc6e4f9…`](https://chipnet.imaginary.cash/tx/ebc6e4f9c25bb511781726948e95bcbc6ad0652ccd9756663379c2b2fb76fc0e),
each ~36.8 KB, no public value moved). Because a transfer spends the prior transfer's
pool output, many private payments can settle in the same block. (Same Option B
redeployment [`aa20a458f7…`](https://chipnet.imaginary.cash/address/bitcoincash:prqnx4s2pqjwslu9v5lz4g6mz7v330mjksa5laj9ux)
as the lifecycle above.)

> Chipnet proof-of-concept with a disclosed 1-of-1 trusted setup — a full MPC
> ceremony is mandatory before mainnet. The complete technical design (circuit,
> covenant, verifier patching, and per-transaction worked examples) lives in the
> companion repo **[APECSdev/pusd-shielded-pool](https://github.com/APECSdev/pusd-shielded-pool)**.

**Why ~37 KB?** ≈96% of every shielded-pool operation (shield / transfer / unshield) is
the **Groth16 verifier executing on-chain** — five chained P2SH32 inputs (~35.4 KB of
unlocking bytecode) that are pure cryptographic machinery, structurally identical for
every transaction. (The one-time DEPLOY only *creates* the pool + five verifier UTXOs —
976 B, no verifier execution; the ~37 KB appears when those verifier inputs are spent.) That is the
irreducible cost of trustless verification, not overhead. The covenant pins only six
inputs (`in[0..4]` verifier + the pool covenant at `in[5]`, with the genesis stage fixed
at `in[3]`) and its own re-creation output `out[0]`; the remaining sats/token inputs are
**fee funding** the covenant never reads. So the reference transactions carry **only
structurally-meaningful I/O**: the TRANSFER and UNSHIELD omit the fungible-token
pass-through entirely (the covenant never validated that net-zero self-transfer, so it
was removed), leaving the six pinned inputs plus one sats funding input. A SHIELD keeps
one extra input (the token deposit being shielded), and an UNSHIELD keeps one extra
output (the public payout). See
[CHIPNET.md — the on-chain build record](https://github.com/APECSdev/pusd-shielded-pool/blob/master/CHIPNET.md).

### The second privacy rail — USDCx on Aleo

Nito.cash also carries the **first private stablecoin on Aleo**: **USDCx**, issued by
**Circle** via xReserve and backed 1:1 by USDC. The wallet derives an Aleo account locally
from your own seed (the spend key never leaves the device), receives shielded USDCx from
any USDCx wallet, bridges in via xReserve, and **shields the public bridge balance into
the private rail in one button** — all proving happens in-browser via SnarkVM.

The full lifecycle passed a **funded end-to-end acceptance on-chain** (2026-12-11):
bridge deposit → public balance → `transfer_public_to_private` (private Token record
minted) → a **masked cross-account transfer** (sender, receiver, and amount all hidden)
→ the recipient's wallet decrypted its record. Fees are flat and tiny (~4,600
microALEO ≈ $0.00008 per transfer). The heavy proving keys (272 MB + 76 MB) are
pre-synthesized once and mirrored at `prover.nito.cash/assets/`
([aleo-keys-testnet-v1 + aleo-keys-mainnet-v1](https://github.com/APECSdev/nito.cash/releases))
— a one-time download replaces a ~20-minute in-browser synthesis.

## Getting started

Requires **Node 24** and **pnpm** (`corepack enable && corepack prepare pnpm@latest --activate`).

```bash
pnpm install          # install the whole workspace (frozen lockfile)

pnpm dev              # run the wallet dev server (apps/web)
pnpm build            # production build of the wallet -> apps/web/dist-vite
pnpm test:unit        # unit tests (apps/web)
pnpm lint             # eslint (apps/web)

pnpm prover:deploy    # deploy the ZK prover via the apecsdev VM -> prover.nito.cash
```

The prover's WebAssembly artifact (`workers/prover/src/orchard.wasm`) is committed, so
deploying it does **not** require a Rust toolchain. See `AGENTS.md` for full contributor
guidance (PNPM rules, Ledger integration plan, monorepo layout, and the phased Vue 3 /
Tailwind modernization).

---

## Anatomy of Nito.cash wallet

- [x] Maximum Convenience: 9.5
- [x] Excellent Privacy: 9.0
- [x] Pretty Good Security: 8.0

## Improving the on-boarding experience for newcomers

> There are a few (well-known) wallet providers that offer simplified on-boarding processes for newcomers; most commonly by using a traditional __username & password__ for account security. However, in the spirit of encouraging a __non-custodial, censorship-proof__ world; with a future, free from the tragedy of oppression that continues to plague our societies, they have not been considered in this brief analysis.

__Today's newcomers will commonly experience the following:__

1. Open their respective app store (Android or iOS).
2. Search & download the app recommended by their sponsor.
3. Install the app.
4. Create a new wallet.
5. Secure the 12 seed words protecting their new wallet.
6. Confirm (all or some of) the 12 words to complete the setup process.
7. Open the 'Receive' screen for a QR code.
_(sponsor scans QR code for their address and sends)_
8. Newcomer confirms receipt of "first crypto" from their sponsor.

(average time to complete: __5 - 10 minutes__)

__NOTE:__ Step \#5 has consistently proven to be highly problematic.

---

__Nito.cash newcomers experience ONLY the following:__

1. Open their camera phone.
2. Scan the QR code shown on their sponsors phone.
3. Newcomer confirms receipt of "first crypto" from their sponsor.

(average time to complete: __25 - 30 seconds__)

## It's _really_ best to KISS when introducing crypto

Do you know how many __first-time users__ actually care about __securing__ their seed phrase?

__NONE__

..and that's why Nito __Keeps It Super-Simple__

Sponsorships take __less than 30 seconds__ from the moment a newcomer opens their phone, until they receive their very first crypto. The experience is __fast and painless.__

Nito further provides __ALL the necessary education__ for the newcomer; but at a time that's convenient for __THEM.__ And that way, the two parties are free to immediately resume their previous activity.

## Nito sponsorships are effortless

By offering __just $1.00 sponsorships,__ you can potentially introduce hundreds of first-time users to the wonderful world of crypto. Some of the __most welcoming__ newcomers for Nito sponsoring have included:

1. Friends & family
2. Classmates
3. Bartenders and waiters
4. Uber (ride-share) drivers
5. Party guests
6. Conference attendees

_and the list goes on and on..._

## Move your money with maximum discretion

> Everyone should have a right to privacy when it comes to THEIR OWN MONEY.

Nito.cash integrates emerging technology that improves the privacy long sought after by
the crypto community — including a Halo 2 / Orchard zero-knowledge proving service
(`@nito.cash/prover`, live at `prover.nito.cash`) for shielded transitions, and the
Circle **USDCx** private-stablecoin rail on Aleo (in-browser SnarkVM proving with
pre-synthesized mirrored keys — see above).

_Please visit __[r/NitoCash](https://reddit.com/r/NitoCash/)__ for the latest information regarding ongoing development._

## Is it the end for "seed phrase" wallets?

__Absolutely NOT!__

The purpose of Nito.cash is to be a super convenient, on-boarding wallet for newcomers. __It is NOT meant to serve as a "primary" daily driver for ANY user.__ Security compromises were made to ensure that newcomers are immediately introduced to an __enjoyable crypto experience.__ After which, they can choose to slowly build on their education, while exploring their specific interest(s).

__Guides are available in-app, on topics including:__

- [ ] Which wallet(s) will eventually best serve their needs.
- [ ] How to safely and securely protect their private keys.

__Cheers to that!__

---

## Repository structure

This is a pnpm **monorepo** with three packages:

| Package             | Path             | What it is                                                          |
| ------------------- | ---------------- | ------------------------------------------------------------------- |
| `@nito.cash/web`    | `apps/web/`      | The Nito.cash wallet — a client-side Vue SPA, deployed to Cloudflare Pages. |
| `@nito.cash/prover` | `workers/prover/`| A Halo 2 / Orchard ZK prover (Rust → WASM), deployed as a Cloudflare Worker at `prover.nito.cash`. |

**Related repo:** **[APECSdev/pusd-shielded-pool](https://github.com/APECSdev/pusd-shielded-pool)** — the
shielded-pool circuit, covenant, and on-chipnet build records behind Nito Cash
Private Payments.
