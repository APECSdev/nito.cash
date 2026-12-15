// apps/web/src/lib/cauldron/guanaco-build.js
//
// THE GUANACO CLIENT-SIDE SWAP BUILDER (G2) — there is NO Guanaco router:
// the wallet assembles the swap transaction ITSELF from the live pool set,
// then runs it through THE SAME verify-before-sign gate as the Cauldron
// Router builds (verify.js is provider-agnostic: it consumes the build
// shape). We are our own router here — fee_sats is always ZERO.
//
// THE LIVE ORACLES (both decoded from chain, both byte-measured):
//
// 1. THE SELL SHAPE — the live Guanaco swap a9fac41e… @ 981,733 (973 B,
//    5 in / 5 out): four pool covenants at inputs/outputs 0-3 (69-B bare
//    redeem pushes, 35-B P2SH32 re-locks, the token category preserved and
//    the fungible amount grown), then the buyer's funding input — a 1,000-
//    sat P2PKH token carrier carrying the WHOLE 520,389,660-unit coin with
//    a 100-B Schnorr unlock — and ONE BCH proceeds output at the buyer's
//    own address. NO change output, NO protocol fee output: the miner fee
//    (973 sats = EXACTLY 1 sat/B on the 973-B tx) came out of the coin's
//    carrier and the 27-sat leftover FOLDED into the proceeds.
//
// 2. THE BUY SHAPE + THE POOL MATH — our own accepted Cauldron Router
//    build a16b0155… (the T-D LEG 2, 2,164 B, 11 in / 12 out): the ten
//    pools each paid ONE token for a ceil'd fee'd sats price, e.g. pool 0:
//    take 1, pay 5,461 = ceil(1 × 3,811,106 / (0.997 × 700)) — and the
//    formula reproduces EVERY pool (5,461 / 5,455 / 5,465 / 5,461 / 5,466 /
//    5,462 / 5,456 / 5,457 / 5,464 / 5,467) with Σ pays = 54,614 sats —
//    the live spend EXACTLY. THE PER-POOL CONSTANT-PRODUCT FORM WITH THE
//    0.3% FEE-ON-INPUT, integer-safe both directions:
//      sell: payout_i  = floor(f × t_i × inS_i / (inT_i + f × t_i))
//      buy:  payment_i = ceil(take_i × inS_i / (f × (inT_i − take_i)))
//    Both are CMM-provable per pool: the sell payout sits BELOW the fee-less
//    product bound t×inS/(inT+t) (the product grows), and the buy payment
//    sits ABOVE the fee-less bound take×inS/(inT−take) (the product grows
//    from the pay side). The same fee'd price inverts the quote's haircut —
//    quote + build are one math.
//
// 3. THE ALLOCATION — equal price impact, largest-remainder integer split
//    (the live sell's token takes are uniform to 6 digits across pools;
//    the live buy drew exactly 1 token from each of the 10 pools holding
//    the largest shares). Weights ∝ the token reserves (the parity-optimal
//    split; CMM-safe for ANY pool composition — unbalanced pools just price
//    honestly per pool).
//
// THE FEE-LEVEL POLICY (the ONE G2 unknown, closed conservatively): live
// PUSD census 2026-12-15: 57 pools — 56 feeLevel NULL + ONE feeLevel 1
// (241M sats ≈ 0.5% of the TVL). Guanaco publishes NO tier table (no docs
// endpoint; the site carries no fee prose). V1 routes EXCLUSIVELY through
// feeLevel === null pools and fails closed otherwise — the CMM gate bounds
// any tier drift at spend time regardless (a tiered pool charging more
// simply grows its product more; our QUOTE would merely over-promise, which
// the buy-promise check refuses at verify). The tier table re-opens when a
// measured non-null sample exists.
//
// THE FEE SIZING — 1 sat/B, ceil (the live protocol's own builder sizing:
// 973 B → 973 sats), overridable per call; the verify gate's 25 sat/B +
// 500-sat ceiling still applies. The signature is FIXED-LENGTH (the 100-B
// P2PKH Schnorr unlock), so the placeholder pass yields the EXACT final
// size (the quantum-vault two-pass pattern — one pass here).

import { binToHex, encodeDataPush, encodeTransactionBCH, hexToBin } from '@bitauth/libauth'

