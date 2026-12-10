// tests/unit/pool-multi6-userinput.spec.js — the TWO-PASS user-input signing
// seam: a REAL DS-shaped action (the committed deposit fixture proof over the
// byte-exact witness) built with the exact-size PLACEHOLDER, signed in place
// with a real wallet key, and EVERY input — including the signed P2PKH user
// input — ACCEPTS on the bch-2026 VM in BOTH modes (the pre-broadcast gate's
// own bar). Plus the size invariance (the fee is byte-identical across the
// two passes — the placeholder is the exact final unlocking size).
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

import { describe, expect, it } from 'vitest'

import { addressToLockingBytecode, bytesToHex, derivePath, hdNodeFromEntropy, toCashAddress, toPrivateKeyBytes, toPublicKeyBytes } from '@/lib/bch/crypto.js'
import { buildMulti6Action } from '@/lib/pool/multi6-action'
import { buildMulti6Witness } from '@/lib/pool/multi6-witness'
import { multi6UserInputPlaceholder, signMulti6UserInput } from '@/lib/pool/multi6-userinput'
import { evalTx } from '@/lib/pool/bls/vm.mjs'
import { noteCommitmentMulti6, nullifierMulti6 } from '@/lib/pool/notes-multi6'

const FX = JSON.parse(readFileSync(join(process.cwd(), 'tests/fixtures/pool/our-multi6.fixtures.json'), 'utf8'))
const PUSD = 0x2469acc5afa4b10cb5b5c04afb89c3a3ffd61c5da9c01e26d00951cae2a02544n
const limbs = (c) => [c >> 128n, c & ((1n << 128n) - 1n)]

/* the deterministic DEPOSIT scenario (the generator's table — the fixture
   proof binds these exact parts; the same as the witness spec's oracle). */
function depositWitness() {
    const [depHi, depLo] = limbs(PUSD)
    const outNotes = [0, 1, 2].map((j) => {
        const [cHi, cLo] = j === 2 ? [0n, 0n] : [depHi, depLo]
        return { value: [75n, 50n, 1000n][j], ownerPub: 444n + BigInt(j), rho: 2001n + BigInt(j), r: 6001n + BigInt(j), catHi: cHi, catLo: cLo }
    })
    const phantom = [0, 1].map((i) => ({
        note: { value: 0n, ownerPub: 111n, rho: 1001n + BigInt(i), r: 5001n + BigInt(i), catHi: i === 0 ? depHi : 0n, catLo: i === 0 ? depLo : 0n },
        nk: i === 0 ? 222n : 333n,
    }))
    return buildMulti6Witness({
        inNotes: phantom, outNotes, leaves: [],
        pvAbs: 125n, pvSign: 0n, bchAbs: 1000n, bchSign: 0n,
        depCategory: PUSD, isDeposit: true,
    })
}

const POOL = {
    inProg0: { txid: '11'.repeat(32), vout: 1, sats: 1000n },
    inProg1: { txid: '11'.repeat(32), vout: 2, sats: 1000n },
    inProg2: { txid: '11'.repeat(32), vout: 3, sats: 1000n },
    inState: { txid: '11'.repeat(32), vout: 0, sats: 1000n },
    inWA: { txid: '22'.repeat(32), vout: 0, sats: 1000n },
    inWB: { txid: '22'.repeat(32), vout: 1, sats: 1000n },
    inFloat: { txid: '33'.repeat(32), vout: 0, sats: 5000n },
}

describe('the multi6 user-input two-pass signing', () => {
    it('builds with the placeholder, signs in place, and EVERY input accepts on the VM in both modes', async () => {
        const w = depositWitness()
        expect(w.actionHash).toBe(BigInt(FX.fixtures.proof1.inputs[1])) /* the proof binds THIS witness */

        /* a real wallet HD key (the chipnet path). */
        const node = derivePath(hdNodeFromEntropy('01'.repeat(32)), "m/44'/145'/0'/0/0")
        const address = toCashAddress(node, 'chipnet')
        const lockingHex = bytesToHex(addressToLockingBytecode(address))

        const userInput = {
            spec: { txid: '77'.repeat(32), vout: 0, sats: 70000n, ftAmount: 125n },
            unlocking: multi6UserInputPlaceholder(),
            sourceLockingHex: lockingHex,
        }
        const build = () => buildMulti6Action({
            sc: w.sc, publicSignals: [w.merkleRoot.toString(), w.actionHash.toString()],
            proof: FX.fixtures.proof1.proof, nullSet: w.nullSet,
            poolPrevouts: POOL, userInput,
            change: { lockingHex, sats: 4000n },
        })

        const action = await build()
        expect(action.classId).toBe('DS')
        expect(action.tx.inputs).toHaveLength(8)
        const feeBefore = action.fee
        const sizeBefore = action.hex.length / 2

        /* the two-pass pass 2: sign in place. */
        await signMulti6UserInput(action, { privateKey: toPrivateKeyBytes(node), publicKey: toPublicKeyBytes(node) })

        /* the size invariance: the placeholder was the exact final size. */
        expect(action.hex.length / 2).toBe(sizeBefore)
        expect(action.fee).toBe(feeBefore)
        expect(action.txid).toMatch(/^[0-9a-f]{64}$/)
        /* the signature is NOT the placeholder anymore. */
        const unl = action.tx.inputs[7].unlockingBytecode
        expect(unl.length).toBe(100)
        expect(unl[0]).toBe(0x41)
        expect(unl[1]).not.toBe(0)

        /* THE GATE: every input accepts in BOTH modes (the signed P2PKH
           input verifies under the real key + the token prefix). */
        for (const mode of ['consensus', 'standard']) {
            const results = evalTx({ sourceOutputs: action.sources, transaction: action.tx }, mode)
            const failure = results.find((r) => r && !r.ok)
            expect(failure, `${mode}: ${failure?.error}`).toBeUndefined()
        }
    })
})
