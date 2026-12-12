// src/lib/pool/pqai/registry.js
//
// THE PQAI TIER-FLEET REGISTRY (wallet side) — the seven chipnet rehearsal
// pools (deployed 2026-12-13, all confirmed) + the staged mainnet ladder.
//
// THE LOCKINGS ARE THE AUTHORITY, READ OFF EACH POOL'S GENESIS TX ON CHAIN
// (vout0 = the D covenant, vout1 = the W covenant) — never re-derived: each
// covenant pins its successors, so derived lockings differ. These exact byte
// strings are what the wallet scans, deposits to, and shows the user.
//
// The pool parameters (all denomination-independent except D):
//   BATCH = 8 (the k=3 flush chunk), N = 2 (the m1n2 pair withdrawal),
//   f = 10,000 sats per deposit (the prepaid flush share: 8f = 80k covers
//   the ~73k flush fee + the keeper surplus),
//   PHI = 210,000 sats per note (the prepaid withdrawal fee: the payout is
//   D - PHI; a tier cannot self-fund a withdrawal when D <= PHI — the
//   chipnet tiers 1-3 are below it and DO NOT offer withdrawals; tier 4
//   (500k) passes but is fee-heavy, ~44% net cost — the chipnet-only
//   awkward band; every mainnet tier (>= 10M) runs PHI at 2.1%),
//   the W float anchor = 100,000 sats (the covenant enforces no genesis
//   floor; the first flush funds the first withdrawal 8x over).
//
// THE MAINNET LADDER is STAGED (awaiting the launch): the same code, the
// same parameters, D = {10M, 50M, 100M, 500M, 1B, 5B, 10B} sats ≈
// {$25 ... $25,000} at $250/BCH. Entries land here after the mainnet geneses.
//
// THE HONEST FUNDING PICTURE (the 2026-12-13 record): the fleet's genesis
// capital is ~2.5M sats (~$0.56) TOTAL for all seven pools — the W-anchor
// audit found the old N x D design would have permanently locked ~333 BCH
// (≈ $83k) and the float-anchor ruling removed it entirely. A mainnet launch
// fund-raise covers the deposit/liquidity capital pushed through the pools
// (recoverable via withdrawals; net cost = the fees), NOT anchors.

export const PQAI_PARAMS = {
  batch: 8,          // the k=3 flush chunk
  n: 2,              // the m1n2 pair withdrawal
  feeDep: 10000,     // f: the per-deposit prepaid flush share (sats)
  phi: 210000,       // the per-note prepaid withdrawal fee (sats)
  wFloat: 100000,    // the W genesis float (sats)
  network: 'chipnet' // the rehearsal network; mainnet entries arrive at launch
}