import { addressToLockingBytecode } from '../bch/crypto.js'
import { GUANACO_LP_FEE_BPS, guanacoCovenantScriptSigHex } from './guanaco.js'
import { signFundingInput } from './swap.js'
import { verifySwapBuild } from './verify.js'

/* The live protocol fee sizing (a9fac41e: 973 B → 973 sats). */
export const GUANACO_MINER_FEE_SAT_PER_B = 1n

/* The live token-output carrier floor (the 1,000-sat carrier both live
   oracles use; 546 is below the token dust threshold). */
export const GUANACO_TOKEN_CARRIER_SATS = 1000n

/* The P2PKH dust floor (our BCH-side outputs). */
export const GUANACO_DUST_SATS = 546n

/* The fee factor (1 − LP bps/10000) — mirrors the quote's haircut. */
const FEE_FACTOR_NUM = 10000n - GUANACO_LP_FEE_BPS

/* The exact-length placeholder unlock: push(65-B sig+hashtype) ‖ push(33-B
 * key) — byte-identical in length to signFundingInput's output (1+65+1+33). */
const placeholderUnlock = () =>
    Uint8Array.from([
        ...encodeDataPush(new Uint8Array(65)),
        ...encodeDataPush(new Uint8Array(33)),
    ])

/**
 * Largest-remainder integer apportionment of `total` across `weights`
 * (the live allocation pattern: floors + the biggest fractions get the
 * leftover units; Σ result === total EXACTLY).
 * @param {bigint} total - the units to split (≥ 0).
 * @param {Array<bigint>} weights - the per-slot weights (> 0 each).
 * @returns {Array<bigint>} the integer shares, Σ === total.
 */
export function apportion(total, weights) {
    if (total < 0n) throw new Error('guanaco build: apportion of a negative total')
    if (weights.some((w) => w <= 0n)) throw new Error('guanaco build: apportion needs positive weights')

    const sum = weights.reduce((a, b) => a + b, 0n)

    /* The exact shares, scaled by 2^64 for the fractional ranking. */
    const SCALE = 2n ** 64n
    const exact = weights.map((w) => (w * total * SCALE) / sum)
    const floors = exact.map((x) => x / SCALE)

    let assigned = floors.reduce((a, b) => a + b, 0n)
    const remainder = total - assigned

    /* The leftover units go to the largest fractional remainders. */
    const order = exact
        .map((x, i) => ({ i, frac: x % SCALE }))
        .sort((a, b) => (a.frac > b.frac ? -1 : a.frac < b.frac ? 1 : a.i - b.i))
    const shares = [...floors]
    for (let k = 0; k < Number(remainder); k += 1) shares[order[k % order.length].i] += 1n

    return shares
}

/**
 * THE PER-POOL SELL PAYOUT — the fee'd constant-product price for a token
 * intake t, floored. CMM-provable: payout < t×inS/(inT+t) always (f < 1),
 * so the pool product never decreases.
 */
export const sellPayout = (inSats, inTokens, takeTokens) =>
    (FEE_FACTOR_NUM * takeTokens * inSats) / (inTokens * 10000n + FEE_FACTOR_NUM * takeTokens)

/**
 * THE PER-POOL BUY PAYMENT — the fee'd inverse, ceil'd. CMM-provable:
 * payment > take×inS/(inT−take) always, so the product grows from the pay
 * side. Reproduces the live LEG-2 router build pool-by-pool.
 */
export const buyPayment = (inSats, inTokens, takeTokens) => {
    if (inTokens <= takeTokens) throw new Error('guanaco build: a pool cannot pay out its whole token reserve')
    return (takeTokens * inSats * 10000n + FEE_FACTOR_NUM * (inTokens - takeTokens) - 1n)
        / (FEE_FACTOR_NUM * (inTokens - takeTokens))
}

/**
 * Select the routable pools — feeLevel null ONLY (the conservative v1
 * policy; the one tier-1 pool in the live PUSD set is excluded).
 * @param {Array<{satoshis:bigint, tokens:bigint, feeLevel:(number|null)}>} pools
 * @returns {Array} the null-tier pools (may be empty — the caller fails).
 */
export const routablePools = (pools) =>
    pools.filter((pool) => pool.feeLevel === null || pool.feeLevel === undefined)

