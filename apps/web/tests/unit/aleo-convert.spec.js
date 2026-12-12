/*
 * USDCx conversion (the public→private shield) — unit spec.
 *
 * Pins:
 *  - fetchPublicUsdcxBalance: the EXPLORER MAPPING ROUTE (the URL shape),
 *    the live-verified response parsing ("0u128" → 0n, null → 0n under
 *    the on-chain get.or_use semantics), the fail-closed garbage value,
 *    the HTTP error, the address validation
 *  - the conversion key mirror URL pins (the send.js mirror pattern)
 *  - buildUsdcxConversion validation gates (fail-closed BEFORE any SDK or
 *    network work: the private key, the bigint amount, the network, the
 *    receiver shape)
 *  - the EXACT execution wiring: transfer_public_to_private, the TWO
 *    inputs in order (the receiver address + the u128 amount string), the
 *    public-fee mode, the priority fee passthrough, the mirror keys
 *  - the SELF-SHIELD receiver default (the bridge-delivery product case)
 *  - the zero-balance / exceeds-balance fail-closed pre-flights (a
 *    multi-minute prove for an inevitably-rejected tx is the exact
 *    failure these preempt)
 *  - the mirror-outage fallback to local synthesis (never blocking)
 *
 * The SDK + the send lib are mocked at their boundaries (the real wasm
 * path is exercised live by the funded acceptance; send.js has its own
 * spec).
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

/* Hoisted shared fakes (vi.mock factories run before this module body). */
const fakes = vi.hoisted(() => {
    const constructed = []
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
                return keyFetchesImpl({ proverUrl, verifierUrl, cacheKey })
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
        }
        async buildExecutionTransaction(options) {
            lastOptions.push({ ...options, privateKey: options.privateKey.value })
            return {
                id: () => 'fake-txid',
                toString: () => 'fake-transaction',
            }
        }
    }

    const FAKE_PK = { tag: 'proving-key' }
    const FAKE_VK = { tag: 'verifying-key' }
    const keyFetches = []
    let keyFetchesImpl = null

    return {
        FakePrivateKey,
        FakeKeyProvider,
        FakeProgramManager,
        constructed,
        lastOptions,
        FAKE_PK,
        FAKE_VK,
        keyFetches,
        setKeyFetchesImpl: (impl) => { keyFetchesImpl = impl },
    }
})

vi.mock('@provablehq/sdk/testnet.js', () => ({
    PrivateKey: fakes.FakePrivateKey,
    ProgramManager: fakes.FakeProgramManager,
    AleoKeyProvider: fakes.FakeKeyProvider,
}))

/* The send lib boundary: the conversion shares the ProgramManager cache +
   the broadcast edge; send.js has its own spec. */
vi.mock('@/lib/aleo/send.js', () => ({
    getUsdcxProgramManager: vi.fn(async () => new fakes.FakeProgramManager('host', null)),
    submitUsdcxTransaction: vi.fn(async () => ({ id: 'broadcast-txid' })),
}))

/* Imports under test (AFTER the vi.mock declarations). */
import {
    USDCX_CONVERSION_KEY_MIRROR,
    buildUsdcxConversion,
    fetchPublicUsdcxBalance,
    loadUsdcxConversionKeys,
} from '@/lib/aleo/convert.js'

const SENDER = 'aleo1sender000000000000000000000000000000000000000000000000aaaa'
const OTHER = 'aleo1other0000000000000000000000000000000000000000000000000bbbb'
const KEY = 'APrivateKey1fake'

/* The fetch stub (the explorer mapping route). */
const fetchMock = vi.fn()

beforeEach(() => {
    vi.clearAllMocks()
    fakes.keyFetches.length = 0
    fakes.setKeyFetchesImpl(null)
    fakes.constructed.length = 0
    fakes.lastOptions.length = 0
    global.fetch = fetchMock
    fetchMock.mockReset()
})

afterEach(() => {
    delete global.fetch
})

/* The mapping-route helper (the exact URL shape under test). */
const expectMappingRoute = (address) => {
    const url = fetchMock.mock.calls[0][0]
    expect(url).toBe(`https://api.explorer.provable.com/v1/testnet/program/test_usdcx_stablecoin.aleo/mapping/balances/${address}`)
}

