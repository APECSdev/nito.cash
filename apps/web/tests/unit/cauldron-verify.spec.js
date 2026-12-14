// apps/web/tests/unit/cauldron-verify.spec.js
//
// THE GATE'S SPEC — every invariant in src/lib/cauldron/verify.js pinned
// against the live-oracle fixture (tests/unit/cauldron-fixture.js: the
// routed trade 668ae5ef…'s REAL pool pair) plus one negative test per
// broken invariant. A build that fails ANY check never reaches our keys.

import { describe, expect, it } from 'vitest'

import { binToHex, encodeTransactionBCH, hexToBin } from '@bitauth/libauth'

import { addressToLockingBytecode, toCashAddress, hdNodeFromEntropy } from '@/lib/bch/crypto.js'
import { verifySwapBuild, toLibauthSourceOutputs } from '@/lib/cauldron/verify.js'
import { buildFixtureSwap, PUSD_CATEGORY, POOL_LOCK_HEX, COVENANT_SCRIPTSIG_HEX } from './cauldron-fixture.js'

/* Real P2PKH locks (the golden derivation pattern — real addresses, no magic bytes). */
const hdNode = hdNodeFromEntropy('ab'.repeat(32))
const fundingAddr = toCashAddress(hdNode)
const receiveAddr = toCashAddress(hdNodeFromEntropy('cd'.repeat(32)))
const changeAddr = toCashAddress(hdNodeFromEntropy('ef'.repeat(32)))

const LOCKS = {
    fundingLockHex: Buffer.from(addressToLockingBytecode(fundingAddr)).toString('hex'),
    receiveLockHex: Buffer.from(addressToLockingBytecode(receiveAddr)).toString('hex'),
    changeLockHex: Buffer.from(addressToLockingBytecode(changeAddr)).toString('hex'),
}

const REQUEST = { sell: 'bch', buy: PUSD_CATEGORY, amount: 35n, side: 'buy' }

const verify = (parts, over = {}) =>
    verifySwapBuild({
        build: parts.build,
        request: REQUEST,
        funding: parts.funding,
        receiveLockingBytecode: hexToBin(LOCKS.receiveLockHex),
        changeLockingBytecode: hexToBin(LOCKS.changeLockHex),
        ...over,
    })

describe('lib/cauldron/verify — the live-oracle fixture passes every check', () => {
    it('accepts the fixture build and returns the signing artifacts', () => {
        const parts = buildFixtureSwap(LOCKS)
        const verified = verify(parts)

        expect(verified.inputsToSign).toEqual([1])
        expect(verified.covenantIndices).toEqual([0])
        expect(verified.minerFeeSats).toBe(500n)
        expect(verified.routerFeeSats).toBe(0n)
        expect(verified.ourTokenAmount).toBe(35n)
        expect(verified.tx.inputs.length).toBe(2)
        /* the sourceOutputs are converted to the libauth signing shape */
        expect(verified.sourceOutputs[0].valueSatoshis).toBe(182791763n)
        expect(Buffer.from(verified.sourceOutputs[0].token.category).toString('hex')).toBe(PUSD_CATEGORY)
        expect(verified.sourceOutputs[0].token.amount).toBe(33945n)
        expect(verified.sourceOutputs[1].valueSatoshis).toBe(6000000n)
    })

    it('reproduces the CMM against the LIVE pool pair (the raw product grows)', () => {
        const parts = buildFixtureSwap(LOCKS)
        const verified = verify(parts)
        /* 33910 × 182980998 ≥ 33945 × 182791763 — the chain's own numbers. */
        const out = verified.tx.outputs[0]
        expect(out.token.amount * out.valueSatoshis).toBeGreaterThanOrEqual(33945n * 182791763n)
    })
})

