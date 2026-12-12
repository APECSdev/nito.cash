// apps/web/tests/unit/cauldron-swap.spec.js
//
// The orchestrator's spec — a REAL end-to-end swap through performSwap
// against the live-oracle fixture build: verify passes, our funding input
// is signed FOR REAL (the 0x61 SIGHASH_UTXOS Schnorr unlock — the vault-tx
// pattern), the covenant scriptSig stays byte-identical, and the broadcast
// seam receives the fully-signed hex. Plus the fail-closed paths: a build
// that fails the gate is never signed, never broadcast.

import { describe, expect, it, vi } from 'vitest'

import { binToHex, decodeTransaction, hexToBin } from '@bitauth/libauth'

import {
    addressToLockingBytecode,
    hdNodeFromEntropy,
    toCashAddress,
    toPrivateKeyBytes,
    toPublicKeyBytes,
} from '@/lib/bch/crypto.js'
import { CAULDRON_SIGHASH_TYPE, performSwap } from '@/lib/cauldron/swap.js'
import { buildFixtureSwap, COVENANT_SCRIPTSIG_HEX, PUSD_CATEGORY } from './cauldron-fixture.js'

/* REAL keypair + addresses (the golden derivation pattern). */
const fundingNode = hdNodeFromEntropy('ab'.repeat(32))
const fundingAddr = toCashAddress(fundingNode)
const receiveAddr = toCashAddress(hdNodeFromEntropy('cd'.repeat(32)))
const changeAddr = toCashAddress(hdNodeFromEntropy('ef'.repeat(32)))

const lockHex = (address) => binToHex(addressToLockingBytecode(address))

const LOCKS = {
    fundingLockHex: lockHex(fundingAddr),
    receiveLockHex: lockHex(receiveAddr),
    changeLockHex: lockHex(changeAddr),
}

const makeRouter = (build) => ({ txBuild: vi.fn(async () => build) })

describe('lib/cauldron/swap — performSwap end-to-end (real signing)', () => {
    it('verifies, signs our funding input for real, and broadcasts the signed tx', async () => {
        const { build, funding } = buildFixtureSwap(LOCKS)
        const router = makeRouter(build)
        const broadcast = vi.fn(async () => '668ae5efc9a8db4001284ee79d20a849e8df0026112206ee2e4e2c76da9925ac')

        const result = await performSwap({
            sell: 'bch',
            buy: PUSD_CATEGORY,
            amount: 35n,
            side: 'buy',
            funding,
            receiveAddr,
            changeAddr,
            privateKeyBytes: toPrivateKeyBytes(fundingNode),
            publicKeyBytes: toPublicKeyBytes(fundingNode),
            broadcast,
            router,
        })

        expect(result.txid).toBe('668ae5efc9a8db4001284ee79d20a849e8df0026112206ee2e4e2c76da9925ac')
        expect(broadcast).toHaveBeenCalledTimes(1)

        /* The broadcast tx: BOTH scriptSigs present — the covenant one
         * byte-identical (prefilled, untouched), ours the canonical
         * 100-byte Schnorr unlock ending in the 0x61 sighash byte. */
        const signed = decodeTransaction(hexToBin(result.signedTxHex))
        expect(typeof signed).toBe('object')
        expect(binToHex(signed.inputs[0].unlockingBytecode)).toBe(COVENANT_SCRIPTSIG_HEX)
        expect(signed.inputs[1].unlockingBytecode.length).toBe(100)
        expect(signed.inputs[1].unlockingBytecode[0]).toBe(0x41) // push 65 (sig ‖ hashtype)
        expect(signed.inputs[1].unlockingBytecode[65]).toBe(CAULDRON_SIGHASH_TYPE)
        expect(signed.inputs[1].unlockingBytecode[66]).toBe(0x21) // push 33 (the key)

        /* The trade facts flow back to the caller. */
        expect(result.minerFeeSats).toBe(500n)
        expect(result.ourTokenAmount).toBe(35n)
    })

    it('never signs or broadcasts a build that fails the gate', async () => {
        const { build, funding } = buildFixtureSwap({
            ...LOCKS,
            mutate: ({ tx }) => {
                tx.outputs[0] = { ...tx.outputs[0], lockingBytecode: hexToBin('aa20' + '11'.repeat(32) + '87') }
            },
        })
        const router = makeRouter(build)
        const broadcast = vi.fn(async () => 'never')

        await expect(performSwap({
            sell: 'bch',
            buy: PUSD_CATEGORY,
            amount: 35n,
            side: 'buy',
            funding,
            receiveAddr,
            changeAddr,
            privateKeyBytes: toPrivateKeyBytes(fundingNode),
            publicKeyBytes: toPublicKeyBytes(fundingNode),
            broadcast,
            router,
        })).rejects.toThrow(/not recreated at the same index/)

        expect(broadcast).not.toHaveBeenCalled()
    })

    it('requires a broadcast seam', async () => {
        await expect(performSwap({
            sell: 'bch', buy: PUSD_CATEGORY, amount: 35n, side: 'buy',
            funding: [], receiveAddr, changeAddr,
            privateKeyBytes: new Uint8Array(32), publicKeyBytes: new Uint8Array(33),
        })).rejects.toThrow(/no broadcast seam/)
    })

    it('sends the wire funding entries (integer strings + token data)', async () => {
        const { build, funding } = buildFixtureSwap({
            ...LOCKS,
            mutate: ({ build: mutated }) => {
                /* a PUSD→BCH sell offers a token-bearing funding coin — the
                 * prevout must carry the same token (verify checks the drift). */
                mutated.source_outputs[1].token = { category: PUSD_CATEGORY, amount: '35' }
            },
        })
        const fundingWithToken = [{ ...funding[0], token: { category: PUSD_CATEGORY, amount: 35n } }]
        const router = makeRouter(build)
        const broadcast = vi.fn(async () => 'txid')

        await performSwap({
            sell: PUSD_CATEGORY,
            buy: 'bch',
            amount: 35n,
            side: 'sell',
            funding: fundingWithToken,
            receiveAddr,
            changeAddr,
            privateKeyBytes: toPrivateKeyBytes(fundingNode),
            publicKeyBytes: toPublicKeyBytes(fundingNode),
            broadcast,
            router,
        })

        const sent = router.txBuild.mock.calls[0][0]
        expect(sent.funding[0].value).toBe('6000000')
        expect(sent.funding[0].token).toEqual({ category: PUSD_CATEGORY, amount: '35' })
        expect(sent.amount).toBe('35')
        expect(broadcast).toHaveBeenCalledTimes(1)
    })
})
