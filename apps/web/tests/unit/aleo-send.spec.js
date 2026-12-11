/*
 * USDCx send path — unit spec.
 *
 * Pins:
 *  - parseTokenRecord (the scanner record_plaintext shape: owner/amount/_nonce)
 *  - the buildUsdcxTransfer validation gates (fail-closed BEFORE any network
 *    or SDK work)
 *  - the record owner/amount pre-flight (owner must match the signing key;
 *    amount must fit the record)
 *  - the EXACT execution wiring (the four inputs in order, the program, the
 *    public-fee mode, the priority fee passthrough)
 *  - the ProgramManager host pin (the UNSCOPED apiBase — passing the scoped
 *    url doubles the network segment, a live-caught 404)
 *  - the per-network ProgramManager cache (one construction across builds —
 *    the synthesized proving keys ride it)
 *  - the submit path (networkClient.submitTransaction)
 *
 * The SDK + the freezelist lib are mocked at their boundaries (the real
 * wasm path is exercised live by the probe + the funded acceptance; the
 * freezelist proofs have their own real-wasm spec).
 */
import { beforeEach, describe, expect, it, vi } from 'vitest'

/* Hoisted shared fakes (vi.mock factories run before this module body). */
const fakes = vi.hoisted(() => {
    const constructed = []
    const managerInstances = []
    const lastOptions = []

    class FakePrivateKey {
        constructor(value) {
            this.value = value
        }
        static from_string(value) {
            return new FakePrivateKey(value)
        }
        to_address() {
            return {
                to_string: () => 'aleo1sender000000000000000000000000000000000000000000000000aaaa',
            }
        }
    }

    class FakeKeyProvider {
        constructor() {
            this.cached = false
        }
        useCache(value) {
            this.cached = value
        }
        async fetchRemoteKeys(proverUrl, verifierUrl, cacheKey) {
            keyFetches.push({ proverUri: proverUrl, verifierUri: verifierUrl, cacheKey })
            if (keyFetchesImpl) {
                return keyFetchesImpl({ proverUri: proverUrl, verifierUrl: verifierUrl, cacheKey })
            }
            return [FAKE_PK, FAKE_VK]
        }
    }

    class FakeProgramManager {
        constructor(host, keyProvider) {
            this.host = host
            this.keyProvider = keyProvider
            this.networkClient = {
                submitTransaction: vi.fn(async () => ({ id: 'broadcast-txid' })),
            }
            constructed.push({ host, keyProvider })
            managerInstances.push(this)
        }
        async buildExecutionTransaction(options) {
            lastOptions.push({ ...options, privateKey: options.privateKey.value })
            return {
                id: () => 'fake-txid',
                toString: () => 'fake-transaction',
            }
        }
    }

    /* The pre-synthesized key stand-ins (opaque objects passed through) +
       the mirror-fetch recorder (factory locals — the hoisted TDZ rule). */
    const FAKE_PK = { tag: 'proving-key' }
    const FAKE_VK = { tag: 'verifying-key' }
    const keyFetches = []
    let keyFetchesImpl = null

    return { FakePrivateKey, FakeKeyProvider, FakeProgramManager, constructed, managerInstances, lastOptions, FAKE_PK, FAKE_VK, keyFetches, setKeyFetchesImpl: (impl) => { keyFetchesImpl = impl } }
})

vi.mock('@provablehq/sdk/testnet.js', () => ({
    PrivateKey: fakes.FakePrivateKey,
    ProgramManager: fakes.FakeProgramManager,
    AleoKeyProvider: fakes.FakeKeyProvider,
}))

vi.mock('@/lib/aleo/freezelist.js', () => ({
    fetchFreezelistRoot: vi.fn(async () => 'root-31337'),
    buildUsdcxFreezelistProofs: vi.fn(async ({ address, expectedRoot }) => ({
        proofs: `[proofs:${address.slice(-6)}:${expectedRoot}]`,
        bracket: [1, 1],
        root: expectedRoot,
    })),
}))

/* Imports under test (AFTER the vi.mock declarations). */
import {
    __resetSendCacheForTests,
    buildUsdcxTransfer,
    loadUsdcxKeys,
    parseTokenRecord,
    submitUsdcxTransaction,
} from '@/lib/aleo/send.js'
import { fetchFreezelistRoot, buildUsdcxFreezelistProofs } from '@/lib/aleo/freezelist.js'
import { ALEO_NETWORKS } from '@/lib/aleo/account.js'

