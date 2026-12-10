// tests/unit/pool-multi6-wire.spec.js
//
// The MULTI6 wire layer — pinned against the DEPLOYED chipnet pool (the
// byte-identical regeneration recorded in program.js's header): the program
// blob/R/lockings + the walk/H scripts (all == the on-chain deploy pins
// from block 367,758, deploy d5e33ce2…), the 210-B carrier field offsets,
// the actionHash parity routing, the nullset witness wrappers and the
// walk/H witness assembly shapes.

import { createHash } from 'node:crypto'

import { describe, expect, it } from 'vitest'

import { le32Of } from '@/lib/pool/bls-action'
import { actionHashMulti6, nullifierMulti6 } from '@/lib/pool/notes-multi6'
import { EMPTY_NULL_ROOT, makeNullSetSmt } from '@/lib/pool/nullset-smt'
import {
    CARRIER_FIELDS_MULTI6, CARRIER_LEN_MULTI6, CARRIER_PREFIX_MULTI6,
    actionHashOfMulti6, carrierMulti6, carrierOutputMulti6, nullSetWitnessMulti6,
    nullifierKeyMulti6, stateCommitmentMulti6, walkWitnessesMulti6,
} from '@/lib/pool/multi6/wire'
import {
    MULTI6_CATEGORY_DISPLAY, MULTI6_CATEGORY_ONCHAIN, MULTI6_H_LOCKING_HEX, MULTI6_H_SCRIPT_HEX,
    MULTI6_PROGRAM_BLOB_HEX, MULTI6_PROGRAM_LOCKING_HEX, MULTI6_PROGRAM_R_HEX,
    MULTI6_WALKA_HEX, MULTI6_WALKA_LOCKING_HEX, MULTI6_WALKB_HEX, MULTI6_WALKB_LOCKING_HEX,
} from '@/lib/pool/multi6/program'
import layout from '@/lib/pool/multi6/layout'

const shaHex = (b) => createHash('sha256').update(Buffer.from(b)).digest('hex')
const U = (hex) => Uint8Array.from(Buffer.from(hex, 'hex'))

const hash256Hex = (hex) => shaHex(U(shaHex(U(hex))))

/* the DEPLOYED pool pins — the integration-handoff table (block 367,758) +
   the ON-CHAIN locking embeddings (hash256 of each redeem, the aa20…87
   P2SH32 mids decoded from the raw deploy tx during the review). */
const PIN = {
    blob: 'e855d7ec22e52a98fcb4f590fd75e5d8b2604f8ee97774d7e3a7fbab6c323f90',
    R: 'b9ddea230d13fbdaeac2341eced1ea13e70df08fcc4dd83f88d11548752b3273',
    programLocking: '42ef441f477b76c7b55de5783cc65e0be5efd094751533682a4d280e2f8d2efb',
    walkALock: 'e02cbe22d02a11055e81abbf45ead250a83ba6b319e4d04057b96cbf3ef74977',
    walkBLock: '7b5d73120ccd9c30ad8e03321a09a274fad3bd4e01c98a0432785481a9ce04d0',
    hLock: '145626ea5224c101b55b51eee9d8bdb460692857931b7af9db48bdd52ba6c7ad',
    onChainMids: {
        program: '509f4d66b33a1733', walkA: '9d16aed378d400f8', walkB: '8204ca765382540c', h: '059b68674f73e5bd',
    },
}