describe('lib/cauldron/verify — every broken invariant rejects (fail-closed)', () => {
    it('rejects a pool NOT recreated at the same index (lock mismatch)', () => {
        const parts = buildFixtureSwap({
            ...LOCKS,
            mutate: ({ tx }) => {
                tx.outputs[0] = { ...tx.outputs[0], lockingBytecode: hexToBin('aa20' + '11'.repeat(32) + '87') }
            },
        })
        expect(() => verify(parts)).toThrow(/not recreated at the same index/)
    })

    it('rejects a CMM violation (the pool product decreases)', () => {
        const parts = buildFixtureSwap({
            ...LOCKS,
            mutate: ({ tx }) => {
                tx.outputs[0] = { ...tx.outputs[0], token: { ...tx.outputs[0].token, amount: 33900n } }
            },
        })
        expect(() => verify(parts)).toThrow(/CMM violated/)
    })

    it('rejects a rogue output to a stranger', () => {
        const parts = buildFixtureSwap({
            ...LOCKS,
            mutate: ({ tx }) => {
                /* a lock that is neither a pool's, our receive nor our change */
                tx.outputs[2] = { valueSatoshis: 1000n, lockingBytecode: hexToBin('76a914' + '99'.repeat(20) + '88ac') }
            },
        })
        expect(() => verify(parts)).toThrow(/neither a pool recreation/)
    })

    it('rejects inputs_to_sign covering a covenant input', () => {
        const parts = buildFixtureSwap({ ...LOCKS, mutate: ({ build }) => { build.inputs_to_sign = [0] } })
        expect(() => verify(parts)).toThrow(/not our funding/)
    })

    it('rejects a funding value drift', () => {
        const parts = buildFixtureSwap({
            ...LOCKS,
            mutate: ({ build }) => { build.source_outputs[1].value = '5999999' },
        })
        expect(() => verify(parts)).toThrow(/funding 1 value drift/)
    })

    it('rejects a missing prefilled covenant scriptSig', () => {
        const parts = buildFixtureSwap({
            ...LOCKS,
            mutate: ({ tx }) => { tx.inputs[0] = { ...tx.inputs[0], unlockingBytecode: new Uint8Array(0) } },
        })
        expect(() => verify(parts)).toThrow(/no prefilled scriptSig/)
    })

    it('rejects a broken buy promise (fewer tokens than promised)', () => {
        const parts = buildFixtureSwap({
            ...LOCKS,
            mutate: ({ tx, build }) => {
                tx.outputs[1] = { ...tx.outputs[1], token: { ...tx.outputs[1].token, amount: 30n } }
                build.expected_output = '30'
            },
        })
        expect(() => verify(parts)).toThrow(/buy promise broken/)
    })

    it('rejects miner fee drift (report ≠ actual)', () => {
        const parts = buildFixtureSwap({ ...LOCKS, mutate: ({ build }) => { build.miner_fee_sats = '999' } })
        expect(() => verify(parts)).toThrow(/miner fee drift/)
    })

    it('rejects a router fee above the bps ceiling (even with its own output)', () => {
        const parts = buildFixtureSwap({
            ...LOCKS,
            mutate: ({ tx, build, funding }) => {
                tx.outputs.push({ valueSatoshis: 3000000n, lockingBytecode: hexToBin('76a914' + '77'.repeat(20) + '88ac') })
                build.fee_sats = '3000000'
                build.source_outputs[1].value = '9000000'
                funding[0].satoshis = 9000000n
            },
        })
        expect(() => verify(parts)).toThrow(/exceeds .* bps|fee output|router fee/)
    })

    it('rejects a reported fee with NO matching fee output', () => {
        const parts = buildFixtureSwap({ ...LOCKS, mutate: ({ build }) => { build.fee_sats = '1000' } })
        expect(() => verify(parts)).toThrow(/fee outputs .* do not match/)
    })

    it('rejects an affiliate fee we never requested', () => {
        const parts = buildFixtureSwap({ ...LOCKS, mutate: ({ build }) => { build.affiliate_fee_sats = '500' } })
        expect(() => verify(parts)).toThrow(/affiliate fee charged/)
    })

    it('rejects token minting (conservation violated)', () => {
        const parts = buildFixtureSwap({
            ...LOCKS,
            mutate: ({ tx }) => {
                tx.outputs[1] = { ...tx.outputs[1], token: { ...tx.outputs[1].token, amount: 40n } }
            },
        })
        expect(() => verify(parts)).toThrow(/token conservation/)
    })

    it('rejects an undecodable build', () => {
        const parts = buildFixtureSwap(LOCKS)
        const broken = { ...parts, build: { ...parts.build, unsigned_tx_hex: 'zz' } }
        expect(() => verify(broken)).toThrow(/undecodable|no unsigned_tx_hex/)
    })

    it('rejects source_outputs not aligned to the inputs', () => {
        const parts = buildFixtureSwap({
            ...LOCKS,
            mutate: ({ build }) => { build.source_outputs = [build.source_outputs[0]] },
        })
        expect(() => verify(parts)).toThrow(/not aligned/)
    })
})

