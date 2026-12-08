// src/lib/pool/bls-actions.js
//
// The BLS12-381 pool's action orchestrator — prove FIRST → tag → lock → the
// pre-broadcast VM gate → broadcast the lock + action TOGETHER (the
// role2-actions.js pattern, ported to the six-input BLS shape per the
// 2026-12-08 client-port handoff §3(b)).
//
//   1. WITNESS (buildBlsWitness) — the op-tooling's exact recipe
//      (pusd-shielded-pool bls12-381/op-tooling/role2-op-witness-bls.mjs,
//      ported verbatim): the in-note membership paths (or the DEPOSIT's
//      phantom pair), the 3-out append witness (appendIndex + the frontier
//      sibling paths), the nullifiers, the nullifier-SMT walk data
//      (nullifierWalkData — the SAME construction the deployed walkA/walkB
//      scripts enforce), and the 9-field actionHash.
//   2. PROVE (injected) — snarkjs groth16 fullProve against the BLS assets
//      (prover.js PROVING_*_BLS_URL — the Worker mirror of the ceremony
//      release); the prove contract returns the OP (the bls-op.json shape)
//      that buildBlsAction consumes.
//   3. TAG = SHA256(carrier[0..64]) = SHA256(LE32(nf0) ‖ LE32(nf1)) — the
//      author-binding the program checks on the fuel pair (prove-first: the
//      LOCK depends on the carrier).
//   4. LOCK (buildBlsLock) — the wallet-signed refill: the two blanks re-issued
//      as the tagged fuel pair, the tokenless step, the walk pair, the deposit
//      FT on fuel-0 (SHIELD only), the 2 sat/B fee policy.
//   5. ACTION (buildBlsAction) — the six-input signature-free tx; the action
//      may spend the lock's UNCONFIRMED outputs (broadcast together).
//   6. GATE — every input must ACCEPT on the real bch-2026 VM in BOTH modes
//      before anything touches the chain (the live actions' own gate).
//
// The BLS deposit is the onboarding path on a NON-EMPTY tree as well: the
// circuit gates membership off (isDeposit=1, phantom in-notes), so a wallet's
// FIRST shield on the live pool appends fresh notes without holding any
// (the acceptance's SHIELD step).
//
// ORACLE: tests/unit/pool-bls-witness.spec.js pins buildBlsWitness against
// the REGENERATED live ops (the deposit/transfer/unshield circuit inputs,
// deterministic-rng reproduced byte-exact vs the chain carriers).

import { binToHex, cashAddressToLockingBytecode } from '@bitauth/libauth'

import { poseidonBls } from './poseidon-bls.js'
import { actionHashBls, noteCommitmentBls, nullifierBls, treeRootBls, zhBls, TREE_DEPTH_BLS } from './notes-bls.js'
import { nullifierWalkData } from './smt.js'
import { blsCarrierOf, buildBlsAction } from './bls-action.js'
import { buildBlsLock } from './bls-lock.js'
import { evalTx } from './bls/vm.mjs'

const STAGES = ['proving', 'tagging', 'locking', 'building', 'gating', 'broadcasting', 'done']

function stage(onStage, name, detail = {}) {
    if (typeof onStage === 'function') onStage(name, detail)
}

/* The 32-byte LITTLE-ENDIAN byte form of a field element (the carrier + the
   SMT key convention). */
function le32Of(value) {
    const bytes = new Uint8Array(32)
    let x = BigInt(value)

    for (let i = 0; i < 32; i += 1) {
        bytes[i] = Number(x & 0xffn)
        x >>= 8n
    }

    return bytes
}

const leHexOf = (value) => binToHex(le32Of(value))

/*
 * The BLS note-tree membership path (the op-tooling's merklePath, ported
 * verbatim): the sibling at each level (the zh ladder fills empty slots),
 * the leaf's side bit, and the folded root. `leaves` may be a plain Array
 * (the global leaf list) — index positions address it directly.
 */
