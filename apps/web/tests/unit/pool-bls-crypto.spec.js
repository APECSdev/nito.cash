// tests/unit/pool-bls-crypto.spec.js
//
// The BLS12-381 crypto port for the chipnet BLS pool — pinned byte-exact
// against the LIVE chain oracles (all chain-verified during the 2026-12-08
// handoff review, hushyourmoney 9f49db1):
//   · fixtures/pool/bls-op.json — the Hush-proved UNSHIELD op 42d2d655… (the
//     covenant carrier limbs, publicSignals, the 254-sibling nullSet walks);
//   · fixtures/pool/bls-pool-state.json — the pool's own state record (the
//     live note set with secrets, the full leaf list, the 6 nullifier keys);
//   · fixtures/pool/zh-bls12381.json — the frozen circuit's zero-hash ladder.
//
// What the port must reproduce: the official-grain BLS Poseidon (t=3/t=5), the
// note commitments/nullifiers, the depth-20 note-tree assembly, the 9-field
// actionHash (the v3 recipe — curve-independent), and the ON-CHAIN-ENFORCED
// nullifier SMT (the sha256 depth-254 walk machinery), including the exact
// sibling witnesses the live action's walkA/walkB scripts verified at consensus.

import { readFileSync } from 'node:fs'
import { join } from 'node:path'

import { describe, expect, it } from 'vitest'
import { binToHex, hexToBin } from '@bitauth/libauth'

import { zeroLadderBls } from '@/lib/pool/poseidon-bls'
import { BLS_FR } from '@/lib/pool/poseidon-bls'
import { actionHashBls, noteCommitmentBls, nullifierBls, treeRootBls, zhBls } from '@/lib/pool/notes-bls'
import { EMPTY_NULL_ROOT, SPENT_MARKER, makeNullSetSmt, smtWalk } from '@/lib/pool/nullset-smt'
import { BLS12381_GUARD, BLS12381_PROGRAM } from '@/lib/pool/verifier-program-bls'

/* NOTE: resolved via process.cwd() (the vitest root = apps/web) — the
   `new URL(literal, import.meta.url)` pattern is REWRITTEN by Vite's import
   analysis to a jsdom http://localhost URL for resolvable assets (the
   wrong-asset-trap probe, pool-prover-pin.spec.js:59) and breaks under
   fileURLToPath. */
const fixture = (name) =>
    JSON.parse(readFileSync(join(process.cwd(), `tests/fixtures/pool/${name}`), 'utf8'))

const op = fixture('bls-op.json')
const state = fixture('bls-pool-state.json')
const zhFix = fixture('zh-bls12381.json')

/* a carrier limb is the LE VM-number form of the field element. */
const leBig = (hex) => BigInt('0x' + hex.match(/../g).reverse().join(''))
const le32Hex = (v) => BigInt(v).toString(16).padStart(64, '0').match(/../g).reverse().join('')
const h = (u8) => binToHex(new Uint8Array(u8))

const CATEGORY = '56f3a4e1e6fb1ca7bf53230fb8dc7a8da432102399ffe0280891c244a9efb94f'

/* the chain-verified constants (the 2026-12-08 review, byte-exact on chain). */
const GENESIS_COMMITMENT = '9748c1843548e5219269eff95885decf16c7ba4b1901276004823fae97af1809e579b9be0b8f58daacc4f66c959ed3ec903884d1914e11e7e0c3bbf2a5627b43'
const ZH20 = 4114431861717178184197895769374077586304410975344107986503971619477680900247n