const SENDER = 'aleo1sender000000000000000000000000000000000000000000000000aaaa'
const RECIPIENT = 'aleo1recip0000000000000000000000000000000000000000000000000bbbb'
const KEY = 'APrivateKey1fake'
const RECORD = `{ owner: ${SENDER}.private, amount: 2000u128.private, _nonce: 3077450429259593211617823051143573281856129402760267155982965992208217472983group.public }`

beforeEach(() => {
    vi.clearAllMocks()
    __resetSendCacheForTests()
    fakes.keyFetches.length = 0
    fakes.setKeyFetchesImpl(null)
    fakes.constructed.length = 0
    fakes.managerInstances.length = 0
    fakes.lastOptions.length = 0
})

describe('aleo/send — parseTokenRecord', () => {
    it('parses the scanner record_plaintext shape (owner + amount + _nonce)', () => {
        expect(parseTokenRecord(RECORD)).toEqual({ owner: SENDER, amountMicro: 2000n })
    })

    it('rejects a non-string and a non-Token plaintext (fail-closed)', () => {
        expect(() => parseTokenRecord(null)).toThrow('must be a string')
        expect(() => parseTokenRecord('not a record')).toThrow('not a Token record')
        /* An amount without an owner pair is not a Token record. */
        expect(() => parseTokenRecord('{ amount: 5u128.private }')).toThrow('not a Token record')
    })
})

describe('aleo/send — buildUsdcxTransfer validation gates', () => {
    it('requires the private key, a valid recipient and a positive bigint amount', async () => {
        await expect(buildUsdcxTransfer({ networkKey: 'testnet', privateKey: '', recipient: RECIPIENT, amountMicro: 1000n, recordPlaintext: RECORD })).rejects.toThrow('private key')

        await expect(buildUsdcxTransfer({ networkKey: 'testnet', privateKey: KEY, recipient: 'not-an-address', amountMicro: 1000n, recordPlaintext: RECORD })).rejects.toThrow('recipient')

        await expect(buildUsdcxTransfer({ networkKey: 'testnet', privateKey: KEY, recipient: RECIPIENT, amountMicro: 0n, recordPlaintext: RECORD })).rejects.toThrow('positive')

        await expect(buildUsdcxTransfer({ networkKey: 'testnet', privateKey: KEY, recipient: RECIPIENT, amountMicro: 1000, recordPlaintext: RECORD })).rejects.toThrow('amount')
    })

    it('fails closed on an unknown network before any SDK/network work', async () => {
        await expect(buildUsdcxTransfer({ networkKey: 'nope', privateKey: KEY, recipient: RECIPIENT, amountMicro: 1000n, recordPlaintext: RECORD })).rejects.toThrow('unknown network')
        expect(fetchFreezelistRoot).not.toHaveBeenCalled()
    })

    it('requires the record to belong to the signing account', async () => {
        const foreignRecord = `{ owner: aleo1someoneelse0000000000000000000000000000000000000000000zzzz.private, amount: 2000u128.private, _nonce: 3077450429259593211617823051143573281856129402760267155982965992208217472983group.public }`

        await expect(buildUsdcxTransfer({ networkKey: 'testnet', privateKey: KEY, recipient: RECIPIENT, amountMicro: 1000n, recordPlaintext: foreignRecord })).rejects.toThrow('does not belong to this account')
    })

    it('requires the record amount to cover the transfer', async () => {
        await expect(buildUsdcxTransfer({ networkKey: 'testnet', privateKey: KEY, recipient: RECIPIENT, amountMicro: 5000n, recordPlaintext: RECORD })).rejects.toThrow('exceeds the input record')
    })
})