/**
 * THE ROUTE POLICY — feeLevel-null pools, depth-sorted, ADAPTIVELY WIDE:
 * start with the deepest pool, add the next only while the trade exceeds
 * 1% of the running route depth (a micro-trade spread across deep pools
 * floors its per-pool takes to ZERO — measured: a 20,000-sat buy over the
 * LEG-2 pools' 3.8M+ sats reserves takes 0 tokens from every pool; the
 * single deepest pool takes 3). Multi-pool routing earns its tx-size fee
 * only for sizeable trades (the live a9fac41e's 4-pool + the router's
 * 10-pool routes were sizeable relative to THEIR depths).
 * @param {Array} pools - the raw /v1/pools fetch.
 * @param {bigint} tradeSats - the trade's BCH size (either direction).
 * @param {number} [maxPools=8] - the route width cap.
 * @returns {Array} the selected route (throws when under-guarded).
 */
export const selectGuanacoRoute = (pools, tradeSats, maxPools = 8) => {
    const routable = routablePools(pools)
    const sorted = [...routable].sort((a, b) =>
        (a.satoshis > b.satoshis ? -1 : a.satoshis < b.satoshis ? 1 : 0))

    if (sorted.length === 0) {
        throw new Error('guanaco route: no routable (feeLevel-null) pools')
    }

    /* The adaptive width: the deepest pool first; widen while the trade
     * is a meaningful (> 1%) fraction of the running depth. */
    const route = [sorted[0]]
    let depth = sorted[0].satoshis
    for (let i = 1; i < sorted.length && route.length < maxPools; i += 1) {
        if (tradeSats * 100n <= depth) break /* ≤ 1% of the running depth */
        route.push(sorted[i])
        depth += sorted[i].satoshis
    }

    if (depth < tradeSats * 100n) {
        throw new Error(`guanaco route: depth ${depth} < 100× the trade ${tradeSats}`)
    }
    return route
}

/**
 * THE SATS-DRIVEN BUY TAKE — the fee'd constant-product tokens-out for a
 * sats payment, floored. CMM-provable: take < inT×pay/(inS+pay) always.
 */
export const buyTakeFor = (inSats, inTokens, paySats) =>
    (inTokens * FEE_FACTOR_NUM * paySats) / (inSats * 10000n + FEE_FACTOR_NUM * paySats)

/**
 * THE ARRIVAL SOLVE — the minimal token sell whose Σ fee'd payouts reaches
 * an arrival target (the LEG 1/3 quote + build share this). Monotone in
 * the sell: a bounded binary search over the pooled reserves.
 * @returns {{sellTokens:bigint, payoutSats:bigint, takes:bigint[], pays:bigint[]}}
 */
export const solveSellForArrival = (pools, arrivalTarget) => {
    if (!Array.isArray(pools) || pools.length === 0) {
        throw new Error('guanaco solve: no pools to route through')
    }
    const weights = pools.map((pool) => pool.tokens)
    const totalTokens = weights.reduce((a, b) => a + b, 0n)
    const totalSats = pools.reduce((sum, pool) => sum + pool.satoshis, 0n)
    if (totalTokens <= 0n || totalSats <= 0n) {
        throw new Error('guanaco solve: the pools carry no reserves')
    }
    if (arrivalTarget <= 0n) {
        throw new Error('guanaco solve: the arrival target must be positive')
    }
    if (arrivalTarget >= totalSats) {
        throw new Error('guanaco solve: the arrival target exceeds the pools\' sats reserves')
    }

    let lo = 1n
    let hi = totalTokens - 1n
    let solved = null
    while (lo <= hi) {
        const mid = (lo + hi) / 2n
        const takes = apportion(mid, weights)
        const pays = pools.map((pool, i) => sellPayout(pool.satoshis, pool.tokens, takes[i]))
        const proceeds = pays.reduce((a, b) => a + b, 0n)
        if (proceeds >= arrivalTarget) {
            solved = { sellTokens: mid, payoutSats: proceeds, takes, pays }
            hi = mid - 1n
        } else {
            lo = mid + 1n
        }
    }
    if (!solved) {
        throw new Error('guanaco solve: no token sell reaches the arrival target within the reserves')
    }
    return solved
}

