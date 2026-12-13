// src/lib/pool/multi6-actions.js
//
// The MULTI-ASSET pool's action orchestrator — the prove-first pipeline
// (the fee-from-pool generation: NO lock tx, NO tag, NO blanks, NO
// signature on zero-user-IO classes — the removal ruling):
//
//   1. PROVE (injected) — buildMulti6Witness (the slot solver + the
//      conservation + the append ladder + the nullset walk) → snarkjs
//      groth16 fullProve under the multi6 assets (prover.js's MULTI6
//      constants — the Worker mirror of the release) → the OP record.
//   2. BUILD (buildMulti6Action) — the class-dispatch envelope over the
//      fixed 7-input shape (the Phase C builder).
//   3. GATE — every input ACCEPTS on the real bch-2026 VM in BOTH modes
//      before anything touches the chain (the live actions' own bar).
//   4. BROADCAST — the single tx (E/M2/U sign nothing; the deposit/topup
//      classes' user input arrives PRE-SIGNED from the caller).
//   5. NOTES — the off-chain note delivery hook (the wallet's own notes
//      + the recipient's carrier packets).
//
// The store drives `prove` (it owns the wallet's notes/leaves/spentKeys);
// this module pins the pipeline + the validation contract between them.

import { evalTx } from './bls/vm.mjs'
import { buildMulti6Action } from './multi6-action.js'
import { actionHashOfMulti6 } from './multi6/wire.js'
import { programBundleForMulti6 } from './multi6/programs.js'

const STAGES = ['proving', 'building', 'gating', 'broadcasting', 'done']

const stage = (onStage, name, detail = {}) => {
    if (typeof onStage === 'function') onStage(name, detail)
}

/*
 * buildMulti6Op — assemble the OP (the record buildMulti6Action consumes)
 * from a witness + the snarkjs result. The proof must prove THIS witness:
 * both public inputs bind (the anchored old root + the packed actionHash).
 */
export function buildMulti6Op(witness, { proof, publicSignals }) {
    if (BigInt(publicSignals[0]) !== witness.merkleRoot) throw new Error('multi6-actions: the proof\'s n0 != the witness merkleRoot')
    if (BigInt(publicSignals[1]) !== witness.actionHash) throw new Error('multi6-actions: the proof\'s n1 != the witness actionHash')
    const { sc, nullSet } = witness
    /* the sc ↔ proof cross-bind: the recomputed actionHash over the sc parts
       (the carrier's own statement) must equal the proven n1. */
    if (actionHashOfMulti6(sc) !== witness.actionHash) throw new Error('multi6-actions: the sc parts do not re-fold the actionHash')
    return {
        proof,
        publicSignals,
        sc,
        nullSet,
        outNotes: witness.outNotes ?? [],
        newLeaves: witness.newLeaves.map(String),
        appendIndex: witness.appendIndex,
    }
}

/*
 * submitMulti6Action — the prove-first orchestrator.
 *
 * @param {object}   opts.pool            the registry entry (the multi6 pool)
 * @param {object}   opts.poolPrevouts    the seven fixed prevouts (the scan's
 *                                        tip: prog dust ×3, state, walks ×2,
 *                                        the BCH float) — the multi6-action
 *                                        shape { inProg0..inFloat }.
 * @param {object}   [opts.userInput]     the deposit/topup class input
 *                                        (PRE-SIGNED: { spec, unlocking,
 *                                        sourceLockingHex }).
 * @param {object}   [opts.holdingsPrevout] the U/DE holdings UTXO.
 * @param {string}   [opts.walletLockingHex] the UNSHIELD payout destination.
 * @param {object}   [opts.change]        the ONE user change leg.
 * @param {Function} opts.prove           async (args) => op (the witness +
 *                                        fullProve + buildMulti6Op record).
 * @param {Function} opts.broadcast       async (hex, label) => txid.
 * @param {Function} [opts.onStage]       the progress callback.
 * @param {Function} [opts.saveNotes]     async (notes) => void.
 *
 * THE ENVELOPE (design v2): the prove callback attaches `op.envelopePackets`
 * (the three encryptNoteMulti6 packets — carrier.js) on the ENVELOPE pools
 * (pool.envelope); the orchestrator threads them + the pool's program bundle
 * into buildMulti6Action so input 6's unlocking carries them (the
 * float-scriptSig carrier — atomic note delivery; MULTI6-ENVELOPE-CARRIER-
 * DESIGN.md §3). The deployed pool (no packets) is byte-identical to before.
 */
export async function submitMulti6Action({
    pool,
    poolPrevouts,
    userInput,
    holdingsPrevout,
    walletLockingHex,
    change,
    prove,
    broadcast,
    onStage,
    saveNotes,
    signUserInput,
}) {
    if (!pool) throw new Error('multi6-actions: pool is required')
    if (!poolPrevouts || !poolPrevouts.inFloat) throw new Error('multi6-actions: the seven fixed prevouts are required (inFloat missing)')
    if (typeof prove !== 'function') throw new Error('multi6-actions: a prove function is required')
    if (typeof broadcast !== 'function') throw new Error('multi6-actions: a broadcast function is required')

    stage(onStage, 'proving')
    const op = await prove({ pool, poolPrevouts, userInput, holdingsPrevout, walletLockingHex, change })

    if (!op?.proof || !op?.publicSignals || !op?.sc) throw new Error('multi6-actions: the prover returned no op (proof/publicSignals/sc)')
    if (!op?.nullSet || !Array.isArray(op.nullSet.sibsA) || op.nullSet.sibsA.length !== 254) throw new Error('multi6-actions: the prover returned no nullSet walk data')

    stage(onStage, 'building')
    const action = await buildMulti6Action({
        sc: op.sc,
        publicSignals: op.publicSignals,
        proof: op.proof,
        nullSet: op.nullSet,
        poolPrevouts,
        userInput,
        holdingsPrevout,
        walletLockingHex,
        change,
        program: programBundleForMulti6(pool),
        envelopePackets: op.envelopePackets ?? null,
    })

    /* THE TWO-PASS SIGNING SEAM (deposit/topup classes): the user input
       arrives with the exact-size PLACEHOLDER; the hook signs it IN PLACE
       (the sighash never covers unlocking CONTENT — see
       multi6-userinput.js) and refreshes the hex/txid before the gate. */
    if (typeof signUserInput === 'function' && userInput) {
        await signUserInput(action)
    }

    stage(onStage, 'gating')
    /* The pre-broadcast gate — every input ACCEPTS on the real bch-2026 VM
       in BOTH consensus and standard modes. */
    const gateCtx = { sourceOutputs: action.sources, transaction: action.tx }

    for (const mode of ['consensus', 'standard']) {
        const results = evalTx(gateCtx, mode)
        const failure = results.find((r) => r && !r.ok)

        if (failure) throw new Error(`multi6-actions: the pre-broadcast VM gate REJECTED an input (${mode}: ${failure.error}) — refusing to broadcast`)
    }

    stage(onStage, 'broadcasting')
    const actionTxid = await broadcast(action.hex, 'action')

    if (typeof saveNotes === 'function') {
        await saveNotes({ actionTxid, op, action, stage: 'broadcast' })
    }

    stage(onStage, 'done', { actionTxid })
    return {
        actionTxid,
        action,
        stages: STAGES,
        fee: action.fee,
        floatOut: action.floatOut,
        classId: action.classId,
        outNotes: op.outNotes,
        newLeaves: op.newLeaves,
        appendIndex: op.appendIndex,
    }
}
