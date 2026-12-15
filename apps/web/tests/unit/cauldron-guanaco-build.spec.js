// apps/web/tests/unit/cauldron-guanaco-build.spec.js
//
// THE G2 BUILDER SPECS — every constant here is LIVE, decoded from chain
// (2026-12-15, our own Fulcrum fetch on the clean gate box):
//
// 1. THE SELL ORACLE — the live Guanaco swap a9fac41e… @ 981,733 (973 B,
//    5 in / 5 out): four pool covenants (owners + EXACT P2SH32 lockings),
//    the buyer's 1,000-sat token carrier carrying the whole 520,389,660
//    units, ONE 345,072,951-sat proceeds output, fee 973 = 1 sat/B exactly.
//
// 2. THE BUY ORACLE — our own accepted LEG-2 build a16b0155… (the T-D
//    receipt swap, 2,164 B, 11 in / 12 out): ten PUSD pools (the full
//    prevout/owner/locking set), the 60,000-sat funding, the bought 10
//    PUSD on the 1,000-sat carrier + the 2,215-sat change.
//
// THE PROOF STACK (per the §8 discipline): the builder's split → THE SAME
// verify.js GATE → signFundingInput → the BCH-2026 VM accepts EVERY input
// in BOTH standard modes. A client-built Guanaco swap is consensus-legal
// byte-for-byte — proven here before any live acceptance run.

import { describe, expect, it, vi } from 'vitest'

import {
    binToHex,
    createVirtualMachineBch2026,
    decodeTransaction,
    encodeTransactionBCH,
    hash256,
    hexToBin,
} from '@bitauth/libauth'

import {
    addressToLockingBytecode,
    derivePath,
    hdNodeFromEntropy,
    toCashAddress,
    toPrivateKeyBytes,
    toPublicKeyBytes,
} from '@/lib/bch/crypto.js'

import { guanacoRedeemHex } from '@/lib/cauldron/guanaco.js'
import {
    GUANACO_TOKEN_CARRIER_SATS,
    apportion,
    buildGuanacoSwap,
    buyPayment,
    buyTakeFor,
    performGuanacoSwap,
    routablePools,
    selectGuanacoRoute,
    sellPayout,
    solveSellForArrival,
} from '@/lib/cauldron/guanaco-build.js'

import { signFundingInput } from '@/lib/cauldron/swap.js'
import { verifySwapBuild } from '@/lib/cauldron/verify.js'

/* ─── THE LIVE SELL ORACLE (a9fac41e…, the 4-pool token→BCH swap) ─── */

const SELL_CATEGORY = '5e4a058f6593be30090ce6e03282ab0a85ad393275f246c2fb34fae15da017da'

/* [owner, inSats, inTokens, outSats, outTokens] — decoded from the chain. */
const SELL_HOPS = [
    ['57866644e0247e91ca2f9b9abf61a98d112440a5', 57482437698n, 86094138342n, 57261374922n, 86427513623n],
    ['c13f664ba008cdd34d8423da892f5af491b55309', 17588817918n, 26343596129n, 17521175816n, 26445604279n],
    ['4e45820ce7a9415266b5c2b83d2e94a7069ac55b', 8794360689n, 13171725768n, 8760539824n, 13222729562n],
    ['d0977a5ca78cc3c442b1afedf4c960d368487179', 5862890788n, 8781126042n, 5840343607n, 8815128477n],
]

/* The pools' EXACT P2SH32 lockings (the live re-locks, verbatim). */
const SELL_LOCKS = [
    'aa20bcc758cd7db3acd3e4a3190d4cf238598e9324504f668d670758d06b497b627287',
    'aa20d846d7e3bb8088f77b0f77415383ec5cfe15d674c30a91c5459b7ba632dc80fd87',
    'aa203d6b9fac402061e4037f327270342f5db827a8f42f6e72466e3c4a8fda9b512187',
    'aa207f72421b8c68831afb63a74b2bbef5ed74787c6943b901bf6f9c6ca459909a8a87',
]

const SELL_FUNDING_TOKENS = 520389660n /* the buyer's whole coin */
const SELL_PROCEEDS_SATS = 345072951n /* their single BCH output */
const SELL_MINER_FEE = 973n /* exactly 1 sat/B on the 973-B tx */

const SELL_POOLS = SELL_HOPS.map(([owner, satoshis, tokens], i) => ({
    category: SELL_CATEGORY,
    feeLevel: null,
    lockingBytecode: SELL_LOCKS[i],
    owner,
    satoshis,
    tokens,
    txid: '968dd81d25e9e7fd642304ebd443ea24ec445ffc89926671c034a6cab1bed662',
    vout: i,
}))

/* ─── THE LIVE BUY ORACLE (a16b0155…, OUR accepted T-D LEG-2 build) ─── */

const PUSD = '2469acc5afa4b10cb5b5c04afb89c3a3ffd61c5da9c01e26d00951cae2a02544'

