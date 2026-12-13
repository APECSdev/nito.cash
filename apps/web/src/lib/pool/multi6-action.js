// src/lib/pool/multi6-action.js
//
// The MULTI-ASSET pool's action tx builder — the fee-from-pool generation's
// class-dispatch envelope (the handoff §2 shapes, pinned by the bench's
// green acceptance suite):
//
//   inputs  0,1,2  program dust (tokenless, R-locked — the SI-GLS roles 0-2;
//                  blob parts ride carriers 1 and 2 per PLACE.blob [1,2,3])
//          3       the STATE NFT (R-locked — SI-GLS role 3 + the 3rd blob
//                  part; 64-B commitment = LE32(noteRoot) ‖ nullSetRoot;
//                  FT amount 0 — the multi pool's balances ride the
//                  per-category holdings UTXOs, NOT the state NFT)
//          4,5     walkA / walkB (the nullifier-SMT walk witnesses)
//          6       the BCH FLOAT (H-locked — the fee source/sink)
//          7+      the CLASS inputs (see below)
//   outputs 0      the 210-B OP_RETURN carrier (wire drops newRoot — it rides
//                  out1's commitment first half; the preimage binds it)
//          1      state' (newRoot ‖ finalNullRoot)
//          2,3,4  dust'   5,6 walks'   7 float'
//          8+     the CLASS outputs
//
// THE FIVE CLASSES (the action's shape is the CLASS, dispatched from the
// statement parts — the same table the bench's smokes/acceptance validate):
//   E  transfer-fee / multi2 — 7 in / 8 out, NO user IO: the fee is carved
//      from the float inside the proof (bchSign=1), or zero-flow multi2
//      (pv=0, bch=0 — two note categories in one proof).
//   T  bch-topup — 8 in / 9 out: the user's tokenless BCH input tops the
//      float up by bch (bchSign=0); +1 change output.
//   DS deposit-SPAWN — 8 in / 9(+1) out: the user's signed deposit input
//      (EXACTLY pv FT of the dep category) spawns the category's FIRST
//      holdings UTXO (out8, H-locked); the BCH topup rides the same input.
//   DE deposit-EXISTING — 9 in / 10 out: the deposit ADDS to the existing
//      holdings (tokH in at 8, tokH' out at 8) + the change.
//   U  unshield — 8 in / 10 out: tokH in at 7, tokH' out at 8 (the
//      remainder), the payout out9 (≥1,000 sats, pv FT to the wallet).
//
// NO fee input, NO lock tx, NO signature on E (the removal ruling). The
// program unlockings come from the vendored bench (bls/protocol.mjs +
// bls/vm.mjs — the 3-blob deployed layout is BAKED IN) over the multi6
// blob/R (multi6/program.js — the byte-identical regeneration).

import { binToHex, encodeTransactionBCH, hash256, hexToBin, instantiateSha256 } from '@bitauth/libauth'

/* the VK-parametric stack: the multi6 twins of the vendored bench modules
   (multi6/math.mjs + multi6/protocol.mjs — byte-identical copies whose only
   delta is the fixtures import: the MULTI6 VK + the five release proofs;
   math.mjs VERIFIES all five against the multi6 VK at module load).
   unlockingsFor is VK-free — the shared bls/vm.mjs. */
import { fromSnarkjs } from './multi6/math.mjs'
import { prove, txPushes } from './multi6/protocol.mjs'
import { unlockingsFor } from './bls/vm.mjs'
import { PROGRAM_DEPLOYED } from './multi6/programs.js'
import {
    carrierMulti6, carrierOutputMulti6, stateCommitmentMulti6, walkWitnessesMulti6,
} from './multi6/wire.js'
import { envelopeFloatUnlocking } from './multi6-envelope.js'

/* the pinned sat values (the bench's poolSources/outputs — 1,000 = the
   token/NFT dust floor). */
export const MULTI6_DUST_SATS = 1000n

/* the class dispatch — from the statement parts (the bench's class table). */
export function classOfMulti6(sc) {
    if (sc.pv > 0n && sc.pvSign === 0n) return sc.holdingsIn ? 'DE' : 'DS'
    if (sc.pv > 0n && sc.pvSign === 1n) return 'U'
    if (sc.bch > 0n && sc.bchSign === 0n) return 'T'
    if (sc.bch > 0n && sc.bchSign === 1n) return 'E'
    return 'M2'
}

