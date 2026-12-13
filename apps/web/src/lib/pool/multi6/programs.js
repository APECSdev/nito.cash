// src/lib/pool/multi6/programs.js
//
// The PER-POOL program bundles for the multi6 generation. The deployed
// chipnet pool (7593befd…) is the DEFAULT bundle (program.js — the byte-
// identical regeneration of the on-chain program, do not hand-edit); the
// ENVELOPE-REVISION pool (the float-scriptSig carrier, design v2) is a SECOND
// generation — its blob/R/lockings/env-H differ, and its constants land via
// scripts/gen-multi6-env-program.mjs AFTER the chipnet deploy fixes the new
// covenant category (the blob embeds the category — it cannot be known
// before the deploy tx confirms).
//
// The resolver is the ONE seam every consumer (the action builder, the wire
// witnesses, the scan) threads through: pool.program === 'multi6-env' →
// the envelope bundle; anything else → the deployed default. The deployed
// pool's behavior is BYTE-IDENTICAL to before this module existed.

import * as deployed from './program.js'
import { MULTI6_ENV_PROGRAM } from './program-env.js'

/* The DEPLOYED chipnet multi6 pool (the 2026-12-09 generation — the live
   oracle; every constant is the on-chain pin). */
export const PROGRAM_DEPLOYED = {
    id: 'multi6-deployed',
    envelope: false,
    categoryDisplay: deployed.MULTI6_CATEGORY_DISPLAY,
    programBlobHex: deployed.MULTI6_PROGRAM_BLOB_HEX,
    programRHex: deployed.MULTI6_PROGRAM_R_HEX,
    programLockingHex: deployed.MULTI6_PROGRAM_LOCKING_HEX,
    walkALockingHex: deployed.MULTI6_WALKA_LOCKING_HEX,
    walkBLockingHex: deployed.MULTI6_WALKB_LOCKING_HEX,
    walkAScriptHex: deployed.MULTI6_WALKA_HEX,
    walkBScriptHex: deployed.MULTI6_WALKB_HEX,
    hScriptHex: deployed.MULTI6_H_SCRIPT_HEX,
    hLockingHex: deployed.MULTI6_H_LOCKING_HEX,
}

/*
 * programBundleForMulti6 — resolve a pool's program bundle.
 *
 * @param {object} pool — the registry entry. `pool.program === 'multi6-env'`
 *   selects the envelope-revision bundle; absent/any other value → the
 *   deployed default (the live pool — unchanged behavior).
 * @returns the bundle (see PROGRAM_DEPLOYED's shape + `envelope: true` on
 *   the env variant).
 * @throws when the env bundle is requested but not generated yet (the
 *   deploy has not run — a clear, actionable error, never a silent
 *   fallback to the WRONG constants).
 */
export function programBundleForMulti6(pool) {
    if (pool?.program === 'multi6-env') {
        if (!MULTI6_ENV_PROGRAM?.ready) {
            throw new Error('multi6-programs: the envelope-revision pool constants are not generated yet — run scripts/gen-multi6-env-program.mjs after the chipnet deploy confirms (the blob embeds the new covenant category)')
        }

        return MULTI6_ENV_PROGRAM
    }

    return PROGRAM_DEPLOYED
}