describe('the multi6 program pins (the deployed chipnet pool, category 7593befd…)', () => {
    it('carries the deployed blob/R/walks/H byte-exact (the regeneration == the chain)', () => {
        expect(MULTI6_PROGRAM_BLOB_HEX.length / 2).toBe(7563)
        expect(shaHex(U(MULTI6_PROGRAM_BLOB_HEX))).toBe(PIN.blob)
        expect(MULTI6_PROGRAM_R_HEX.length / 2).toBe(170)
        expect(shaHex(U(MULTI6_PROGRAM_R_HEX))).toBe(PIN.R)
        expect(shaHex(U(MULTI6_PROGRAM_LOCKING_HEX))).toBe(PIN.programLocking)
        expect(MULTI6_WALKA_HEX.length / 2).toBe(278)
        expect(MULTI6_WALKB_HEX.length / 2).toBe(291)
        expect(MULTI6_H_SCRIPT_HEX.length / 2).toBe(38)
    })

    it('wraps every redeem in P2SH32 (the 35-B aa20<hash256>87 lockings) with the on-chain category form', () => {
        for (const lock of [MULTI6_PROGRAM_LOCKING_HEX, MULTI6_WALKA_LOCKING_HEX, MULTI6_WALKB_LOCKING_HEX, MULTI6_H_LOCKING_HEX]) {
            expect(lock.startsWith('aa20')).toBe(true)
            expect(lock.endsWith('87')).toBe(true)
            expect(lock.length / 2).toBe(35)
        }
        /* the P2SH32 mid = hash256 (DOUBLE sha256) of the redeem — the on-chain
           deploy lockings decoded in the review (aa20509f4d66…/aa209d16…/aa208204…/aa20059b…) */
        expect(shaHex(U(MULTI6_PROGRAM_LOCKING_HEX))).toBe(PIN.programLocking)
        expect(shaHex(U(MULTI6_WALKA_LOCKING_HEX))).toBe(PIN.walkALock)
        expect(shaHex(U(MULTI6_WALKB_LOCKING_HEX))).toBe(PIN.walkBLock)
        expect(shaHex(U(MULTI6_H_LOCKING_HEX))).toBe(PIN.hLock)
        expect(MULTI6_PROGRAM_LOCKING_HEX.slice(4, 20)).toBe(PIN.onChainMids.program)
        expect(MULTI6_WALKA_LOCKING_HEX.slice(4, 20)).toBe(PIN.onChainMids.walkA)
        expect(MULTI6_WALKB_LOCKING_HEX.slice(4, 20)).toBe(PIN.onChainMids.walkB)
        expect(MULTI6_H_LOCKING_HEX.slice(4, 20)).toBe(PIN.onChainMids.h)
        expect(hash256Hex(MULTI6_PROGRAM_R_HEX)).toBe(MULTI6_PROGRAM_LOCKING_HEX.slice(4, 68))
        expect(hash256Hex(MULTI6_WALKA_HEX)).toBe(MULTI6_WALKA_LOCKING_HEX.slice(4, 68))
        expect(hash256Hex(MULTI6_H_SCRIPT_HEX)).toBe(MULTI6_H_LOCKING_HEX.slice(4, 68))
        /* display <-> on-chain (LE) category forms */
        expect(U(MULTI6_CATEGORY_DISPLAY).reverse().every((b, i) => b === U(MULTI6_CATEGORY_ONCHAIN)[i])).toBe(true)
        expect(MULTI6_CATEGORY_DISPLAY).toBe('7593befdbbd0afa5b8711d4169e1d41a00986ab59ee881d4590a79e56d9c021b')
    })

    it('carries the multi6 3-blob layout (blob [1,2,3], lens [4229,2200])', () => {
        expect(layout.cuts).toEqual([0, 5, 15, 25, 33])
        expect(layout.place.blob).toEqual([1, 2, 3])
        expect(layout.place.blobLens).toEqual([4229, 2200])
    })
})

