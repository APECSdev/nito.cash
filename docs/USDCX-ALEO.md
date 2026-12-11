# USDCx on Aleo — Privacy-Stablecoin Rail Research

Verified via fetch of the authoritative source (`https://aleo.org/usdcx/`, fetched
live). This informs the wallet's private-stablecoin rail decision (Milestone 1).

## What USDCx is (verified)

- **The first private stablecoin on Aleo**, built by **Circle + Aleo**.
- **Live on Mainnet now** (per the Aleo page).
- **Fully backed 1:1 by USDC** held in **Circle xReserve** — Circle's infrastructure
  that lets a blockchain team deploy a USDC-backed stablecoin. USDCx is minted on
  Aleo via xReserve; native USDC (Circle-issued, backed by cash/cash-equivalents) is
  deposited in the xReserve contract, and USDCx is backed 1:1 by that.
- **Privacy via Aleo's zero-knowledge (ZK) cryptography** — the network
  "mathematically verifies transactions without revealing the underlying data."
  Transactions, balances, and activity "remain fundamentally private."
- **Programmable privacy balanced with auditable security** — "control what you
  share on your terms" (selective disclosure / compliance optionality).
- **xReserve minimizes bridge trust** via **cryptographic attestations** verifying
  deposits/withdrawals, and enables seamless 1:1 transfers between USDCx and the
  broader USDC ecosystem.
- **Acquisition:** bridge existing USDC from a supported network (e.g. Ethereum) to
  Aleo via xReserve. (Verified current flow: `usdcx.aleo.org` / `developers.circle.com/xreserve`;
  the older `xreserve.xyz` domain is EXPIRED. Testnet delivers PUBLIC USDCx — see the
  integration-status section below.)
- **Caveat:** USDCx is private ONLY on Aleo. "Transactions involving USDCx on
  non-Aleo chains are not private by default."
- Hardware-wallet support exists: private USDCx transactions on **Ledger** (per
  Aleo/Ledger coverage).

## Why it matters for Nito.cash

USDCx validates the core thesis of the **Privacy / Nito Cash rail**: a USD
stablecoin whose transfers are shielded by ZK, with opt-in auditability. It is the
strongest "private USD" rail available today because it combines:

1. **Circle trust/liquidity** (real USDC backing, not an algorithmic or niche asset), and
2. **purpose-built ZK privacy** (Aleo's record model + selective disclosure), and
3. **compliance optionality** (auditable when needed).

This is exactly the UX Milestone 1 targets (hold USD privately, pay out as needed).

## vs the BCH-native options (PUSD / MUSD)

| Axis | USDCx (Aleo) | PUSD (BCH mainnet) | Chipnet stand-in (our pool) |
|------|--------------|--------------------|-----------------------------|
| Backing | Circle USDC 1:1 | ParyonUSD reserves | valueless test token |
| Privacy | Aleo ZK (native) | none (transparent CashToken) | our Groth16 covenant pool |
| Chain | Aleo | BCH | BCH Chipnet |
| Maturity | Mainnet, live | Mainnet | PoC (TX-S1/T1/U1 proven) |
| Wallet cost | Aleo acct + xReserve bridge + Aleo proving | BCH CashTokens | BCH + our covenant |

USDCx/Aleo is the **production-grade private-USD rail**; our BCH covenant pool is
the **sovereign BCH-native** path (no foreign-chain bridge, keeps value on BCH).
They are complementary: USDCx for mainstream private-USD, the BCH pool for
BCH-native privacy. Both fit the 4-wallet model as "Privacy" rail options.

## Integration status — ALL MILESTONES SHIPPED + THE FUNDED ACCEPTANCE PASSED (2026-12-11)

Every item below from "Integration implications" is DONE and proven live on-chain —
full dossier in `docs/ZANO-FUSD-INTEGRATION-HANDOFF-2026-12-11-NITO.md` (§13.6–§13.17):

- **Aleo account support**: local key derivation from the wallet entropy, view keys,
  the record model — `src/lib/aleo/account.js` + the production RecordScanner scan
  (`scan.js`), verified live both sides.
- **xReserve bridging**: the CURRENT flow verified end-to-end — `faucet.circle.com`
  (test-USDC on Sepolia) → the bridge (ui: `usdcx.aleo.org`; docs:
  `developers.circle.com/xreserve` — **`xreserve.xyz` is an EXPIRED parked domain**) →
  the mint is AUTOMATIC (~15 min on testnet) and delivers a **PUBLIC USDCx balance**;
  `transfer_public_to_private` (our mirrored key) converts to the private rail.
  Mainnet: deposit real USDC → real USDCx on Aleo mainnet.
- **Client-side SnarkVM proving**: in-browser wasm proving with our **key mirror**
  (the proving/verifying pairs pre-synthesized ONCE and served from
  `prover.nito.cash/assets/` — 272 MB transfer_private + 76 MB conversion — the BCH
  zkey pattern; a one-time download replaces a ~20-minute in-wasm synthesis).
- **The funded acceptance**: bridge → public → private conversion → the production
  `buildUsdcxTransfer` → **3 USDCx delivered MASKED cross-account** → the recipient's
  production scan decrypted its record. Fees flat: conversion ~2,304 · transfer_private
  **4,611 micro** ≈ $0.00008.

## Sources

- `https://aleo.org/usdcx/` (authoritative — backing, xReserve, ZK privacy, mainnet).
- Corroborating coverage: Cointelegraph ("Circle Develops Privacy-Focused USDCx With
  Aleo"), Tangem ("Aleo and Circle Unveil Privacy-First USDCx Stablecoin"), Ledger
  coverage (private USDCx on hardware wallets).
