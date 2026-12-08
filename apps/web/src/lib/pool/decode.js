// src/lib/pool/decode.js
//
// Pool covenant ACTION decoder (wallet side) — the note-indexer data path.
//
// Decodes one raw pool action transaction (SHIELD / TRANSFER / UNSHIELD):
//   - locates the covenant input (the input spending the pool P2SH32 UTXO,
//     identified by its unlocking bytecode ending in the ~222-347 B redeem
//     script push),
//   - extracts the covenant arguments from the unlocking bytecode pushes, and
//   - extracts any encrypted-note CARRIER packets from the outputs
//     (see carrier.js / NOTE-CARRIER.md).
//
// ARGUMENT LAYOUT — established EMPIRICALLY by apps/web/indexer-proto.mjs
// against LIVE chipnet action txs (the recomputed Option-F actionHash MATCHED
// the documented on-chain values): the unlocking bytecode's pushes, left to
// right, are
//     [isUnshield, publicValueAbs, newMerkleRoot, cm1, cm0, nf1, nf0, <pad>, redeem]
// — cashscript pushes the function's declared args in REVERSE order (stack
// discipline), after the small-int pushes land first. All field elements are
// 32-byte LE VM-number forms; small ints (isUnshield/publicValueAbs) are
// minimal LE VM numbers.
//
// PROVEN PUBLIC INPUTS — the two values the on-chain Groth16 verifier proved
// for this action live at FIXED byte offsets of the verifier genesis step's
// unlocking bytecode (tx input index 3; stable across all fixtures — the
// deployed covenant itself reads them there, asset-pool.cash):
//     n0 = merkleRoot  — 32-byte LE VM number at byte offset 1825
//     n1 = actionHash  — 32-byte LE VM number at byte offset 1792
// (byte 1824 / 1791 is the 0x20 push opcode; the DATA starts at +1.)

import { binToHex, decodeTransaction, hexToBin } from '@bitauth/libauth'

import { parseCarrierLockingBytecode } from './carrier.js'

/* Byte offset of the n0 (merkleRoot) / n1 (actionHash) DATA payloads in the
   verifier genesis step's unlocking bytecode (asset-pool.cash comments). */
export const PROVEN_N0_OFFSET = 1825
export const PROVEN_N1_OFFSET = 1792

/* Role-2 (3-input bn-native-sound): the state input (input 2) carries the
   642-B STMT push; n0/n1 live at STMT bytes 256..288 / 288..320 (LE). The
   action's public values are ALSO in the 169-B OP_RETURN carrier out0. */
export const ROLE2_STMT_SIZE = 642
export const ROLE2_CARRIER_SIZE = 169
export const ROLE2_CARRIER_SIZE_3OUT = 201
export const ROLE2_STMT_N0_OFFSET = 256
export const ROLE2_STMT_N1_OFFSET = 288

/* ── The BLS12-381 pool (the six-input shape, 2026-12-07 deployment) ──────
 *
 *   inputs 0/1  the TAGGED FUEL PAIR (program locking; their PREVOUTS carry
 *               the mutable-NFT commitments SHA256(carrier[0..64]) — the
 *               author-binding; a DEPOSIT's FT rides fuel-0)
 *   input  2    the TOKENLESS STEP (its sats join the fee; carries the
 *               program's 3rd blob chunk)
 *   input  3    the STATE NFT — spends the PRIOR action's out1 (the chain
 *               key); its prevout carries the 64-B commitment
 *               [LE32(noteRoot) ‖ nullSetRoot] + the balance FT
 *   inputs 4/5  walkA / walkB — the on-chain nullifier-SMT walk witnesses
 *               (P2SH32): walkA pushes [midRoot(32), sibBlobA(8128),
 *               redeemA(278)], walkB [sibBlobB(8128), redeemB(291)]
 *   out0        the 201-B OP_RETURN carrier (nf0|nf1|cm0|cm1|cm2|newRoot|
 *               pv(8 LE)|sign(1) — the 3-out parse applies)
 *   out1        the NEW state NFT (64-B commitment + the new balance FT)
 *   out2        the UNSHIELD payout only
 *
 * The PROVEN public inputs (n0/n1) live in the fuel-0 witness's STATEMENT
 * block — the G push (the second push of input 0, after the 96-B ZR), at the
 * fixed STMT slots n0=384 / n1=416 (LE), pinned against the live unshield
 * (n0/n1 == its publicSignals) during the client port.
 */