export function merklePathBls(leaves, index) {
    const zh = zhBls()
    const pathElements = []
    const pathBits = []
    let idx = Number(index)
    let cur = new Map(leaves.map((v, i) => [i, BigInt(v)]))

    for (let d = 0; d < TREE_DEPTH_BLS; d += 1) {
        const sibling = idx % 2 === 0 ? idx + 1 : idx - 1
        pathElements.push(cur.get(sibling) ?? zh[d])
        pathBits.push(BigInt(idx % 2))

        const next = new Map()
        const keys = new Set([...cur.keys()].map((k) => k >> 1))
        keys.add(idx >> 1)

        for (const k of keys) {
            next.set(k, poseidonBls([cur.get(2 * k) ?? zh[d], cur.get(2 * k + 1) ?? zh[d]]))
        }

        cur = next
        idx >>= 1
    }

    return {
        pathElements,
        pathBits,
        root: cur.get(0) ?? zh[TREE_DEPTH_BLS],
    }
}

/*
 * buildBlsWitness — the BLS circuit's full witness input (the
 * role2-op-witness-bls.mjs recipe, oracle-pinned against the regenerated
 * live ops).
 *
 * @param {object} opts
 *   inNotes   — EXACTLY two, in the buildPoolWitness in-note shape
 *               [{ note: {value, ownerPub, rho, r}, nk, index }]; OR null for
 *               a DEPOSIT (the phantom pair — fresh secrets, value 0,
 *               membership gated off).
 *   outNotes  — EXACTLY three [{ value, ownerPub, rho, r }] (the 3-out shape;
 *               the store's 40/30/30 split or the transfer's
 *               recipient+change pair).
 *   leaves    — the current GLOBAL leaf list (assembleLeaves over the scan).
 *   publicValueAbs / publicValueSign — the action's public value (the deposit
 *               for SHIELD, the payout for UNSHIELD; a TRANSFER is 0).
 *   isDeposit — the phantom-in-note flag (SHIELD on the BLS pool).
 *   assetCategory — the pool category as a BigInt (DISPLAY order — the
 *               circuit's category witness).
 *   spentKeys — the scan's reconstructed nullifier-set keys (hex strings of
 *               the 32-B LE nullifier forms).
 * @returns {object} { input, cm, nf, merkleRoot, newMerkleRoot, newLeaves,
 *   appendIndex, nullSet, actionHash } — `input` is the snarkjs fullProve
 *   witness (every field a decimal string); `nullSet` is the walk-data object
 *   (sibsA/midRoot/sibsB/finalNullRoot/nullSetRootBefore/keysAdded).
 */
