// tests/unit/pool-bls-scan.spec.js
//
// The BLS12-381 pool's SCAN — the 64-B-commitment decode + the on-chain
// nullifier-SMT validation, oracle-pinned against the LIVE chipnet action
// chain (the four fetched txs: the deploy 22258f58… + DEPOSIT 2771bfc3… →
// TRANSFER 213d5011… → UNSHIELD 42d2d655…, tests/fixtures/pool/bls-chain-txs.json):
//
//   · decodeBlsAction decodes each live action (the 201-B carrier args, the
//     statement-block proven n0/n1 == the op fixture's publicSignals, the
//     64-B state commitment + the FT balance, the 254-sibling walk blobs,
//     the state-input prevout chain) and returns null on the deploy/lock;
//   · scanPoolActions over the mocked cluster reproduces the Hush state file
//     (bls-pool-state.json) EXACTLY: the 3-action chain order, the 9 leaves,
//     the 6 nullSet keys, the final nullSetRoot == the state commitment's
//     second half, the balance 600, the tip commitment;
//   · the soundness gates HALT: a carrier tamper (the actionHash/append
//     recompute) and a walk-blob tamper (the SMT anchor chain) both throw;
//   · the BLS received-note path: an NP01 packet encrypting a LIVE deposit
//     note decrypts + cm-validates through the Poseidon-over-Fr_BLS
//     commitment (detectReceived with the BLS note fns), and a note held
//     under the transfer's spent nullifier marks spent (detectSpent).

import { readFileSync } from 'node:fs'
import { join } from 'node:path'

import { describe, expect, it } from 'vitest'
import { binToHex, decodeTransaction, encodeTransactionBCH, hexToBin } from '@bitauth/libauth'

import { decodeBlsAction } from '@/lib/pool/decode'
import { scanPoolActions, detectReceived, detectSpent } from '@/lib/pool/scan'
import { deriveSpendKey } from '@/lib/pool/notes'
import { noteCommitmentBls, nullifierBls } from '@/lib/pool/notes-bls'
import { deriveDeliveryPoint, encryptNote } from '@/lib/pool/carrier'
import { getPools } from '@/lib/pool/registry'

const fixture = (name) =>
    JSON.parse(readFileSync(join(process.cwd(), `tests/fixtures/pool/${name}`), 'utf8'))

const chain = fixture('bls-chain-txs.json')
const state = fixture('bls-pool-state.json')
const op = fixture('bls-op.json')

/* the registry entry IS the pool object (dogfoods the registry). */
const pool = getPools('chipnet').find((p) => p.id === 'chipnet-pusd-role2-bls12381')

/* the mocked cluster: the pool scripthash's history IS the four txs, in
   block order (heights chosen to preserve the live deposit→transfer→unshield
   order; the scan orders by the state-input outpoint chain regardless). */
const HEIGHTS = { deploy: 349, deposit: 350, transfer: 351, unshield: 352 }
const HISTORY = Object.entries(chain).map(([name, rec]) => ({ tx_hash: rec.txid, height: HEIGHTS[name] }))
const TXS = Object.fromEntries(Object.values(chain).map((rec) => [rec.txid, rec.hex]))

const cluster = {
    getScripthashHistory: async () => HISTORY,
    getTransaction: async (txid) => {
        if (!(txid in TXS)) throw new Error(`no tx ${txid}`)
        return TXS[txid]
    },
}

const scan = await scanPoolActions({ cluster, pool, networkId: 'chipnet' })

