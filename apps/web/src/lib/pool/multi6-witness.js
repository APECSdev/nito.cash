// src/lib/pool/multi6-witness.js
//
// The MULTI-ASSET circuit's witness builder — the gen-our-fixtures-multi6.mjs
// recipe (the generator's own schema), ported for the wallet: the two
// category-bearing in-notes (or the DEPOSIT's phantom pair), the THREE
// category-bearing out-notes, the merkle membership paths + the 3-append
// ladder (the dense-shape rule asserted), the nullifiers, the packed
// 242-B actionHash, and THE SLOT SOLVER — assignOut/tokenSlot/bchSlot, the
// one-hot multi-asset conservation assignment:
//
//   slots        0,1 = the in-note categories; 2 = the deposit category.
//   assign[j]    out-note j draws from the slot whose CATEGORY matches
//                (isDeposit: depCat outs → slot 2 — the deposit lands there).
//   tokenSlot    the slot the public token flow rides = the depCat slot
//                (deposit → 2; else the in-note slot holding depCat).
//   bchSlot      the slot the public BCH flow rides = a SENTINEL in-note
//                slot (the carve MUST draw the actor's own in-pool BCH).
//
//   conservation per slot k (the circuit re-checks in-circuit):
//     supply  = inValue[k] + (tokenSlot==k ? pvIn : 0) + (bchSlot==k ? bchIn : 0)
//     demand  = Σ_{assign[j]==k} outValue[j] + (tokenSlot==k ? pvOut : 0) + (bchSlot==k ? bchOut : 0)
//   with pvIn = pvAbs·(1−pvSign), pvOut = pvAbs·pvSign (same for bch).
//
// ORACLE: tests/unit/pool-multi6-witness.spec.js pins ALL FIVE honest
// fixture inputs BYTE-EXACT (the generator's committed input-*.json).

import { poseidonBls } from './poseidon-bls.js'
import { merklePathBls, randomFrBls } from './bls-actions.js'
import {
    noteCommitmentMulti6, nullifierMulti6, SENTINEL_CATEGORY, categoryLimbs, treeRootBls, zhBls, TREE_DEPTH_BLS,
} from './notes-multi6.js'
import { actionHashOfMulti6, nullSetWitnessMulti6, nullifierKeyMulti6 } from './multi6/wire.js'

const leHexOfKey = (nf) => Array.from(nullifierKeyMulti6(nf), (b) => b.toString(16).padStart(2, '0')).join('')
const isSentinel = (hi, lo) => BigInt(hi) === 0n && BigInt(lo) === 0n
const sameCat = (a, b) => BigInt(a[0]) === BigInt(b[0]) && BigInt(a[1]) === BigInt(b[1])

/*
 * The slot solver — assignOut / tokenSlot / bchSlot (one-hot), plus the
 * per-slot conservation verification (the generator's exact rules; a break
 * dies HERE loudly before the circuit or the chain ever sees it).
 */