describe('the BLS12-381 Poseidon (the official grain parameters)', () => {
    it('reproduces the frozen circuit\'s depth-20 zero ladder (zh_bls12381.json)', () => {
        const zh = zeroLadderBls(20)

        expect(zh).toHaveLength(21)
        for (let i = 0; i <= 20; i += 1) expect(zh[i]).toBe(BigInt(zhFix[i]))
    })

    it('pins zh[20] — the genesis tree root embedded in the deployed state NFT', () => {
        expect(zhBls()[20]).toBe(ZH20)
    })

    it('reproduces the deployed GENESIS state commitment from first principles', () => {
        /* LE32(zh[20]) ‖ EMPTY_NULL_ROOT == the 64-B commitment on the deploy
           tx 22258f58:0's state NFT — chain-verified 2026-12-08. */
        expect(le32Hex(zhBls()[20]) + h(EMPTY_NULL_ROOT)).toBe(GENESIS_COMMITMENT)
    })

    it('exports the scalar field Fr', () => {
        expect(BLS_FR).toBe(0x73eda753299d7d483339d80809a1d80553bda402fffe5bfeffffffff00000001n)
    })
})

describe('the BLS note cryptography (the live unshield oracle)', () => {
    it('computes the note commitments == the carrier cm0/cm1/cm2 limbs', () => {
        const cms = ['cm0', 'cm1', 'cm2']
        for (let i = 0; i < 3; i += 1) {
            const n = op.outNotes[i]

            expect(noteCommitmentBls(n.value, n.ownerPub, n.rho, n.r)).toBe(leBig(op.covenant[cms[i]]))
        }
    })

    it('computes every LIVE note commitment == its tree leaf', () => {
        for (const n of state.pool.notes) {
            expect(noteCommitmentBls(n.note.value, n.note.ownerPub, n.note.rho, n.note.r))
                .toBe(BigInt(state.pool.leaves[n.index]))
        }
    })

    it('keeps the nullifier < Fr (the t=3 permutation: Poseidon(nk, rho))', () => {
        const n = state.pool.notes[0]

        expect(nullifierBls(n.nk, n.note.rho)).toBeLessThan(BLS_FR)
    })

    it('assembles the 9-leaf tree root == the op newRoot == the on-chain state root', () => {
        expect(treeRootBls(op.newLeaves)).toBe(BigInt(op.newRoot))
        expect(treeRootBls(state.pool.leaves)).toBe(BigInt(state.pool.root))
    })

    it('assembles the EMPTY tree root == zh[20] (the genesis root)', () => {
        expect(treeRootBls([])).toBe(ZH20)
    })

    it('recomputes the actionHash == the proof publicSignals[1] (the v3 9-field recipe)', () => {
        const ah = actionHashBls({
            nf0: leBig(op.covenant.nf0),
            nf1: leBig(op.covenant.nf1),
            cm0: leBig(op.covenant.cm0),
            cm1: leBig(op.covenant.cm1),
            cm2: leBig(op.covenant.cm2),
            publicValueAbs: BigInt(op.pv),
            publicValueSign: BigInt(op.sign),
            assetCategory: BigInt('0x' + CATEGORY),
            newMerkleRoot: BigInt(op.newRoot),
        })

        expect(ah).toBe(BigInt(op.publicSignals[1]))
    })
})

