// src/lib/pool/multi6-shape.js
//
// The MULTI-ASSET action SHAPER — the store's class table: given the class
// (DS/T/E/U/DE), the wallet's own unspent notes, and the user amounts, it
// picks the in-notes, shapes the THREE out-notes, derives the public flow
// fields (pv/bch + signs), and ENFORCES the sizing rules the live matrix
// taught:
//
//   • the sentinel rule (their T2 lesson, endorsed in their §3.2): an E/U
//     whose carve exceeds the wallet's own in-pool BCH note is REFUSED
//     wallet-side — strictly better than operator-side correction;
//   • the U carve = fee + the 1,000-sat payout dust (the mainnet U's exact
//     61,000 shape);
//   • the out-note shapes mirror the generator's five fixtures (the class
//     semantics the circuit's slot solver + conservation then verify).
//
// The shapes (categories: DEP = the action's deposit category; BCH = the
// sentinel (0,0)):
//   DS/DE  in = the phantom pair; outs = [DEP split1, DEP split2, BCH topup]
//   T      in = [BCH note, other note]; outs = [BCH grown, zero note, other]
//   E      in = [DEP note, BCH note]; outs = [DEP change/recipient, DEP, BCH net]
//   U      in = [DEP note, BCH note]; outs = [DEP remainder, BCH net, zero DEP]
//
// ORACLE: the spec pins each class's shape against the generator's five
// fixture scenarios (the exact in/out note tables).

import { randomFrBls } from './bls-actions.js'
import { SENTINEL_CATEGORY, categoryLimbs } from './notes-multi6.js'

const isSentinelNote = (n) => BigInt(n.catHi ?? 0n) === 0n && BigInt(n.catLo ?? 0n) === 0n
const catEq = (n, cat) => BigInt(n.catHi) === (cat >> 128n) && BigInt(n.catLo) === (cat & ((1n << 128n) - 1n))

/* a fresh note secret set (CSPRNG, the store's own convention). */
const freshNote = (catHi, catLo, value, ownerPub) => ({
    value: BigInt(value), ownerPub: BigInt(ownerPub), rho: randomFrBls(), r: randomFrBls(),
    catHi: BigInt(catHi), catLo: BigInt(catLo),
    /* the nullifier key — an OFF-COMMITMENT secret (the commitment binds
       rho; the nullifier H(nk, rho) binds the spend); the note record MUST
       carry it or the note is unspendable. */
    nk: randomFrBls(),
})

/* pick the largest unspent note matching a predicate. */
function pickNote(notes, pred, label) {
    const cands = notes.filter((n) => !n.spent && pred(n)).sort((a, b) => (BigInt(a.value) < BigInt(b.value) ? 1 : -1))
    if (!cands.length) throw new Error(`multi6-shape: no unspent ${label} note`)
    return cands[0]
}

/*
 * shapeMulti6Action — the class table.
 *
 * @param {string}   opts.classId          'DS' | 'DE' | 'T' | 'E' | 'U'
 * @param {object[]} opts.ownNotes         the wallet's notes ({ value, ownerPub,
 *                                          rho, r, nk, catHi, catLo, spent })
 * @param {bigint}    opts.amount           the token amount (DS/DE/U: pv; E: the
 *                                          transfer amount, 0 = self-transfer)
 * @param {bigint}    opts.bchAmount        DS/DE/T: the BCH topup leg
 * @param {bigint}    opts.feeSats          the flat action fee (pool.feeSats)
 * @param {bigint}    opts.depCategory      the deposit category (BigInt, DISPLAY)
 * @param {bigint}    opts.ownerPub         the wallet's own note owner
 * @param {bigint}   [opts.recipientOwnerPub] E: the recipient's owner pub
 * @returns {object} the witness recipe: { inNotes (null for DS/DE), outNotes,
 *   pvAbs, pvSign, bchAbs, bchSign, needsUserInput, needsHoldings, changeSats }
 */
