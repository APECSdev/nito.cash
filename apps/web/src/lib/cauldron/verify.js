// apps/web/src/lib/cauldron/verify.js
//
// THE VERIFY-BEFORE-SIGN GATE — the security core of the Cauldron engine.
// The Router (docs.riftenlabs.com/router/) builds the unsigned swap tx for
// us; their own docs mandate "verify and sign it in the wallet". This gate
// is that verification: every tx.build result passes EVERY check below
// BEFORE a single byte is signed. A rejected build never reaches our keys.
//
// EVERY INVARIANT HERE IS PINNED AGAINST THE LIVE CHAIN (2026-12-12): the
// routed trade 668ae5ef… (43 in / 43 out, 41 pool recreations across 31
// distinct PUSD pools) decoded from blockchair + its prevout trade
// 5a8f91d9… — the same-index and CMM checks reproduce it 41/41 (and the
// per-pool aggregate 31/31).
//
// THE VERIFIED ON-CHAIN FACTS THIS GATE ENFORCES:
//
// 1. SAME-INDEX RECREATION (41/41 live): every covenant (pool) input i is
//    recreated as output i with the SAME locking bytecode (the P2SH32
//    pool covenant: a 35-B `aa20<32>87` lock) and the SAME token category.
//    The docs' rule, byte-confirmed.
//
// 2. THE CMM INVARIANT — THE RAW PRODUCT NEVER DECREASES (41/41 + 31/31
//    live): outTokens × outSats ≥ inTokens × inSats for every pool pair.
//    The 0.3% LP fee accrues TO the pool (its product grows with each
//    trade). ⚠️ The docs' prose formula ("kOutput = tokens × (sats − fee)",
//    "× 0.03") does NOT reproduce the chain — the empirical truth (three
//    hand-verified hops + the machine sweep) is the raw product bound, and
//    the fee constant is 0.003 (3‰), absorbed INSIDE the product growth.
//
// 3. THE SIGNING SHAPE: the wallet signs ONLY inputs_to_sign (its own
//    funding inputs, P2PKH, our exact 100-byte Schnorr unlock); the pool
//    covenant scriptSigs arrive PREFILLED (a bare 69-B redeem push, spent
//    signature-free) and are never touched, reordered or replaced.
//
// 4. THE OUTPUT WHITELIST: every output is a pool recreation, OUR receive
//    output, OUR change output, or the Router fee output (value exactly
//    fee_sats, only when charged). Anything else = reject. We never
//    request affiliate fees in v1, so an affiliate output = reject.
//
// 5. TOKEN CONSERVATION: no category's outputs exceed its inputs — a build
//    cannot mint tokens.
//
// 6. THE PROMISE: side "buy" delivers at least `amount` of the bought
//    asset net of the charged fees; side "sell" respects `minOutput`.
//
// 7. FEE CEILINGS: the actual miner fee (inputs − outputs) must equal the
//    build's report and stay inside the size-bounded ceiling; the Router
//    fee must stay inside the bps ceiling of the traded value.

import { binToHex, decodeTransaction, hexToBin } from '@bitauth/libauth'

/* The default safety ceilings (overridable per call). */
export const DEFAULT_VERIFY_LIMITS = {
    /* The Router fee ceiling: 3% (300 bps) of the traded BCH value — the
       docs' own affiliate cap; "read the actual fee from the build", and
       anything beyond this is refused. */
    maxRouterFeeBps: 300n,
    /* The miner-fee ceiling: sat/B × the tx's byte size + a base floor.
       Generous (the live routed trade was 8,242 B) but bounded. */
    maxMinerFeeSatPerB: 25n,
    minerFeeBaseSats: 500n,
}

/* The P2SH32 covenant lock prefix — the pool locks (35 B: aa20<32B>87). */
const COVENANT_LOCK_HEX_PREFIX = 'aa20'

/**
 * Convert the Router's JSON source_outputs (index-aligned prevouts) to the
 * libauth signing shape. NFT-carrying prevouts include their token-data
 * bitfield + commitment (the docs: "pass the complete, ordered
 * source_outputs from the same build, NFT data included" — a signature
 * using SIGHASH_UTXOS commits to every prevout).
 * @param {Array<{value:string, locking_script_hex:string, token?:{category:string, amount:string, bitfield?:string, commitment?:string, nft?:{bitfield:string, commitment?:string}}}>} sourceOutputs
 * @returns {Array<{lockingBytecode:Uint8Array, valueSatoshis:bigint, token?:{category:Uint8Array, amount:bigint, nft?:{bitfield:Uint8Array, commitment:Uint8Array}}}>}
 */