export function buildBlsWitness({
    inNotes,
    outNotes,
    leaves,
    publicValueAbs,
    publicValueSign,
    isDeposit = false,
    assetCategory,
    spentKeys = [],
}) {
    if (!Array.isArray(outNotes) || outNotes.length !== 3) throw new Error('bls-actions: the BLS circuit takes EXACTLY three out-notes')
    if (typeof assetCategory !== 'bigint') throw new Error('bls-actions: the asset category (BigInt) is required')

    const pv = BigInt(publicValueAbs)
    const sign = BigInt(publicValueSign)
    const allLeaves = (leaves || []).map(BigInt)
    const zh = zhBls()
    const oldRoot = treeRootBls(allLeaves)

    /* ── the in-notes: the deposit's phantom pair, or the two real notes ── */
    let inValue, inOwnerPub, inRho, inR, nk, inPathElements, inPathBits

    if (isDeposit) {
        /* The onboarding path: phantom in-notes (value 0, fresh secrets);
           the circuit gates membership off and pins both values to zero. */
        const phantom = [0, 1].map(() => ({
            value: 0n,
            ownerPub: randomFrBls(),
            rho: randomFrBls(),
            r: randomFrBls(),
            nk: randomFrBls(),
        }))

        inValue = phantom.map((n) => n.value)
        inOwnerPub = phantom.map((n) => n.ownerPub)
        inRho = phantom.map((n) => n.rho)
        inR = phantom.map((n) => n.r)
        nk = phantom.map((n) => n.nk)
        inPathElements = [Array(TREE_DEPTH_BLS).fill(0n), Array(TREE_DEPTH_BLS).fill(0n)]
        inPathBits = [Array(TREE_DEPTH_BLS).fill(0n), Array(TREE_DEPTH_BLS).fill(0n)]
    } else {
        if (!Array.isArray(inNotes) || inNotes.length !== 2) throw new Error('bls-actions: the BLS circuit spends exactly two in-notes')

        inValue = inNotes.map((n) => BigInt(n.note.value))
        inOwnerPub = inNotes.map((n) => BigInt(n.note.ownerPub))
        inRho = inNotes.map((n) => BigInt(n.note.rho))
        inR = inNotes.map((n) => BigInt(n.note.r))
        nk = inNotes.map((n) => BigInt(n.nk))
        inPathElements = [[], []]
        inPathBits = [[], []]

        /* Membership: each in-note's commitment MUST be the leaf at its
           index, and both paths must fold to the current root. */
        for (const [i, n] of inNotes.entries()) {
            const cm = noteCommitmentBls(n.note.value, n.note.ownerPub, n.note.rho, n.note.r)
            const idx = Number(BigInt(n.index ?? n.leafIndex ?? 0))

            if (allLeaves[idx] !== cm) {
                throw new Error(`bls-actions: in-note ${i}'s commitment is not the leaf at index ${idx}`)
            }

            const path = merklePathBls(allLeaves, idx)

            if (path.root !== oldRoot) throw new Error(`bls-actions: in-note ${i}'s path does not fold to the current root`)

            inPathElements[i] = path.pathElements
            inPathBits[i] = path.pathBits
        }
    }

    /* ── the out-notes + the conservation law ── */
    const outSum = outNotes.reduce((sum, n) => sum + BigInt(n.value), 0n)
    const inSum = inValue.reduce((sum, v) => sum + v, 0n)

    if (inSum + (sign ? -pv : pv) !== outSum) {
        throw new Error(`bls-actions: value conservation breaks (in ${inSum} ± pv ${pv} != out ${outSum})`)
    }

    const cm = outNotes.map((n) => noteCommitmentBls(n.value, n.ownerPub, n.rho, n.r))

    for (const [i, c] of cm.entries()) {
        if (allLeaves.includes(c)) throw new Error(`bls-actions: out-note ${i}'s commitment is already a leaf`)
    }

    /* ── the append witness: three sequential frontier inserts ── */
    const appendIndex = allLeaves.length
    const appendSiblings = []
    const treeLeaves = [...allLeaves]

    for (let k = 0; k < 3; k += 1) {
        const slot = appendIndex + k
        const path = merklePathBls(treeLeaves, slot)
        const curRoot = merklePathBls(treeLeaves, 0).root

        if (path.root !== curRoot) throw new Error(`bls-actions: append ${k}'s old-walk does not fold to the current tree root`)
        if (k === 0 && curRoot !== oldRoot) throw new Error('bls-actions: append 0 fold != the stored pool root')

        for (let d = 0; d < TREE_DEPTH_BLS; d += 1) {
            const bit = (slot >> d) & 1
            const isZh = path.pathElements[d] === zh[d]

            if (bit === 0 && !isZh) throw new Error(`bls-actions: append ${k} level ${d}: bit=0 but sibling != zh — the slot is not the frontier`)
            if (bit === 1 && isZh) throw new Error(`bls-actions: append ${k} level ${d}: bit=1 but sibling == zh — the left neighbor is empty (hole)`)
        }

        appendSiblings.push(path.pathElements)
        treeLeaves.push(cm[k])
    }

    const newLeaves = [...allLeaves, ...cm]
    const newMerkleRoot = treeRootBls(newLeaves)

    /* ── the nullifiers + the R2 fix ── */
    const nf0 = nullifierBls(nk[0], inRho[0])
    const nf1 = nullifierBls(nk[1], inRho[1])

    if (nf0 === nf1) throw new Error('bls-actions: nf0 == nf1 — the circuit forbids nullifier doubling')

    /* ── the nullifier-SMT walk data (the deployed walkA/walkB witnesses) ── */
    const kA = leHexOf(nf0)
    const kB = leHexOf(nf1)

    if (kA === kB) throw new Error('bls-actions: SMT key collision (nf0 == nf1)')

    const nullSet = nullifierWalkData({ spentKeys, kA, kB })

    /* ── the actionHash (the 9-field SHA256 recipe — publicSignals[1]) ── */
    const actionHash = actionHashBls({
        nf0,
        nf1,
        cm0: cm[0],
        cm1: cm[1],
        cm2: cm[2],
        publicValueAbs: pv,
        publicValueSign: sign,
        assetCategory,
        newMerkleRoot,
    })

    /* ── the snarkjs witness input (every field a decimal string) ── */
    const catHi = assetCategory >> 128n
    const catLo = assetCategory & ((1n << 128n) - 1n)
    const S = (v) => BigInt(v).toString(10)

    const input = {
        merkleRoot: S(oldRoot),
        actionHash: S(actionHash),
        nf: [S(nf0), S(nf1)],
        cm: cm.map(S),
        publicValueAbs: S(pv),
        publicValueSign: S(sign),
        assetCategoryHi: S(catHi),
        assetCategoryLo: S(catLo),
        newMerkleRoot: S(newMerkleRoot),
        isDeposit: isDeposit ? '1' : '0',
        appendIndex: S(appendIndex),
        appendSiblings: appendSiblings.map((sibs) => sibs.map(S)),
        inValue: inValue.map(S),
        inOwnerPub: inOwnerPub.map(S),
        inRho: inRho.map(S),
        inR: inR.map(S),
        nk: nk.map(S),
        inPathElements: inPathElements.map((p) => p.map(S)),
        inPathBits: inPathBits.map((p) => p.map(S)),
        outValue: outNotes.map((n) => S(n.value)),
        outOwnerPub: outNotes.map((n) => S(n.ownerPub)),
        outRho: outNotes.map((n) => S(n.rho)),
        outR: outNotes.map((n) => S(n.r)),
    }

    return {
        input,
        cm,
        nf: [nf0, nf1],
        merkleRoot: oldRoot,
        newMerkleRoot,
        newLeaves,
        appendIndex,
        nullSet,
        actionHash,
    }
}

