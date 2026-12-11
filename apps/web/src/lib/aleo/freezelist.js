// apps/web/src/lib/aleo/freezelist.js
//
// The USDCx SANCTIONS-FREEZELIST non-membership proofs — the input the
// deployed usdcx_stablecoin.aleo `transfer_private` (and
// transfer_private_to_public) REQUIRES as its fourth argument:
//     input r3 as [MerkleProof; 2u32].private
//
// THE SCHEME (decoded from the LIVE testnet bytecode of
// test_usdcx_stablecoin.aleo, fetched 2026-12-11, + verified empirically
// against the chain):
//   - The freezelist is a SORTED-LEAF Merkle tree over frozen Aleo
//     addresses (bech32m-decoded to field elements, ascending). Padding
//     leaves are 0field. Hash: Poseidon4 (psd4) with domain prefix
//     1field at the leaf level, 0field at every internal level.
//   - A NON-MEMBERSHIP proof for an address = the ADJACENT BRACKET PAIR:
//     the sibling paths of the two leaves immediately left/right of where
//     the target would sit in sorted order. Proof shape:
//         { leaf_index: u32, siblings: [field; 16] }
//     (depth-15 tree = 2^15 leaf slots; 16 sibling slots: [0]=the leaf's
//     own value, [1]=its pair sibling, [2..15]=the chain up the tree).
//   - COMPACT ROOT SEMANTICS (the AVM's variable-depth fold): the proof's
//     recomputed root = the fold through the HIGHEST sibling slot holding
//     a non-default (non-0field) value; when every chain sibling is
//     0field the root collapses to the leaf-pair hash psd4(1, lo, hi).
//     The on-chain finalize binds the proof's recomputed root against
//     test_usdcx_freezelist.aleo/freeze_list_root[1u8] (with a [2u8]
//     fallback inside block_height_window after an operator rotation).
//   - The on-chain circuit ALSO asserts the bracket invariants (sortedness
//     of the target vs the pair, adjacency of the two leaf indexes) — a
//     malformed proof fails the transaction, never the chain.
//
// THE EMPTY FREEZELIST — THE TESTNET TRUTH, root-verified: the SDK's
// tree over zero members folds to EXACTLY the live on-chain testnet root:
//     3642222252059314292809609689035560016959342421640560347114299934615987159853
// (verified live 2026-12-11: explorer mapping/freeze_list_root/1u8 ==
// psd4(1field, 0field, 0field)). Root equality PROVES the list contents
// for the empty case — no list source is trusted or needed: the wallet
// builds the proofs from [] and the root check pins it to the chain.
//
// THE SDK MACHINERY + THE OFF-BY-ONE IT CARRIES: the SDK ships the
// complete generator under the (misnamed) `SealanceMerkleTree` class —
// sorted-leaf generation, the psd4 domains, the bracket finder
// (getLeafIndices), the sibling path (getSiblingPath) and the Leo
// formatter (formatMerkleProof). Its getSiblingPath pads shallow trees to
// only 15 sibling slots (the pad loop stops at `level < depth`), but the
// on-chain MerkleProof struct is [field; 16] and the circuit reads
// siblings[15] — this module pads to the EXACT 16 after the SDK call.
//
// THE TRUST ANCHOR IS THE ON-CHAIN ROOT: whatever list we build from must
// fold to the root the chain enforces — `verifyFreezelistRoot` gates every
// proof build, fail-closed. (Mainnet's frozen-list ACQUISITION is the
// remaining open work item — handoff §13.10; on testnet the empty case is
// provable from the root alone.)

import { getAleoNetwork, loadAleoSdk } from '@/lib/aleo/account.js'

/* The MerkleProof sibling-array length the on-chain struct requires. */
export const FREEZELIST_SIBLINGS = 16

/* The tree depth (2^15 leaf slots). */
export const FREEZELIST_DEPTH = 15

/*
 * The root of the EMPTY freezelist (psd4(1field, 0field, 0field)).
 *
 * VERIFIED == the LIVE on-chain testnet freeze_list_root[1u8]
 * (2026-12-11) — the golden pin that proves the testnet freezelist holds
 * zero members, so proofs generate from [] with no list source at all.
 */
export const EMPTY_FREEZELIST_ROOT = '3642222252059314292809609689035560016959342421640560347114299934615987159853'

