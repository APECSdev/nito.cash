# The PQAI pool family (wallet side)

The post-quantum STARK pool (the "PQAI" pool) integrated into the Nito Cash wallet —
chipnet first, per the owner's directive (2026-12-13). This directory is the wallet-side
foundation: the registry, the public queue indicator, and the note crypto family.

## What shipped here (Phase 1)

- `registry.js` — the seven chipnet tier pools (all live, deployed 2026-12-13) with
  their D/W covenant lockings read verbatim off each pool's genesis transaction
  (the authority — covenants pin their successors, so lockings are consumed, never
  re-derived), plus the staged mainnet ladder and the self-funding parameters
  (f = 10,000/deposit, PHI = 210,000/note, BATCH = 8, N = 2).
- `queue.js` — the public flush-queue indicator over the existing FulcrumCluster:
  per tier, the queue depth, deposits-until-flush, the flush count, and the
  withdrawable flag — from public chain data alone. No server, no operator.
- `hash.js` — the note crypto family (the width-12 Poseidon2-Goldilocks mirror of
  the Q100 prover, constants inlined for the browser; the genesis-parity oracle
  pins it), plus the OS-CSPRNG note-secret convention.

## The phased plan

**Phase 2 — deposits (no prover needed).** A deposit is a plain covenant
transaction (~763 B): the wallet draws nk/r from the platform CSPRNG, derives the
note (nf, leaf), builds the D-covenant spend paying D + f from any UTXO, and tracks
its FIFO queue position — which, at flush time, becomes the note's leaf index. The
deposit is permissionless and instant; the note becomes withdrawable only after the
flush that lands it in the tree (the queue indicator exposes exactly this).

**Phase 3 — withdrawals (the S6 browser prover — the named, NOT-YET-BUILT item).**
A withdrawal requires the Q100 STARK proof (the m1n2 pair statement). The prover
exists as a Rust binary (~2 x 136 s native per pair); the browser prover (WASM +
web workers, a progress UI for the minutes-class runtime) is the S6 tranche of the
PQ productization scope and is NOT built. Until S6 ships, the wallet must not
offer a withdrawal button — deposits are safe to ship first, and the queue
indicator makes the state honest at all times.

## The honest funding picture (recorded 2026-12-13)

The seven-tier mainnet fleet's genesis capital is ~2.5M sats (~$0.56) total — the
W-anchor audit found the old design would have permanently locked ~333 BCH (~$83k)
and the float-anchor ruling (live on chipnet) removed it entirely. A mainnet launch
fund-raise is ANOTHER TEAM'S LANE (not built, not ours); our deliverable to them
is the cost picture only — the recoverable deposit/liquidity capital (net cost =
the fees) and the operational runway, NOT pool anchors.