/* A uniform element of the BLS scalar field (32 CSPRNG bytes, reduced).
   Mirrors the op-tooling's modr(rnd()) convention; the store's out-note
   secrets use the same reduction. */
export function randomFrBls() {
    const bytes = new Uint8Array(32)

    crypto.getRandomValues(bytes)

    let x = 0n

    for (const b of bytes) x = (x << 8n) | BigInt(b)

    return x % 0x73eda753299d7d483339d80809a1d80553bda402fffe5bfeffffffff00000001n
}

/*
 * buildBlsOp — assemble the OP (the bls-op.json shape buildBlsAction
 * consumes) from a witness + the snarkjs proof result. The covenant limbs
 * are the FIXED 32-byte LITTLE-ENDIAN forms (the carrier's own byte layout —
   every Fr element's top byte is ≤ 0x73, so the minimal VM-number form is
   identical; the fixed width keeps the fuel-tag math byte-consistent).
 *
 * @param {object} witness — buildBlsWitness's return.
 * @param {object} proofResult — snarkjs fullProve's { proof, publicSignals }.
 * @param {object} opts — { action, outNotes (with nk for the wallet's own
 *   notes), balanceBefore }.
 */
export function buildBlsOp(witness, { proof, publicSignals }, { action, outNotes, balanceBefore }) {
    /* the proof must prove THIS witness: both public inputs bind. */
    if (BigInt(publicSignals[0]) !== witness.merkleRoot) throw new Error('bls-actions: the proof\'s n0 != the witness merkleRoot')
    if (BigInt(publicSignals[1]) !== witness.actionHash) throw new Error('bls-actions: the proof\'s n1 != the witness actionHash')

    const pv = witness.input.publicValueAbs
    const sign = witness.input.publicValueSign

    return {
        action,
        pv,
        sign,
        isDeposit: witness.input.isDeposit,
        proof,
        publicSignals,
        covenant: {
            nf0: leHexOf(witness.nf[0]),
            nf1: leHexOf(witness.nf[1]),
            cm0: leHexOf(witness.cm[0]),
            cm1: leHexOf(witness.cm[1]),
            cm2: leHexOf(witness.cm[2]),
            newMerkleRoot: leHexOf(witness.newMerkleRoot),
            publicValueAbs: pv,
            isUnshield: sign,
        },
        outNotes: (outNotes || []).map((n, i) => ({
            value: String(n.value),
            ownerPub: String(n.ownerPub),
            rho: String(n.rho),
            r: String(n.r),
            ...(n.nk !== undefined && n.nk !== null ? { nk: String(n.nk) } : {}),
            index: witness.appendIndex + i,
        })),
        newRoot: String(witness.newMerkleRoot),
        newLeaves: witness.newLeaves.map(String),
        appendIndex: witness.appendIndex,
        balanceBefore: String(balanceBefore),
        nullSet: {
            sibsA: witness.nullSet.sibsA,
            midRoot: witness.nullSet.midRoot,
            sibsB: witness.nullSet.sibsB,
            finalNullRoot: witness.nullSet.finalNullRoot,
            keysAdded: [leHexOf(witness.nf[0]), leHexOf(witness.nf[1])],
            nullSetRootBefore: witness.nullSet.nullSetRootBefore,
        },
    }
}