describe('aleo/convert — fetchPublicUsdcxBalance (the explorer mapping read)', () => {
    it('GETs the balances mapping route and parses the u128 value', async () => {
        fetchMock.mockResolvedValue({ ok: true, text: async () => '"12345678u128"' })

        const micro = await fetchPublicUsdcxBalance({ networkKey: 'testnet', address: SENDER })

        expectMappingRoute(SENDER)
        expect(micro).toBe(12345678n)
    })

    it('parses the live-verified converted-to-zero read ("0u128" → 0n)', async () => {
        fetchMock.mockResolvedValue({ ok: true, text: async () => '"0u128"' })

        expect(await fetchPublicUsdcxBalance({ networkKey: 'testnet', address: SENDER })).toBe(0n)
    })

    it('reads an absent key (null) as ZERO — the get.or_use semantics', async () => {
        fetchMock.mockResolvedValue({ ok: true, text: async () => 'null' })

        expect(await fetchPublicUsdcxBalance({ networkKey: 'testnet', address: SENDER })).toBe(0n)
    })

    it('fails closed on a malformed mapping value', async () => {
        fetchMock.mockResolvedValue({ ok: true, text: async () => '"garbage"' })

        await expect(fetchPublicUsdcxBalance({ networkKey: 'testnet', address: SENDER }))
            .rejects.toThrow('unparseable value')
    })

    it('fails closed on a non-200 mapping read', async () => {
        fetchMock.mockResolvedValue({ ok: false, status: 503, text: async () => 'unavailable' })

        await expect(fetchPublicUsdcxBalance({ networkKey: 'testnet', address: SENDER }))
            .rejects.toThrow('HTTP 503')
    })

    it('requires a valid address (fail-closed before any fetch)', async () => {
        await expect(fetchPublicUsdcxBalance({ networkKey: 'testnet', address: 'not-an-address' }))
            .rejects.toThrow('valid aleo1')

        await expect(fetchPublicUsdcxBalance({ networkKey: 'testnet', address: '' }))
            .rejects.toThrow('valid aleo1')

        expect(fetchMock).not.toHaveBeenCalled()
    })

    it('rejects an unknown network before any fetch', async () => {
        await expect(fetchPublicUsdcxBalance({ networkKey: 'nope', address: SENDER }))
            .rejects.toThrow('unknown network')

        expect(fetchMock).not.toHaveBeenCalled()
    })
})

describe('aleo/convert — the conversion key mirror', () => {
    it('pins the testnet + mainnet mirror URLs (the release asset names)', () => {
        expect(USDCX_CONVERSION_KEY_MIRROR.testnet.prover)
            .toBe('https://prover.nito.cash/assets/usdcx-transfer_public_to_private-testnet.prover')
        expect(USDCX_CONVERSION_KEY_MIRROR.testnet.verifier)
            .toBe('https://prover.nito.cash/assets/usdcx-transfer_public_to_private-testnet.verifier')
        expect(USDCX_CONVERSION_KEY_MIRROR.mainnet.prover)
            .toBe('https://prover.nito.cash/assets/usdcx-transfer_public_to_private.prover')
        expect(USDCX_CONVERSION_KEY_MIRROR.mainnet.verifier)
            .toBe('https://prover.nito.cash/assets/usdcx-transfer_public_to_private.verifier')
    })

    it('loadUsdcxConversionKeys fetches the mirror pair with the function-scoped cache key', async () => {
        const [pk, vk] = await loadUsdcxConversionKeys('testnet')

        expect(pk).toBe(fakes.FAKE_PK)
        expect(vk).toBe(fakes.FAKE_VK)
        expect(fakes.keyFetches).toEqual([{
            proverUri: USDCX_CONVERSION_KEY_MIRROR.testnet.prover,
            verifierUri: USDCX_CONVERSION_KEY_MIRROR.testnet.verifier,
            cacheKey: 'test_usdcx_stablecoin.aleo/transfer_public_to_private',
        }])
    })

    it('rejects an unknown network (fail-closed)', async () => {
        await expect(loadUsdcxConversionKeys('nope')).rejects.toThrow('unknown network')
    })
})

describe('aleo/convert — buildUsdcxConversion validation gates', () => {
    it('requires the private key and a positive bigint amount', async () => {
        await expect(buildUsdcxConversion({ networkKey: 'testnet', privateKey: '', amountMicro: 1000n }))
            .rejects.toThrow('private key')

        await expect(buildUsdcxConversion({ networkKey: 'testnet', privateKey: KEY, amountMicro: 0n }))
            .rejects.toThrow('positive')

        await expect(buildUsdcxConversion({ networkKey: 'testnet', privateKey: KEY, amountMicro: 1000 }))
            .rejects.toThrow('amount')
    })

    it('fails closed on an unknown network before any SDK or network work', async () => {
        await expect(buildUsdcxConversion({ networkKey: 'nope', privateKey: KEY, amountMicro: 1000n }))
            .rejects.toThrow('unknown network')

        expect(fetchMock).not.toHaveBeenCalled()
    })

    it('requires an explicit receiver to be a valid aleo1 address', async () => {
        await expect(buildUsdcxConversion({
            networkKey: 'testnet',
            privateKey: KEY,
            receiver: 'not-an-address',
            amountMicro: 1000n,
        })).rejects.toThrow('receiver')
    })

    it('fails closed on a ZERO public balance (nothing to shield)', async () => {
        fetchMock.mockResolvedValue({ ok: true, text: async () => '"0u128"' })

        await expect(buildUsdcxConversion({ networkKey: 'testnet', privateKey: KEY, amountMicro: 1000n }))
            .rejects.toThrow('no public USDCx to shield')
    })

    it('fails closed when the amount exceeds the public balance', async () => {
        fetchMock.mockResolvedValue({ ok: true, text: async () => '"1000u128"' })

        await expect(buildUsdcxConversion({ networkKey: 'testnet', privateKey: KEY, amountMicro: 2000n }))
            .rejects.toThrow('exceeds the public balance')
    })
})