export const toLibauthSourceOutputs = (sourceOutputs) =>
    sourceOutputs.map((source) => ({
        lockingBytecode: hexToBin(source.locking_script_hex),
        valueSatoshis: BigInt(source.value),
        ...(source.token
            ? {
                  token: {
                      /* libauth works in DISPLAY order (it reverses on both
                       * encode and decode — the recorded landmine). */
                      category: hexToBin(source.token.category),
                      amount: BigInt(source.token.amount),
                      ...((source.token.nft || source.token.bitfield
                          ? {
                                nft: {
                                    bitfield: hexToBin((source.token.nft || source.token).bitfield || '00'),
                                    commitment: hexToBin((source.token.nft || source.token).commitment || ''),
                                },
                            }
                          : {})),
                  },
              }
            : {}),
    }))

/**
 * THE GATE. Verifies a tx.build result against our request + funding and
 * returns the decoded artifacts for signing. Throws (fail-closed) with the
 * specific broken invariant on ANY violation.
 *
 * @param {object} input
 * @param {object} input.build        - the raw tx.build result.
 * @param {object} input.request      - { sell, buy, amount: bigint, side, minOutput?: bigint }.
 * @param {Array<{txid:string, vout:number, satoshis:bigint, lockingBytecodeHex:string, token?:{category:string, amount:bigint}}>} input.funding
 *        OUR offered UTXOs (the store's selection; swap.js passes them through).
 * @param {Uint8Array} input.receiveLockingBytecode - the lock of OUR receive address.
 * @param {Uint8Array} input.changeLockingBytecode  - the lock of OUR change address.
 * @param {object} [input.limits]     - overrides of DEFAULT_VERIFY_LIMITS.
 * @returns {{tx:object, sourceOutputs:object[], inputsToSign:number[], covenantIndices:number[], minerFeeSats:bigint, routerFeeSats:bigint, ourBchSats:bigint, ourTokenAmount:bigint}}
 */