/**
 * Build the multi-asset pool action transaction.
 *
 * @param sc          the statement parts: nf0, nf1, cm0, cm1, cm2, depCatHi,
 *                    depCatLo, pv, pvSign, bch, bchSign, newRoot (+ holdingsIn
 *                    for the DE dispatch).
 * @param publicSignals  the proof's [merkleRoot, actionHash].
 * @param proof       the snarkjs groth16 proof under the three-slot chain.
 * @param nullSet     nullSetWitnessMulti6's result (raw sibling arrays).
 * @param poolPrevouts the seven fixed prevouts { inProg0, inProg1, inProg2,
 *                    inState, inWA, inWB, inFloat } — { txid, vout, sats }.
 * @param userInput   OPTIONAL (DS/DE/T): { spec: {txid, vout, sats, lockingHex,
 *                    ftAmount}, unlocking (pre-signed), sourceLockingHex } —
 *                    the deposit MUST carry EXACTLY pv FT of the dep category.
 * @param holdingsPrevout OPTIONAL (U/DE): { txid, vout, sats, ftAmount } — the
 *                    H-locked per-category holdings UTXO being spent.
 * @param walletLockingHex  the unshield payout destination (U only).
 * @param change      OPTIONAL (DS/T/DE): { lockingHex, sats } — the ONE user
 *                    change output (the deposit classes' outCount bound).
 * @param program     OPTIONAL (defaults to the deployed bundle): the pool's
 *                    program bundle (multi6/programs.js — the envelope-revision
 *                    pool's constants differ: blob/R/lockings/category/env-H).
 * @param envelopePackets OPTIONAL (the envelope pools ONLY — required when
 *                    program.envelope): the THREE 200-B note-opening packets
 *                    (carrier.js encryptNoteMulti6) riding input 6's unlocking
 *                    — the design-v2 float-scriptSig carrier (atomic note
 *                    delivery; MULTI6-ENVELOPE-CARRIER-DESIGN.md §3).
 */