/* [owner, inSats, inTokens] — the ten live pool prevouts. */
const BUY_HOPS = [
    ['57866644e0247e91ca2f9b9abf61a98d112440a5', 3811106n, 701n],
    ['b33c2156922920d3719cb87dbcff2f78ac957e20', 4453850n, 820n],
    ['3040469ea02f1696075146833ee57e80cdb1319a', 6020800n, 1106n],
    ['c982a61a3a418dc625bb986dd2bbda650bf31e50', 3451584n, 635n],
    ['bbe296a8b851379ad53d6785423500c3808e03a4', 4545207n, 835n],
    ['af7bef4def477aec235b9ae3f372f347192e784b', 5434904n, 999n],
    ['3410fe7cb078ea8d56e07e2137199f5736148c75', 3666477n, 675n],
    ['57866644e0247e91ca2f9b9abf61a98d112440a5', 2888672n, 532n],
    ['66634ee866ba1cdb25f4c4768871c3b89c686e2e', 6035648n, 1109n],
    ['3410fe7cb078ea8d56e07e2137199f5736148c75', 7434602n, 1365n],
]

/* The live router's per-pool sats payments (out − in, decoded). */
const BUY_LIVE_PAYS = [5461n, 5455n, 5465n, 5461n, 5466n, 5462n, 5456n, 5457n, 5464n, 5467n]
const BUY_LIVE_TOTAL = 54614n /* Σ — the live spend into the pools */

/* The pools' true prevouts (the live LEG-2 vin list): nine share the
   0cb45993… funding-era txid at vouts [1,3,7,10,15,16,21,24,25]; pool 9
   sits at ec82d407…:2. */
const BUY_VOUTS = [1, 3, 7, 10, 15, 16, 21, 24, 25]
const BUY_POOLS = BUY_HOPS.map(([owner, satoshis, tokens], i) => ({
    category: PUSD,
    feeLevel: null,
    lockingBytecode: `aa20${binToHex(hash256(hexToBin(guanacoRedeemHex(owner))))}87`,
    owner,
    satoshis,
    tokens,
    txid: i === 9
        ? 'ec82d40708ce5004754f0506d7ad5c84565e09acf32769a0c9ac98dabbaad9a6'
        : '0cb459930769122e4768c18c55e31a108c3240d2fbbf3af62d9e83ab867bc200',
    vout: i === 9 ? 2 : BUY_VOUTS[i],
}))

/* The pools' EXACT P2SH32 lockings, verbatim from the live LEG-2 outputs. */
const BUY_LIVE_LOCKS = [
    'aa20bcc758cd7db3acd3e4a3190d4cf238598e9324504f668d670758d06b497b627287',
    'aa20fada6f27cadc60380c66b088001a414b5d03cd7bf4d78ef1cb6471af0d8f110f87',
    'aa205f512c55232db54ada39a304edbd1470b8e98647164ded07080bffd2fc1738bd87',
    'aa201d8b0ecbcbfa208fd2f02cc0ea44616ce8c05f7d73230613cdf87bdf93192c4787',
    'aa2082e5e00bdf3df135b2fd210a3a95876b2be4091881f94355480db45c4b74777b87',
    'aa208bb9d9cf03ca1a61aee5d93832d8aa8a32a71942f56d219d9715d6d98c76dd6487',
    'aa203d14337e4adef3396b1a167f4c5a0c87854ef12cdc10d6070ff9b84d504aae3187',
    'aa20bcc758cd7db3acd3e4a3190d4cf238598e9324504f668d670758d06b497b627287',
    'aa207f52e01101c77ecf2f94be67567a42659f0f55b90f23789db332445f8ec07f0387',
    'aa203d14337e4adef3396b1a167f4c5a0c87854ef12cdc10d6070ff9b84d504aae3187',
]

/* ─── the test identities (the cauldron-verify.spec house pattern) ─── */

const walletNode = derivePath(hdNodeFromEntropy('ab'.repeat(32)), "m/44'/145'/0'/0/0")
const walletAddr = toCashAddress(walletNode)
const otherNode = derivePath(hdNodeFromEntropy('cd'.repeat(32)), "m/44'/145'/0'/0/0")
const otherAddr = toCashAddress(otherNode)

const keysOf = (node) => ({
    privateKeyBytes: toPrivateKeyBytes(node),
    publicKeyBytes: toPublicKeyBytes(node),
})

const p2pkhLockHex = (addr) => binToHex(addressToLockingBytecode(addr))

/* THE VM GATE (the §8 discipline): every input, BOTH standard modes. */
const vmVerifyAll = async (signedTxHex, sourceOutputs) => {
    const tx = decodeTransaction(hexToBin(signedTxHex))
    if (typeof tx === 'string') throw new Error(tx)
    for (const inputIndex of tx.inputs.keys()) {
        for (const standard of [true, false]) {
            const ok = createVirtualMachineBch2026(standard).verify({
                transaction: tx,
                sourceOutputs,
                inputIndex,
            })
            if (!ok) return { ok: false, inputIndex, standard }
        }
    }
    return { ok: true }
}

