// src/lib/pool/multi6-scan.js
//
// The MULTI-ASSET pool's chain scan — the Phase E engine. Given the
// registry entry + the Fulcrum cluster, it reconstructs the ENTIRE pool
// state from the chain alone:
//
//   • the pool's action history: the program-locking scripthash history,
//     classified (the actions carry the 210-B carrier; the deploy does not),
//     ordered by the STATE-INPUT CHAIN (each action's input 3 spends the
//     previous action's out1 — the order is chain-derived, never
//     height-dependent);
//   • per action: decodeMulti6Action (the carrier limbs + out1's 64-B state
//     commitment), then THE FOLD VALIDATIONS (the probe's loop, live-proven
//     against the whole mainnet matrix 2026-12-12):
//       — the append fold: treeRootBls(leaves ‖ this action's 3 cms) == the
//         on-chain newRoot (the R3 planted-root halt, multi6 edition);
//       — the SMT fold: nullSetWitnessMulti6(spentKeys, nf0, nf1) ==
//         out1's nullset half (the replay chain);
//       — the state input spends the previous out1 (the anchored chain);
//   • the pool's spendable legs at the tip: the seven fixed prevouts
//     (prog dust ×3, the state NFT, walkA/walkB, the BCH float), the
//     per-category holdings, the float sats — everything buildMulti6Action
//     + the store need to act.
//
// ORACLE: tests/unit/pool-multi6-scan.spec.js runs the FULL engine over the
// committed CHIPNET fixtures (the live deploy + the five-action matrix) and
// pins the reconstructed state (15 leaves / 10 keys / holdings 7,000 FT /
// float 424,000) — the same validation the mainnet probe ran live.

import { binToHex, decodeTransaction, encodeDataPush, hexToBin } from '@bitauth/libauth'

import { poolScripthash } from './registry.js'
import { treeRootBls, zhBls, categoryLimbs } from './notes-multi6.js'
import { nullifierKeyMulti6, nullSetWitnessMulti6 } from './multi6/wire.js'
import { decodeMulti6Action, isMulti6Carrier } from './multi6-decode.js'
import { programBundleForMulti6 } from './multi6/programs.js'
import { parseEnvelopeUnlocking } from './multi6-envelope.js'

const khex = (k) => Array.from(k, (b) => b.toString(16).padStart(2, '0')).join('')

const outpointOf = (txid, vout) => `${txid}:${vout}`

/* classify a tx's outputs by the pool's lockings + the token shapes (the
   lockings are PROGRAM-RELATIVE: the envelope-revision pool's differ) */
function classifyOutputs(txid, outputs, program) {
    const legs = { state: null, prog: [], walkA: null, walkB: null, float: null, holdings: [] }
    outputs.forEach((o, vout) => {
        const lock = binToHex(o.lockingBytecode)
        const tok = o.token ? {
            category: binToHex(o.token.category), amount: o.token.amount,
            nft: o.token.nft ? { capability: o.token.nft.capability, commitment: binToHex(o.token.nft.commitment) } : null,
        } : null
        if (lock === program.programLockingHex) {
            if (tok?.nft?.capability === 'mutable') legs.state = { txid, vout, sats: o.valueSatoshis, token: tok }
            else legs.prog.push({ txid, vout, sats: o.valueSatoshis })
        } else if (lock === program.walkALockingHex) legs.walkA = { txid, vout, sats: o.valueSatoshis }
        else if (lock === program.walkBLockingHex) legs.walkB = { txid, vout, sats: o.valueSatoshis }
        else if (lock === program.hLockingHex) {
            if (tok && tok.nft === null && tok.amount !== undefined && BigInt(tok.amount) > 0n) {
                legs.holdings.push({ txid, vout, sats: o.valueSatoshis, category: tok.category, ftAmount: BigInt(tok.amount) })
            } else if (!tok) legs.float = { txid, vout, sats: o.valueSatoshis }
        }
    })
    return legs
}

/*
 * scanMulti6Pool — reconstruct + validate the pool state from the chain.
 *
 * @param {object}  opts.pool    the registry entry (variant bls12381-multi6)
 * @param {object}  opts.cluster the connected FulcrumCluster
 * @param {Function} [opts.onAction] async (record) => void (the per-action
 *                               hook — the store's note-detection seam).
 * @returns the full pool state (below); THROWS on any fold/chain break.
 */