describe('the 210-B wire carrier + the actionHash parity', () => {
    const sc = {
        nf0: 0x0123456789abcdefn, nf1: 0xfedcba9876543210n,
        cm0: 11n, cm1: 22n, cm2: 33n,
        depCatHi: 0x7593befdbbd0afa5b8711d4169e1d41an, depCatLo: 0x00986ab59ee881d4590a79e56d9c021bn,
        pv: 125n, pvSign: 0n, bch: 1000n, bchSign: 0n, newRoot: 0xabcdefn,
    }

    it('packs the frozen LE field offsets exactly', () => {
        const carr = carrierMulti6(sc)
        expect(carr).toHaveLength(CARRIER_LEN_MULTI6)
        expect(CARRIER_PREFIX_MULTI6).toEqual([0x6a, 0x4c, 210])
        const le = (v, n) => { const b = new Uint8Array(n); let x = v; for (let i = 0; i < n && x > 0n; i += 1) { b[i] = Number(x & 0xffn); x >>= 8n } return b }
        for (const [name, off, len] of CARRIER_FIELDS_MULTI6) {
            const key = { nf0: 'nf0', nf1: 'nf1', cm0: 'cm0', cm1: 'cm1', cm2: 'cm2', dcHi: 'depCatHi', dcLo: 'depCatLo', pv8: 'pv', pvSign: 'pvSign', bch8: 'bch', bchSign: 'bchSign' }[name]
            expect(carr.slice(off, off + len)).toEqual(le(sc[key], len))
        }
        expect(CARRIER_FIELDS_MULTI6.at(-1)[1] + CARRIER_FIELDS_MULTI6.at(-1)[2]).toBe(210)
    })

    it('wraps the carrier as the OP_RETURN output and routes the actionHash through notes-multi6', () => {
        const out = carrierOutputMulti6(carrierMulti6(sc))
        expect(out[0]).toBe(0x6a)
        expect(out[1]).toBe(0x4c)
        expect(out[2]).toBe(210)
        expect(out.length).toBe(213)
        expect(actionHashOfMulti6(sc)).toBe(actionHashMulti6(sc.nf0, sc.nf1, sc.cm0, sc.cm1, sc.cm2, sc.depCatHi, sc.depCatLo, sc.pv, sc.pvSign, sc.bch, sc.bchSign, sc.newRoot))
    })
})

describe('the nullset witnesses + the walk/H assembly', () => {
    const nf0 = nullifierMulti6(222n, 1001n + 1000n)
    const nf1 = nullifierMulti6(333n, 1002n + 1000n)

    it('derives the empty-set witness: before == EMPTY_NULL_ROOT, both folds verified', () => {
        const ns = nullSetWitnessMulti6([], nf0, nf1)
        expect([...ns.nullSetRootBefore]).toEqual([...EMPTY_NULL_ROOT])
        expect(ns.sibsA).toHaveLength(254)
        expect(ns.sibsB).toHaveLength(254)
    })

    it('derives the occupied-set witness against the tracked keys', () => {
        const prior = nullifierKeyMulti6(999n)
        const priorHex = Array.from(prior, (b) => b.toString(16).padStart(2, '0')).join('')
        const ns = nullSetWitnessMulti6([priorHex], nf0, nf1)
        expect([...ns.nullSetRootBefore]).toEqual([...makeNullSetSmt([priorHex]).root()])
        /* replay protection: the same nf twice must throw */
        expect(() => nullSetWitnessMulti6([priorHex], 999n, nf1)).toThrow()
    })

    it('assembles the walk/H witnesses in the deployed push layouts', () => {
        const ns = nullSetWitnessMulti6([], nf0, nf1)
        const w = walkWitnessesMulti6(ns)
        /* walkA: 3 pushes [midRoot ‖ sibBlob ‖ redeemA]; walkB: 2 pushes [sibBlob ‖ redeemB]; h: 1 push —
           structural: each unlocking ENDS with its redeem script bytes */
        expect(U(MULTI6_WALKA_HEX).every((b, i) => b === w.walkA[w.walkA.length - MULTI6_WALKA_HEX.length / 2 + i])).toBe(true)
        expect(U(MULTI6_WALKB_HEX).every((b, i) => b === w.walkB[w.walkB.length - MULTI6_WALKB_HEX.length / 2 + i])).toBe(true)
        expect(U(MULTI6_H_SCRIPT_HEX).every((b, i) => b === w.h[w.h.length - MULTI6_H_SCRIPT_HEX.length / 2 + i])).toBe(true)
        /* the sib blobs: 254 × 32 B = 8,128 B; the exact totals are the
           measured encodings (libauth's minimal push opcodes) — pinned */
        expect(w.walkA.length).toBe(8445)
        expect(w.walkB.length).toBe(8425)
        expect(w.h.length).toBe(39)   /* the 38-B H redeem: a ≤75-B direct push opcode */
    })

    it('composes the 64-B state commitments [le32(noteRoot) ‖ nullSetRoot]', () => {
        const ns = nullSetWitnessMulti6([], nf0, nf1)
        const commit = stateCommitmentMulti6(0x1234n, ns.finalNullRoot)
        expect(commit).toHaveLength(64)
        expect(commit.slice(0, 32)).toEqual(le32Of(0x1234n))
        expect(commit.slice(32)).toEqual(Uint8Array.from(ns.finalNullRoot))
    })
})