/* ───────────────────────────────────────────────────────────────────── */

describe('lib/cauldron/guanaco-build — the live oracles', () => {
    it('the redeem hashes to the LIVE P2SH32 lockings (the pool identity)', () => {
        /* The P2SH32 relation: hash256(redeem) == the lock's 32 bytes —
           proven against BOTH live oracles' verbatim lockings. */
        for (const [i, [owner]] of SELL_HOPS.entries()) {
            const lock = `aa20${binToHex(hash256(hexToBin(guanacoRedeemHex(owner))))}87`
            expect(lock).toBe(SELL_LOCKS[i])
        }
        for (const [i, [owner]] of BUY_HOPS.entries()) {
            const lock = `aa20${binToHex(hash256(hexToBin(guanacoRedeemHex(owner))))}87`
            expect(lock).toBe(BUY_LIVE_LOCKS[i])
        }
    })

    it('the live sell splits uniformly across the pools (the equal-impact route)', () => {
        const takes = SELL_HOPS.map(([, , inT, , outT]) => outT - inT)
        const fractions = SELL_HOPS.map(([, , inT, , outT], i) => Number(outT) / Number(inT))
        for (const f of fractions) {
            expect(Math.abs(f - fractions[0])).toBeLessThan(0.001) /* ±0.1%: integer rounding */
        }
        expect(takes.reduce((a, b) => a + b, 0n)).toBe(SELL_FUNDING_TOKENS)
    })

    it('the live buy drew ONE token from each pool (the largest-remainder allocation)', () => {
        /* Our apportion reproduces the live router's allocation for the
           LEG-2 shape exactly: 10 across the ten pools' weights. */
        const weights = BUY_HOPS.map(([, , inT]) => inT)
        const takes = apportion(10n, weights)
        expect(takes).toEqual([1n, 1n, 1n, 1n, 1n, 1n, 1n, 1n, 1n, 1n])
    })
})

describe('lib/cauldron/guanaco-build — apportion (the integer split)', () => {
    it('sums EXACTLY to the total (floors + the largest remainders)', () => {
        expect(apportion(10n, [701n, 820n, 1106n, 635n, 835n, 999n, 675n, 532n, 1109n, 1365n]))
            .toEqual([1n, 1n, 1n, 1n, 1n, 1n, 1n, 1n, 1n, 1n])
        expect(apportion(0n, [5n, 3n])).toEqual([0n, 0n])
        expect(apportion(7n, [1n, 1n, 1n])).toEqual([3n, 2n, 2n]) /* the tie-break by index */
        expect(apportion(100n, [1n, 3n]).reduce((a, b) => a + b, 0n)).toBe(100n)
    })

    it('is deterministic and fail-closed on bad weights', () => {
        expect(apportion(5n, [2n, 3n])).toEqual(apportion(5n, [2n, 3n]))
        expect(() => apportion(1n, [0n])).toThrow()
        expect(() => apportion(-1n, [2n])).toThrow()
    })
})

describe('lib/cauldron/guanaco-build — the per-pool price math (live-pinned)', () => {
    it('sellPayout prices the live a9fac41e hops within the rounding band', () => {
        for (const [, inS, inT, outS, outT] of SELL_HOPS) {
            const liveTake = outT - inT
            const livePay = inS - outS
            const ours = sellPayout(inS, inT, liveTake)
            /* Our fee'd constant-product price vs the live router's: within
               0.1% per pool (measured: ours pays ≤ +568 sats MORE — the
               live router's fee sits a hair above 0.3%; both CMM-legal). */
            const band = livePay / 1000n
            expect(ours >= livePay - band && ours <= livePay + band).toBe(true)
        }
    })

    it('buyPayment prices the live LEG-2 pools (the fee\'d inverse, ceil\'d)', () => {
        /* Measured: pool-by-pool within +1 sat of the live router, total
           54,618 vs the live 54,614 (+4 sats — our ceil rounding). */
        for (const [i, [, inS, inT]] of BUY_HOPS.entries()) {
            const ours = buyPayment(inS, inT, 1n)
            expect(ours - BUY_LIVE_PAYS[i]).toBeLessThanOrEqual(1n)
            expect(ours).toBeGreaterThanOrEqual(BUY_LIVE_PAYS[i])
        }
        const total = BUY_HOPS.reduce(
            (sum, [, inS, inT]) => sum + buyPayment(inS, inT, 1n),
            0n,
        )
        expect(total - BUY_LIVE_TOTAL).toBeLessThanOrEqual(5n)
    })

    it('both directions satisfy the CMM bound mathematically (any take)', () => {
        /* sell: payout < t×inS/(inT+t) — the fee-less product bound. */
        const inS = 1000000n
        const inT = 700n
        for (const t of [1n, 10n, 100n, 349n]) {
            const p = sellPayout(inS, inT, t)
            const bound = (t * inS) / (inT + t)
            expect(p).toBeLessThanOrEqual(bound)
            expect((inT + t) * (inS - p)).toBeGreaterThanOrEqual(inT * inS)
        }
        /* buy: payment > take×inS/(inT−take). */
        for (const take of [1n, 10n, 100n, 349n]) {
            const pay = buyPayment(inS, inT, take)
            const bound = (take * inS) / (inT - take)
            expect(pay).toBeGreaterThan(bound)
            expect((inT - take) * (inS + pay)).toBeGreaterThanOrEqual(inT * inS)
        }
        expect(() => buyPayment(inS, inT, 700n)).toThrow() /* the singularity */
    })
})