/*
 * Fetch the CURRENT on-chain freezelist root (the value transfer_private's
 * finalize binds against) from the public explorer API. Returns the root
 * as a decimal string. The [1u8] slot is the active root; the [2u8] slot
 * is the post-rotation fallback (the rotation-window handling is a
 * recorded refinement — handoff §13.10).
 */
export async function fetchFreezelistRoot(networkKey = 'mainnet') {
    const net = getAleoNetwork(networkKey)

    const response = await fetch(`${net.api}/program/${net.freezelist}/mapping/freeze_list_root/1u8`)

    if (!response.ok) {
        throw new Error(`aleo freezelist: root fetch failed — HTTP ${response.status}`)
    }

    const raw = await response.json()

    if (typeof raw !== 'string' || !raw.endsWith('field')) {
        throw new Error(`aleo freezelist: unexpected root payload — ${JSON.stringify(raw)}`)
    }

    return raw.replace(/field$/, '')
}

/*
 * Build the freezelist Merkle tree over a frozen-address list (the SDK's
 * sorted-leaf + psd4 scheme). Returns { leaves, root } — `root` is a
 * decimal string, directly comparable with fetchFreezelistRoot().
 */
export async function buildFreezelistTree(frozenAddresses, networkKey = 'mainnet') {
    const { SealanceMerkleTree } = await loadAleoSdk(networkKey)

    const treeHelper = new SealanceMerkleTree()

    const leaves = treeHelper.generateLeaves(frozenAddresses || [])
    const tree = treeHelper.buildTree(leaves)

    return { leaves, root: tree[tree.length - 1].toString() }
}

/*
 * Verify that our frozen-address list folds to the on-chain root — the
 * fail-closed gate before any proof is generated or trusted. Returns true
 * on an exact match.
 */
export async function verifyFreezelistRoot(frozenAddresses, expectedRoot, networkKey = 'mainnet') {
    const { root } = await buildFreezelistTree(frozenAddresses, networkKey)

    return root === String(expectedRoot)
}

/*
 * Re-fold a MerkleProof (the { siblings, leaf_index } object from
 * getSiblingPath) per the EXACT on-chain compact semantics — the
 * client-side sanity check that catches a malformed proof before it costs
 * a chain rejection (the circuit remains the authority).
 *
 * Returns { root, depth } as decimal strings (depth = the effective
 * compact-tree depth: the highest sibling slot that held a non-default
 * value, or 1 for the all-default empty case).
 */
export async function refoldFreezelistProof(proof, networkKey = 'mainnet') {
    const { Poseidon4, Plaintext } = await loadAleoSdk(networkKey)

    const hasher = new Poseidon4()

    /* Every element of the plaintext array must carry the "field" suffix
       for the parser — including the level hash feeding back in — while
       the OUTPUT is stripped to a bare decimal string (comparable with
       the tree roots + on-chain values). */
    const psd4 = (fields) => {
        const normalized = fields.map((value) => (value.endsWith('field') ? value : `${value}field`))

        return hasher
            .hash(Plaintext.fromString(`[${normalized.join(',')}]`).toFields())
            .toString()
            .replace(/field$/, '')
    }

    const siblings = proof.siblings
    const leafIndex = proof.leaf_index

    if (!Array.isArray(siblings) || siblings.length !== FREEZELIST_SIBLINGS) {
        throw new Error(`aleo freezelist: proof must carry exactly ${FREEZELIST_SIBLINGS} siblings`)
    }

    const field = (value) => `${BigInt(value).toString()}field`

    /* Level 0 — the leaf pair, ordered by the leaf's parity bit (the
       on-chain ternary at the bottom of the fold). */
    const even = leafIndex % 2 === 0
    const hash = psd4([
        '1field',
        even ? field(siblings[0]) : field(siblings[1]),
        even ? field(siblings[1]) : field(siblings[0]),
    ])

    /* Levels 1..14 — each consumes siblings[k + 1], ordered by the
       leaf's bit k. */
    let levelHash = hash

    for (let level = 1; level <= FREEZELIST_DEPTH - 1; level += 1) {
        const bit = Math.floor(leafIndex / 2 ** level) % 2 === 0
        const sibling = siblings[level + 1]

        levelHash = psd4([
            '0field',
            bit ? levelHash : field(sibling),
            bit ? field(sibling) : levelHash,
        ])
    }

    /* The top slot (siblings[15], consumed by the level-14 fold) decides
       the final collapse: all-default chain ⇒ the root IS the deepest
       non-default fold (the on-chain ternary chain r156..r13). */
    const topLevel = siblings[FREEZELIST_SIBLINGS - 1]
    if (BigInt(topLevel) === 0n) {
        /* Re-walk to the highest non-default slot to recover the compact
           root + depth exactly as the circuit computes them. */
        let compactHash = hash
        let compactDepth = 1

        for (let level = 1; level <= FREEZELIST_DEPTH - 1; level += 1) {
            const bit = Math.floor(leafIndex / 2 ** level) % 2 === 0
            const sibling = siblings[level + 1]

            if (BigInt(sibling) === 0n) {
                break
            }

            compactHash = psd4([
                '0field',
                bit ? compactHash : field(sibling),
                bit ? field(sibling) : compactHash,
            ])

            compactDepth = level + 1
        }

        return { root: compactHash, depth: String(compactDepth) }
    }

    return { root: levelHash, depth: String(FREEZELIST_DEPTH) }
}