function solveSlots({ isDeposit, inCats, outCats, depCat, inValue, outValue, pvAbs, pvSign, bchAbs, bchSign }) {
    const slotCat = (k) => (k < 2 ? inCats[k] : depCat)

    /* assignOut: out j → the matching-category in-note slot; a deposit's
       depCat outs draw from the DEPOSIT slot (where the deposit lands). */
    const assign = outCats.map((oc) => {
        if (isDeposit) {
            /* a deposit's depCat outs draw from the DEPOSIT slot (the phantom
               in-note carrying depCat has NO supply — conservation forces 2). */
            if (sameCat(oc, depCat)) return 2
            for (const k of [0, 1]) if (sameCat(oc, inCats[k])) return k
        } else {
            for (const k of [0, 1]) if (sameCat(oc, inCats[k])) return k
            if (sameCat(oc, depCat)) return 2
        }
        throw new Error('multi6-witness: an out-note matches NO slot category')
    })

    /* tokenSlot: the depCat slot — the deposit's own slot on a deposit;
       else the in-note slot holding the category. */
    let tokenSlot = 2
    if (!isDeposit) {
        if (sameCat(depCat, inCats[0])) tokenSlot = 0
        else if (sameCat(depCat, inCats[1])) tokenSlot = 1
    }

    /* bchSlot: a sentinel in-note slot (the carve draws the actor's own
       in-pool BCH); free (slot 0) when there is no BCH flow. */
    let bchSlot = 0
    if (BigInt(bchAbs) !== 0n) {
        if (isSentinel(...inCats[0])) bchSlot = 0
        else if (isSentinel(...inCats[1])) bchSlot = 1
        else throw new Error('multi6-witness: a nonzero BCH flow needs a sentinel (in-pool BCH) in-note')
    }

    /* the flow-slot category bindings — gated on the flow being NONZERO
       (the circuit's zero-flow relaxation). */
    if (BigInt(pvAbs) !== 0n && !sameCat(slotCat(tokenSlot), depCat)) throw new Error('multi6-witness: tokenSlot category != depCat')
    if (BigInt(bchAbs) !== 0n && !isSentinel(...slotCat(bchSlot))) throw new Error('multi6-witness: bchSlot category != SENTINEL')
    for (const [j, oc] of outCats.entries()) {
        if (!sameCat(oc, slotCat(assign[j]))) throw new Error(`multi6-witness: out ${j} category != slot ${assign[j]} category`)
    }

    /* conservation, per slot — the exact supply/demand equations. */
    const pvIn = BigInt(pvAbs) * (1n - BigInt(pvSign)), pvOut = BigInt(pvAbs) * BigInt(pvSign)
    const bchIn = BigInt(bchAbs) * (1n - BigInt(bchSign)), bchOut = BigInt(bchAbs) * BigInt(bchSign)

    for (let k = 0; k < 3; k += 1) {
        const supply = (k < 2 ? BigInt(inValue[k]) : 0n)
            + (tokenSlot === k ? pvIn : 0n) + (bchSlot === k ? bchIn : 0n)
        let demand = 0n
        for (const [j, v] of outValue.entries()) if (assign[j] === k) demand += BigInt(v)
        demand += (tokenSlot === k ? pvOut : 0n) + (bchSlot === k ? bchOut : 0n)
        if (supply !== demand) throw new Error(`multi6-witness: slot ${k} conservation ${supply} != ${demand}`)
    }

    const oneHot = (n, i) => Array.from({ length: n }, (_, k) => (k === i ? '1' : '0'))
    return { assignOut: assign.map((k) => oneHot(3, k)), tokenSlot: oneHot(3, tokenSlot), bchSlot: oneHot(3, bchSlot) }
}

/*
 * buildMulti6Witness — the multi6 circuit's full witness input.
 *
 * @param {object} opts
 *   inNotes  — EXACTLY two [{ note: { value, ownerPub, rho, r, catHi, catLo },
 *              nk, index }]; on a DEPOSIT (isDeposit) they are the PHANTOM pair
 *              (value 0, membership gated off): omitted → fresh random secrets
 *              (the live wallet's deposits); provided → used as-is (the
 *              deterministic generator's own deposit fixtures).
 *   outNotes — EXACTLY three [{ value, ownerPub, rho, r, catHi, catLo }].
 *   leaves   — the current GLOBAL leaf list (assembleLeaves over the scan).
 *   pvAbs/pvSign — the public token flow (deposit in / unshield out).
 *   bchAbs/bchSign — the public BCH flow (topup in / fee carve out).
 *   depCategory — the action's category binding (BigInt, DISPLAY order).
 *   spentKeys — the scan's reconstructed nullifier-set keys (32-B LE hex).
 * @returns the witness record: `input` (the snarkjs form, decimal strings),
 *   cm, nf, nullSet, merkleRoot, newMerkleRoot, newLeaves, appendIndex,
 *   actionHash + the sc parts (the carrier/envelope statement).
 */
