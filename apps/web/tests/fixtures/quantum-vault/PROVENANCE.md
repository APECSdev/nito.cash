# The upstream reference deployment's mainnet byte-oracle (public chain data)

**What this is.** The canonical mainnet transactions of the upstream reference deployment
(github.com/mainnet-pat/pq-vault, "PQVault") — plus every on-chain component
extracted from them — captured as the byte-level ground-truth oracle for our CLEAN-ROOM
in-app PQ vault implementation (`Schnorr + SLH-DSA-128s hybrid with Q-Day Escape`, scheme
`100'`, per the owner's order 2026-12-11: implement from FIPS 205 + CHIP-2026-06 + the
published upstream docs/thread + the on-chain txs — NOT from vendoring pq-vault code, which
ships without a LICENSE).

UPDATE 2026-12-12: the upstream author granted MIT in public — "@0xShomari assume it is
mit, will add later" (@mainnet_pat, Dec 12 11:04 UTC, x.com/mainnet_pat/status/
2131706668153278464); the LICENSE file is still pending in the repo as of that day. Our
posture is unchanged: this implementation is clean-room authored (never vendored), and
the attribution lines above stand — the grant explicitly blesses the docs + on-chain
bytecode reference use this port was built from.

**All of this data is public blockchain state**, pulled 2026-12-11 via the blockchair.com
public API (raw transaction endpoint) from the apecsdev VM. Every txid below was verified
against the raw bytes at capture time (DSHA256 of the serialized tx, display-order reversed,
== the txid). Nothing here is derived from pq-vault's repository code — only from the chain.

## The canonical mainnet transactions

| Role | Txid | Block | Size | Time (block) |
| --- | --- | --- | --- | --- |
| Vault funding (CREATE) | `efe37f6a1cd9b6d415e7c06c1671c41aae0b11a997d30406febc9f1f240649df` | 980,918 | 370 B | 2026-12-08 22:52:54 |
| Hybrid spend (branch `<1>`) | `aebd17ed98e54d0175371052c1798bf49a47f300d8d4ae5be00a6949c5987732` | 980,918 | 10,036 B | 2026-12-08 22:52:54 |
| Q-Day escape (branch `<0>`) | `265b690d764ea3ce0a16fd1600335a160d45468b3359b1f982993cdf03e44535` | 980,918 | 10,016 B | 2026-12-08 22:52:54 |
| Pure SLH-DSA CashTokens spend | `6302dd40acf9af4ead81d75f8042e878c9670d0bc65c6b5930f5e78e3321cf86` | 980,263 | 9,497 B | 2026-12-04 14:13:59 |

The three hybrid-lifecycle txs (fund → spend → escape) all confirmed in **block 980,918**.
The escape provably spends the hybrid spend's own output 1 (`aebd17ed…:1`) — the two-branch
lineage is real on-chain state: the same vault UTXO carries both paths.

## The on-chain lifecycle (economics, measured)

- **CREATE:** `efe37f6a…` — 2 plain P2PKH inputs → out0 = **100,000 sats** to the P2SH32
  vault lock `aa20c1a354f0d3dfc1dd16d82042158a667799756fee2e1d059111f6a46f0ae02d8387`,
  out1 = 3,490,046 sats change to the same P2PKH (`76a914bfe9ed4e…`) that later receives
  every withdrawal.
- **Hybrid spend:** out0 = 50,000 sats withdrawn (P2PKH), out1 = 38,458 sats **back to the
  same vault lock**, out2 = 0-sat 131 B OP_RETURN note. Fee **11,542 sats @ 1.149 sat/B**.
- **Escape:** out0 = 26,939 sats withdrawn, out1 = 0-sat 135 B OP_RETURN. Vault emptied.
  Fee **11,519 sats @ 1.147 sat/B**.

## Verified byte-pins (on-chain extraction vs the published upstream constants)

Every pin below was checked against the actual mainnet bytes at capture time (2026-12-11):

| Component | On-chain size | Digest | Match |
| --- | --- | --- | --- |
| `prevout_0` router (redeem) | 317 B | HASH256 = `c1a354f0d3dfc1dd16d82042158a667799756fee2e1d059111f6a46f0ae02d83` | ✅ (identical in BOTH the hybrid spend + the escape) |
| Router preamble | 12 B | `02aa20c1aa01877e7ec0c788` | ✅ P2SH32 variant (our P2SH20 build swaps ONLY this to the published `02a914c1a901877e7ec0c788`) |
| `slhdsa_cds_body` (lazy-loaded verifier) | 613 B | SHA256 = `8ecc835c00c712cdccd365813294507f90388f3a255c30a486b23dd2f44b5b37` | ✅ (identical in both txs) |
| `escape_builder` ('HYB-MIG\x02') | 118 B | SHA256 = `6c7e005a07012b0720fe2e08c1a928c0f50fc493c1e20fdba286e17bb76931ba` | ✅ |
| VM-budget filler | 800 B | all-zero bytes | ✅ |
| Compound signature (hybrid) | 7,922 B | `0x40 \|\| schnorr64 \|\| slhdsa7856 \|\| 0x61` | ✅ structure (first byte `0x40`, hashtype `0x61` = SIGHASH_ALL\|UTXOS\|FORKID) |
| Compound pubkey (hybrid) | 66 B | `secp33 \|\| 0x08 \|\| slhdsa32` | ✅ |
| Pure-v2 redeem (CashTokens) | 1,412 B | SHA256 = `3f1049f745fa0f8df3c237168d8a7ff39ce4f21f6951a1accc286a51b851f8d9` | captured |

## File inventory

- `tx-<txid>.hex` — the four raw transactions (hex), blockchair pulls.
- `oracle/<role>-push<N>-<size>B.hex` — every scriptSig push from vin[0] of each spend,
  in stack order (index 0 = deepest push, the signature; the LAST push = the redeem).
- `oracle/<role>-out<N>-lock.hex` — every output locking script.
- `oracle/funding-out0-lock.hex` — the vault's P2SH32 locking script as funded.
- `oracle/report.json` — the extraction report (sizes, SHA256s, prevout links).

Naming: `hybrid` = `aebd17ed…`, `escape` = `265b690d…`, `pure` = `6302dd40…`.

## Usage

Our clean-room builders must reproduce the pinned bodies byte-exactly (613-B cds body,
118-B escape builder, 317-B router modulo the P2SH20/32 preamble choice) and our SLH-DSA
implementation must VERIFY the on-chain signatures (the oracles include real sig + pk +
msg-hash triples — we cannot re-sign them without their secret keys, but a correct
independent implementation must accept them). Specs resolve these files via
`import.meta.url` — NEVER absolute paths (the pool-prover-pin precedent).