describe('lib/cauldron/guanaco-build — buildGuanacoSwap: THE SELL SHAPE (the a9fac41e mirror)', () => {
    /* The buyer's whole-coin sell over the four live pools. */
    const funding = [{
        txid: 'bf79e42f1888d45bf571678ba0a884bfd586cb85d1dccf981a3968791ff36977',
        vout: 8,
        satoshis: 1000n,
        lockingBytecodeHex: p2pkhLockHex(walletAddr),
        token: { category: SELL_CATEGORY, amount: SELL_FUNDING_TOKENS },
    }]

    const buildIt = () => buildGuanacoSwap({
        pools: SELL_POOLS,
        sell: SELL_CATEGORY,
        buy: 'bch',
        amount: SELL_FUNDING_TOKENS,
        side: 'sell',
        funding,
        receiveAddr: walletAddr,
        changeAddr: walletAddr,
    })

    it('reproduces the live shape: 4+1 in, 4+1 out, no change output, 1 sat/B', () => {
        const { build, quote } = buildIt()

        const tx = decodeTransaction(hexToBin(build.unsigned_tx_hex))
        if (typeof tx === 'string') throw new Error(tx)

        expect(tx.inputs).toHaveLength(5)
        expect(tx.outputs).toHaveLength(5) /* the live a9fac41e: 5 out, no change */

        /* The pool re-locks: same-index, the exact live lockings + the grown
           token amounts (each within the rounding band of the live takes). */
        for (const [i, [, inS, inT, outS, outT]] of SELL_HOPS.entries()) {
            expect(binToHex(tx.outputs[i].lockingBytecode)).toBe(SELL_LOCKS[i])
            expect(tx.outputs[i].token.category && binToHex(tx.outputs[i].token.category)).toBe(SELL_CATEGORY)
            const take = tx.outputs[i].token.amount - inT
            expect(Number(take - (outT - inT))).toBeLessThanOrEqual(2)
            expect(tx.outputs[i].valueSatoshis).toBeGreaterThan(0n)
            /* The CMM holds per pool (the belt asserted + the gate re-checks). */
            expect(tx.outputs[i].token.amount * tx.outputs[i].valueSatoshis).toBeGreaterThanOrEqual(inT * inS)
        }

        /* The single proceeds output at our address: the pools' payout + the
           1,000-sat carrier − the fee (the live fold pattern). */
        const proceeds = tx.outputs[4]
        expect(binToHex(proceeds.lockingBytecode)).toBe(p2pkhLockHex(walletAddr))
        expect(proceeds.valueSatoshis).toBe(quote.payoutSats + 1000n - BigInt(build.miner_fee_sats))
        expect(proceeds.valueSatoshis).toBeGreaterThanOrEqual(SELL_PROCEEDS_SATS - 1000n)

        /* The fee: EXACTLY 1 sat/B on the encoded size (the live protocol's
           own sizing — 973 sats on the 973-B live tx). */
        const size = BigInt(build.unsigned_tx_hex.length / 2)
        expect(BigInt(build.miner_fee_sats)).toBe(size)
        expect(size).toBe(973n) /* byte-identical size to the live swap */

        /* The covenant unlocks are the prefilled 69-B bare pushes. */
        for (const [i, input] of tx.inputs.slice(0, 4).entries()) {
            expect(binToHex(input.unlockingBytecode))
                .toBe(`44${guanacoRedeemHex(SELL_HOPS[i][0])}`)
        }

        /* The Router build shape for the gate. */
        expect(build.inputs_to_sign).toEqual([4])
        expect(build.fee_sats).toBe('0')
        expect(build.source_outputs).toHaveLength(5)
        expect(build.provider).toBe('guanaco')
    })

    it('THE GATE accepts the build — then the SIGNED tx passes the BCH-2026 VM, every input, both modes', async () => {
        const { build } = buildIt()

        const verified = verifySwapBuild({
            build,
            request: { sell: SELL_CATEGORY, buy: 'bch', amount: SELL_FUNDING_TOKENS, side: 'sell' },
            funding,
            receiveLockingBytecode: addressToLockingBytecode(walletAddr),
            changeLockingBytecode: addressToLockingBytecode(walletAddr),
        })

        expect(verified.covenantIndices).toEqual([0, 1, 2, 3])
        expect(verified.inputsToSign).toEqual([4])
        expect(verified.routerFeeSats).toBe(0n)

        /* Sign our funding input (the covenant scriptSigs stay untouched). */
        const keys = keysOf(walletNode)
        await signFundingInput({
            transaction: verified.tx,
            sourceOutputs: verified.sourceOutputs,
            inputIndex: 4,
            privateKey: keys.privateKeyBytes,
            publicKey: keys.publicKeyBytes,
        })

        /* THE §8 VM GATE — a client-built Guanaco swap is consensus-legal
           byte-for-byte (the live covenant accepts our splits). */
        const signedHex = binToHex(encodeTransactionBCH(verified.tx))
        const vm = await vmVerifyAll(signedHex, verified.sourceOutputs)
        expect(vm).toEqual({ ok: true })

        /* The signed unlock is the canonical 100-B P2PKH Schnorr shape. */
        const tx = decodeTransaction(hexToBin(signedHex))
        expect(tx.inputs[4].unlockingBytecode.length).toBe(100)
    })
})