/*
 * Build the [MerkleProof; 2u32] Leo literal for a USDCx private transfer
 * — the ADJACENT BRACKET PAIR proving `address` is NOT in the freezelist.
 *
 * Mirrors the on-chain transfer_private semantics: the two proofs are the
 * sibling paths of the bracket leaves around the record owner's position
 * (the recipient is NOT proof-checked in the private flow — the circuit
 * checks only the record owner; the public-flow recipient check is an
 * on-chain mapping lookup in finalize).
 *
 * GATED: the provided list MUST fold to `expectedRoot` (the live
 * on-chain root from fetchFreezelistRoot) — fail-closed before any
 * proof is generated. Returns { proofs: string, root, bracket }.
 */
export async function buildUsdcxFreezelistProofs({
    frozenAddresses,
    address,
    expectedRoot,
    networkKey = 'mainnet',
}) {
    if (!address) {
        throw new Error('aleo freezelist: the proof target address is required')
    }

    if (!expectedRoot) {
        throw new Error('aleo freezelist: the on-chain root is required (fetchFreezelistRoot)')
    }

    const { SealanceMerkleTree } = await loadAleoSdk(networkKey)

    const treeHelper = new SealanceMerkleTree()

    const leaves = treeHelper.generateLeaves(frozenAddresses || [])
    const tree = treeHelper.buildTree(leaves)

    const root = tree[tree.length - 1].toString()

    /* THE TRUST GATE — our list must reproduce the chain's root. */
    if (root !== String(expectedRoot)) {
        throw new Error(`aleo freezelist: the frozen list does not fold to the on-chain root — expected ${expectedRoot}, folded ${root}`)
    }

    /* The bracket: the adjacent leaf pair around the target. */
    const [leftIndex, rightIndex] = treeHelper.getLeafIndices(tree, address)

    const rawProofs = [leftIndex, rightIndex].map((leafIndex) => {
        const path = treeHelper.getSiblingPath(tree, leafIndex, FREEZELIST_DEPTH)

        /* THE SDK OFF-BY-ONE FIX: pad to the EXACT [field; 16] the
           on-chain struct requires (getSiblingPath stops at 15 for
           shallow trees). */
        const siblings = [...path.siblings]

        while (siblings.length < FREEZELIST_SIBLINGS) {
            siblings.push(0n)
        }

        return { siblings, leaf_index: path.leaf_index }
    })

    /* The client-side sanity re-fold — both proofs must collapse to the
       same (root, depth) exactly as the circuit asserts. */
    const folded = []

    for (const proof of rawProofs) {
        const result = await refoldFreezelistProof(proof, networkKey)

        if (result.root !== root) {
            throw new Error(`aleo freezelist: the proof re-fold mismatch — ${result.root} ≠ ${root}`)
        }

        folded.push(result)
    }

    if (folded[0].root !== folded[1].root || folded[0].depth !== folded[1].depth) {
        throw new Error('aleo freezelist: the bracket proofs do not fold to the same (root, depth)')
    }

    /* The Leo literal — the exact input string for the execution. */
    const formatted = `[${rawProofs
        .map(
            (proof) =>
                `{siblings: [${proof.siblings.map((sibling) => `${BigInt(sibling).toString()}field`).join(', ')}], leaf_index: ${proof.leaf_index}u32}`,
        )
        .join(', ')}]`

    return { proofs: formatted, root, bracket: [leftIndex, rightIndex] }
}