export const BLS_INPUT_COUNT = 6
export const BLS_SIBLINGS = 254
export const BLS_SIB_BLOB_SIZE = BLS_SIBLINGS * 32 /* 8128 */
export const BLS_STMT_N0_OFFSET = 384
export const BLS_STMT_N1_OFFSET = 416

/*
 * Decode one BLS12-381 pool action (the six-input signature-free shape).
 * Returns null when the tx is not a BLS action (the creation/deploy tx, a
 * lock, or another pool's shape). `args` mirrors the role-2 carrier shape
 * (the 201-B cm2 form); `stateCommitment`/`newBalance` are the new state
 * NFT's 64-B commitment + FT; `walkData` carries the on-chain SMT walk
 * witnesses (midRoot + both 254-sibling blobs, hex) the scan re-validates
 * off-chain; `proven` is the fuel-0 statement block's n0/n1.
 */
export function decodeBlsAction(raw) {
    const tx = typeof raw === 'string' ? decodeTransaction(hexToBin(raw)) : raw
    if (typeof tx === 'string') return null

    if (tx.inputs.length !== BLS_INPUT_COUNT) return null

    /* out1 — the new state: a 64-B-commitment NFT at the pool category. */
    const stateToken = tx.outputs[1]?.token
    const commitment = stateToken?.nft?.commitment

    if (!commitment || commitment.length !== 64) return null

    /* out0 — the 201-B carrier. */
    const carrierLocking = tx.outputs[0]?.lockingBytecode

    if (!carrierLocking || carrierLocking[0] !== 0x6a || carrierLocking.length !== 3 + ROLE2_CARRIER_SIZE_3OUT) return null

    const payload = carrierLocking.slice(3)

    /* The walk-input witness profiles (the deployed P2SH32 walk scripts ride
       as the final redeem pushes). */
    const walkA = scriptPushes(tx.inputs[4].unlockingBytecode)
    const walkB = scriptPushes(tx.inputs[5].unlockingBytecode)

    if (walkA.length !== 3 || !walkA[0] || walkA[0].length !== 32 || !walkA[1] || walkA[1].length !== BLS_SIB_BLOB_SIZE) return null
    if (walkB.length !== 2 || !walkB[0] || walkB[0].length !== BLS_SIB_BLOB_SIZE) return null

    /* The fuel-0 statement block (the G push — the second push of input 0). */
    const fuel0 = scriptPushes(tx.inputs[0].unlockingBytecode)
    const stmt = fuel0.length > 1 && fuel0[1] ? fuel0[1] : null

    if (!stmt || stmt.length < BLS_STMT_N1_OFFSET + 32) return null

    const args = {
        nf0: leToBig(payload.slice(0, 32)),
        nf1: leToBig(payload.slice(32, 64)),
        cm0: leToBig(payload.slice(64, 96)),
        cm1: leToBig(payload.slice(96, 128)),
        cm2: leToBig(payload.slice(128, 160)),
        newMerkleRoot: leToBig(payload.slice(160, 192)),
        publicValueAbs: leToBig(payload.slice(192, 200)),
        isUnshield: BigInt(payload[200]),
    }

    /* The 254-sibling walk blobs, as per-sibling hex (the SMT fold's input). */
    const sibsOf = (blob) => {
        const out = []

        for (let i = 0; i < BLS_SIBLINGS; i += 1) {
            out.push(binToHex(blob.slice(i * 32, i * 32 + 32)))
        }

        return out
    }

    return {
        /* the STATE input (3) is the chain key — each action spends the prior
           action's out1 (the first spends the deploy's out0). */
        covenantInputIndex: 3,
        prevoutTxid: txidHexOf(tx.inputs[3].outpointTransactionHash),
        args,
        carrierBytes: ROLE2_CARRIER_SIZE_3OUT,
        carriers: tx.outputs
            .map((output) => parseCarrierLockingBytecode(output.lockingBytecode))
            .filter(Boolean),
        stateCommitment: binToHex(commitment),
        newBalance: typeof stateToken.amount === 'bigint' ? stateToken.amount : BigInt(stateToken.amount ?? 0),
        holdingsAmount: null,
        proven: {
            merkleRoot: leToBig(stmt.slice(BLS_STMT_N0_OFFSET, BLS_STMT_N0_OFFSET + 32)),
            actionHash: leToBig(stmt.slice(BLS_STMT_N1_OFFSET, BLS_STMT_N1_OFFSET + 32)),
        },
        walkData: {
            midRoot: binToHex(walkA[0]),
            sibsA: sibsOf(walkA[1]),
            sibsB: sibsOf(walkB[0]),
        },
        isBls: true,
    }
}

