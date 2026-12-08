// src/lib/pool/poseidon-bls.js
//
// The BLS12-381 Poseidon for the chipnet BLS pool — the OFFICIAL grain
// parameters (t=3: R_F=8/R_P=57; t=5: R_F=8/R_P=60; t=7: R_F=8/R_P=63 — the
// multi-asset note arity, Poseidon(6); the t=7 tranche = commit 2af6929), a
// faithful JS port of pusd-shielded-pool `bls12-381/poseidon-bls12381.mjs` (the
// Hush oracle, itself the circomlib optimized wiring over the official grain
// constants).
// The field arithmetic here is plain BigInt over the BLS12-381 SCALAR field
// (Fr) — no ffjavascript in the browser bundle; the round constants are the
// committed `poseidon-bls-constants.json` (derived from the official hadeshash
// grain, byte-validated vs the sage reference — ceremony package §4.2,
// migration handoff §4.2).
//
// Oracle pins (tests/unit/pool-bls-crypto.spec.js): the depth-20 zero ladder
// == `tests/fixtures/pool/zh-bls12381.json` (and zh[20] feeds the deployed
// genesis state commitment — chain-verified during the 2026-12-08 handoff
// review); note commitments == the live unshield's cm0/cm1/cm2 carrier limbs.
// The t=3 path is exercised by both the ladder (Poseidon(zh[i], zh[i])) and
// the nullifier (nk, rho); the t=5 path by the note commitment; the t=7 path
// by the python-oracle vectors (the multi-asset Poseidon(6) prep — ceremony
// package 2026-12-10 §5.1).

import constants from './poseidon-bls-constants.js'

/* The BLS12-381 scalar field (Fr) — the poseidon field (the circuits'
   constraint field). */
export const BLS_FR = 0x73eda753299d7d483339d80809a1d80553bda402fffe5bfeffffffff00000001n

const R_F = 8

const TABLES = {}
for (const t of ['3', '5', '7']) {
    TABLES[t] = {
        C: constants[t].C.map((x) => BigInt(x)),
        S: constants[t].S.map((x) => BigInt(x)),
        M: constants[t].M.map((r) => r.map((x) => BigInt(x))),
        P: constants[t].P.map((r) => r.map((x) => BigInt(x))),
        R_P: constants[t].R_P,
    }
}

/* All operands stay reduced in [0, Fr): plain mod arithmetic suffices. */
const add = (a, b) => (a + b) % BLS_FR
const mul = (a, b) => (a * b) % BLS_FR
const sbox = (x) => {
    const x2 = (x * x) % BLS_FR
    const x4 = (x2 * x2) % BLS_FR

    return (x4 * x) % BLS_FR // x^5
}

function mix(M, v, t) {
    const out = []
    for (let i = 0; i < t; i += 1) {
        let acc = 0n
        for (let j = 0; j < t; j += 1) acc = add(acc, mul(M[j][i], v[j]))
        out.push(acc)
    }

    return out
}

/* The optimized Poseidon permutation over t-1 inputs (t = 3, 5 or 7 — the
   three tabulated states). Port of poseidon-bls12381.mjs's `poseidonBls` line for
   line: first ARC + R_F/2-1 full rounds, the middle M-mix, R_P partial
   rounds (S constants), then R_F/2-1 full rounds + the first-state output. */
export function poseidonBls(inputs) {
    const t = inputs.length + 1
    const d = TABLES[String(t)]
    if (!d) throw new Error(`unsupported t=${t} (only 3, 5 and 7 are tabulated)`)
    const { C, S, M, P, R_P } = d
    const w = 2 * t - 1

    const ins = inputs.map((x) => BigInt(x))

    let y = []
    for (let j = 0; j < t; j += 1) y.push(add(j === 0 ? 0n : ins[j - 1], C[j]))

    for (let r = 0; r < R_F / 2 - 1; r += 1) {
        const sig = y.map(sbox)
        y = mix(M, sig.map((s, j) => add(s, C[(r + 1) * t + j])), t)
    }

    let sig = y.map(sbox)
    let st = mix(P, sig.map((s, j) => add(s, C[(R_F / 2) * t + j])), t)

    for (let r = 0; r < R_P; r += 1) {
        const v = add(sbox(st[0]), C[(R_F / 2 + 1) * t + r])
        const withV = [v].concat(st.slice(1))
        let acc = 0n
        for (let i = 0; i < t; i += 1) acc = add(acc, mul(S[w * r + i], withV[i]))
        const out0 = acc
        const rest = []
        for (let i = 1; i < t; i += 1) rest.push(add(st[i], mul(v, S[w * r + t + i - 1])))
        st = [out0].concat(rest)
    }

    for (let r = 0; r < R_F / 2 - 1; r += 1) {
        sig = st.map(sbox)
        st = mix(M, sig.map((s, j) => add(s, C[(R_F / 2 + 1) * t + R_P + r * t + j])), t)
    }

    sig = st.map(sbox)
    let out = 0n
    for (let j = 0; j < t; j += 1) out = add(out, mul(M[j][0], sig[j]))

    return out
}

/* The depth-20 zero ladder for the note tree: zh[0] = 0;
   zh[i+1] = Poseidon(zh[i], zh[i]). Pinned == zh_bls12381.json (the frozen
   circuit's own ladder) — and zh[20] is the genesis tree root embedded in the
   deployed state NFT's commitment. */
export function zeroLadderBls(depth = 20) {
    const zh = [0n]
    for (let i = 0; i < depth; i += 1) zh.push(poseidonBls([zh[i], zh[i]]))

    return zh
}