describe('decodeBlsAction — the six-input shape decoder', () => {
    it('returns null on the deploy (a creation tx) and decodes the three actions', () => {
        expect(decodeBlsAction(chain.deploy.hex)).toBeNull()

        for (const name of ['deposit', 'transfer', 'unshield']) {
            expect(decodeBlsAction(chain[name].hex), name).not.toBeNull()
        }
    })

    it('extracts the carrier args + the state commitment + the walk data (the live unshield)', () => {
        const un = decodeBlsAction(chain.unshield.hex)

        expect(un.args.publicValueAbs).toBe(400n)
        expect(un.args.isUnshield).toBe(1n)
        expect(un.newBalance).toBe(600n)
        expect(un.stateCommitment).toBe(state.pool.commitmentHex)
        expect(un.walkData.midRoot).toBe(op.nullSet.midRoot)
        expect(un.walkData.sibsA).toHaveLength(254)
        expect(un.walkData.sibsB).toHaveLength(254)
        expect(un.walkData.sibsA).toEqual(op.nullSet.sibsA)
        expect(un.walkData.sibsB).toEqual(op.nullSet.sibsB)
        /* the state-input prevout chain: the unshield spends the transfer's out1. */
        expect(un.prevoutTxid).toBe(chain.transfer.txid)
        expect(un.covenantInputIndex).toBe(3)
    })

    it('reads the PROVEN n0/n1 from the fuel-0 statement block (== the op publicSignals)', () => {
        const un = decodeBlsAction(chain.unshield.hex)

        expect(un.proven.merkleRoot).toBe(BigInt(op.publicSignals[0]))
        expect(un.proven.actionHash).toBe(BigInt(op.publicSignals[1]))
    })

    it('walks the full prevout chain: deploy:0 → deposit:1 → transfer:1', () => {
        expect(decodeBlsAction(chain.deposit.hex).prevoutTxid).toBe(chain.deploy.txid)
        expect(decodeBlsAction(chain.transfer.hex).prevoutTxid).toBe(chain.deposit.txid)
        expect(decodeBlsAction(chain.unshield.hex).prevoutTxid).toBe(chain.transfer.txid)
    })
})

describe('scanPoolActions — the BLS action chain (the live oracle)', () => {
    it('orders the three actions + the deploy as the creation txid', () => {
        expect(scan.actions.map((a) => a.txid)).toEqual([chain.deposit.txid, chain.transfer.txid, chain.unshield.txid])
        expect(scan.creationTxids).toEqual([chain.deploy.txid])
        expect(scan.tipTxid).toBe(chain.unshield.txid)
    })

    it('reproduces the Hush state file EXACTLY: the leaves, the nullSet keys, the root, the balance', () => {
        /* the 9 leaves at the scan-assigned indices == the state file's leaves. */
        const leaves = []

        for (const action of scan.actions) {
            leaves.push(action.args.cm0.toString(), action.args.cm1.toString(), action.args.cm2.toString())
        }

        expect(leaves).toEqual(state.pool.leaves)

        /* the 6 nullifier-set keys, in action order. */
        expect(scan.spentKeys).toEqual(state.nullSet)

        /* the final nullSetRoot == the on-chain state commitment's second half. */
        expect(scan.nullSetRoot).toBe(state.pool.commitmentHex.slice(64))

        /* the tip's commitment + balance. */
        const tip = scan.actions[scan.actions.length - 1]
        expect(tip.stateCommitment).toBe(state.pool.commitmentHex)
        expect(tip.newBalance).toBe(BigInt(state.pool.balance))

        /* the leaf indices: each action appends three at the running base. */
        expect(scan.actions.map((a) => a.leafIndexBase)).toEqual([0, 3, 6])
    })

    it('HALTS on a carrier tamper (the actionHash / append recompute)', async () => {
        /* flip one bit inside the transfer's CARRIER output (nf1's region) —
           decoded, spliced, re-encoded: the raw-hex carrier marker is NOT
           unique (the walk blobs carry coincidental matches). */
        const tx = decodeTransaction(hexToBin(chain.transfer.hex))
        const carrier = tx.outputs[0].lockingBytecode
        const tamperedTx = {
            ...tx,
            outputs: tx.outputs.map((output, i) => (i === 0
                ? { ...output, lockingBytecode: Uint8Array.from(carrier.map((byte, j) => (j === 3 + 32 + 4 ? byte ^ 0x01 : byte))) }
                : output)),
        }
        const tampered = binToHex(encodeTransactionBCH(tamperedTx))
        const badCluster = {
            getScripthashHistory: async () => HISTORY,
            getTransaction: async (txid) => (txid === chain.transfer.txid ? tampered : TXS[txid]),
        }

        await expect(scanPoolActions({ cluster: badCluster, pool, networkId: 'chipnet' }))
            .rejects.toThrow(/actionHash mismatch|APPEND mismatch/)
    }, 60000)

    it('HALTS on a walk-blob tamper (the SMT anchor chain)', async () => {
        /* flip one byte inside walkA's 8128-B sibling blob (the first
           PUSHDATA2 marker; +3 skips the opcode header). */
        const marker = chain.unshield.hex.indexOf('4dc01f') + 6
        const tampered = chain.unshield.hex.slice(0, marker) + (chain.unshield.hex[marker] === '0' ? '1' : '0') + chain.unshield.hex.slice(marker + 1)
        const badCluster = {
            getScripthashHistory: async () => HISTORY,
            getTransaction: async (txid) => (txid === chain.unshield.txid ? tampered : TXS[txid]),
        }

        await expect(scanPoolActions({ cluster: badCluster, pool, networkId: 'chipnet' }))
            .rejects.toThrow(/walk A|SMT/)
    }, 60000)
})