describe('lib/cauldron/verify — toLibauthSourceOutputs', () => {
    it('converts the wire prevouts to the libauth signing shape (tokens + NFT data)', () => {
        const converted = toLibauthSourceOutputs([
            {
                value: '1000',
                locking_script_hex: '76a914' + 'ab'.repeat(20) + '88ac',
                token: { category: PUSD_CATEGORY, amount: '5', bitfield: '01', commitment: 'aabb' },
            },
            { value: '2000', locking_script_hex: '76a914' + 'cd'.repeat(20) + '88ac' },
        ])

        expect(converted[0].valueSatoshis).toBe(1000n)
        expect(converted[0].token.amount).toBe(5n)
        expect(Buffer.from(converted[0].token.nft.bitfield).toString('hex')).toBe('01')
        expect(Buffer.from(converted[0].token.nft.commitment).toString('hex')).toBe('aabb')
        expect(converted[1].token).toBeUndefined()
    })
})

/* ── THE STABLE→BCH BUY SHAPE (measured live in the T-D acceptance) ──────
 *
 * The router NETS the miner fee from the bought BCH when the funding
 * carries no spare BCH (the wallet's stable + carrier coins): the live
 * LEG-1 build declared expected_output 10000 / miner_fee_sats 452 and
 * delivered 9548. The buy-promise therefore accepts the GROSS form
 * (proceeds + the actual, reported-and-ceiling-checked miner fee ≥ the
 * request) — while the live-trade fixture (fees paid ON TOP from spare
 * BCH) keeps passing via the net form.
 *
 * The synthetic pool hop below is self-consistent (CMM: 502 × 1,992,032 ≥
 * 500 × 2,000,000; token conservation 510 = 502 + 8; the miner fee is
 * exactly the reported 452) — built for the gate, not from the chain. */