/**
 * Assemble the unsigned Guanaco swap in the Router's build shape — the
 * SAME object verifySwapBuild consumes. Fail-closed on every shape.
 *
 * Layout (the live oracles): pools at inputs/outputs 0..P-1 (same-index
 * recreation, the 69-B covenant unlock, the P2SH32 re-lock with the token
 * amount moved), our funding inputs after them (100-B placeholder unlocks
 * — the signer fills them), then our outputs.
 *
 * @param {object} input
 * @param {Array<{satoshis:bigint, tokens:bigint, category:string, lockingBytecode:string,
 *          owner:string, txid:string, vout:number, feeLevel:(number|null)}>} input.pools
 *        the LIVE routable pool set (feeLevel-null; routablePools() upstream).
 * @param {string} input.sell / input.buy - "bch" | a 64-hex category.
 * @param {bigint} input.amount - the units to trade OF THE SIDE ASSET:
 *        side "sell" → the tokens to sell (category side);
 *        side "buy"  → the target of the bought asset (LEG 2: the PUSD
 *        target; LEG 1/3: the BCH-arrival target).
 * @param {Array<{txid:string, vout:number, satoshis:bigint, lockingBytecodeHex:string,
 *          token?:{category:string, amount:bigint}}>} input.funding
 *        OUR UTXOs — side sell: ONE token coin + 0..N plain BCH fee coins;
 *        side buy: 1..N plain BCH coins. All P2PKH.
 * @param {string} input.receiveAddr - OUR CashAddr (bought tokens / token change).
 * @param {string} input.changeAddr - OUR CashAddr (BCH proceeds / BCH change).
 * @param {bigint} [input.feeSatPerB] - the miner fee rate (default 1 sat/B).
 * @returns {{build:object, quote:object}} the Router-shaped build + the quote.
 */