/*
 * The verifier genesis input's INDEX is a BUILDER choice and differs between
 * pool deployments — do NOT hardcode it. The live gate3 SHIELD (f5927a0b)
 * carries its genesis at input index 4 with the covenant input at 0, while
 * the eval harness used input 3 — but in EVERY layout the genesis witness
 * carries the 0x20 push opcodes at the two documented offsets. The genesis
 * is therefore FOUND by its marker profile (verified live: only the true
 * genesis matches).
 */
export function findRole2StateIndex(tx) {
    return tx.inputs.findIndex((input) =>
        scriptPushes(input.unlockingBytecode).some((push) => push && push.length === ROLE2_STMT_SIZE))
}

/*
 * Decode one role-2 action (the 3-input signature-free shape, or the v3
 * 5-input shape with the walk-data inputs at 3/4). Returns null when the tx
 * is not a role-2 action. `args` mirrors the old covenant-arg shape but is
 * sourced from the 169/201-B carrier: nf0|nf1|cm0|cm1|[cm2]|newRoot|pv(8B
 * LE)|sign(1B); `proven` is the STMT's n0/n1. The v3 shape additionally
 * extracts the 64-B new-state commitment (out1's NFT commitment = LE32
 * noteRoot ‖ nullSetRoot) and the FT balance (out1's amount) for the scan's
 * SMT reconstruction (the §6 contract steps 4–6).
 */