describe('lib/cauldron/guanaco-build — buildGuanacoSwap: THE BUY SHAPE (the LEG-2 mirror)', () => {
    /* The 60,000-sat funding coin buying 10 PUSD across the ten live pools. */
    const funding = [{
        txid: '412e68742916d4c6ee8414cdff14b1675965cdc92972a4b770c61b69d341fd1a',
        vout: 0,
        satoshis: 60000n,
        lockingBytecodeHex: p2pkhLockHex(walletAddr),
    }]

    const buildIt = () => buildGuanacoSwap({
        pools: BUY_POOLS,
        sell: 'bch',
        buy: PUSD,
        amount: 10n,
        side: 'buy',
        funding,
        receiveAddr: walletAddr,
        changeAddr: otherAddr,
    })

    it('reproduces the live LEG-2 shape: 1-from-each allocation, the carrier + change outputs', () => {
        const { build, quote } = buildIt()

        const tx = decodeTransaction(hexToBin(build.unsigned_tx_hex))
        if (typeof tx === 'string') throw new Error(tx)

        expect(tx.inputs).toHaveLength(11) /* 10 pools + our funding */
        expect(tx.outputs).toHaveLength(12) /* 10 re-locks + receive + change */

        /* The allocation: exactly ONE token from each pool (the live
           router's own split), each pool paid the fee'd price. */
        for (const [i, [, inS, inT]] of BUY_HOPS.entries()) {
            expect(tx.outputs[i].token.amount).toBe(inT - 1n)
            const pay = tx.outputs[i].valueSatoshis - inS
            expect(Number(pay - BUY_LIVE_PAYS[i])).toBeLessThanOrEqual(3)
            expect(pay).toBeGreaterThanOrEqual(1n)
        }
        expect(quote.takes).toEqual([1n, 1n, 1n, 1n, 1n, 1n, 1n, 1n, 1n, 1n])

        /* The bought tokens ride the 1,000-sat carrier at our address. */
        const receive = tx.outputs[10]
        expect(receive.valueSatoshis).toBe(GUANACO_TOKEN_CARRIER_SATS)
        expect(receive.token.amount).toBe(10n)
        expect(binToHex(receive.token.category)).toBe(PUSD)
        expect(binToHex(receive.lockingBytecode)).toBe(p2pkhLockHex(walletAddr))

        /* The BCH change at the change address (≥ dust, the live 2,215
           shape): 60,000 − traded − 1,000 − fee. */
        const change = tx.outputs[11]
        expect(binToHex(change.lockingBytecode)).toBe(p2pkhLockHex(otherAddr))
        expect(change.valueSatoshis).toBe(60000n - quote.tradedSats - 1000n - BigInt(build.miner_fee_sats))
        expect(change.valueSatoshis).toBeGreaterThanOrEqual(546n)

        /* The traded total is the live spend + the rounding band. */
        expect(Number(quote.tradedSats - BUY_LIVE_TOTAL)).toBeLessThanOrEqual(5)
        expect(Number(build.miner_fee_sats)).toBe(build.unsigned_tx_hex.length / 2) /* 1 sat/B */
    })

    it('THE GATE + THE VM accept the buy shape too (the LEG-2 pools)', async () => {
        const { build } = buildIt()

        const verified = verifySwapBuild({
            build,
            request: { sell: 'bch', buy: PUSD, amount: 10n, side: 'buy' },
            funding,
            receiveLockingBytecode: addressToLockingBytecode(walletAddr),
            changeLockingBytecode: addressToLockingBytecode(otherAddr),
        })

        expect(verified.inputsToSign).toEqual([10])
        expect(verified.ourTokenAmount).toBe(10n) /* the buy promise: exact */

        const keys = keysOf(walletNode)
        await signFundingInput({
            transaction: verified.tx,
            sourceOutputs: verified.sourceOutputs,
            inputIndex: 10,
            privateKey: keys.privateKeyBytes,
            publicKey: keys.publicKeyBytes,
        })

        const signedHex = binToHex(encodeTransactionBCH(verified.tx))
        expect(await vmVerifyAll(signedHex, verified.sourceOutputs)).toEqual({ ok: true })
    })
})

