// apps/web/tests/unit/aleo-freezelist.spec.js
//
// The USDCx sanctions-freezelist non-membership proof machinery — pinned
// against LIVE-VERIFIED golden values (probe 2026-12-11, real SDK wasm,
// against the live testnet chain):
//   - the EMPTY freezelist root == the LIVE on-chain testnet
//     freeze_list_root[1u8] (364222225205931429280960968903556001695934242
//     1640560347114299934615987159853) — the pin that proves the testnet
//     freezelist holds zero members (root equality IS the proof).
//   - a 3-member golden tree + the compliance address's bracket pair.

import { describe, expect, it } from 'vitest'

import {
    EMPTY_FREEZELIST_ROOT,
    FREEZELIST_DEPTH,
    FREEZELIST_SIBLINGS,
    buildFreezelistTree,
    buildUsdcxFreezelistProofs,
    fetchFreezelistRoot,
    refoldFreezelistProof,
    verifyFreezelistRoot,
} from '@/lib/aleo/freezelist.js'

/* The three fixture addresses from the live probe (deterministic tree). */
const MEMBER_A = 'aleo1rhgdu77hgyqd3xjj8ucu3jj9r2krwz6mnzyd80gncr5fxcwlh5rsvzp9px'
const MEMBER_B = 'aleo1s3ws5tra87fjycnjrwsjcrnw2qxr8jfqqdugnf0xzqqw29q9m5pqem2u4t'
const MEMBER_C = 'aleo1ja4vpq9q4wjws3tkwdwxcd0hvudyaake978lr5lg99lfzv3d5g8qwg9e9v' // the golden wallet account

/* A NON-member (the program's own compliance address — frozen by nobody). */
const NON_MEMBER = 'aleo1mnldqsfrwayzfep3t9zusu4y7yknsdhfwx76v5pajla35mrqn5xsvvurhy'

/* The LIVE-PROBED golden: buildTree over the three members (sorted + padded
   to 4 leaves) — probe output 2026-12-11. */
const GOLDEN_3MEMBER_ROOT = '4098656357159069557982934821625026162229401411503078489758559663359013510616'

/* The LIVE testnet root value (the same probe). */
const LIVE_TESTNET_ROOT = EMPTY_FREEZELIST_ROOT