export function decodeRole2Action(raw) {
    const tx = typeof raw === 'string' ? decodeTransaction(hexToBin(raw)) : raw
    if (typeof tx === 'string') return null
    /* The role-2 shapes: EXACTLY 3 inputs (2-out/3-out), 5 inputs (v3 — the
       walk-data pair at 3/4), or 7 inputs (v4h — the C architecture: the
       walk pair at 3/4 + the H-covenant holdings/deposit pair at 5/6), with
       the state (the 642-B STMT) at index 2; the retired 5-input pools also
       carry a 642-B STMT in their genesis input, so the shape gate is
       required. */
    if (tx.inputs.length !== 3 && tx.inputs.length !== 5 && tx.inputs.length !== 7) return null
    const stateIndex = findRole2StateIndex(tx)
    if (stateIndex !== 2) return null

    const stmt = scriptPushes(tx.inputs[stateIndex].unlockingBytecode)
        .find((push) => push && push.length === ROLE2_STMT_SIZE)

    const carrier = tx.outputs
        .map((output) => output.lockingBytecode)
        .find((b) => (b.length === 3 + ROLE2_CARRIER_SIZE || b.length === 3 + ROLE2_CARRIER_SIZE_3OUT) && b[0] === 0x6a && b[1] === 0x4c && b[2] === b.length - 3)

    let args = null
    if (carrier) {
        const payload = carrier.slice(3)
        args = payload.length === ROLE2_CARRIER_SIZE_3OUT
            ? {
                nf0: leToBig(payload.slice(0, 32)),
                nf1: leToBig(payload.slice(32, 64)),
                cm0: leToBig(payload.slice(64, 96)),
                cm1: leToBig(payload.slice(96, 128)),
                cm2: leToBig(payload.slice(128, 160)),
                newMerkleRoot: leToBig(payload.slice(160, 192)),
                publicValueAbs: leToBig(payload.slice(192, 200)),
                isUnshield: BigInt(payload[200]),
            }
            : {
                nf0: leToBig(payload.slice(0, 32)),
                nf1: leToBig(payload.slice(32, 64)),
                cm0: leToBig(payload.slice(64, 96)),
                cm1: leToBig(payload.slice(96, 128)),
                newMerkleRoot: leToBig(payload.slice(128, 160)),
                publicValueAbs: leToBig(payload.slice(160, 168)),
                isUnshield: BigInt(payload[168]),
            }
    }

    /* v3 (5 inputs): the 64-B new-state commitment + the FT balance ride
       out1 — the scan's SMT reconstruction anchors against them.
       v4h (7 inputs — the C architecture): the commitment grows to 96 B
       [noteRoot ‖ nullSetRoot ‖ balance32] — the AUTHENTICATED balance is the
       commitment's third field (the state NFT is FT-less in v4h; the balance
       lives on the H-covenant holdings line at out2). */
    let stateCommitment = null
    let newBalance = null
    let holdingsAmount = null

    if (tx.inputs.length === 5 && tx.outputs[1]?.token?.nft?.commitment) {
        const commitment = tx.outputs[1].token.nft.commitment

        if (commitment.length === 64) {
            stateCommitment = binToHex(commitment)
            newBalance = typeof tx.outputs[1].token.amount === 'bigint' ? tx.outputs[1].token.amount : BigInt(tx.outputs[1].token.amount ?? 0)
        }
    } else if (tx.inputs.length === 7 && tx.outputs[1]?.token?.nft?.commitment) {
        const commitment = tx.outputs[1].token.nft.commitment

        if (commitment.length === 96) {
            stateCommitment = binToHex(commitment)
            /* the balance chain's third field: LE32(balance) — bytes [64..96). */
            newBalance = leToBig(commitment.slice(64, 96))
            /* the holdings line at out2: the ASSET FT == the committed balance. */
            holdingsAmount = tx.outputs[2]?.token && typeof tx.outputs[2].token.amount === 'bigint'
                ? tx.outputs[2].token.amount
                : BigInt(tx.outputs[2]?.token?.amount ?? 0)
        }
    }

    return {
        covenantInputIndex: stateIndex,
        prevoutTxid: txidHexOf(tx.inputs[stateIndex].outpointTransactionHash),
        args,
        carrierBytes: carrier ? carrier.length - 3 : null,
        carriers: [],
        stateCommitment,
        newBalance,
        holdingsAmount,
        proven: {
            merkleRoot: leToBig(stmt.slice(ROLE2_STMT_N0_OFFSET, ROLE2_STMT_N0_OFFSET + 32)),
            actionHash: leToBig(stmt.slice(ROLE2_STMT_N1_OFFSET, ROLE2_STMT_N1_OFFSET + 32)),
        },
    }
}

export function findVerifierGenesisIndex(tx) {
    return tx.inputs.findIndex((input) =>
        input.unlockingBytecode.length > PROVEN_N0_OFFSET + 32 &&
        input.unlockingBytecode[PROVEN_N1_OFFSET - 1] === 0x20 &&
        input.unlockingBytecode[PROVEN_N0_OFFSET - 1] === 0x20)
}

/*
 * Parse a bitcoin-script bytecode into its DATA PUSHES (adapted verbatim from
 * apps/web/indexer-proto.mjs, the live-verified prototype).
 *
 * Handles: OP_0, direct pushes (<= 0x4b), OP_PUSHDATA1/2, and the small
 * OP_1..OP_16 constants (as 1-byte items). Any other opcode terminates the
 * item as `null` (non-push) — callers only consume data pushes.
 */
export function scriptPushes(bytecode) {
    const items = []

    let i = 0

    while (i < bytecode.length) {
        const op = bytecode[i]
        i += 1

        let len

        if (op === 0) {
            items.push(new Uint8Array(0))

            continue
        } else if (op <= 0x4b) {
            len = op
        } else if (op === 0x4c) {
            len = bytecode[i]
            i += 1
        } else if (op === 0x4d) {
            len = bytecode[i] | (bytecode[i + 1] << 8)
            i += 2
        } else if (op >= 0x51 && op <= 0x60) {
            items.push(new Uint8Array([op - 0x50]))

            continue
        } else {
            items.push(null)

            continue
        }

        items.push(bytecode.slice(i, i + len))
        i += len
    }

    return items
}

/* 32-byte LE VM-number bytes -> BigInt (indexer-proto.mjs leToBig). */
export function leToBig(bytes) {
    return (bytes && bytes.length)
        ? BigInt('0x' + binToHex(new Uint8Array(bytes).reverse()))
        : 0n
}