export async function scanMulti6Pool({ pool, cluster, onAction }) {
    if (!pool) throw new Error('multi6-scan: pool is required')
    if (!cluster) throw new Error('multi6-scan: the cluster is required')

    /* the program bundle (per-pool constants — the envelope-revision pool's
       lockings/env-H differ; the deployed default is unchanged behavior). */
    const program = programBundleForMulti6(pool)

    /* THE ENVELOPE read (design v2): the float input 6's unlocking carries
       the three note-opening packets; parse per action (null on the deployed
       generation — its float unlocking is the bare redeem push, and
       parseEnvelopeUnlocking's exact-size pin rejects it harmlessly). */
    const envHUnlocking = program.envelope
        ? Uint8Array.from([...encodeDataPush(hexToBin(program.hScriptHex))])
        : null

    /* 1. the history + the txs */
    const history = await cluster.getScripthashHistory(poolScripthash(pool))
    if (!Array.isArray(history)) throw new Error('multi6-scan: the scripthash history is empty')

    const txs = new Map()
    for (const entry of history) {
        const raw = await cluster.getTransaction(entry.tx_hash)
        const dec = decodeTransaction(hexToBin(raw))
        if (typeof dec === 'string') throw new Error(`multi6-scan: decodeTransaction failed on ${entry.tx_hash}: ${dec}`)
        txs.set(entry.tx_hash, { txid: entry.tx_hash, height: entry.height, tx: dec })
    }

    /* 2. classify: the actions (the carrier) + the deploy */
    const actionsRaw = []
    let deploy = null
    for (const t of txs.values()) {
        if (isMulti6Carrier(t.tx.outputs[0]?.lockingBytecode)) actionsRaw.push(t)
        else if (!deploy || (t.height ?? 0) < (deploy.height ?? 0)) deploy = t
    }
    if (pool.deployTxid && txs.has(pool.deployTxid)) deploy = txs.get(pool.deployTxid)
    if (!deploy) throw new Error('multi6-scan: the deploy tx was not in the pool scripthash history')

    /* 3. order by the STATE-INPUT CHAIN (each action's input 3 spends the
          previous action's out1 — chain-derived, height-independent). */
    const byStateSpend = new Map()
    for (const a of actionsRaw) {
        const in3 = a.tx.inputs[3]
        byStateSpend.set(outpointOf(binToHex(in3.outpointTransactionHash), Number(in3.outpointIndex)), a)
    }
    let genesisLegs = classifyOutputs(deploy.txid, deploy.tx.outputs, program)
    if (!genesisLegs.state) throw new Error('multi6-scan: the deploy carries no state NFT (not a multi6 pool?)')
    /* the anchored genesis: the deploy's state commitment MUST equal the
       registry pin (LE32(zh[20]) ‖ EMPTY_NULL_ROOT — category-independent). */
    if (pool.genesisStateCommitment && genesisLegs.state.token.nft.commitment !== pool.genesisStateCommitment) {
        throw new Error('multi6-scan: the deploy state commitment does not match the registry genesis pin')
    }
    const ordered = []
    let cursor = outpointOf(deploy.txid, genesisLegs.state.vout)
    const seen = new Set()
    while (byStateSpend.has(cursor)) {
        const a = byStateSpend.get(cursor)
        if (seen.has(a.txid)) throw new Error(`multi6-scan: the state chain loops at ${a.txid}`)
        seen.add(a.txid)
        ordered.push(a)
        cursor = outpointOf(a.txid, 1)
    }
    if (ordered.length !== actionsRaw.length) {
        throw new Error(`multi6-scan: ${actionsRaw.length - ordered.length} action(s) do not chain from the deploy state`)
    }

    /* 4. the fold loop — decode + validate + accumulate (the probe's exact
          validation, live-proven on the mainnet matrix). */
    const genesisCommit = genesisLegs.state.token.nft.commitment
    let leaves = []
    let spentKeys = []
    let prevOut1 = outpointOf(deploy.txid, genesisLegs.state.vout)
    const records = []

    for (const a of ordered) {
        /* the state-input chain link */
        const in3 = a.tx.inputs[3]
        const spent = outpointOf(binToHex(in3.outpointTransactionHash), Number(in3.outpointIndex))
        if (spent !== prevOut1) throw new Error(`multi6-scan: state-chain break at ${a.txid} (${spent} != ${prevOut1})`)

        const rec = decodeMulti6Action({ outputs: a.tx.outputs, txid: a.txid, inputCount: a.tx.inputs.length })

        /* THE ENVELOPE read — the action's three packets (the store's
           trial-decrypt seam: a seed-only restore recovers every note meant
           for this wallet from the chain alone). */
        rec.envelope = program.envelope
            ? parseEnvelopeUnlocking(a.tx.inputs[6]?.unlockingBytecode, envHUnlocking)
            : null

        /* the append fold (the R3 planted-root halt) */
        const appended = treeRootBls([...leaves, rec.sc.cm0, rec.sc.cm1, rec.sc.cm2])
        if (appended !== rec.newRoot) throw new Error(`multi6-scan: the append fold breaks at ${a.txid}`)

        /* the SMT fold (the replay chain) */
        const walk = nullSetWitnessMulti6(spentKeys, rec.sc.nf0, rec.sc.nf1)
        if (khex(walk.finalNullRoot) !== rec.nullSetRootHex) throw new Error(`multi6-scan: the SMT fold breaks at ${a.txid}`)

        /* the anchored old root is implied: the append fold ran over the
           leaves the PREVIOUS actions built (the chain of custody for the
           witness tree — the same accumulation the store reuses). */

        leaves = [...leaves, rec.sc.cm0, rec.sc.cm1, rec.sc.cm2]
        spentKeys = [...spentKeys, khex(nullifierKeyMulti6(rec.sc.nf0)), khex(nullifierKeyMulti6(rec.sc.nf1))]
        prevOut1 = outpointOf(a.txid, 1)
        rec.height = a.height
        records.push(rec)
        if (typeof onAction === 'function') await onAction(rec)
    }

    /* 5. the tip legs — everything the next action spends */
    const tip = ordered[ordered.length - 1]
    const tipLegs = ordered.length ? classifyOutputs(tip.txid, tip.tx.outputs, program) : genesisLegs
    if (tipLegs.prog.length !== 3) throw new Error(`multi6-scan: the tip carries ${tipLegs.prog.length} program-dust legs, expected 3`)
    if (!tipLegs.walkA || !tipLegs.walkB || !tipLegs.float) throw new Error('multi6-scan: the tip is missing walk/float legs')
    if (!tipLegs.state) throw new Error('multi6-scan: the tip carries no state NFT')

    const prevouts = {
        inProg0: tipLegs.prog[0], inProg1: tipLegs.prog[1], inProg2: tipLegs.prog[2],
        inState: tipLegs.state, inWA: tipLegs.walkA, inWB: tipLegs.walkB, inFloat: tipLegs.float,
    }
    /* the holdings: category-keyed (display-order hex), the CURRENT leg per
       category. The TIP TX'S OUTPUTS ARE NOT THE WHOLE STORY: T/E never touch
       the holdings, so the live leg can sit at an EARLIER action's outpoint
       (measured live 2026-12-10: after DS→T→E the tip carries NO holdings
       leg, yet the DS's out8 is the live one the U must spend — Hush's own
       matrix proves the model: their E 7a38fae1 emits no holdings output and
       their U 7e4ee58a still spends their DS's leg). Fold per category: an
       action first SPENDS the tracked leg if it appears among its inputs,
       then its own H-locked fungible outputs become the new legs (DS spawns
       a category, DE re-emits it bigger, U pays out publicly and drops it). */
    const holdings = {}
    for (const h of genesisLegs.holdings) {
        holdings[h.category] = { txid: h.txid, vout: h.vout, sats: h.sats, category: h.category, ftAmount: h.ftAmount }
    }
    for (const a of ordered) {
        const spentHere = new Set(a.tx.inputs.map((inp) => outpointOf(binToHex(inp.outpointTransactionHash), Number(inp.outpointIndex))))
        for (const cat of Object.keys(holdings)) {
            const leg = holdings[cat]
            if (spentHere.has(outpointOf(leg.txid, leg.vout))) delete holdings[cat]
        }
        for (const h of classifyOutputs(a.txid, a.tx.outputs, program).holdings) {
            holdings[h.category] = { txid: h.txid, vout: h.vout, sats: h.sats, category: h.category, ftAmount: h.ftAmount }
        }
    }

    return {
        poolId: pool.id,
        actions: records,
        leaves,
        spentKeys,
        currentRoot: treeRootBls(leaves) || zhBls()[20],
        nullSetRoot: records.length ? records[records.length - 1].nullSetRootHex : genesisCommit.slice(64),
        stateUtxo: { ...tipLegs.state, commitment: tipLegs.state.token.nft.commitment },
        prevouts,
        holdings: Object.values(holdings),
        floatSats: BigInt(tipLegs.float.sats),
        genesis: ordered.length === 0,
        deployTxid: deploy.txid,
        genesisStateCommitment: genesisCommit,
    }
}

export { classifyOutputs as classifyMulti6Outputs, categoryLimbs as categoryLimbsMulti6 }