describe('lib/aleo/freezelist', () => {
    /* The wasm-backed helpers are REAL-SDK tests (the 21.8 MB lazy chunk —
       the same pattern as aleo-account.spec.js). */
    it('builds the EMPTY freezelist tree whose root IS the live on-chain testnet root', async () => {
        const { leaves, root } = await buildFreezelistTree([])

        /* generateLeaves([]) = the zero-padded minimum pair. */
        expect(leaves).toEqual(['0field', '0field'])

        /* THE golden pin — the SDK scheme reproduces the chain root
           exactly (probe-verified live 2026-12-11). */
        expect(root).toBe(EMPTY_FREEZELIST_ROOT)
        expect(root).toBe(LIVE_TESTNET_ROOT)
    }, 60000)

    it('reproduces the 3-member golden tree + the compliance address bracket pair', async () => {
        const { root } = await buildFreezelistTree([MEMBER_A, MEMBER_B, MEMBER_C])

        expect(root).toBe(GOLDEN_3MEMBER_ROOT)
    }, 60000)

    it('builds the full bracket proof for the EMPTY freezelist (any address is non-member)', async () => {
        const { proofs, root, bracket } = await buildUsdcxFreezelistProofs({
            frozenAddresses: [],
            address: NON_MEMBER,
            expectedRoot: LIVE_TESTNET_ROOT,
        })

        /* The empty-tree bracket: every real address field sorts ABOVE
           the zero leaves, so the SDK pins both proofs to the LAST leaf
           (index 1) — the circuit's equal-index path (assert r404). */
        expect(bracket).toEqual([1, 1])
        expect(root).toBe(LIVE_TESTNET_ROOT)

        /* The Leo literal: two IDENTICAL MerkleProofs, each with EXACTLY
           16 siblings (the SDK off-by-one fix pads the 15 it returns). */
        expect(proofs).toBe(
            '[{siblings: [0field, 0field, 0field, 0field, 0field, 0field, 0field, 0field, 0field, 0field, 0field, 0field, 0field, 0field, 0field, 0field], leaf_index: 1u32}, '
            + '{siblings: [0field, 0field, 0field, 0field, 0field, 0field, 0field, 0field, 0field, 0field, 0field, 0field, 0field, 0field, 0field, 0field], leaf_index: 1u32}]',
        )
    }, 60000)

    it('builds + re-folds the 3-member bracket proof (the client-side sanity check)', async () => {
        const { proofs, root, bracket } = await buildUsdcxFreezelistProofs({
            frozenAddresses: [MEMBER_A, MEMBER_B, MEMBER_C],
            address: NON_MEMBER,
            expectedRoot: GOLDEN_3MEMBER_ROOT,
        })

        /* The probe-verified bracket for the compliance address. */
        expect(bracket).toEqual([2, 3])
        expect(root).toBe(GOLDEN_3MEMBER_ROOT)

        /* The proof string carries real (non-zero) sibling values. */
        expect(proofs).toContain('leaf_index: 2u32')
        expect(proofs).toContain('leaf_index: 3u32')
        expect(proofs).not.toEqual(
            (await buildUsdcxFreezelistProofs({
                frozenAddresses: [],
                address: NON_MEMBER,
                expectedRoot: LIVE_TESTNET_ROOT,
            })).proofs,
        )
    }, 120000)

    it('re-folds both empty-tree proofs to the same (root, depth) exactly as the circuit asserts', async () => {
        /* The SDK's empty-tree bracket = leaf 1 twice; BOTH parities must
           collapse identically (the level-0 parity ternary folds the same
           zero pair either way). */
        const folded = await Promise.all(
            [1, 1].map(async (leafIndex) =>
                refoldFreezelistProof({
                    siblings: Array(FREEZELIST_SIBLINGS).fill(0n),
                    leaf_index: leafIndex,
                }),
            ),
        )

        /* The compact collapse: all-default chain ⇒ the root IS the
           leaf-pair hash psd4(1, 0, 0) at depth 1. */
        expect(folded[0]).toEqual({ root: EMPTY_FREEZELIST_ROOT, depth: '1' })
        expect(folded[1]).toEqual(folded[0])
    }, 60000)

    it('re-folds the 3-member bracket proofs to the golden tree root', async () => {
        const { root } = await buildFreezelistTree([MEMBER_A, MEMBER_B, MEMBER_C])

        const { proofs } = await buildUsdcxFreezelistProofs({
            frozenAddresses: [MEMBER_A, MEMBER_B, MEMBER_C],
            address: NON_MEMBER,
            expectedRoot: root,
        })

        /* Extract the two proof objects back out of the Leo literal and
           re-fold them independently. */
        const parsed = [...proofs.matchAll(/leaf_index: (\d+)u32/g)].map((match) => Number(match[1]))
        expect(parsed).toEqual([2, 3])

        const siblingBlocks = [...proofs.matchAll(/\{siblings: \[([^\]]+)\]/g)].map((match) =>
            match[1].split(', ').map((value) => BigInt(value.replace(/field$/, ''))),
        )

        expect(siblingBlocks).toHaveLength(2)
        expect(siblingBlocks[0]).toHaveLength(FREEZELIST_SIBLINGS)

        const folded = []
        for (let i = 0; i < 2; i += 1) {
            folded.push(await refoldFreezelistProof({ siblings: siblingBlocks[i], leaf_index: parsed[i] }))
        }

        /* BOTH proofs collapse to the SAME (root, depth) — exactly the
           on-chain assert.eq pair — and the root is the tree root. */
        expect(folded[0].root).toBe(root)
        expect(folded[1].root).toBe(root)
        expect(folded[0].depth).toBe(folded[1].depth)
    }, 120000)

    it('verifyFreezelistRoot gates the list against the on-chain root, fail-closed', async () => {
        /* The empty list folds to the live (empty) root. */
        expect(await verifyFreezelistRoot([], LIVE_TESTNET_ROOT)).toBe(true)

        /* A non-empty list does NOT — the gate refuses it. */
        expect(await verifyFreezelistRoot([MEMBER_A], LIVE_TESTNET_ROOT)).toBe(false)
    }, 60000)

    it('buildUsdcxFreezelistProofs refuses a list that does not fold to the on-chain root', async () => {
        await expect(
            buildUsdcxFreezelistProofs({
                frozenAddresses: [MEMBER_A],
                address: NON_MEMBER,
                expectedRoot: LIVE_TESTNET_ROOT,
            }),
        ).rejects.toThrow('does not fold to the on-chain root')

        await expect(
            buildUsdcxFreezelistProofs({
                frozenAddresses: [],
                address: NON_MEMBER,
                expectedRoot: undefined,
            }),
        ).rejects.toThrow('the on-chain root is required')

        await expect(
            buildUsdcxFreezelistProofs({
                frozenAddresses: [],
                address: undefined,
                expectedRoot: LIVE_TESTNET_ROOT,
            }),
        ).rejects.toThrow('the proof target address is required')
    }, 60000)

    it('refoldFreezelistProof rejects a malformed sibling array', async () => {
        await expect(
            refoldFreezelistProof({ siblings: Array(15).fill(0n), leaf_index: 0 }),
        ).rejects.toThrow('exactly 16 siblings')

        await expect(
            refoldFreezelistProof({ siblings: null, leaf_index: 0 }),
        ).rejects.toThrow('exactly 16 siblings')
    }, 60000)

    it('fetchFreezelistRoot reads the explorer API (the active [1u8] slot)', async () => {
        const calls = []
        const originalFetch = globalThis.fetch

        globalThis.fetch = async (url) => {
            calls.push(String(url))

            if (String(url).includes('test_usdcx_freezelist.aleo')) {
                return { ok: true, json: async () => `${LIVE_TESTNET_ROOT}field` }
            }

            return { ok: true, json: async () => 'null' }
        }

        try {
            /* Testnet: the network's own freezelist program + slot key. */
            const root = await fetchFreezelistRoot('testnet')

            expect(root).toBe(LIVE_TESTNET_ROOT)
            expect(calls).toEqual([
                'https://api.explorer.provable.com/v1/testnet/program/test_usdcx_freezelist.aleo/mapping/freeze_list_root/1u8',
            ])

            /* Mainnet default + the transport/error paths. */
            calls.length = 0
            await expect(fetchFreezelistRoot('mainnet')).rejects.toThrow('unexpected root payload')

            globalThis.fetch = async () => ({ ok: false, status: 503 })
            await expect(fetchFreezelistRoot('testnet')).rejects.toThrow('HTTP 503')
        } finally {
            globalThis.fetch = originalFetch
        }
    })

    it('carries the on-chain struct constants', () => {
        expect(FREEZELIST_SIBLINGS).toBe(16)
        expect(FREEZELIST_DEPTH).toBe(15)
    })
})