describe('lib/cauldron/guanaco-build — the LEG 1/3 solve (token→BCH to a target)', () => {
    it('solves the MINIMAL sell reaching the target, change closes, promise holds', () => {
        /* A 20,000-sat target across the four live sell pools. */
        const funding = [{
            txid: 'aa'.repeat(32),
            vout: 0,
            satoshis: 1000n,
            lockingBytecodeHex: p2pkhLockHex(walletAddr),
            token: { category: SELL_CATEGORY, amount: SELL_FUNDING_TOKENS },
        }]

        const { build, quote } = buildGuanacoSwap({
            pools: SELL_POOLS,
            sell: SELL_CATEGORY,
            buy: 'bch',
            amount: 20000n,
            side: 'buy',
            funding,
            receiveAddr: walletAddr,
            changeAddr: walletAddr,
        })

        /* The proceeds (pools' payout + the coin's leftover sats − fee)
           reach the target — the gate's buy promise enforces it again.
           The token change output sits first (outputs[4]); the BCH proceeds
           follow at outputs[5] (the change lock, tokenless). */
        const tx = decodeTransaction(hexToBin(build.unsigned_tx_hex))
        const proceeds = tx.outputs[5]
        expect(binToHex(proceeds.lockingBytecode)).toBe(p2pkhLockHex(walletAddr))
        expect(proceeds.token).toBeUndefined()
        expect(proceeds.valueSatoshis).toBeGreaterThanOrEqual(20000n)

        /* The token change output closes the conservation (a partial sell).
           The pool re-locks carry the same category — select by OUR lock. */
        const change = tx.outputs.find(
            (o) => o.token && binToHex(o.lockingBytecode) === p2pkhLockHex(walletAddr),
        )
        expect(change).toBeTruthy()
        expect(change.token.amount).toBe(SELL_FUNDING_TOKENS - quote.takes.reduce((a, b) => a + b, 0n))

        /* The gate accepts it. */
        const verified = verifySwapBuild({
            build,
            request: { sell: SELL_CATEGORY, buy: 'bch', amount: 20000n, side: 'buy' },
            funding,
            receiveLockingBytecode: addressToLockingBytecode(walletAddr),
            changeLockingBytecode: addressToLockingBytecode(walletAddr),
        })
        expect(verified.ourBchSats).toBeGreaterThanOrEqual(20000n)
    })
})

describe('lib/cauldron/guanaco-build — performGuanacoSwap (the full pipeline)', () => {
    it('build → gate → sign → broadcast through the seam', async () => {
        const funding = [{
            txid: '412e68742916d4c6ee8414cdff14b1675965cdc92972a4b770c61b69d341fd1a',
            vout: 0,
            satoshis: 60000n,
            lockingBytecodeHex: p2pkhLockHex(walletAddr),
        }]
        const broadcast = vi.fn(async (hex) => {
            /* A well-formed signed hex reaches the seam. */
            expect(typeof hex === 'string' && hex.length > 100).toBe(true)
            return 'deadbeef'
        })

        const keys = keysOf(walletNode)
        const result = await performGuanacoSwap({
            pools: BUY_POOLS,
            sell: 'bch',
            buy: PUSD,
            amount: 10n,
            side: 'buy',
            funding,
            receiveAddr: walletAddr,
            changeAddr: otherAddr,
            privateKeyBytes: keys.privateKeyBytes,
            publicKeyBytes: keys.publicKeyBytes,
            broadcast,
        })

        expect(broadcast).toHaveBeenCalledTimes(1)
        expect(result.txid).toBe('deadbeef')
        expect(result.ourTokenAmount).toBe(10n)
        expect(result.routerFeeSats).toBe(0n)
        expect(result.quote.provider).toBe('guanaco')
    })

    it('fails closed without a broadcast seam', async () => {
        await expect(performGuanacoSwap({
            pools: BUY_POOLS,
            sell: 'bch',
            buy: PUSD,
            amount: 10n,
            side: 'buy',
            funding: [{ txid: 'aa'.repeat(32), vout: 0, satoshis: 60000n, lockingBytecodeHex: p2pkhLockHex(walletAddr) }],
            receiveAddr: walletAddr,
            changeAddr: otherAddr,
            privateKeyBytes: new Uint8Array(32),
            publicKeyBytes: new Uint8Array(33),
        })).rejects.toThrow('broadcast seam')
    })
})