const buildStableToBchSwap = ({ fundingLockHex, receiveLockHex, changeLockHex, mutate }) => {
    const fundingTxid = 'cc'.repeat(32)
    const poolTxid = 'dd'.repeat(32)
    const fundingSats = 1000n
    const fundingTokens = 10n
    const poolInSats = 2000000n
    const poolInTokens = 500n
    const poolOutSats = 1992032n
    const poolOutTokens = 502n
    const soldTokens = 2n
    const grossBoughtSats = 7968n // poolInSats - poolOutSats
    const minerFeeSats = 452n
    const deliveredBchSats = grossBoughtSats - minerFeeSats // 7516

    const tx = {
        version: 1,
        locktime: 0,
        inputs: [
            {
                outpointTransactionHash: hexToBin(poolTxid),
                outpointIndex: 0,
                sequenceNumber: 0xffffffff,
                unlockingBytecode: hexToBin(COVENANT_SCRIPTSIG_HEX),
            },
            {
                outpointTransactionHash: hexToBin(fundingTxid),
                outpointIndex: 0,
                sequenceNumber: 0xffffffff,
                unlockingBytecode: new Uint8Array(0),
            },
        ],
        outputs: [
            {
                valueSatoshis: poolOutSats,
                lockingBytecode: hexToBin(POOL_LOCK_HEX),
                token: { category: hexToBin(PUSD_CATEGORY), amount: poolOutTokens },
            },
            {
                /* our stable change (the carrier + the unsold stable) */
                valueSatoshis: fundingSats,
                lockingBytecode: hexToBin(changeLockHex),
                token: { category: hexToBin(PUSD_CATEGORY), amount: fundingTokens - soldTokens },
            },
            {
                /* the bought BCH, MINUS the netted miner fee */
                valueSatoshis: deliveredBchSats,
                lockingBytecode: hexToBin(receiveLockHex),
            },
        ],
    }

    const sourceOutputs = [
        {
            value: String(poolInSats),
            locking_script_hex: POOL_LOCK_HEX,
            token: { category: PUSD_CATEGORY, amount: String(poolInTokens) },
        },
        {
            value: String(fundingSats),
            locking_script_hex: fundingLockHex,
            token: { category: PUSD_CATEGORY, amount: String(fundingTokens) },
        },
    ]

    const funding = [
        {
            txid: fundingTxid,
            vout: 0,
            satoshis: fundingSats,
            lockingBytecodeHex: fundingLockHex,
            token: { category: PUSD_CATEGORY, amount: fundingTokens },
        },
    ]

    const build = {
        unsigned_tx_hex: '',
        source_outputs: sourceOutputs,
        inputs_to_sign: [1],
        expected_output: String(grossBoughtSats),
        fee_sats: '0',
        fee_token_amount: '0',
        affiliate_fee_sats: '0',
        affiliate_fee_token_amount: '0',
        fee_token_category: null,
        miner_fee_sats: String(minerFeeSats),
        use_fee_sats: '0',
        route: {
            kind: 'cauldron',
            input_amount: String(soldTokens),
            input_is_bch: false,
            output_amount: String(grossBoughtSats),
            output_is_bch: true,
            pools: 1,
            fill: { side: 'buy', requested: String(grossBoughtSats), filled: String(grossBoughtSats) },
        },
    }

    if (mutate) mutate({ tx, sourceOutputs, funding, build })
    build.unsigned_tx_hex = binToHex(encodeTransactionBCH(tx))
    return { build, funding }
}

const verifyStableToBch = (parts, over = {}) =>
    verify(parts, {
        request: { sell: PUSD_CATEGORY, buy: 'bch', amount: 7968n, side: 'buy' },
        ...over,
    })

describe('lib/cauldron/verify — the stable→BCH buy (the T-D netted-miner-fee shape)', () => {
    it('accepts proceeds net of the ACTUAL miner fee (the gross promise)', () => {
        const parts = buildStableToBchSwap(LOCKS)

        /* delivered 7516 + the actual fee 452 == the requested 7968. */
        const verified = verifyStableToBch(parts)

        expect(verified.minerFeeSats).toBe(452n)
        expect(verified.ourBchSats).toBe(7516n)
        expect(verified.inputsToSign).toEqual([1])
    })

    it('rejects proceeds short by MORE than the actual miner fee', () => {
        const parts = buildStableToBchSwap({
            ...LOCKS,
            mutate: ({ tx }) => {
                /* the pool absorbs the difference so the ACTUAL miner fee
                 * stays exactly the reported 452 (the drift check would
                 * catch a re-balanced fee — this isolates the promise). */
                tx.outputs[0] = { ...tx.outputs[0], valueSatoshis: 1992500n }
                tx.outputs[2] = { ...tx.outputs[2], valueSatoshis: 7000n }
            },
        })

        /* 7000 + 452 = 7452 < 7968 — a genuine shortfall. */
        expect(() => verifyStableToBch(parts)).toThrow(/buy promise broken/)
    })
})
