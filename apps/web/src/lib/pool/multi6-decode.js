// src/lib/pool/multi6-decode.js
//
// The MULTI-ASSET pool's chain decoder — the scan's per-action record:
// reads the 210-B carrier back into the statement limbs (the frozen LE
// offsets), decodes out1's 64-B state commitment [LE32(newRoot) ‖
// finalNullRoot], re-folds the packed actionHash over BOTH (the carrier's
// parts + the OFF-WIRE newRoot — bound by the preimage, tighter than the
// old carrier compare), and extracts the class legs (the per-category
// holdings output, the unshield payout, the user change, the float).
//
// The scan consumes `decodeMulti6Action` per action in the covenant-input
// outpoint chain: root continuity + the append recompute + the nullset
// root chain all validate against THIS record's fields.

import { binToHex } from '@bitauth/libauth'

import { CARRIER_LEN_MULTI6, CARRIER_PREFIX_MULTI6, CARRIER_FIELDS_MULTI6, actionHashOfMulti6 } from './multi6/wire.js'
import { stateCommitmentMulti6 } from './multi6/wire.js'

const leOf = (bytes) => {
    let x = 0n
    for (let i = bytes.length - 1; i >= 0; i -= 1) x = (x << 8n) | BigInt(bytes[i])
    return x
}

const beOf = (bytes) => {
    let x = 0n
    for (let i = 0; i < bytes.length; i += 1) x = (x << 8n) | BigInt(bytes[i])
    return x
}

/*
 * readCarrierMulti6 — the 210-B carrier's statement limbs, LE at the frozen
 * offsets (wire.js CARRIER_FIELDS_MULTI6). Throws on a wrong-shape payload.
 */
export function readCarrierMulti6(opreturnBytes) {
    const b = Uint8Array.from(opreturnBytes || [])
    if (b.length !== CARRIER_LEN_MULTI6) throw new Error(`multi6-decode: the carrier is ${b.length} B, expected ${CARRIER_LEN_MULTI6}`)
    const out = {}
    for (const [name, offset, len] of CARRIER_FIELDS_MULTI6) {
        out[name] = leOf(b.subarray(offset, offset + len))
    }
    return out
}

/*
 * isMulti6Carrier — the OP_RETURN prefix sniff (0x6a 0x4c 210).
 */
export function isMulti6Carrier(lockingBytecode) {
    const b = Uint8Array.from(lockingBytecode || [])
    return b.length === 3 + CARRIER_LEN_MULTI6
        && b[0] === CARRIER_PREFIX_MULTI6[0] && b[1] === CARRIER_PREFIX_MULTI6[1] && b[2] === CARRIER_PREFIX_MULTI6[2]
}

/*
 * decodeStateCommitmentMulti6 — out1's 64-B NFT commitment:
 * [LE32(noteRoot) ‖ nullSetRoot] → { newRoot, nullSetRootHex }.
 */
export function decodeStateCommitmentMulti6(commitment) {
    const b = Uint8Array.from(commitment || [])
    if (b.length !== 64) throw new Error(`multi6-decode: the state commitment is ${b.length} B, expected 64`)
    return { newRoot: leOf(b.subarray(0, 32)), nullSetRootHex: binToHex(b.subarray(32, 64)) }
}

/*
 * decodeMulti6Action — the validated per-action record.
 *
 * @param {object} opts — { outputs: the tx's libauth outputs array (or a
 *   minimal [{ lockingBytecode, valueSatoshis, token }]), txid, inputCount? }.
 *   NOTE: DS and DE are INDISTINGUISHABLE from the carrier limbs alone (both
 *   pv>0/pvSign=0 — holdingsIn is a WITNESS fact); the record's classId uses
 *   the input count when provided (9 in = DE, 8 in = DS).
 * @returns { object } { txid, sc, newRoot, nullSetRootHex, actionHash,
 *   stateCommit (hex), holdings (the out8 H-locked token leg, or null),
 *   payout (the out9 unshield leg, or null), change (the last non-pool
 *   output, or null), floatSats (out7's sats) }.
 *   Throws when the carrier/commitment shapes or the actionHash fold break.
 */
export function decodeMulti6Action({ outputs, txid, inputCount }) {
    const outs = outputs || []
    if (outs.length < 8) throw new Error(`multi6-decode: ${txid ?? 'tx'} has ${outs.length} outputs — not a multi6 action`)
    if (!isMulti6Carrier(outs[0].lockingBytecode)) throw new Error(`multi6-decode: out0 is not the 210-B multi6 carrier (${txid ?? 'tx'})`)
    const carrierBytes = Uint8Array.from(outs[0].lockingBytecode).subarray(3)
    const limbs = readCarrierMulti6(carrierBytes)
    const state = outs[1].token?.nft?.commitment
    if (!state) throw new Error(`multi6-decode: out1 carries no state NFT commitment (${txid ?? 'tx'})`)
    const { newRoot, nullSetRootHex } = decodeStateCommitmentMulti6(state)

    /* the sc parts (the carrier's statement, newRoot re-attached from out1) */
    const sc = {
        nf0: limbs.nf0, nf1: limbs.nf1,
        cm0: limbs.cm0, cm1: limbs.cm1, cm2: limbs.cm2,
        depCatHi: limbs.dcHi, depCatLo: limbs.dcLo,
        pv: limbs.pv8, pvSign: limbs.pvSign,
        bch: limbs.bch8, bchSign: limbs.bchSign,
        newRoot,
    }
    const actionHash = actionHashOfMulti6(sc)

    /* the class legs — out8+ beyond the fixed 8 */
    const holdings = outs.length > 8 && outs[8].token?.amount !== undefined && outs[8].token?.nft === undefined
        ? { sats: BigInt(outs[8].valueSatoshis), ftAmount: BigInt(outs[8].token.amount) }
        : null
    const payout = outs.length > 9 && outs[9].token?.amount !== undefined
        ? { sats: BigInt(outs[9].valueSatoshis), ftAmount: BigInt(outs[9].token.amount) }
        : null
    const floatSats = BigInt(outs[7].valueSatoshis)

    /* the shape-aware class: the deposit classes split on the input count
       (the carrier limbs alone cannot tell DS from DE). */
    const classId = sc.pv > 0n && sc.pvSign === 0n
        ? (inputCount === 9 ? 'DE' : 'DS')
        : sc.pv > 0n && sc.pvSign === 1n ? 'U'
            : sc.bch > 0n && sc.bchSign === 0n ? 'T'
                : sc.bch > 0n && sc.bchSign === 1n ? 'E' : 'M2'
    return {
        txid,
        classId,
        sc,
        newRoot,
        nullSetRootHex,
        actionHash,
        stateCommitHex: binToHex(Uint8Array.from(state)),
        stateCommitCheck: binToHex(stateCommitmentMulti6(newRoot, nullSetRootHex)),
        holdings,
        payout,
        floatSats,
        carrierHex: binToHex(carrierBytes),
    }
}

/* the genesis commitment check: LE32(zh[20]) ‖ EMPTY_NULL_ROOT (the scan's
   anchored start of the nullset chain). */
export function checkMulti6Genesis(genesisStateCommitment, emptyNullRootHex) {
    const g = (genesisStateCommitment || '')
    if (g.length !== 128) throw new Error('multi6-decode: the genesis commitment is not 64 B')
    if (g.slice(64) !== emptyNullRootHex) throw new Error('multi6-decode: the genesis commitment is not rootLE ‖ EMPTY_NULL_ROOT')
}

export { beOf as beOfMulti6 }