/*
 * submitBlsAction — the prove-first orchestrator (handoff §3(b)):
 *   prove → tag → lock → build → the VM gate → broadcast together → the
 *   off-chain note delivery hook.
 *
 * @param {object}   opts
 * @param {object}   opts.pool          the registry entry (chipnet-pusd-role2-bls12381)
 * @param {object}   opts.stateUtxo     the current state NFT UTXO (the scan's
 *                                      tip out1; { txid, vout, sats, token })
 * @param {object[]} opts.blanks        exactly TWO user-held blank UTXOs
 * @param {object}   opts.funding       the plain-BCH funding UTXO(s)
 * @param {object}   [opts.supply]      a pool-category FT UTXO (SHIELD only)
 * @param {bigint}   [opts.shield]      the FT deposit (pv) for a shield
 * @param {string}   opts.changeAddress the wallet's change address (the lock signs)
 * @param {Uint8Array} opts.privateKey  the lock-signing HD key
 * @param {Uint8Array} [opts.publicKey] the matching public key
 * @param {Function} opts.prove         async (args) => op (the bls-op.json
 *                                      shape — the store's witness + fullProve
 *                                      + buildBlsOp pipeline)
 * @param {Function} opts.broadcast     async (hex, label) => txid
 * @param {Function} [opts.onStage]     the progress callback
 * @param {Function} [opts.saveNotes]   async (notes) => void (the off-chain
 *                                      note delivery)
 * @param {string}   [opts.payoutAddress] the UNSHIELD payout address
 */