export function buildGuanacoSwap({
    pools,
    sell,
    buy,
    amount,
    side,
    funding,
    receiveAddr,
    changeAddr,
    feeSatPerB = GUANACO_MINER_FEE_SAT_PER_B,
}) {
    if (!Array.isArray(pools) || pools.length === 0) {
        throw new Error('guanaco build: no pools to route through')
    }
    if (pools.some((pool) => pool.feeLevel !== null && pool.feeLevel !== undefined)) {
        throw new Error('guanaco build: a non-null feeLevel pool is in the route (unsupported in v1)')
    }
    if (!Array.isArray(funding) || funding.length === 0) {
        throw new Error('guanaco build: no funding coins offered')
    }
    if (typeof receiveAddr !== 'string' || typeof changeAddr !== 'string') {
        throw new Error('guanaco build: receive/change addresses required')
    }

    const isBch = (asset) => asset === 'bch'
    const sellIsBch = isBch(sell)
    const buyIsBch = isBch(buy)
    if (sellIsBch === buyIsBch) {
        throw new Error('guanaco build: exactly one side must be BCH')
    }

    /* Split the funding: the (single) token coin + the plain BCH coins. */
    const tokenCoins = funding.filter((entry) => entry.token)
    const bchCoins = funding.filter((entry) => !entry.token)

    /* ── the per-pool trade ─────────────────────────────────────────── */
    const fundingSats = funding.reduce((sum, entry) => sum + entry.satoshis, 0n)
    const P = pools.length
    const weights = pools.map((pool) => pool.tokens)
    const totalTokens = weights.reduce((a, b) => a + b, 0n)
    const totalSats = pools.reduce((sum, pool) => sum + pool.satoshis, 0n)
    if (totalTokens <= 0n || totalSats <= 0n) {
        throw new Error('guanaco build: the pools carry no reserves')
    }

    /** per-pool (takeTokens, paySats) in OUR tx's terms */
    let takes
    let pays
    let traded = 0n /* the BCH that moves INTO the pools (the token-buy legs) */
    let payoutTokens = 0n
    let tokenChange = 0n

    /* THE SATS-DRIVEN state (the LEG-2 receipt shape): the trade budget
     * is re-derived inside the fee fixed point (the fee + the carrier +
     * the dust change reserve comes OFF the top). */
    let satsWeights = null
    let satsBudget = 0n
    const deriveSatsDriven = () => {
        pays = apportion(satsBudget, satsWeights) /* the sats INTO each pool */
        takes = pools.map((pool, i) => buyTakeFor(pool.satoshis, pool.tokens, pays[i]))
        payoutTokens = takes.reduce((a, b) => a + b, 0n)
        if (payoutTokens <= 0n) {
            throw new Error('guanaco build: the buy is too small for the route (zero tokens out)')
        }
        traded = satsBudget
    }

    const receiveLock = addressToLockingBytecode(receiveAddr)
    const changeLock = addressToLockingBytecode(changeAddr)

    if (side === 'sell' && !sellIsBch) {
        /* TOKEN → BCH: sell `amount` tokens across the pools. */
        const tokenCategory = sell
        if (tokenCoins.length !== 1) {
            throw new Error('guanaco build: the sell side needs exactly ONE token coin')
        }
        if (tokenCoins[0].token.category !== tokenCategory) {
            throw new Error('guanaco build: the funding token category does not match the sell asset')
        }
        if (tokenCoins[0].token.amount < amount) {
            throw new Error('guanaco build: the token coin is short of the sell amount')
        }
        if (amount <= 0n) {
            throw new Error('guanaco build: the sell amount must be positive')
        }
        if (amount >= totalTokens) {
            throw new Error('guanaco build: the sell exceeds the pools\' token reserves')
        }

        takes = apportion(amount, weights)
        pays = pools.map((pool, i) => sellPayout(pool.satoshis, pool.tokens, takes[i]))
        payoutTokens = 0n
        tokenChange = tokenCoins[0].token.amount - amount
    } else if (side === 'buy' && !buyIsBch) {
        /* BCH → TOKEN: buy `amount` tokens (the LEG-2 shape). */
        if (tokenCoins.length !== 0) {
            throw new Error('guanaco build: the token buy funds with plain BCH only')
        }
        if (amount <= 0n || amount >= totalTokens) {
            throw new Error('guanaco build: the token target exceeds the pools\' reserves')
        }

        takes = apportion(amount, weights)
        if (takes.some((t, i) => t >= pools[i].tokens)) {
            throw new Error('guanaco build: the target drains a pool (refusing the price singularity)')
        }
        pays = pools.map((pool, i) => buyPayment(pool.satoshis, pool.tokens, takes[i]))
        payoutTokens = amount
        tokenChange = 0n
    } else if (side === 'sell' && sellIsBch) {
        /* BCH → TOKEN, SATS-DRIVEN (the LEG-2 receipt shape): spend UP
         * TO `amount` sats — the trade budget is sized DOWN by the fee +
         * the 1,000-sat carrier + the dust change floor inside the fee
         * fixed point below (the first pass derives the fee for the
         * shape, the second sizes the trade to it — the fee is stable
         * across the trade's sats value, so the point converges). The
         * split: largest-remainder ∝ the sats reserves; the per-pool
         * fee'd take floored. */
        if (tokenCoins.length !== 0) {
            throw new Error('guanaco build: the sats-driven token buy funds with plain BCH only')
        }
        if (amount <= 0n) {
            throw new Error('guanaco build: the buy amount must be positive')
        }
        if (amount >= totalSats) {
            throw new Error('guanaco build: the buy exceeds the pools\' sats reserves')
        }

        satsWeights = pools.map((pool) => pool.satoshis)
        /* The initial budget reserves the carrier + the dust change floor;
           the fee comes off inside the fixed point below (the first pass
           learns the fee for the shape, the second sizes to it). */
        satsBudget = amount - GUANACO_TOKEN_CARRIER_SATS - GUANACO_DUST_SATS
        if (satsBudget <= 0n) {
            throw new Error('guanaco build: the sats-driven buy cannot cover the 1,000-sat carrier + the dust floor')
        }
        tokenChange = 0n
    } else if (side === 'buy' && buyIsBch) {
        /* TOKEN → BCH to a TARGET (the LEG 1/3 shape): solve the token
         * sell that delivers ≥ `amount` sats, then price it per pool. */
        const tokenCategory = sell
        if (tokenCoins.length !== 1) {
            throw new Error('guanaco build: the token→BCH target needs exactly ONE token coin')
        }
        if (tokenCoins[0].token.category !== tokenCategory) {
            throw new Error('guanaco build: the funding token category does not match the sell asset')
        }
        if (amount >= totalSats) {
            throw new Error('guanaco build: the BCH target exceeds the pools\' sats reserves')
        }

        /* THE ARRIVAL TARGET: `amount` is what must LAND at our address —
         * the payout must also cover the miner fee + the change carrier
         * net of the funding coins' own sats (the store's request arrives
         * padded by CAULDRON_SWAP_FEE_PAD_SATS; this covers the rest). */
        const arrivalBuffer = 2600n - (fundingSats < 2600n ? fundingSats : 2600n)
        const solveTarget = amount + (arrivalBuffer < 200n ? 200n : arrivalBuffer)

        /* The shared arrival solve (the binary search over the pooled
         * reserves — the quote + the build are one math). */
        const solved = solveSellForArrival(pools, solveTarget)
        if (tokenCoins[0].token.amount < solved.sellTokens) {
            throw new Error('guanaco build: the token coin is short of the solved sell amount')
        }

        takes = solved.takes
        pays = solved.pays
        payoutTokens = 0n
        tokenChange = tokenCoins[0].token.amount - solved.sellTokens
    } else {
        throw new Error('guanaco build: unsupported side/asset combination (sell-BCH is the router\'s job, not ours)')
    }

    /* THE SATS-DRIVEN first derivation (after the branch set the budget). */
    if (satsWeights) deriveSatsDriven()

    const poolPayoutSats = pays.reduce((a, b) => a + b, 0n)
    const tokensOut = (side === 'buy' && !buyIsBch) || (side === 'sell' && sellIsBch)
    if (tokensOut && !(side === 'sell' && sellIsBch)) traded = poolPayoutSats

    /* THE CMM BELT — the formulas provably satisfy the per-pool bound in
     * both directions (see the header); this asserts it so a future edit
     * can never ship a split the covenant would reject at spend time. */
    for (let i = 0; i < P; i += 1) {
        const pool = pools[i]
        const outTokens = tokensOut ? pool.tokens - takes[i] : pool.tokens + takes[i]
        const outSats = tokensOut ? pool.satoshis + pays[i] : pool.satoshis - pays[i]
        if (outTokens * outSats < pool.tokens * pool.satoshis) {
            throw new Error(`guanaco build: internal CMM violation at pool ${i} (report this)`)
        }
    }

    /* ── OUR legs: proceeds / token receive / change ─────────────────── */
    const tokenCategory = sellIsBch ? buy : sell

    /** outputs (ours) — assembled below with the fee folded in. */
    const assembleOutputs = (minerFeeSats) => {
        const ours = []

        if (tokensOut) {
            /* BCH → TOKEN (target- or sats-driven): pay the pools `traded`,
             * the bought tokens ride the 1,000-sat carrier at receiveAddr,
             * the BCH change at changeAddr (or folds into the carrier). */
            const leftover = fundingSats - traded - minerFeeSats
            if (leftover < GUANACO_TOKEN_CARRIER_SATS) {
                throw new Error('guanaco build: the BCH funding is short of the trade + fee + the 1,000-sat carrier')
            }
            let carrier = GUANACO_TOKEN_CARRIER_SATS
            let change = leftover - carrier
            if (change < GUANACO_DUST_SATS) {
                carrier += change /* the sub-dust fold rides the carrier */
                change = 0n
            }
            ours.push({
                lockingBytecode: receiveLock,
                valueSatoshis: carrier,
                token: { category: hexToBin(tokenCategory), amount: payoutTokens },
            })
            if (change > 0n) {
                ours.push({ lockingBytecode: changeLock, valueSatoshis: change })
            }
            return ours
        }

        /* The token→BCH legs (side sell, or the buy-to-BCH-target): ALL BCH
         * leftovers fold into the proceeds output (the live a9fac41e
         * pattern — no separate change output; the 27-sat carrier leftover
         * folded into the buyer's single output). */
        const proceeds = poolPayoutSats + fundingSats - minerFeeSats
        if (tokenChange > 0n) {
            /* Partial sell: the remainder rides its own carrier at
             * receiveAddr (the token conservation closes with it); a
             * sub-dust BCH residual folds into that carrier (the buy-side
             * fold mirrored). */
            const afterCarrier = proceeds - GUANACO_TOKEN_CARRIER_SATS
            if (afterCarrier < 0n) {
                throw new Error('guanaco build: the funding cannot carry the 1,000-sat token change carrier')
            }
            const fold = afterCarrier < GUANACO_DUST_SATS ? afterCarrier : 0n
            ours.push({
                lockingBytecode: receiveLock,
                valueSatoshis: GUANACO_TOKEN_CARRIER_SATS + fold,
                token: { category: hexToBin(tokenCategory), amount: tokenChange },
            })
            if (fold === 0n) {
                ours.push({ lockingBytecode: changeLock, valueSatoshis: afterCarrier })
            }
            return ours
        }
        if (proceeds < GUANACO_DUST_SATS) {
            throw new Error('guanaco build: the proceeds fall below the P2PKH dust floor')
        }
        ours.push({ lockingBytecode: changeLock, valueSatoshis: proceeds })
        return ours
    }

    /* ── the tx: pools 0..P-1, our funding after, pools out 0..P-1 ──── */
    const assembleTx = (minerFeeSats) => ({
        version: 2,
        locktime: 0,
        inputs: [
            ...pools.map((pool) => ({
                outpointTransactionHash: hexToBin(pool.txid),
                outpointIndex: pool.vout,
                sequenceNumber: 0xffffffff,
                unlockingBytecode: hexToBin(guanacoCovenantScriptSigHex(pool.owner)),
            })),
            ...funding.map((entry) => ({
                outpointTransactionHash: hexToBin(entry.txid),
                outpointIndex: entry.vout,
                sequenceNumber: 0xffffffff,
                unlockingBytecode: placeholderUnlock(),
            })),
        ],
        outputs: [
            ...pools.map((pool, i) => ({
                lockingBytecode: hexToBin(pool.lockingBytecode),
                valueSatoshis: tokensOut ? pool.satoshis + pays[i] : pool.satoshis - pays[i],
                token: {
                    category: hexToBin(pool.category),
                    amount: tokensOut ? pool.tokens - takes[i] : pool.tokens + takes[i],
                },
            })),
            ...assembleOutputs(minerFeeSats),
        ],
    })

    /* ── the exact-size fee fixed point (fixed-length signatures: the
     * placeholder pass IS the final size; re-check once after the fee
     * settles — a sats-value varint width flip would change it). */
    let minerFeeSats = 0n
    let tx = assembleTx(minerFeeSats)
    for (let pass = 0; pass < 4; pass += 1) {
        const sizeBytes = BigInt(binToHex(encodeTransactionBCH(tx)).length / 2)
        const nextFee = sizeBytes * feeSatPerB
        if (nextFee === minerFeeSats) break
        minerFeeSats = nextFee

        /* THE SATS-DRIVEN RE-TRADE: the budget comes down by the settled
         * fee (the carrier + the dust reserve came off up front; the fee
         * is stable across the trade's sats value, so the point
         * converges — the re-derive happens BEFORE the re-assembly so
         * the outputs are always funded). */
        if (satsWeights) {
            const nextBudget = amount
                - minerFeeSats - GUANACO_TOKEN_CARRIER_SATS - GUANACO_DUST_SATS
            if (nextBudget !== satsBudget) {
                if (nextBudget <= 0n) {
                    throw new Error('guanaco build: the sats-driven buy cannot cover the fee + the 1,000-sat carrier')
                }
                satsBudget = nextBudget
                deriveSatsDriven()
            }
        }

        tx = assembleTx(minerFeeSats)
    }

    /* THE ARRIVAL BELT (the LEG 1/3 promise): the BCH that lands at our
     * address — payout + the funding coins' sats − the fee − the change
     * carrier when a partial sell returns tokens — must reach the target.
     * The solve buffered for this; a miss here is a hard fail-closed. */
    if (side === 'buy' && buyIsBch) {
        const arrival = poolPayoutSats + fundingSats - minerFeeSats
            - (tokenChange > 0n ? GUANACO_TOKEN_CARRIER_SATS : 0n)
        if (arrival < amount) {
            throw new Error(`guanaco build: the solved arrival ${arrival} misses the target ${amount} (increase the pad)`)
        }
    }
    if (side === 'sell' && sellIsBch) {
        /* The sats-driven buy's promise: the token take must survive the
         * encoding EXACTLY (the outputs carry it verbatim). */
        if (payoutTokens <= 0n) {
            throw new Error('guanaco build: internal — the sats-driven take vanished')
        }
    }

    const unsignedTxHex = binToHex(encodeTransactionBCH(tx))

    /* The Router build shape (verify.js's contract), index-aligned. */
    const sourceOutputs = [
        ...pools.map((pool) => ({
            value: String(pool.satoshis),
            locking_script_hex: pool.lockingBytecode,
            token: { category: pool.category, amount: String(pool.tokens) },
        })),
        ...funding.map((entry) => ({
            value: String(entry.satoshis),
            locking_script_hex: entry.lockingBytecodeHex,
            ...(entry.token
                ? { token: { category: entry.token.category, amount: String(entry.token.amount) } }
                : {}),
        })),
    ]

    const build = {
        unsigned_tx_hex: unsignedTxHex,
        source_outputs: sourceOutputs,
        inputs_to_sign: funding.map((_, i) => P + i),
        fee_sats: '0',
        affiliate_fee_sats: '0',
        use_fee_sats: '0',
        miner_fee_sats: String(minerFeeSats),
        expected_output: String(tokensOut ? payoutTokens : poolPayoutSats),
        route: { input_amount: String(amount) },
        provider: 'guanaco',
    }

    const quote = {
        provider: 'guanaco',
        poolsUsed: P,
        totalPoolSats: totalSats,
        totalPoolTokens: totalTokens,
        takes,
        pays,
        payoutSats: poolPayoutSats,
        payoutTokens,
        tokenChange,
        tradedSats: tokensOut ? traded : 0n,
        minerFeeSats,
    }

    return { build, quote }
}