describe('lib/cauldron/guanaco-build — the adaptive route + the shared solve', () => {
    it('selectGuanacoRoute: a micro-trade takes the SINGLE deepest pool; sizeable trades widen', () => {
        /* Micro: 20,000 sats vs the 7.4M-sat deepest pool — ≪ 1%: ONE pool. */
        const micro = selectGuanacoRoute(BUY_POOLS, 20000n)
        expect(micro).toEqual([BUY_POOLS[9]]) /* the deepest (7,434,602) */

        /* Sizeable: 200k sats vs the 7.4M deepest — widens until the
           trade is ≤ 1% of the running depth (4 pools of the 10). */
        const big = selectGuanacoRoute(BUY_POOLS, 200000n)
        expect(big.length).toBe(4)
        const depth = big.reduce((t, p) => t + p.satoshis, 0n)
        expect(200000n * 100n).toBeLessThanOrEqual(depth)
        expect(big[0].satoshis).toBeGreaterThanOrEqual(big[1].satoshis) /* depth-sorted */

        /* The tier exclusion + the guards. */
        expect(selectGuanacoRoute([{ ...BUY_POOLS[0], feeLevel: 1 }, BUY_POOLS[1]], 1000n))
            .toEqual([BUY_POOLS[1]])
        expect(() => selectGuanacoRoute([], 1000n)).toThrow('no routable')
        expect(() => selectGuanacoRoute(BUY_POOLS, 5000000000000n)).toThrow('100×')
    })

    it('solveSellForArrival: the minimal sell reaching the target (monotone + exact)', () => {
        /* Over the live LEG-2 pool 0: reaching 42,600 sats costs 8 units
           (m=7 pays 37,572 < target; m=8 pays 42,880 ≥). */
        const solved = solveSellForArrival([BUY_POOLS[0]], 42600n)
        expect(solved.sellTokens).toBe(8n)
        expect(solved.payoutSats).toBeGreaterThanOrEqual(42600n)

        /* The minimality: one less token falls short. */
        const lower = sellPayout(BUY_POOLS[0].satoshis, BUY_POOLS[0].tokens, 7n)
        expect(lower).toBeLessThan(42600n)

        /* Fail-closed: bad targets, no pools. */
        expect(() => solveSellForArrival([], 100n)).toThrow('no pools')
        expect(() => solveSellForArrival([BUY_POOLS[0]], 0n)).toThrow('positive')
        expect(() => solveSellForArrival([BUY_POOLS[0]], 4000000n)).toThrow('reserves')
    })

    it('buyTakeFor: the CMM-safe floor (the live pool-0 shape)', () => {
        /* The sats-driven take for 20,000 sats into pool 0: 3.65 → 3. */
        expect(buyTakeFor(3811106n, 701n, 20000n)).toBe(3n)

        /* Always under the fee-less bound (the product grows). */
        for (const pay of [1000n, 20000n, 500000n]) {
            const take = buyTakeFor(3811106n, 701n, pay)
            expect(take).toBeLessThanOrEqual((701n * pay) / (3811106n + pay))
        }
    })
})

describe('lib/cauldron/guanaco-build — THE SATS-DRIVEN BUY (the LEG-2 receipt shape)', () => {
    const funding = [{
        txid: 'aa'.repeat(32),
        vout: 0,
        satoshis: 20000n,
        lockingBytecodeHex: p2pkhLockHex(walletAddr),
    }]

    it('spends UP TO the receipt: the fee + the carrier + the dust reserve come off the top', () => {
        const { build, quote } = buildGuanacoSwap({
            pools: [BUY_POOLS[0]],
            sell: 'bch',
            buy: PUSD,
            amount: 20000n,
            side: 'sell',
            funding,
            receiveAddr: walletAddr,
            changeAddr: otherAddr,
        })

        /* The trade: the budget = 20,000 − the fee − 1,000 − 546; the take
           is 3 base units of pool 0 (the floor of the fee'd take). */
        const fee = BigInt(build.miner_fee_sats)
        expect(quote.tradedSats).toBe(20000n - fee - 1000n - 546n)
        expect(quote.payoutTokens).toBe(3n)

        /* The outputs: the re-lock (sats grown, tokens shrunk by 3), the
         * bought 3 units on the 1,000-sat carrier, the ≥ dust change. */
        const tx = decodeTransaction(hexToBin(build.unsigned_tx_hex))
        expect(tx.outputs).toHaveLength(3)
        expect(tx.outputs[0].token.amount).toBe(BUY_POOLS[0].tokens - 3n)
        expect(tx.outputs[0].valueSatoshis).toBe(BUY_POOLS[0].satoshis + quote.tradedSats)
        expect(tx.outputs[1].token.amount).toBe(3n)
        expect(tx.outputs[1].valueSatoshis).toBe(1000n)
        expect(tx.outputs[2].valueSatoshis).toBe(20000n - quote.tradedSats - fee - 1000n)

        /* THE GATE accepts the build (side 'sell' + the minOutput floor). */
        const verified = verifySwapBuild({
            build,
            request: { sell: 'bch', buy: PUSD, amount: 20000n, side: 'sell', minOutput: 3n },
            funding,
            receiveLockingBytecode: addressToLockingBytecode(walletAddr),
            changeLockingBytecode: addressToLockingBytecode(otherAddr),
        })
        expect(verified.ourTokenAmount).toBe(3n)
    })

    it('a micro-trade spread across deep pools fails closed (the zero-take truth)', () => {
        /* 8,000 sats across the FOUR live LEG-2 pools: every per-pool
           share (~1,300–2,200 sats) sits below the ~5,440-sat token
           price → every take floors to ZERO — the honest refusal (the
           adaptive route exists precisely to keep micro-trades on ONE
           pool). */
        expect(() => buildGuanacoSwap({
            pools: BUY_POOLS.slice(0, 4),
            sell: 'bch',
            buy: PUSD,
            amount: 8000n,
            side: 'sell',
            funding: [{ ...funding[0], satoshis: 8000n }],
            receiveAddr: walletAddr,
            changeAddr: otherAddr,
        })).toThrow('zero tokens out')
    })

    it('refuses a sats-buy that cannot cover the fee + the carrier', () => {
        expect(() => buildGuanacoSwap({
            pools: [BUY_POOLS[0]],
            sell: 'bch',
            buy: PUSD,
            amount: 2000n,
            side: 'sell',
            funding: [{ ...funding[0], satoshis: 2000n }],
            receiveAddr: walletAddr,
            changeAddr: otherAddr,
        })).toThrow('too small for the route')
    })
})