export async function submitBlsAction({
    pool,
    stateUtxo,
    blanks,
    funding,
    supply = null,
    shield = 0n,
    changeAddress,
    privateKey,
    publicKey,
    prove,
    broadcast,
    onStage,
    saveNotes,
    payoutAddress,
}) {
    if (!pool) throw new Error('bls-actions: pool is required')
    if (!stateUtxo) throw new Error('bls-actions: the state UTXO is required')
    if (typeof prove !== 'function') throw new Error('bls-actions: a prove function is required')
    if (typeof broadcast !== 'function') throw new Error('bls-actions: a broadcast function is required')

    stage(onStage, 'proving')
    const op = await prove({ pool, stateUtxo, blanks, funding, supply, shield, payoutAddress })

    if (!op?.proof || !op?.publicSignals || !op?.covenant) throw new Error('bls-actions: the prover returned no op (proof/publicSignals/covenant)')
    if (!op?.nullSet || !Array.isArray(op.nullSet.sibsA) || op.nullSet.sibsA.length !== 254) throw new Error('bls-actions: the prover returned no nullSet walk data')

    stage(onStage, 'tagging')
    /* the author-binding tag: SHA256(LE32(nf0) ‖ LE32(nf1)) — the carrier's
       own first 64 bytes. */
    const carrier = blsCarrierOf({
        nf0: BigInt('0x' + op.covenant.nf0.match(/../g).reverse().join('')),
        nf1: BigInt('0x' + op.covenant.nf1.match(/../g).reverse().join('')),
        cm0: BigInt('0x' + op.covenant.cm0.match(/../g).reverse().join('')),
        cm1: BigInt('0x' + op.covenant.cm1.match(/../g).reverse().join('')),
        cm2: BigInt('0x' + op.covenant.cm2.match(/../g).reverse().join('')),
        newRoot: BigInt('0x' + op.covenant.newMerkleRoot.match(/../g).reverse().join('')),
        pv: BigInt(op.pv),
        sign: BigInt(op.sign),
    })
    const tag = new Uint8Array(await crypto.subtle.digest('SHA-256', carrier.slice(0, 64)))
    const tagHex = binToHex(tag)

    stage(onStage, 'locking')
    const lock = await buildBlsLock({
        pool,
        tag,
        shield,
        fundingUtxo: funding,
        blanks,
        supplyUtxo: supply,
        changeAddress,
        privateKey,
        publicKey,
    })

    stage(onStage, 'building')
    const walletLockingHex = payoutAddress
        ? binToHex(cashAddressToLockingBytecode(payoutAddress).bytecode)
        : binToHex(cashAddressToLockingBytecode(changeAddress).bytecode)
    const balanceBefore = BigInt(stateUtxo.token.amount)
    const action = await buildBlsAction({
        op,
        pool,
        prevouts: {
            ...lock.actionInputs,
            inS: { txid: stateUtxo.txid, vout: stateUtxo.vout, sats: stateUtxo.sats ?? stateUtxo.value },
        },
        walletLockingHex,
        balanceBefore,
    })

    stage(onStage, 'gating')
    /* The pre-broadcast gate — the live actions' own bar: every input ACCEPTS
       on the real bch-2026 VM in BOTH consensus and standard modes. */
    const gateCtx = { sourceOutputs: action.sources, transaction: action.tx }

    for (const mode of ['consensus', 'standard']) {
        const results = evalTx(gateCtx, mode)
        const failure = results.find((r) => r && !r.ok)

        if (failure) throw new Error(`bls-actions: the pre-broadcast VM gate REJECTED an input (${mode}: ${failure.error}) — refusing to broadcast`)
    }

    stage(onStage, 'broadcasting')
    /* the action may spend the lock's UNCONFIRMED outputs — broadcast the
       lock first, then the action (first-seen wins the state double-spend). */
    const lockTxid = await broadcast(lock.hex, 'lock')
    const actionTxid = await broadcast(action.hex, 'action')

    if (typeof saveNotes === 'function') {
        await saveNotes({
            lockTxid,
            actionTxid,
            carrier,
            tag: lock.tag ?? tagHex,
            outNotes: op.outNotes || [],
            stage: 'broadcast',
        })
    }

    stage(onStage, 'done', { lockTxid, actionTxid })
    return {
        lockTxid,
        actionTxid,
        lock,
        action,
        tag: lock.tag ?? tagHex,
        stages: STAGES,
        fee: action.fee,
        newBalance: action.newBal,
        outNotes: op.outNotes || [],
    }
}