export async function buildMulti6Action({
    sc, publicSignals, proof, nullSet, poolPrevouts, userInput, holdingsPrevout, walletLockingHex, change,
    program = PROGRAM_DEPLOYED, envelopePackets = null,
}) {
    if (program.envelope && !envelopePackets) {
        throw new Error('multi6-action: the envelope-revision pool REQUIRES the three note-opening packets (input 6 carries them — the atomic-delivery design)')
    }
    const blob = hexToBin(program.programBlobHex)
    const R = hexToBin(program.programRHex)
    const classId = classOfMulti6(sc)
    const depCatVal = (BigInt(sc.depCatHi) << 128n) | BigInt(sc.depCatLo)
    const depCatHex = depCatVal.toString(16).padStart(64, '0')

    /* the witness encodings (the vendored bench — same calls as the
       single-asset pool; the multi6 blob/R ride as arguments). */
    const fx = fromSnarkjs({ inputs: publicSignals, proof })
    const w = prove(fx)
    const pushes = txPushes(w, blob)
    const programUnl = unlockingsFor(pushes, R)

    /* the fixed-input witnesses: the walks + the H redeem push (per-program:
       the envelope pool's walks + env-H embed its covenant category). */
    const walkW = walkWitnessesMulti6(nullSet, program)

    /* ── the inputs: 7 fixed + the class inputs ────────────────────────── */
    const mkIn = (spec, unlocking) => ({
        outpointTransactionHash: hexToBin(spec.txid),
        outpointIndex: spec.vout,
        sequenceNumber: 0xfffffffe,
        unlockingBytecode: new Uint8Array(unlocking),
    })
    const inputs = [
        mkIn(poolPrevouts.inProg0, programUnl[0]),
        mkIn(poolPrevouts.inProg1, programUnl[1]),
        mkIn(poolPrevouts.inProg2, programUnl[2]),
        mkIn(poolPrevouts.inState, programUnl[3]),
        mkIn(poolPrevouts.inWA, walkW.walkA),
        mkIn(poolPrevouts.inWB, walkW.walkB),
        /* THE ENVELOPE (design v2): the float's unlocking carries the three
           note-opening packets ahead of the H-redeem push (the hook's M-env
           block pins the exact 653-B shape); the deployed pool passes NO
           packets — its unlocking stays the bare redeem push, byte-identical. */
        mkIn(poolPrevouts.inFloat, envelopePackets ? envelopeFloatUnlocking(envelopePackets, walkW.h) : walkW.h),
    ]
    if (classId === 'U' || classId === 'DE') {
        if (!holdingsPrevout) throw new Error(`${classId}: the holdings input is required`)
        inputs.push(mkIn(holdingsPrevout, walkW.h))
    }
    if (classId === 'DS' || classId === 'DE' || classId === 'T') {
        if (!userInput) throw new Error(`${classId}: the user input is required`)
        if (classId !== 'T' && BigInt(userInput.spec.ftAmount ?? 0n) !== BigInt(sc.pv)) {
            throw new Error(`the deposit input must carry EXACTLY pv (${sc.pv}) FT of the dep category, got ${userInput.spec.ftAmount}`)
        }
        inputs.push(mkIn(userInput.spec, userInput.unlocking))
    }
    if (userInput && classId === 'U') throw new Error('U: the unshield has no user input (the tokH IS the class input)')

    /* ── the outputs: 8 fixed + the class outputs ──────────────────────── */
    const progLock = hexToBin(program.programLockingHex)
    const walkALock = hexToBin(program.walkALockingHex)
    const walkBLock = hexToBin(program.walkBLockingHex)
    const hLock = hexToBin(program.hLockingHex)
    /* NOTE the libauth category landmine: token payloads take the DISPLAY
       order category (libauth reverses on encode AND decode). TWO categories
       ride this envelope: the POOL category (the state NFT, out1 + the state
       source) and the DEP category (the holdings/payout legs). */
    const poolCat = hexToBin(program.categoryDisplay)
    const depCat = hexToBin(depCatHex)
    const carr = carrierMulti6(sc)
    const stateCommit = stateCommitmentMulti6(BigInt(publicSignals[0]), nullSet.nullSetRootBefore)
    const newCommit = stateCommitmentMulti6(sc.newRoot, nullSet.finalNullRoot)
    const floatIn = BigInt(poolPrevouts.inFloat.sats)
    const floatOut = sc.bchSign === 1n ? floatIn - BigInt(sc.bch) : floatIn + BigInt(sc.bch)
    const outputs = [
        { lockingBytecode: carrierOutputMulti6(carr), valueSatoshis: 0n },
        { lockingBytecode: progLock, valueSatoshis: MULTI6_DUST_SATS, token: { category: poolCat, amount: 0n, nft: { capability: 'mutable', commitment: newCommit } } },
        { lockingBytecode: progLock, valueSatoshis: MULTI6_DUST_SATS },
        { lockingBytecode: progLock, valueSatoshis: MULTI6_DUST_SATS },
        { lockingBytecode: progLock, valueSatoshis: MULTI6_DUST_SATS },
        { lockingBytecode: walkALock, valueSatoshis: MULTI6_DUST_SATS },
        { lockingBytecode: walkBLock, valueSatoshis: MULTI6_DUST_SATS },
        { lockingBytecode: hLock, valueSatoshis: floatOut },
    ]
    /* the class outputs (the bench's pinned class table). */
    if (classId === 'DS') {
        outputs.push({ lockingBytecode: hLock, valueSatoshis: MULTI6_DUST_SATS, token: { category: depCat, amount: BigInt(sc.pv) } })
    }
    if (classId === 'DE') {
        outputs.push({ lockingBytecode: hLock, valueSatoshis: MULTI6_DUST_SATS, token: { category: depCat, amount: BigInt(holdingsPrevout.ftAmount) + BigInt(sc.pv) } })
    }
    if (classId === 'U') {
        outputs.push({ lockingBytecode: hLock, valueSatoshis: MULTI6_DUST_SATS, token: { category: depCat, amount: BigInt(holdingsPrevout.ftAmount) - BigInt(sc.pv) } })
        outputs.push({ lockingBytecode: hexToBin(walletLockingHex), valueSatoshis: MULTI6_DUST_SATS, token: { category: depCat, amount: BigInt(sc.pv) } })
    }
    if (change) {
        outputs.push({ lockingBytecode: hexToBin(change.lockingHex), valueSatoshis: BigInt(change.sats) })
    }

    /* ── the REAL source outputs (the pre-broadcast VM gate) ──────────── */
    const fixedSources = [
        { lockingBytecode: progLock, valueSatoshis: BigInt(poolPrevouts.inProg0.sats) },
        { lockingBytecode: progLock, valueSatoshis: BigInt(poolPrevouts.inProg1.sats) },
        { lockingBytecode: progLock, valueSatoshis: BigInt(poolPrevouts.inProg2.sats) },
        { lockingBytecode: progLock, valueSatoshis: BigInt(poolPrevouts.inState.sats), token: { category: poolCat, amount: 0n, nft: { capability: 'mutable', commitment: stateCommit } } },
        { lockingBytecode: walkALock, valueSatoshis: BigInt(poolPrevouts.inWA.sats) },
        { lockingBytecode: walkBLock, valueSatoshis: BigInt(poolPrevouts.inWB.sats) },
        { lockingBytecode: hLock, valueSatoshis: floatIn },
    ]
    const sources = [...fixedSources]
    if (holdingsPrevout) sources.push({ lockingBytecode: hLock, valueSatoshis: BigInt(holdingsPrevout.sats), token: { category: depCat, amount: BigInt(holdingsPrevout.ftAmount) } })
    if (userInput) sources.push({ lockingBytecode: hexToBin(userInput.sourceLockingHex), valueSatoshis: BigInt(userInput.spec.sats), token: classId === 'T' ? undefined : { category: depCat, amount: BigInt(sc.pv) } })

    const tx = { version: 2, locktime: 0, inputs, outputs }
    const hex = binToHex(encodeTransactionBCH(tx))
    const sha = await instantiateSha256()
    const txid = binToHex(new Uint8Array(hash256(hexToBin(hex), sha)).reverse())
    const satsIn = sources.reduce((a, s) => a + BigInt(s.valueSatoshis), 0n)
    const satsOut = outputs.reduce((a, o) => a + o.valueSatoshis, 0n)

    return { tx, sources, hex, txid, classId, fee: satsIn - satsOut, floatOut, depCatHex }
}