/**
 * THE FULL GUANACO SWAP PIPELINE — the performSwap mirror for the
 * client-side rail: build → THE SAME GATE → sign → broadcast. Fail-closed
 * end to end (a build that fails ANY verify check is never signed).
 *
 * @param {object} input - buildGuanacoSwap's params + the sign/broadcast seams:
 * @param {Uint8Array} input.privateKeyBytes / input.publicKeyBytes - the funding key.
 * @param {Function} input.broadcast - async (signedTxHex) => txid.
 * @param {Function} [input.fetchPools] - async (categoryHex) => pools (the
 *        fetchGuanacoPools seam; the store injects its own or the lib default).
 * @param {bigint} [input.minOutput] - side "sell": the slippage floor.
 * @param {object} [input.limits] - verify.js ceiling overrides.
 * @returns {Promise<{txid:string, signedTxHex:string, build:object, quote:object,
 *            minerFeeSats:bigint, ourBchSats:bigint, ourTokenAmount:bigint, expectedOutput:bigint}>}
 */
export const performGuanacoSwap = async ({
    pools,
    sell,
    buy,
    amount,
    side,
    minOutput,
    funding,
    receiveAddr,
    changeAddr,
    privateKeyBytes,
    publicKeyBytes,
    broadcast,
    feeSatPerB,
    limits,
}) => {
    if (typeof broadcast !== 'function') {
        throw new Error('guanaco swap: no broadcast seam provided')
    }

    const { build, quote } = buildGuanacoSwap({
        pools,
        sell,
        buy,
        amount,
        side,
        funding,
        receiveAddr,
        changeAddr,
        ...(feeSatPerB !== undefined ? { feeSatPerB } : {}),
    })

    /* THE SAME GATE (provider-agnostic — it consumes the build shape). */
    const verified = verifySwapBuild({
        build,
        request: { sell, buy, amount, side, ...(minOutput !== undefined ? { minOutput } : {}) },
        funding,
        receiveLockingBytecode: addressToLockingBytecode(receiveAddr),
        changeLockingBytecode: addressToLockingBytecode(changeAddr),
        limits,
    })

    for (const inputIndex of verified.inputsToSign) {
        await signFundingInput({
            transaction: verified.tx,
            sourceOutputs: verified.sourceOutputs,
            inputIndex,
            privateKey: privateKeyBytes,
            publicKey: publicKeyBytes,
        })
    }

    const signedTxHex = binToHex(encodeTransactionBCH(verified.tx))
    const txid = await broadcast(signedTxHex)

    return {
        txid,
        signedTxHex,
        build,
        quote,
        minerFeeSats: verified.minerFeeSats,
        routerFeeSats: verified.routerFeeSats,
        ourBchSats: verified.ourBchSats,
        ourTokenAmount: verified.ourTokenAmount,
        expectedOutput: BigInt(build.expected_output),
    }
}