describe('the on-chain-enforced nullifier SMT (the walk oracle)', () => {
    const kA = op.covenant.nf0
    const kB = op.covenant.nf1
    const preKeys = state.nullSet.slice(0, 4) // the deposit + transfer nullifiers

    it('computes the walkA siblings BYTE-EXACT vs the live witness', () => {
        const sibs = makeNullSetSmt(preKeys).siblingsFor(kA)

        expect(sibs).toHaveLength(254)
        for (let i = 0; i < 254; i += 1) expect(h(sibs[i])).toBe(op.nullSet.sibsA[i])
    })

    it('computes the walkB siblings BYTE-EXACT vs the live witness', () => {
        const sibs = makeNullSetSmt([...preKeys, kA]).siblingsFor(kB)

        expect(sibs).toHaveLength(254)
        for (let i = 0; i < 254; i += 1) expect(h(sibs[i])).toBe(op.nullSet.sibsB[i])
    })

    it('replays all four on-chain walks (old = non-membership, new = the insert)', () => {
        const sibsA = op.nullSet.sibsA.map((s) => hexToBin(s))
        const sibsB = op.nullSet.sibsB.map((s) => hexToBin(s))

        /* walkA old: nf0 is not yet spent — folds to the pre-action root. */
        expect(h(smtWalk(new Uint8Array(32), hexToBin(kA), sibsA))).toBe(op.nullSet.nullSetRootBefore)
        /* walkA new: the declared post-nf0 root (midRoot). */
        expect(h(smtWalk(SPENT_MARKER, hexToBin(kA), sibsA))).toBe(op.nullSet.midRoot)
        /* walkB old: anchored at walkA's midRoot. */
        expect(h(smtWalk(new Uint8Array(32), hexToBin(kB), sibsB))).toBe(op.nullSet.midRoot)
        /* walkB new: the final root == the new state commitment's second half. */
        expect(h(smtWalk(SPENT_MARKER, hexToBin(kB), sibsB))).toBe(op.nullSet.finalNullRoot)
    })

    it('constructs the post-insert roots from the key sets (the insert semantics)', () => {
        expect(h(makeNullSetSmt([...preKeys, kA]).root())).toBe(op.nullSet.midRoot)
        expect(h(makeNullSetSmt([...preKeys, kA, kB]).root())).toBe(op.nullSet.finalNullRoot)
    })

    it('constructs the CURRENT nullSetRoot == the on-chain state commitment', () => {
        /* the 6-key root == the live state NFT commitment's nullSet half. */
        expect(h(makeNullSetSmt(state.nullSet).root())).toBe(state.pool.commitmentHex.slice(64))
        expect(state.nullSet).toHaveLength(6) // 3 actions × 2 nullifiers
    })

    it('pins the EMPTY_NULL_ROOT == the genesis nullSet half', () => {
        expect(h(EMPTY_NULL_ROOT)).toBe(GENESIS_COMMITMENT.slice(64))
    })
})

describe('the BLS pool registry entry (the deployed program + guard descriptors)', () => {
    it('carries the chain-verified program facts', () => {
        expect(BLS12381_PROGRAM.programBytes).toBe(7089)
        expect(BLS12381_PROGRAM.codePin).toBe('2c5b25389582a340a61920bed3a40f0cc830c1304029f3667ba6a3fbef2d29fd')
        expect(BLS12381_PROGRAM.codePieces).toEqual([4229, 2200, 660])
        expect(BLS12381_PROGRAM.codePieces.reduce((a, b) => a + b, 0)).toBe(7089)
        expect(BLS12381_PROGRAM.lockingBytecode).toBe('aa20172e0095513d5f078d0f702e3b370bf3a4f9fa10b5ab67070d2b44d9822de3ef87')
        expect(BLS12381_PROGRAM.txInputCount).toBe(6)
        expect(BLS12381_PROGRAM.carrierBytes).toBe(201)
        expect(BLS12381_PROGRAM.fuelSats).toBe(30000)
    })

    it('carries the walk lockings + their single-sha256 pins', () => {
        expect(BLS12381_PROGRAM.walkLockings).toHaveLength(2)
        expect(BLS12381_PROGRAM.walkPins).toHaveLength(2)
        expect(BLS12381_PROGRAM.walkBytes).toEqual([278, 291])
        /* the trampoline redeem embeds both walk pins + the program hash. */
        expect(BLS12381_PROGRAM.trampolineRedeemHex).toContain(BLS12381_PROGRAM.codePin)
        for (const pin of BLS12381_PROGRAM.walkPins) expect(BLS12381_PROGRAM.trampolineRedeemHex).toContain(pin)
    })

    it('carries the guard facts (born-guarded, K=64)', () => {
        expect(BLS12381_GUARD.lockingBytecode).toBe('aa20023bd733bb448d6d416c6f39a2325998f064b2e956d47a770dbc3827ac5739d087')
        expect(BLS12381_GUARD.batchSize).toBe(64)
        expect(BLS12381_GUARD.bornGuarded).toBe(true)
        expect(BLS12381_GUARD.batchTxid).toBe('7ee141330dc04f2188c4981f00e9506c99157f36fb4f8e1399ad66a45078af16')
    })
})
