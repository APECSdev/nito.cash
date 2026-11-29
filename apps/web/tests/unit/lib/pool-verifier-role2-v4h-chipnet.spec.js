// tests/unit/lib/pool-verifier-role2-v4h-chipnet.spec.js
//
// The CHIPNET v4h TESTBED reproduction gate (the mainnet Preview v0 twin —
// the user's binding order (b): the testbed matches the product): the client
// must build the DEPLOYED chipnet program byte-exactly (the state file
// ~/cov/role2-pool4-state.v4h.json — deployed 2026-11-29T03:57Z) under the
// SAME three-contribution MPC fixtures. Every hash that feeds on the category
// differs from mainnet (check 6 pins the HELD category IN the program bytes —
// the chipnet embeds the tPUSD stand-in e56c0a85…); the walk/H covenant
// SCRIPTS are byte-identical to mainnet's, only their pins differ.
//
// Sources: the chipnet v4h state file (the deploy record), the mainnet spec
// (pool-verifier-role2-v4h.spec.js — the same gate for the product pool).

import { describe, expect, it } from 'vitest'
import { createHash } from 'crypto'

import {
    role2ProgramV4h, v4hWalkScripts, v4hHoldingsCovenant,
} from '@/lib/pool/verifier-role2-v4h'

const bytesOf = (hex) => new Uint8Array(hex.match(/.{2}/g).map((h) => parseInt(h, 16)))
const hexOf = (bytes) => Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('')
const sha256Of = (bytes) => createHash('sha256').update(new Uint8Array(bytes)).digest('hex')
/* p2sh32 = aa20 ‖ sha256(sha256(redeem)) ‖ 87 (the vendored p2sh32 — DOUBLE sha) */
const hash256Of = (bytes) => sha256Of(new Uint8Array(Buffer.from(sha256Of(bytes), 'hex')))

/* The deployed chipnet v4h state file's exact record. */
const DEPLOYED = {
    codeSha256: 'fe21acdee541392780be47ac1c7b5119266a2e2ced9715f9f26cc3b0d377e1db',
    codeLength: 8078,
    pieces: [4151, 3927],
    locking: 'aa203d18395c1640e34a0163598658354280e8171b564075a41cb7cd71ec80ecba4287',
    progLockingHashHex: '637336741a014b2fec2dfe6ea6d74652dfe8b32049184951c64fd8e0099b9da5',
    walkAHash: '8f626c0556b412749933046f79ef5514e00121199f3e0f1702899702a137eeb9',
    walkBHash: '9f1b1f189a80f02e342f7d86de802b2391ae89a7ae80fa020d143cc7c1cec6e5',
    walkALocking: 'aa204f8aa588bb85756e4774c550d31fc1008b3a3afb320586d359d81d9abec6417c87',
    walkBLocking: 'aa20edbbbdf47f7174111d944a71107c8931b9d1046d455069d2c47160527515949e87',
    walkASize: 282,
    walkBSize: 295,
    hLocking: 'aa20d3f5c9da0036081bf0f17affee6d6b0a4eeafdd6b60fbc90d185d2e21b3bf7ee87',
    hScriptBytes: 211,
    categoryAnchorTxid: 'fe906dd9ee934ff35709fc81b2a43987d3b81a3acd2fd6a1bda9dfd582523642',
    heldCategory: 'e56c0a8583e36092f20e54c9247f6b8e5a6afd391027aa70ae109c3c42377930',
}

/* The pool category + the HELD asset, on-chain byte order (display reversed).
   The registry-integrity spec pins the same derivation for the registry copy. */
const CATEGORY_ONCHAIN = hexOf(Array.from(bytesOf(DEPLOYED.categoryAnchorTxid)).reverse())
const ASSET_ONCHAIN = hexOf(Array.from(bytesOf(DEPLOYED.heldCategory)).reverse())

describe('lib/pool/verifier-role2-v4h — the CHIPNET testbed reproduction gate', () => {
    it('builds the DEPLOYED chipnet program byte-exactly (8,078 B / fe21acde… / pieces 4151+3927 / locking aa203d18…)', () => {
        const program = role2ProgramV4h(CATEGORY_ONCHAIN, ASSET_ONCHAIN, DEPLOYED.walkAHash, DEPLOYED.walkBHash)
        expect(program.code.length).toBe(DEPLOYED.codeLength)
        expect(sha256Of(program.code)).toBe(DEPLOYED.codeSha256)
        expect(program.pieces.map((p) => p.length)).toEqual(DEPLOYED.pieces)
        /* the program locking: aa20 <hash256(R)> 87 */
        const locking = 'aa20' + hash256Of(program.R) + '87'
        expect(locking).toBe(DEPLOYED.locking)
        /* the program locking's hash — the H covenant embeds it */
        expect(sha256Of(bytesOf(DEPLOYED.locking))).toBe(DEPLOYED.progLockingHashHex)
    }, 420000)

    it('derives the chipnet commit96 walk scripts + wraps + pins exactly (282/295 B)', () => {
        const w = v4hWalkScripts(CATEGORY_ONCHAIN)
        expect(w.sizes.walkA).toBe(DEPLOYED.walkASize)
        expect(w.sizes.walkB).toBe(DEPLOYED.walkBSize)
        expect(hexOf(w.walkLockings[0])).toBe(DEPLOYED.walkALocking)
        expect(hexOf(w.walkLockings[1])).toBe(DEPLOYED.walkBLocking)
        /* the pins hash the WRAPS (v3.1 — SHA256(UTXOBYTECODE(3/4))) */
        expect(w.walkAHash).toBe(DEPLOYED.walkAHash)
        expect(w.walkBHash).toBe(DEPLOYED.walkBHash)
    })

    it('rebuilds the chipnet H covenant exactly (211 B; the theft-guard shape pin)', () => {
        const h = v4hHoldingsCovenant({
            progLockingHashHex: DEPLOYED.progLockingHashHex,
            walkAHashHex: DEPLOYED.walkAHash,
            walkBHashHex: DEPLOYED.walkBHash,
        })
        expect(h.redeemBytes).toBe(DEPLOYED.hScriptBytes)
        expect(h.lockingHex).toBe(DEPLOYED.hLocking)
    })

    it('is a DIFFERENT program from mainnet (the category pins — no cross-pool reuse)', () => {
        /* Sanity: the chipnet pins must not collide with the mainnet ones —
           a copy-paste of the mainnet record into the chipnet registry entry
           would build proofs against the WRONG program (the P2SH mismatch
           class measured live on the first mainnet run). */
        expect(DEPLOYED.codeSha256).not.toBe('4f096247c5b56ab682119cb4446289598b48d374bb30d10e9ad43ee23dab4493')
        expect(DEPLOYED.locking).not.toBe('aa2006d764d4a149900fe8cbe2a0b01753643b21bda74b0fc76018172bfc098dc3c987')
    })
})