describe('lib/cauldron/guanaco-build — the fail-closed battery', () => {
    const fundingToken = [{
        txid: 'aa'.repeat(32),
        vout: 0,
        satoshis: 1000n,
        lockingBytecodeHex: p2pkhLockHex(walletAddr),
        token: { category: SELL_CATEGORY, amount: SELL_FUNDING_TOKENS },
    }]
    const baseSell = { pools: SELL_POOLS, sell: SELL_CATEGORY, buy: 'bch', side: 'sell', amount: 1000000n, receiveAddr: walletAddr, changeAddr: walletAddr }

    it('refuses a non-null feeLevel pool (the conservative v1 route)', () => {
        expect(() => buildGuanacoSwap({ ...baseSell, funding: fundingToken, pools: [{ ...SELL_POOLS[0], feeLevel: 1 }] }))
            .toThrow('feeLevel')
    })

    it('routablePools filters to the null-tier set', () => {
        expect(routablePools([{ feeLevel: null }, { feeLevel: 1 }, {}, { feeLevel: 0 }]))
            .toEqual([{ feeLevel: null }, {}])
    })

    it('refuses: empty pools, no funding, bad sides, short coins, over-reserve', () => {
        expect(() => buildGuanacoSwap({ ...baseSell, funding: fundingToken, pools: [] })).toThrow('no pools')
        expect(() => buildGuanacoSwap({ ...baseSell, funding: [], pools: SELL_POOLS })).toThrow('no funding')
        expect(() => buildGuanacoSwap({ ...baseSell, funding: fundingToken, sell: 'bch', buy: 'bch' })).toThrow('exactly one side')
        expect(() => buildGuanacoSwap({ ...baseSell, funding: [{ ...fundingToken[0], token: { category: PUSD, amount: SELL_FUNDING_TOKENS } }] }))
            .toThrow('does not match')
        expect(() => buildGuanacoSwap({ ...baseSell, funding: [{ ...fundingToken[0], token: { category: SELL_CATEGORY, amount: 1n } }] }))
            .toThrow('short of the sell amount')
        expect(() => buildGuanacoSwap({
            ...baseSell,
            funding: [{ ...fundingToken[0], token: { category: SELL_CATEGORY, amount: SELL_FUNDING_TOKENS * 400n } }],
            amount: SELL_FUNDING_TOKENS * 400n,
        })).toThrow('reserves')
    })

    it('refuses a token-buy with token funding + a sell without exactly one token coin', () => {
        const fundingBch = [{ txid: 'bb'.repeat(32), vout: 0, satoshis: 60000n, lockingBytecodeHex: p2pkhLockHex(walletAddr) }]
        expect(() => buildGuanacoSwap({
            pools: BUY_POOLS, sell: 'bch', buy: PUSD, amount: 10n, side: 'buy',
            funding: fundingToken, receiveAddr: walletAddr, changeAddr: otherAddr,
        })).toThrow('plain BCH')

        expect(() => buildGuanacoSwap({ ...baseSell, funding: [...fundingToken, { ...fundingToken[0], txid: 'cc'.repeat(32) }] }))
            .toThrow('exactly ONE token coin')
    })

    it('refuses a BCH funding short of the trade + fee + carrier', () => {
        const funding = [{ txid: 'bb'.repeat(32), vout: 0, satoshis: 56000n, lockingBytecodeHex: p2pkhLockHex(walletAddr) }]
        expect(() => buildGuanacoSwap({
            pools: BUY_POOLS, sell: 'bch', buy: PUSD, amount: 10n, side: 'buy',
            funding, receiveAddr: walletAddr, changeAddr: otherAddr,
        })).toThrow('short of the trade')
    })

    it('the internal CMM belt never fires on a legal build (the smallest sell)', () => {
        /* A pathological weight set still cannot produce a CMM-violating
           split — the belt throws before the gate ever sees it. The smallest
           legal sell needs a 2,000-sat coin to carry its change output. */
        expect(() => buildGuanacoSwap({
            ...baseSell,
            funding: [{ ...fundingToken[0], satoshis: 3000n }],
            amount: 1n, /* the smallest legal sell */
        })).not.toThrow()
    })
})