describe('aleo/send — the transfer_private execution wiring', () => {
    it('builds with the EXACT four inputs, the freezelist proofs for the RECORD OWNER, and the public-fee mode', async () => {
        const result = await buildUsdcxTransfer({
            networkKey: 'testnet',
            privateKey: KEY,
            recipient: RECIPIENT,
            amountMicro: 1000n,
            recordPlaintext: RECORD,
            frozenAddresses: ['aleo1frozen000000000000000000000000000000000000000000000000cccc'],
            priorityFee: 7,
        })

        /* The freezelist gate + proofs: the RECORD OWNER's bracket pair. */
        expect(fetchFreezelistRoot).toHaveBeenCalledWith('testnet')
        expect(buildUsdcxFreezelistProofs).toHaveBeenCalledWith({
            frozenAddresses: ['aleo1frozen000000000000000000000000000000000000000000000000cccc'],
            address: SENDER,
            expectedRoot: 'root-31337',
            networkKey: 'testnet',
        })

        /* The execution: program, function, the FOUR inputs in order. */
        expect(fakes.lastOptions).toHaveLength(1)
        const options = fakes.lastOptions[0]
        expect(options.programName).toBe(ALEO_NETWORKS.testnet.program)
        expect(options.functionName).toBe('transfer_private')
        expect(options.inputs).toEqual([
            RECIPIENT,
            '1000u128',
            RECORD,
            `[proofs:${SENDER.slice(-6)}:root-31337]`,
        ])
        expect(options.privateFee).toBe(false)
        expect(options.priorityFee).toBe(7)
        expect(options.privateKey).toBe(KEY)

        /* THE KEY MIRROR (default ON): the pre-synthesized keys ride the
           build — no in-wasm synthesis. */
        expect(fakes.keyFetches).toHaveLength(1)
        expect(fakes.keyFetches[0].proverUri).toContain('prover.nito.cash/assets/usdcx-transfer_private-testnet.prover')
        expect(fakes.keyFetches[0].verifierUri).toContain('usdcx-transfer_private-testnet.verifier')
        expect(options.provingKey).toEqual({ tag: 'proving-key' })
        expect(options.verifyingKey).toEqual({ tag: 'verifying-key' })

        /* The result envelope. */
        expect(result.txid).toBe('fake-txid')
        expect(result.senderAddress).toBe(SENDER)
        expect(result.recipient).toBe(RECIPIENT)
        expect(result.amountMicro).toBe(1000n)
        expect(result.freezelistRoot).toBe('root-31337')
    })

    it('constructs the ProgramManager on the UNSCOPED apiBase (the scoped url doubles the network segment — live-caught 404)', async () => {
        await buildUsdcxTransfer({ networkKey: 'testnet', privateKey: KEY, recipient: RECIPIENT, amountMicro: 1000n, recordPlaintext: RECORD })

        expect(fakes.constructed).toHaveLength(1)
        expect(fakes.constructed[0].host).toBe('https://api.explorer.provable.com/v1')
        expect(fakes.constructed[0].keyProvider.cached).toBe(true)
    })

    it('caches the ProgramManager per network (the synthesized proving keys ride it)', async () => {
        await buildUsdcxTransfer({ networkKey: 'testnet', privateKey: KEY, recipient: RECIPIENT, amountMicro: 1000n, recordPlaintext: RECORD })
        await buildUsdcxTransfer({ networkKey: 'testnet', privateKey: KEY, recipient: RECIPIENT, amountMicro: 500n, recordPlaintext: RECORD })

        /* ONE construction, TWO execution builds. */
        expect(fakes.constructed).toHaveLength(1)
        expect(fakes.lastOptions).toHaveLength(2)
        expect(fakes.lastOptions[1].inputs[1]).toBe('500u128')
    })
})

describe('aleo/send — submit', () => {
    it('loadUsdcxKeys fetches from the MIRROR URLs with the program-scoped cache key', async () => {
        const [pk, vk] = await loadUsdcxKeys('testnet')

        expect(pk).toEqual({ tag: 'proving-key' })
        expect(vk).toEqual({ tag: 'verifying-key' })
        expect(fakes.keyFetches[0].cacheKey).toBe('test_usdcx_stablecoin.aleo/transfer_private')
    })

    it('keyMode local skips the mirror entirely (the in-wasm synthesis fallback)', async () => {
        await buildUsdcxTransfer({ networkKey: 'testnet', privateKey: KEY, recipient: RECIPIENT, amountMicro: 1000n, recordPlaintext: RECORD, keyMode: 'local' })

        expect(fakes.keyFetches).toHaveLength(0)
        expect(fakes.lastOptions[0].provingKey).toBeUndefined()
    })

    it('a MIRROR OUTAGE falls back to in-wasm synthesis (the build never blocks)', async () => {
        fakes.setKeyFetchesImpl(async () => {
            throw new Error('mirror unreachable')
        })

        const result = await buildUsdcxTransfer({ networkKey: 'testnet', privateKey: KEY, recipient: RECIPIENT, amountMicro: 1000n, recordPlaintext: RECORD })

        expect(result.txid).toBe('fake-txid')
        expect(fakes.lastOptions[0].provingKey).toBeUndefined()
        expect(fakes.lastOptions[0].verifyingKey).toBeUndefined()
    })

    it('broadcasts through the ProgramManager\'s network client', async () => {
        const built = await buildUsdcxTransfer({ networkKey: 'testnet', privateKey: KEY, recipient: RECIPIENT, amountMicro: 1000n, recordPlaintext: RECORD })

        const response = await submitUsdcxTransaction({ networkKey: 'testnet', transaction: built.transaction })

        expect(fakes.managerInstances[0].networkClient.submitTransaction).toHaveBeenCalledWith(built.transaction)
        expect(response).toEqual({ id: 'broadcast-txid' })
    })
})