export function verifySwapBuild({ build, request, funding, receiveLockingBytecode, changeLockingBytecode, limits }) {
    const max = { ...DEFAULT_VERIFY_LIMITS, ...(limits || {}) }
    const fail = (reason) => {
        throw new Error(`cauldron verify: ${reason}`)
    }

    /* ── 0. the raw build shape ─────────────────────────────────────────── */
    if (!build || typeof build !== 'object') fail('no build result')
    if (typeof build.unsigned_tx_hex !== 'string' || build.unsigned_tx_hex.length < 20) fail('no unsigned_tx_hex')
    if (!Array.isArray(build.source_outputs) || !Array.isArray(build.inputs_to_sign)) fail('missing source_outputs/inputs_to_sign')
    const routerFeeSats = BigInt(build.fee_sats ?? '0')
    const affiliateFeeSats = BigInt(build.affiliate_fee_sats ?? '0')
    if (affiliateFeeSats !== 0n) fail('affiliate fee charged but none was requested')
    if (routerFeeSats < 0n) fail('negative router fee')

    /* ── 1. decode the unsigned tx, fail-closed ────────────────────────── */
    const tx = decodeTransaction(hexToBin(build.unsigned_tx_hex))
    if (typeof tx === 'string') fail(`undecodable tx (${tx})`)

    const sources = build.source_outputs
    if (sources.length !== tx.inputs.length) fail(`source_outputs (${sources.length}) not aligned to inputs (${tx.inputs.length})`)

    /* libauth's decoded outpointTransactionHash is DISPLAY order (the
     * recorded landmine — no reversal anywhere). */
    const outpointOf = (inputIndex) =>
        `${binToHex(tx.inputs[inputIndex].outpointTransactionHash)}:${tx.inputs[inputIndex].outpointIndex}`

    /* ── 2. inputs_to_sign ⊆ OUR funding, prevout-exact ─────────────────── */
    const toSign = [...new Set(build.inputs_to_sign)].sort((a, b) => a - b)
    if (toSign.some((i) => !Number.isInteger(i) || i < 0 || i >= tx.inputs.length)) {
        fail('inputs_to_sign out of range')
    }
    const fundingByOutpoint = new Map(funding.map((entry) => [`${entry.txid}:${entry.vout}`, entry]))
    for (const inputIndex of toSign) {
        const ours = fundingByOutpoint.get(outpointOf(inputIndex))
        if (!ours) fail(`input ${inputIndex} is signed by us but is not our funding`)
        const source = sources[inputIndex]
        if (BigInt(source.value) !== ours.satoshis) fail(`funding ${inputIndex} value drift`)
        if (source.locking_script_hex !== ours.lockingBytecodeHex) fail(`funding ${inputIndex} lock drift`)
        const srcTok = source.token
        const ourTok = ours.token
        if ((srcTok ? srcTok.category : undefined) !== (ourTok ? ourTok.category : undefined)) {
            fail(`funding ${inputIndex} token category drift`)
        }
        if ((srcTok ? BigInt(srcTok.amount) : 0n) !== (ourTok ? ourTok.amount : 0n)) {
            fail(`funding ${inputIndex} token amount drift`)
        }
    }

    /* ── 3. the covenant inputs arrive PREFILLED — never ours to sign ───── */
    const toSignSet = new Set(toSign)
    const covenantIndices = []
    for (let i = 0; i < tx.inputs.length; i += 1) {
        if (toSignSet.has(i)) continue
        if (tx.inputs[i].unlockingBytecode.length === 0) {
            fail(`covenant input ${i} has no prefilled scriptSig`)
        }
        covenantIndices.push(i)
    }

    /* ── 4. same-index recreation + the CMM (the live-chain invariants) ─── */
    for (const inputIndex of covenantIndices) {
        const output = tx.outputs[inputIndex]
        if (!output) fail(`no same-index output ${inputIndex} for covenant input`)
        const source = sources[inputIndex]

        if (binToHex(output.lockingBytecode) !== source.locking_script_hex) {
            fail(`pool at index ${inputIndex} not recreated at the same index (lock mismatch)`)
        }

        const inSats = BigInt(source.value)
        const inTokens = source.token ? BigInt(source.token.amount) : 0n
        const outSats = output.valueSatoshis
        const outTokens = output.token ? output.token.amount : 0n
        const inCategory = source.token ? source.token.category : null
        const outCategory = output.token ? binToHex(output.token.category) : null
        if (inCategory !== outCategory) fail(`pool at index ${inputIndex} token category changed`)

        /* THE RAW PRODUCT NEVER DECREASES (41/41 live-verified). */
        if (inTokens * inSats > outTokens * outSats) {
            fail(`CMM violated at index ${inputIndex}: pool product decreased (${inTokens}×${inSats} > ${outTokens}×${outSats})`)
        }
    }

    /* ── 5. the output whitelist + classification ───────────────────────── */
    const receiveLockHex = binToHex(receiveLockingBytecode)
    const changeLockHex = binToHex(changeLockingBytecode)
    const covenantIndexSet = new Set(covenantIndices)
    let feeOutputs = 0n
    const ourOutputs = []
    for (let j = 0; j < tx.outputs.length; j += 1) {
        if (covenantIndexSet.has(j)) continue /* a pool recreation (checked above) */

        const output = tx.outputs[j]
        const lockHex = binToHex(output.lockingBytecode)
        if (lockHex === receiveLockHex || lockHex === changeLockHex) {
            ourOutputs.push(output)
            continue
        }

        /* The only remaining legal output: the Router fee (exactly fee_sats,
         * only when charged, at most one). */
        if (routerFeeSats > 0n && output.valueSatoshis === routerFeeSats && !output.token) {
            feeOutputs += output.valueSatoshis
            continue
        }
        fail(`output ${j} is neither a pool recreation, our receive/change, nor the fee output`)
    }
    if (feeOutputs !== routerFeeSats) fail(`the fee outputs (${feeOutputs}) do not match the reported router fee (${routerFeeSats})`)

    /* ── 6. the bought-asset promise ────────────────────────────────────── */
    const boughtIsBch = request.buy === 'bch'
    const ourBchSats = ourOutputs.filter((o) => !o.token).reduce((sum, o) => sum + o.valueSatoshis, 0n)
    const ourTokenAmount = boughtIsBch
        ? 0n
        : ourOutputs.reduce((sum, o) => sum + (o.token && binToHex(o.token.category) === request.buy ? o.token.amount : 0n), 0n)

    const useFeeSats = BigInt(build.use_fee_sats ?? '0')
    /* The ACTUAL miner fee (totalIn − totalOut) — computed here for the
     * buy-promise; step 7 still pins it to the router-reported value and
     * the sat/B + base ceiling (a fee-inflating skim dies there). */
    const minerFeeSats = sources.reduce((sum, s) => sum + BigInt(s.value), 0n)
        - tx.outputs.reduce((sum, o) => sum + o.valueSatoshis, 0n)
    if (request.side === 'buy') {
        if (boughtIsBch) {
            /* token → BCH — TWO legitimate delivery shapes, both measured
             * against live builds: the live routed trade pays the miner
             * fee ON TOP (from the buyer's spare BCH inputs — proceeds
             * arrive ≥ the request, net of fees); a funding set with NO
             * spare BCH (the wallet's stable + carrier coins) has the
             * Router NET the miner fee from the bought BCH — the router
             * declares it in its own fields (expected_output −
             * miner_fee_sats == the delivered proceeds; measured live:
             * expected 10000 / fee 452 / delivered 9548). Accept either
             * shape: the promise holds if proceeds cover the request NET
             * of the charged fees, OR gross of the ACTUAL miner fee. */
            const proceedsNet = ourBchSats - routerFeeSats - affiliateFeeSats - useFeeSats
            if (proceedsNet < request.amount && proceedsNet + minerFeeSats < request.amount) {
                fail(`buy promise broken: proceeds ${proceedsNet} (miner fee ${minerFeeSats}) < ${request.amount}`)
            }
        } else if (ourTokenAmount < request.amount) {
            /* BCH → token: the bought-token output is unaffected by the
             * BCH-side fees ("charged on the BCH you spend, on top"). */
            fail(`buy promise broken: tokens ${ourTokenAmount} < ${request.amount}`)
        }
    } else if (request.minOutput !== undefined) {
        const proceeds = boughtIsBch ? ourBchSats - routerFeeSats - affiliateFeeSats - useFeeSats : ourTokenAmount
        if (proceeds < request.minOutput) {
            fail(`min_output violated: proceeds ${proceeds} < ${request.minOutput}`)
        }
    }

    /* ── 7. the miner fee: actual = reported, and inside the ceiling ────── */
    if (minerFeeSats < 0n) fail('outputs exceed inputs (negative miner fee)')
    if (BigInt(build.miner_fee_sats ?? '0') !== minerFeeSats) {
        fail(`miner fee drift: reported ${build.miner_fee_sats}, actual ${minerFeeSats}`)
    }
    const txSizeBytes = BigInt(build.unsigned_tx_hex.length / 2)
    const minerCeiling = max.maxMinerFeeSatPerB * txSizeBytes + max.minerFeeBaseSats
    if (minerFeeSats > minerCeiling) fail(`miner fee ${minerFeeSats} exceeds ceiling ${minerCeiling}`)

    /* ── 8. the Router fee ceiling (bps of the traded BCH value) ────────── */
    const tradedValueSats = request.side === 'sell' && request.sell === 'bch'
        ? request.amount
        : boughtIsBch
            ? request.amount
            : BigInt(build.route?.input_amount ?? '0')
    if (routerFeeSats * 10000n > max.maxRouterFeeBps * tradedValueSats) {
        fail(`router fee ${routerFeeSats} exceeds ${max.maxRouterFeeBps} bps of ${tradedValueSats}`)
    }

    /* ── 9. token conservation — a build cannot mint tokens ─────────────── */
    const inByCategory = new Map()
    for (const source of sources) {
        if (!source.token) continue
        inByCategory.set(source.token.category, (inByCategory.get(source.token.category) || 0n) + BigInt(source.token.amount))
    }
    const outByCategory = new Map()
    for (const output of tx.outputs) {
        if (!output.token) continue
        const category = binToHex(output.token.category)
        outByCategory.set(category, (outByCategory.get(category) || 0n) + output.token.amount)
    }
    for (const [category, outTotal] of outByCategory) {
        if (outTotal > (inByCategory.get(category) || 0n)) {
            fail(`token conservation violated for ${category.slice(0, 8)}…: outputs ${outTotal} > inputs ${inByCategory.get(category) || 0n}`)
        }
    }

    /* ── the covenant lock shape sanity (P2SH32 pools) ──────────────────── */
    for (const inputIndex of covenantIndices) {
        if (!sources[inputIndex].locking_script_hex.startsWith(COVENANT_LOCK_HEX_PREFIX)) {
            fail(`covenant input ${inputIndex} prevout is not a P2SH32 pool lock`)
        }
    }

    return {
        tx,
        sourceOutputs: toLibauthSourceOutputs(sources),
        inputsToSign: toSign,
        covenantIndices,
        minerFeeSats,
        routerFeeSats,
        ourBchSats,
        ourTokenAmount,
    }
}
