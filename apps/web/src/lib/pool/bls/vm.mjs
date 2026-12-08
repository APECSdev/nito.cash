// bls/vm.mjs — the client's libauth bch-2026 gate (vendored from the bench vm.mjs).
//
// The pre-broadcast gate the live actions were held to (handoff §1: "every input
// VM-accepted consensus + standard before broadcast"): every action input is
// evaluated on the REAL bch-2026 VM in both modes before the client broadcasts.
// The bench's VM_UNLIMITED diagnostics block (node:module/node:url — a
// createRequire path hack for the density-unlimited VM) is dropped: browser-
// incompatible and never used for any acceptance claim.
//
// Also carries the P2SH32 + unlocking encoders the action builder needs:
//   p2sh32(redeem)          = OP_HASH256 <sha256d(redeem)> OP_EQUAL
//   unlockingsFor(pushes,R) = every push encoded + the redeem last (P2SH)

import { createVirtualMachineBch2026, encodeDataPush, hash256 } from '@bitauth/libauth'

export const VMS = { consensus: createVirtualMachineBch2026(false), standard: createVirtualMachineBch2026(true) }

export const p2sh32 = (redeem) => Uint8Array.from([0xaa, 0x20, ...hash256(redeem), 0x87])

export const encodeUnlocking = (pushes) => Uint8Array.from(pushes.flatMap((b) => [...encodeDataPush(Uint8Array.from(b))]))

export const budgetOf = (unlocking) => (41 + unlocking.length) * 800

/* evaluate every input (mode: consensus | standard); accepted = no error and a
   clean stack [0x01] */
export function evalTx(ctx, mode = 'standard', only = null) {
    const vm = VMS[mode]

    return ctx.transaction.inputs.map((inp, i) => {
        if (only !== null && !only.includes(i)) return null
        const st = vm.evaluate({ inputIndex: i, sourceOutputs: ctx.sourceOutputs, transaction: ctx.transaction })
        const top = st.stack.at(-1)
        const ok = st.error === undefined && st.stack.length === 1 && top?.length === 1 && top[0] === 1

        return { ok, error: st.error ?? (ok ? null : `stack ${st.stack.length}`), op: st.metrics.operationCost, budget: budgetOf(inp.unlockingBytecode), bytes: inp.unlockingBytecode.length }
    })
}

export const verifyTx = (ctx, mode = 'standard') => VMS[mode].verify(ctx)

/* the P2SH32 unlocking of one input: the witness pushes + the redeem last. */
export const unlockingsFor = (pushesPerInput, R) => pushesPerInput.map((ps) => encodeUnlocking([...ps, R]))