describe('the BLS received-note path (the Poseidon-over-Fr_BLS trial decrypt)', () => {
    /* A test wallet + a LIVE deposit out-note (secrets from the regenerated
       op record) delivered as an NP01 packet — the carrier's ECDH transport
       is curve-independent; the cm validation + the nf derivation are BLS. */
    const entropy = new Uint8Array(32).fill(0x5a)
    const spendKey = deriveSpendKey(entropy)
    const depFull = fixture('bls-op-deposit.full')

    it('decrypts + cm-validates a delivered live note (the BLS commitment fn)', async () => {
        const note = depFull.outNotes[0]
        const dp = await deriveDeliveryPoint(spendKey)
        const packet = await encryptNote({
            value: BigInt(note.value),
            ownerPub: BigInt(note.ownerPub),
            rho: BigInt(note.rho),
            r: BigInt(note.r),
        }, dp)

        /* attach the packet to the deposit action (the mailbox path's shape). */
        const actions = scan.actions.map((a) => ({ ...a, carriers: a.txid === chain.deposit.txid ? [packet] : [] }))

        const received = await detectReceived({
            actions,
            spendKey,
            genesisLeafCount: pool.genesisLeafCount,
            commitmentFn: noteCommitmentBls,
            nullifierFn: nullifierBls,
        })

        expect(received).toHaveLength(1)
        expect(received[0].value).toBe(note.value)
        expect(received[0].cm).toBe(actions[0].args.cm0.toString())
        expect(received[0].leafIndex).toBe(0)
        /* the nf derives under the WALLET'S OWN nk (the BLS circuit does not
           bind nk to ownerPub — knowledge of rho authorizes the spend). */
        expect(received[0].nf).toBe(nullifierBls(spendKey, BigInt(note.rho)).toString())
    }, 60000)

    it('marks a held note spent when a later action reveals its nullifier', async () => {
        /* the transfer spent the deposit's out-notes 0/1 — record them as
           held notes under their REAL nks; detectSpent must find both. */
        const held = [depFull.outNotes[0], depFull.outNotes[1]].map((n) => ({
            value: n.value,
            ownerPub: n.ownerPub,
            rho: n.rho,
            r: n.r,
            nk: n.nk,
            nf: nullifierBls(BigInt(n.nk), BigInt(n.rho)).toString(),
        }))

        const spent = await detectSpent({ actions: scan.actions, notes: held, nullifierFn: nullifierBls })

        expect(spent).toHaveLength(2)
    })
})