/* Byte array -> display txid hex. libauth keeps `outpointTransactionHash`
   in DISPLAY order (NOT the wire LE form) — verified live 2026-11-22 by
   decoding two chipnet txs: 15481b45… (spends 53014fd4…:6/7) and the
   deploy 53014fd4… (spends the mint a3e90020…) both decode to outpoint
   bytes EQUAL to the display txid, and re-encoding is byte-identical.
   Reversing here yields the wire-order hex, which never equals Fulcrum's
   `tx_hash` — that broke the scan's chain link and build.js's round-trip
   self-check on the first live action. */
export function txidHexOf(bytes) {
    return binToHex(bytes)
}

/*
 * The covenant input index of a decoded transaction, or -1: the input whose
 * unlocking bytecode ends in the ~222-347 byte redeem-script push (>= 8
 * pushes — 7 covenant args + the redeem; the pool input in the live 7-input
 * tx shapes). The verifier inputs (5,909 B / 7,769 B witnesses) and plain
 * P2PKH funding inputs never match this profile.
 */
export function findCovenantInputIndex(tx) {
    return tx.inputs.findIndex((input) => {
        const pushes = scriptPushes(input.unlockingBytecode)

        if (pushes.length < 8) return false

        const last = pushes[pushes.length - 1]

        return last && last.length > 200 && last.length < 400
    })
}

/*
 * Decode ONE pool action tx.
 *
 * @param {string|Uint8Array} rawTx — the raw transaction (hex or bytes).
 * @returns {object|null} null when the tx is NOT a pool action (e.g. the
 *   DEPLOY/GENESIS creation tx has no covenant input); otherwise:
 *   {
 *     covenantInputIndex,
 *     prevoutTxid,           — display txid of the PREVIOUS pool state output
 *                              (the tx that created this input — the chain key)
 *     args: { isUnshield, publicValueAbs, newMerkleRoot, cm0, cm1, nf0, nf1 },
 *     carriers,              — extracted NP01 packets ([] when none)
 *     proven: { merkleRoot, actionHash },  — n0/n1 from the verifier witness
 *   }
 * @throws on an undecodable transaction (bad hex/truncation).
 */
export function decodePoolAction(rawTx) {
    const bin = (typeof rawTx === 'string') ? hexToBin(rawTx) : rawTx

    const tx = decodeTransaction(bin)

    if (typeof tx === 'string') {
        throw new Error(`pool decode: not a transaction (${tx})`)
    }

    const idx = findCovenantInputIndex(tx)

    if (idx === -1) {
        /* Not an action (state-creation tx — DEPLOY/GENESIS). */
        return null
    }

    const pushes = scriptPushes(tx.inputs[idx].unlockingBytecode)

    /* Empirical arg layout — see the file header / indexer-proto.mjs. */
    const args = {
        isUnshield: leToBig(pushes[0]),
        publicValueAbs: leToBig(pushes[1]),
        newMerkleRoot: leToBig(pushes[2]),
        cm1: leToBig(pushes[3]),
        cm0: leToBig(pushes[4]),
        nf1: leToBig(pushes[5]),
        nf0: leToBig(pushes[6]),
    }

    /* Carrier packets from the outputs (non-carrier outputs yield null). */
    const carriers = tx.outputs
        .map((output) => parseCarrierLockingBytecode(output.lockingBytecode))
        .filter(Boolean)

    /* The proven public inputs, read from the verifier genesis witness at the
       FIXED offsets the deployed covenant itself uses (found by marker — see
       findVerifierGenesisIndex). */
    const genesisIndex = findVerifierGenesisIndex(tx)

    if (genesisIndex === -1) {
        throw new Error('pool decode: no verifier genesis input (marker profile not found)')
    }

    const genesisUnlocking = tx.inputs[genesisIndex].unlockingBytecode

    const proven = {
        merkleRoot: leToBig(genesisUnlocking.slice(PROVEN_N0_OFFSET, PROVEN_N0_OFFSET + 32)),
        actionHash: leToBig(genesisUnlocking.slice(PROVEN_N1_OFFSET, PROVEN_N1_OFFSET + 32)),
    }

    return {
        covenantInputIndex: idx,
        prevoutTxid: txidHexOf(tx.inputs[idx].outpointTransactionHash),
        args,
        carriers,
        proven,
    }
}