// C4 (the Hush ruling, 2026-12-14): the registry is NETWORK-KEYED — a
// mainnet tier is a different POOL (its own category/lockings/genesis),
// never a network-conditional denomination on the chipnet entries. The
// `mainnetD` fields inside the chipnet entries remain LADDER DOCUMENTATION
// (the staged ladder, not selectable pools); the mainnet list lands here
// with its own entries at launch. Consumers take the networkId they already
// carry (the queue scan plumbs it).
export const PQAI_POOLS = {
    chipnet: [
  {
    tier: 1,
    chipnetD: 10000,
    mainnetD: 10000000,
    dLocking: 'aa203b812bd0a162369fc3f28752e67ea84f31b666443f348e103d6575d657d00fed87',
    wLocking: 'aa201fc51738e1aa4d9d4d86d5a24116961d4195a36f7816890abd208c282f7dc63687',
    genesis: '636538feef663a44ff84b691aeeac34bf34a4bf95e56923c9b666e09b7aa19c7'
  },
  {
    tier: 2,
    chipnetD: 50000,
    mainnetD: 50000000,
    dLocking: 'aa20fa6671d8c69120e3c81c254ee36b3055b261b22fc9ab2ab4e2f5500b7240f59487',
    wLocking: 'aa2099271891f1b8e0a1e4be6349d17e0435c88af68bad56112091bb23957be7cf1e87',
    genesis: '892b248d802d94a6889be76dd1e3f44bde25a3af343bfc51ccb97596662dd794'
  },
  {
    tier: 3,
    chipnetD: 100000,
    mainnetD: 100000000,
    dLocking: 'aa20afdfe877d8099d53ca72bed2654ab2d9814ee5829c2e17b6f1da5ac0609c34e087',
    wLocking: 'aa2083c70f44282a573ded0b6d6fd037b9afa59cf39503f57cc972a47368227fffc887',
    genesis: '1971f8d612e7b33b2e74f974c2db77601406bec6486b9ff27ab6286b2a4747c2'
  },
  {
    tier: 4,
    chipnetD: 500000,
    mainnetD: 500000000,
    dLocking: 'aa206a20bd29f614543ec9d144818f51224dd7e171118040905fd7d14f9ac571ab8e87',
    wLocking: 'aa200f2fcea59e4e87bb4e3de4d162998bdfc26168153b4ab2469ab4a62fc8cc1ed787',
    genesis: 'ecb1c82319e93a4753912bbe5c22ea75fd9161cccb276d86b1caa4df3561f409'
  },
  {
    tier: 5,
    chipnetD: 1000000,
    mainnetD: 1000000000,
    dLocking: 'aa20cdea4c7f12ae2f4bfacccc2e2f952ee48278b0c840c7aa607bf84a500d12708587',
    wLocking: 'aa2018582af0ef595b9f4802d3e2d57232b9f94cfc772e6ab30cb8d12a001086066f87',
    genesis: 'ac413b3782b8f6ef01a6c3f32684bafc13e98f7bb77d5a98a4d9603a36a5d681'
  },
  {
    tier: 6,
    chipnetD: 5000000,
    mainnetD: 5000000000,
    dLocking: 'aa20afaf9a636a66780d0607ca69d168836d064385853f78e53d8d6cf0f1688f83e487',
    wLocking: 'aa2011c43ecd35c7b3205a1522129e99248582c7bad5f238cfc542f0015b696fbc9c87',
    genesis: '8ff689cde95f4f497068d56f9be9bad4228b9750d2536031b84d144d729a7143'
  },
  {
    tier: 7,
    chipnetD: 10000000,
    mainnetD: 10000000000,
    dLocking: 'aa200eb3e1fcc7364b66f85dc4b381e7240ce04c87d4d8c2f555d0982291ad59c46187',
    wLocking: 'aa20eebbada117245e363ebed0887d207e26ebbeb13173974653f9738cf2442787f087',
    genesis: '8ca7a6443fa1e331d4321d49fdad00571df92632c0e0aca2b6a742a1158302d0'
  }
    ],
}

export function getPqaiPools (networkId) { return PQAI_POOLS[networkId] || [] }

export function getPqaiPool (networkId, tier) {
    return (getPqaiPools(networkId) || []).find((p) => p.tier === tier)
}

// The withdrawal self-funding check (the F1 ruling, 2026-12-14 — the code
// stands, the old "tiers 1-4" prose was the Hush team's arithmetic slip,
// corrected to tiers 1-3): a tier can only offer withdrawals when its D
// exceeds PHI (the payout D - PHI must be positive). The chipnet tiers 1-3
// fail this (D <= 210k) and offer deposits only; tier 4 (500k) passes but
// is fee-heavy (~44% net cost — the chipnet-only awkward band); every
// mainnet tier (>= 10M) passes with room to spare.
export function tierCanWithdraw (pool) { return BigInt(pool.chipnetD) > BigInt(PQAI_PARAMS.phi) }

// The per-deposit all-in cost: D + f.
export function depositCost (pool) { return BigInt(pool.chipnetD) + BigInt(PQAI_PARAMS.feeDep) }
