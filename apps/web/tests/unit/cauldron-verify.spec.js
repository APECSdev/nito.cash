// apps/web/tests/unit/cauldron-verify.spec.js
//
// THE GATE'S SPEC — every invariant in src/lib/cauldron/verify.js pinned
// against the live-oracle fixture (tests/unit/cauldron-fixture.js: the
// routed trade 668ae5ef…'s REAL pool pair) plus one negative test per
// broken invariant. A build that fails ANY check never reaches our keys.

import { describe, expect, it } from 'vitest'

import { hexToBin } from '@bitauth/libauth'

import { addressToLockingBytecode, toCashAddress, hdNodeFromEntropy } from '@/lib/bch/crypto.js'
import { verifySwapBuild, toLibauthSourceOutputs } from '@/lib/cauldron/verify.js'
import { buildFixtureSwap, PUSD_CATEGORY } from './cauldron-fixture.js'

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