export function buildMulti6Witness({
    inNotes,
    outNotes,
    leaves,
    pvAbs,
    pvSign,
    bchAbs,
    bchSign,
    depCategory,
    isDeposit = false,
    spentKeys = [],
}) {
    if (!Array.isArray(outNotes) || outNotes.length !== 3) throw new Error('multi6-witness: the circuit takes EXACTLY three out-notes')
    if (typeof depCategory !== 'bigint') throw new Error('multi6-witness: the dep category (BigInt) is required')

    const [depHi, depLo] = categoryLimbs(depCategory)
    const allLeaves = (leaves || []).map(BigInt)
    const zh = zhBls()
    const oldRoot = treeRootBls(allLeaves)

    /* ── the in-notes: the deposit's phantom pair, or the two real notes ── */
    let inValue, inOwnerPub, inRho, inR, nk, inCats, inPathElements, inPathBits

    if (isDeposit) {
        /* The onboarding path (the oracle's deposit shape): the phantom pair
           CARRIES CATEGORIES — slot 0 = the deposit category, slot 1 = the
           BCH sentinel (the topup lands on the sentinel slot). Provided
           phantoms (the generator's deterministic fixtures) are used as-is;
           omitted → fresh CSPRNG secrets. */
        const phantom = Array.isArray(inNotes) && inNotes.length === 2
            ? inNotes.map((n) => ({
                value: 0n,
                ownerPub: BigInt(n.note.ownerPub),
                rho: BigInt(n.note.rho),
                r: BigInt(n.note.r),
                nk: BigInt(n.nk),
                cat: [BigInt(n.note.catHi), BigInt(n.note.catLo)],
            }))
            : [
                { value: 0n, ownerPub: randomFrBls(), rho: randomFrBls(), r: randomFrBls(), nk: randomFrBls(), cat: [depHi, depLo] },
                { value: 0n, ownerPub: randomFrBls(), rho: randomFrBls(), r: randomFrBls(), nk: randomFrBls(), cat: [0n, 0n] },
            ]
        inValue = phantom.map((n) => n.value)
        inOwnerPub = phantom.map((n) => n.ownerPub)
        inRho = phantom.map((n) => n.rho)
        inR = phantom.map((n) => n.r)
        nk = phantom.map((n) => n.nk)
        inCats = phantom.map((n) => n.cat)
        /* membership gated off — the generator walks the EMPTY tree (the zh
           ladder paths, byte-exact). */
        const p0 = merklePathBls([], 0), p1 = merklePathBls([], 1)
        inPathElements = [p0.pathElements, p1.pathElements]
        inPathBits = [p0.pathBits, p1.pathBits]
    } else {
        if (!Array.isArray(inNotes) || inNotes.length !== 2) throw new Error('multi6-witness: the circuit spends exactly two in-notes')
        inValue = inNotes.map((n) => BigInt(n.note.value))
        inOwnerPub = inNotes.map((n) => BigInt(n.note.ownerPub))
        inRho = inNotes.map((n) => BigInt(n.note.rho))
        inR = inNotes.map((n) => BigInt(n.note.r))
        nk = inNotes.map((n) => BigInt(n.nk))
        inCats = inNotes.map((n) => [BigInt(n.note.catHi), BigInt(n.note.catLo)])
        inPathElements = [[], []]
        inPathBits = [[], []]

        for (const [i, n] of inNotes.entries()) {
            const cm = noteCommitmentMulti6(inCats[i][0], inCats[i][1], n.note.value, n.note.ownerPub, n.note.rho, n.note.r)
            const idx = Number(BigInt(n.index ?? n.leafIndex ?? 0))
            if (allLeaves[idx] !== cm) throw new Error(`multi6-witness: in-note ${i}'s commitment is not the leaf at index ${idx}`)
            const path = merklePathBls(allLeaves, idx)
            if (path.root !== oldRoot) throw new Error(`multi6-witness: in-note ${i}'s path does not fold to the current root`)
            inPathElements[i] = path.pathElements
            inPathBits[i] = path.pathBits
        }
    }

    /* ── the out-notes ── */
    const outCats = outNotes.map((n) => [BigInt(n.catHi), BigInt(n.catLo)])
    const cm = outNotes.map((n) => noteCommitmentMulti6(n.catHi, n.catLo, n.value, n.ownerPub, n.rho, n.r))
    for (const [i, c] of cm.entries()) {
        if (allLeaves.includes(c)) throw new Error(`multi6-witness: out-note ${i}'s commitment is already a leaf`)
    }

    /* ── the slot solver + conservation (dies loudly on a bad action) ── */
    const slots = solveSlots({
        isDeposit, inCats, outCats, depCat: [depHi, depLo],
        inValue, outValue: outNotes.map((n) => n.value), pvAbs, pvSign, bchAbs, bchSign,
    })

    /* ── the append witness: three sequential frontier inserts (dense-shape
       asserted — bit-0 ⇒ zh sibling, bit-1 ⇒ real sibling) ── */
    const appendIndex = allLeaves.length
    const appendSiblings = []
    const treeLeaves = [...allLeaves]
    for (let k = 0; k < 3; k += 1) {
        const slot = appendIndex + k
        const path = merklePathBls(treeLeaves, slot)
        for (let d = 0; d < TREE_DEPTH_BLS; d += 1) {
            const bit = (slot >> d) & 1
            const isZh = path.pathElements[d] === zh[d]
            if (bit === 0 && !isZh) throw new Error(`multi6-witness: append ${k} level ${d}: bit=0 but sibling != zh — the slot is not the frontier`)
            if (bit === 1 && isZh) throw new Error(`multi6-witness: append ${k} level ${d}: bit=1 but sibling == zh — the left neighbor is empty (hole)`)
        }
        appendSiblings.push(path.pathElements)
        treeLeaves.push(cm[k])
    }

    const newLeaves = [...allLeaves, ...cm]
    const newMerkleRoot = treeRootBls(newLeaves)

    /* ── the nullifiers + the nullifier-SMT walk data ── */
    const nf0 = nullifierMulti6(nk[0], inRho[0])
    const nf1 = nullifierMulti6(nk[1], inRho[1])
    if (nf0 === nf1) throw new Error('multi6-witness: nf0 == nf1 — the circuit forbids nullifier doubling')
    const nullSet = nullSetWitnessMulti6(spentKeys, nf0, nf1)

    /* ── the packed 242-B actionHash (publicSignals[1]) — the sc-shaped alias
       (actionHashOfMulti6) routes the positional crypto core. ── */
    const sc = {
        nf0, nf1, cm0: cm[0], cm1: cm[1], cm2: cm[2],
        depCatHi: depHi, depCatLo: depLo,
        pv: BigInt(pvAbs), pvSign: BigInt(pvSign),
        bch: BigInt(bchAbs), bchSign: BigInt(bchSign),
        newRoot: newMerkleRoot,
    }
    const actionHash = actionHashOfMulti6(sc)

    /* ── the snarkjs witness input (every field a decimal string) ── */
    const S = (v) => BigInt(v).toString(10)
    const input = {
        merkleRoot: S(oldRoot),
        actionHash: S(actionHash),
        nf: [S(nf0), S(nf1)],
        cm: cm.map(S),
        publicValueAbs: S(pvAbs),
        publicValueSign: S(pvSign),
        depCatHi: S(depHi),
        depCatLo: S(depLo),
        bchAbs: S(bchAbs),
        bchSign: S(bchSign),
        newMerkleRoot: S(newMerkleRoot),
        inCatHi: inCats.map((c) => S(c[0])),
        inCatLo: inCats.map((c) => S(c[1])),
        inValue: inValue.map(S),
        inOwnerPub: inOwnerPub.map(S),
        inRho: inRho.map(S),
        inR: inR.map(S),
        nk: nk.map(S),
        inPathElements: inPathElements.map((p) => p.map(S)),
        inPathBits: inPathBits.map((p) => p.map(S)),
        outCatHi: outCats.map((c) => S(c[0])),
        outCatLo: outCats.map((c) => S(c[1])),
        outValue: outNotes.map((n) => S(n.value)),
        outOwnerPub: outNotes.map((n) => S(n.ownerPub)),
        outRho: outNotes.map((n) => S(n.rho)),
        outR: outNotes.map((n) => S(n.r)),
        isDeposit: isDeposit ? '1' : '0',
        appendIndex: S(appendIndex),
        appendSiblings: appendSiblings.map((sibs) => sibs.map(S)),
        assignOut: slots.assignOut,
        tokenSlot: slots.tokenSlot,
        bchSlot: slots.bchSlot,
    }

    return {
        input,
        cm,
        nf: [nf0, nf1],
        nullSet,
        merkleRoot: oldRoot,
        newMerkleRoot,
        newLeaves,
        appendIndex,
        actionHash,
        outNotes: outNotes.map((n, i) => ({ ...n, index: appendIndex + i, cm: cm[i] })),
        sc,
    }
}

export { leHexOfKey as nfKeyHexMulti6 }