describe('aleo/convert — the transfer_public_to_private execution wiring', () => {
    const seededBalance = () => {
        fetchMock.mockResolvedValue({ ok: true, text: async () => '"10000000u128"' })
    }

    it('builds with the EXACT two inputs, the public-fee mode, the mirror keys, and the priority fee', async () => {
        seededBalance()

        const result = await buildUsdcxConversion({
            networkKey: 'testnet',
            privateKey: KEY,
            amountMicro: 10_000_000n,
            priorityFee: 3000,
        })

        /* The execution wiring — transfer_public_to_private with the
           receiver + the u128 amount string (the live-bytecode interface). */
        expect(fakes.lastOptions).toEqual([{
            programName: 'test_usdcx_stablecoin.aleo',
            functionName: 'transfer_public_to_private',
            inputs: [SENDER, '10000000u128'],
            privateKey: KEY,
            privateFee: false,
            priorityFee: 3000,
            provingKey: fakes.FAKE_PK,
            verifyingKey: fakes.FAKE_VK,
        }])

        /* The SELF-SHIELD default: the receiver IS the signer (the
           bridge-delivery product case — no explicit receiver needed). */
        expect(result.receiver).toBe(SENDER)
        expect(result.senderAddress).toBe(SENDER)
        expect(result.txid).toBe('fake-txid')
        expect(result.amountMicro).toBe(10_000_000n)
        expect(result.publicBalanceMicro).toBe(10_000_000n)
    })

    it('passes an explicit receiver through (a shield to another account)', async () => {
        seededBalance()

        const result = await buildUsdcxConversion({
            networkKey: 'testnet',
            privateKey: KEY,
            receiver: OTHER,
            amountMicro: 1000n,
        })

        expect(result.receiver).toBe(OTHER)
        expect(fakes.lastOptions[0].inputs[0]).toBe(OTHER)
    })

    it("delegates the ProgramManager to send.js's SHARED cache (no separate manager)", async () => {
        seededBalance()

        const { getUsdcxProgramManager } = await import('@/lib/aleo/send.js')

        await buildUsdcxConversion({ networkKey: 'testnet', privateKey: KEY, amountMicro: 1000n })
        await buildUsdcxConversion({ networkKey: 'testnet', privateKey: KEY, amountMicro: 1000n })

        /* Two builds, ONE cached manager (the key cache rides it). */
        expect(getUsdcxProgramManager).toHaveBeenCalledTimes(2)
        expect(getUsdcxProgramManager).toHaveBeenCalledWith('testnet')
    })

    it('falls back to local synthesis when the mirror fetch fails (never blocking)', async () => {
        seededBalance()
        fakes.setKeyFetchesImpl(() => { throw new Error('mirror outage') })

        const consoleWarn = vi.spyOn(console, 'warn').mockImplementation(() => {})

        await buildUsdcxConversion({ networkKey: 'testnet', privateKey: KEY, amountMicro: 1000n })

        /* The warn fired + the build proceeded WITHOUT mirror keys. */
        expect(consoleWarn).toHaveBeenCalledWith(
            'aleo convert: the key mirror fetch failed — falling back to in-wasm synthesis:',
            expect.any(Error),
        )
        expect(fakes.lastOptions[0].provingKey).toBeUndefined()
        expect(fakes.lastOptions[0].verifyingKey).toBeUndefined()

        consoleWarn.mockRestore()
    })

    it('keyMode: local skips the mirror entirely', async () => {
        seededBalance()

        await buildUsdcxConversion({
            networkKey: 'testnet',
            privateKey: KEY,
            amountMicro: 1000n,
            keyMode: 'local',
        })

        expect(fakes.keyFetches).toEqual([])
        expect(fakes.lastOptions[0].provingKey).toBeUndefined()
    })
})