export function shapeMulti6Action({ classId, ownNotes, amount, bchAmount, feeSats, depCategory, ownerPub, recipientOwnerPub = null }) {
    const pv = BigInt(amount ?? 0n)
    const bch = BigInt(bchAmount ?? 0n)
    const fee = BigInt(feeSats)
    const [depHi, depLo] = categoryLimbs(BigInt(depCategory))
    const notes = ownNotes || []
    const PAYOUT_DUST = 1000n

    /* ── the deposit classes: the phantom pair + the split + the topup ── */
    if (classId === 'DS' || classId === 'DE') {
        if (pv <= 0n) throw new Error('multi6-shape: a deposit needs a positive token amount')
        /* the split: the generator's 75/50 over 125 — a 60/40 of pv. */
        const hi = (pv * 3n) / 5n
        return {
            inNotes: null,
            outNotes: [
                freshNote(depHi, depLo, hi, ownerPub),
                freshNote(depHi, depLo, pv - hi, ownerPub),
                freshNote(0n, 0n, bch, ownerPub),
            ],
            pvAbs: pv, pvSign: 0n, bchAbs: bch, bchSign: 0n,
            needsUserInput: true, needsHoldings: classId === 'DE',
            changeSats: null, /* sized at UTXO-pick time: utxo.sats − fee − bch − dust */
        }
    }

    /* ── the BCH topup: the sentinel note grows; the pair passes through ── */
    if (classId === 'T') {
        if (bch <= 0n) throw new Error('multi6-shape: a topup needs a positive BCH amount')
        const bchNote = pickNote(notes, isSentinelNote, 'BCH (sentinel)')
        const other = pickNote(notes, (n) => n !== bchNote, 'second')
        return {
            inNotes: [bchNote, other],
            outNotes: [
                freshNote(0n, 0n, BigInt(bchNote.value) + bch, ownerPub),
                freshNote(other.catHi, other.catLo, 0n, ownerPub),
                freshNote(other.catHi, other.catLo, BigInt(other.value), BigInt(other.ownerPub)),
            ],
            pvAbs: 0n, pvSign: 0n, bchAbs: bch, bchSign: 0n,
            needsUserInput: true, needsHoldings: false,
            changeSats: null,
        }
    }

    /* ── the transfer-fee (E) and the unshield (U): the carve classes ── */
    if (classId === 'E' || classId === 'U') {
        const tokenNote = pickNote(notes, (n) => !isSentinelNote(n) && catEq(n, depCategory), 'token')
        const bchNote = pickNote(notes, isSentinelNote, 'BCH (sentinel)')
        const carve = classId === 'U' ? fee + PAYOUT_DUST : fee

        /* THE SENTINEL RULE (their T2 lesson): the carve must fit the wallet's
           own in-pool BCH — refuse wallet-side, never operator-correct. */
        if (BigInt(bchNote.value) < carve) {
            throw new Error(`multi6-shape: the ${classId} carve (${carve} sats) exceeds the wallet's in-pool BCH note (${bchNote.value}) — top up first (T)`)
        }

        if (classId === 'U') {
            if (pv <= 0n) throw new Error('multi6-shape: an unshield needs a positive amount')
            if (BigInt(tokenNote.value) < pv) throw new Error(`multi6-shape: the unshield (${pv}) exceeds the token note (${tokenNote.value})`)
            /* the fixture's exact shape: [DEP remainder, BCH net, zero DEP] */
            return {
                inNotes: [tokenNote, bchNote],
                outNotes: [
                    freshNote(depHi, depLo, BigInt(tokenNote.value) - pv, BigInt(tokenNote.ownerPub)),
                    freshNote(0n, 0n, BigInt(bchNote.value) - carve, ownerPub),
                    freshNote(depHi, depLo, 0n, ownerPub),
                ],
                pvAbs: pv, pvSign: 1n, bchAbs: carve, bchSign: 1n,
                needsUserInput: false, needsHoldings: true,
                changeSats: null,
            }
        }

        /* E: a self transfer (the acceptance's fee step — the fixture's 60/40
           self-split) or a recipient payment. */
        const vt = BigInt(tokenNote.value)
        if (recipientOwnerPub != null) {
            if (vt < pv) throw new Error('multi6-shape: the transfer exceeds the token note')
            return {
                inNotes: [tokenNote, bchNote],
                outNotes: [
                    freshNote(depHi, depLo, vt - pv, BigInt(tokenNote.ownerPub)),
                    freshNote(depHi, depLo, pv, BigInt(recipientOwnerPub)),
                    freshNote(0n, 0n, BigInt(bchNote.value) - carve, ownerPub),
                ],
                pvAbs: 0n, pvSign: 0n, bchAbs: carve, bchSign: 1n,
                needsUserInput: false, needsHoldings: false,
                changeSats: null,
            }
        }
        /* the self transfer: the 60/40 split of the fixture's shape. */
        const hi = (vt * 3n) / 5n
        return {
            inNotes: [tokenNote, bchNote],
            outNotes: [
                freshNote(depHi, depLo, hi, BigInt(tokenNote.ownerPub)),
                freshNote(depHi, depLo, vt - hi, BigInt(tokenNote.ownerPub)),
                freshNote(0n, 0n, BigInt(bchNote.value) - carve, ownerPub),
            ],
            pvAbs: 0n, pvSign: 0n, bchAbs: carve, bchSign: 1n,
            needsUserInput: false, needsHoldings: false,
            changeSats: null,
        }
    }

    throw new Error(`multi6-shape: unknown class ${classId}`)
}

export { isSentinelNote as isSentinelNoteMulti6, SENTINEL_CATEGORY as SENTINEL }
