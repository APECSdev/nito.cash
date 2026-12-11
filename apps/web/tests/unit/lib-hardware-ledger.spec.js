// apps/web/tests/unit/lib-hardware-ledger.spec.js
//
// The Ledger (BCH) hardware layer: the pure helpers (path derivation,
// locking, varints, the output-script serializer, the txid edge, the BCH
// display format), the adapter's device-call shapes (getWalletPublicKey
// with the cashaddr format, createPaymentTransaction with the 'abc'
// additional + the change path sans m/), the in-flight guards, the
// transport fallback order (WebHID first, WebUSB when no navigator.hid),
// the Ledger-Live-holds-the-device UX errors, and the send builder
// (UTXO selection, raw fetching, broadcast).
//
// The Ledger SDK is MOCKED at the module boundary (the transport + the
// app classes); the byte-level APDU dance belongs to the SDK's own test
// suite — here we pin the CONTRACT of our calls.

import { describe, expect, it, vi, beforeEach } from 'vitest'

/* ── The SDK boundary mocks (hoisted — the factories must not reference
   un-hoisted top-level variables) ── */

const { appCtorCalls, splitSpy, hidCreate, usbCreate } = vi.hoisted(() => ({
    appCtorCalls: { instances: [] },
    splitSpy: vi.fn(),
    hidCreate: vi.fn(),
    usbCreate: vi.fn(),
}))

vi.mock('@ledgerhq/hw-app-btc/lib/BtcOld', () => {
    class FakeBtcOld {
        constructor(transport) {
            this.transport = transport
            this.getWalletPublicKey = vi.fn(async () => ({
                publicKey: '02a0cd81ef8ee2e44b0d36b76816ed6f0f2a4dc47d51e0428c6d54559d70d7aea',
                bitcoinAddress: 'bchtest:qqntm6ckq9r87v47xsjwnddxqha4slm63v2u67zf0x',
                chainCode: '00'.repeat(32),
            }))
            this.createPaymentTransaction = vi.fn(async () => 'deadbeef')
            appCtorCalls.instances.push(this)
        }
    }

    return { default: FakeBtcOld }
})

vi.mock('@ledgerhq/hw-app-btc/lib/splitTransaction', () => ({ splitTransaction: (...args) => splitSpy(...args) }))
vi.mock('@ledgerhq/hw-app-btc/lib/getAppAndVersion.js', () => ({ getAppAndVersion: vi.fn(async () => ({ name: 'Bitcoin Cash', version: '2.2.3' })) }))

vi.mock('@ledgerhq/hw-transport-webhid', () => ({ default: { create: (...a) => hidCreate(...a) } }))
vi.mock('@ledgerhq/hw-transport-webusb', () => ({ default: { create: (...a) => usbCreate(...a) } }))

const { getClusterMock, cluster } = vi.hoisted(() => {
    const cluster = {
        getUtxosWithTokens: vi.fn(async () => []),
        getTransaction: vi.fn(async () => '00'),
        broadcast: vi.fn(async () => 'ok'),
        getBalance: vi.fn(async () => ({ confirmed: 0, unconfirmed: 0 })),
    }

    return { cluster, getClusterMock: vi.fn(async () => cluster) }
})

vi.mock('@/lib/bch/provider.js', () => ({ getCluster: (...a) => getClusterMock(...a) }))

/* ── The imports under test ── */

import {
    ledgerAccountPath,
    pathForDevice,
    lockingForAddress,
    encodeVarint,
    buildOutputScriptHex,
    txidOfHex,
    formatBchSats,
    hardwareTransportSupported,
    groupTokenBalances,
    shortCategory,
    makeWallet,
} from '@/lib/hardware/index.js'
import { LedgerHardwareWallet } from '@/lib/hardware/ledger.js'
import { selectInputs, estimateFeeSatoshis, sendBchFromLedger, fetchTokenBalances } from '@/lib/hardware/ledger-send.js'

/* A REAL chipnet txid/hex pair (captured live 2026-12-11: the 1,000 tMUSD
   funding send to the acceptance wallet) — the txid edge pinned against
   chain truth, not against itself. */
const REAL_TX_HEX = '020000000211ec2a8a31e0e99c684b0f0d1638bce89329f230317578052487cc8db53ba082010000006441a0cd81ef8ee2e44b0d36b76816ed6f0f2a4dc47d51e0428c6d54559d70d7aea4bbe591eba3713095ae5ff9d8ccdb86e8fd56d9a1e7b5f1c9f9ec34c6add4f3734121029027c218db6b98113cd2f0f295a462b0b28669f2ec2b055f0b18414211f3b06affffffff11ec2a8a31e0e99c684b0f0d1638bce89329f230317578052487cc8db53ba08202000000644116057614283dca457631fd3d336c0b0c5242323ebc6a7f969933a4331f99a738bcbd2c6cc3595fd917194f353a902c0efa6f7c6d4775ab1fd1d43d8512fee56f4121029027c218db6b98113cd2f0f295a462b0b28669f2ec2b055f0b18414211f3b06affffffff0280380100000000003eef4b747856bbc0d082fb0bd800ec64018a1bb3879a8672474a33dc301bb1db407910fde80376a91426bdeb1601467f32be3424e9b5a605fb587f7a8b88acda8802000000000040ef4b747856bbc0d082fb0bd800ec64018a1bb3879a8672474a33dc301bb1db407910fe18ddf50576a91456afe2d6a62d43786ec4ffae625a13ee59cb6f0b88ac00000000'
const REAL_TXID = '3221e712810b1879f1665bd29bbf21690b7ae3a0086ebea568c24460e449bbc0'

describe('lib/hardware — pure helpers', () => {
    it('derives the per-network account paths (BCH 145\' mainnet, testnet 1\')', () => {
        expect(ledgerAccountPath('mainnet')).toBe("m/44'/145'/0'/0/0")
        expect(ledgerAccountPath('mainnet', 3)).toBe("m/44'/145'/0'/0/3")
        expect(ledgerAccountPath('chipnet')).toBe("m/44'/1'/0'/0/0")
    })

    it('strips the m/ prefix for the old-style device calls', () => {
        expect(pathForDevice("m/44'/145'/0'/0/0")).toBe("44'/145'/0'/0/0")
        expect(pathForDevice("44'/1'/0'/0/0")).toBe("44'/1'/0'/0/0")
    })

    it('locks CashAddresses to their P2PKH bytecodes and rejects garbage', () => {
        const locking = lockingForAddress('bchtest:qqntm6ckq9r87v47xsjwnddxqha4slm63v2u67zf0x')

        expect(locking).toBeInstanceOf(Uint8Array)
        expect(locking[0]).toBe(0x76) /* OP_DUP */

        expect(() => lockingForAddress('not-an-address')).toThrow(/bad CashAddress/)
    })

    it('encodes CompactSize varints at all three boundaries', () => {
        expect(Array.from(encodeVarint(0))).toEqual([0])
        expect(Array.from(encodeVarint(0xfc))).toEqual([0xfc])
        expect(Array.from(encodeVarint(0xfd))).toEqual([0xfd, 0xfd, 0x00])
        expect(Array.from(encodeVarint(0x1234))).toEqual([0xfd, 0x34, 0x12])
        expect(Array.from(encodeVarint(0x12345678))).toEqual([0xfe, 0x78, 0x56, 0x34, 0x12])
    })

    it('serializes the Ledger outputScriptHex byte-exactly', () => {
        const hex = buildOutputScriptHex([
            {
                valueSatoshis: 1000n,
                lockingBytecode: Uint8Array.of(0x76, 0xa9, 0x14, 0xaa),
            },
            {
                valueSatoshis: 166666n,
                lockingBytecode: Uint8Array.of(0x76, 0xa9, 0x14, 0xbb, 0xcc),
            },
        ])

        /* count=02 · value LE64(1000)=e803… · len=04 · script · value LE64 · len=05 · script */
        expect(hex).toBe('02e8030000000000000476a914aa0a8b0200000000000576a914bbcc')
    })

    it('derives the display-order txid of a REAL chipnet transaction', async () => {
        expect(await txidOfHex(REAL_TX_HEX)).toBe(REAL_TXID)
    })

    it('formats satoshis as BCH with 4-8 decimals', () => {
        expect(formatBchSats(0)).toBe('0.0000')
        expect(formatBchSats(1000)).toBe('0.00001')
        expect(formatBchSats(546)).toBe('0.00000546')
        expect(formatBchSats(100000000)).toBe('1.0000')
    })

    it('groups token holdings by category and skips plain UTXOs', () => {
        const groups = groupTokenBalances([
            { tx_hash: 'aa', tx_pos: 0, value: 80000, token_data: { category: '050b5934bea9a771', amount: 1000 } },
            { tx_hash: 'bb', tx_pos: 1, value: 80000, token_data: { category: '050b5934bea9a771', amount: 250, nft: { capability: 'mutable', commitment: 'ab' } } },
            { tx_hash: 'cc', tx_pos: 2, value: 80000, token_data: { category: '7940dbb11b30dc33', amount: 700 } },
            { tx_hash: 'dd', tx_pos: 3, value: 5000 },
        ])

        /* Largest amount first; NFT-carrying UTXOs count toward their
           category; plain UTXOs are skipped. */
        expect(groups).toEqual([
            { category: '050b5934bea9a771', amount: 1250n, utxoCount: 2 },
            { category: '7940dbb11b30dc33', amount: 700n, utxoCount: 1 },
        ])

        expect(groupTokenBalances([])).toEqual([])
        expect(groupTokenBalances(undefined)).toEqual([])
    })

    it('shortens category hexes for the connect surfaces', () => {
        expect(shortCategory('050b5934bea9a7713e842371d8fb233b14f5596b')).toBe('050b5934…596b')
        expect(shortCategory('050b5934')).toBe('050b5934')
        expect(shortCategory(null)).toBe(null)
    })

    it('detects the browser hardware transports', () => {
        /* jsdom: no navigator.hid / navigator.usb by default. */
        expect(hardwareTransportSupported()).toBe(false)

        navigator.usb = { requestDevice() {} }
        expect(hardwareTransportSupported()).toBe(true)
        delete navigator.usb

        navigator.hid = {}
        expect(hardwareTransportSupported()).toBe(true)
        delete navigator.hid
    })
})

describe('lib/hardware — the Ledger adapter', () => {
    beforeEach(() => {
        vi.clearAllMocks()
        hidCreate.mockImplementation(async () => ({ close: vi.fn(async () => {}), send: vi.fn() }))
        usbCreate.mockImplementation(async () => ({ close: vi.fn(async () => {}), send: vi.fn() }))
        splitSpy.mockImplementation((hex) => ({ rawHex: hex }))
        appCtorCalls.instances.length = 0
    })

    it('prefers WebHID and falls back to WebUSB without navigator.hid', async () => {
        const wallet = new LedgerHardwareWallet()

        /* No navigator.hid in jsdom → the WebUSB fallback. */
        await wallet.ensureApp()

        expect(usbCreate).toHaveBeenCalled()
        expect(hidCreate).not.toHaveBeenCalled()

        await wallet.disconnect()

        /* With navigator.hid present → WebHID first. */
        navigator.hid = {}
        const wallet2 = new LedgerHardwareWallet()

        await wallet2.ensureApp()

        expect(hidCreate).toHaveBeenCalled()

        await wallet2.disconnect()
        delete navigator.hid
    })

    it('translates an "already open" HID failure into the Ledger Live guidance', async () => {
        navigator.hid = {}
        hidCreate.mockImplementationOnce(async () => { throw new Error('The device is already open') })

        const wallet = new LedgerHardwareWallet()

        await expect(wallet.ensureApp()).rejects.toThrow(/CLOSE Ledger Live completely/)

        delete navigator.hid
    })

    it('derives an address ON DEVICE with the cashaddr format and strips m/', async () => {
        const wallet = new LedgerHardwareWallet()
        const account = await wallet.getAddress("m/44'/145'/0'/0/0")

        const app = appCtorCalls.instances[0]

        expect(app.getWalletPublicKey).toHaveBeenCalledWith("44'/145'/0'/0/0", {
            verify: false,
            format: 'cashaddr',
        })
        expect(account).toEqual({
            path: "m/44'/145'/0'/0/0",
            address: 'bchtest:qqntm6ckq9r87v47xsjwnddxqha4slm63v2u67zf0x',
            publicKey: '02a0cd81ef8ee2e44b0d36b76816ed6f0f2a4dc47d51e0428c6d54559d70d7aea',
        })
    })

    it('guards against concurrent address + signing requests', async () => {
        const wallet = new LedgerHardwareWallet()

        await wallet.ensureApp()

        wallet.addressInFlight = true
        await expect(wallet.getAddress("m/44'/145'/0'/0/0")).rejects.toThrow(/already in progress/)
        wallet.addressInFlight = false

        wallet.signInFlight = true
        await expect(wallet.signTransaction({
            derivationPath: "m/44'/145'/0'/0/0",
            inputs: [],
            toAddress: 'bitcoincash:q',
            amountSatoshis: 1n,
            feeSatoshis: 1n,
            rawTxs: {},
        })).rejects.toThrow(/already in progress/)
    })

    it('signs via createPaymentTransaction with the abc additional + the serialized outputs', async () => {
        const wallet = new LedgerHardwareWallet()
        const locking = lockingForAddress('bchtest:qqntm6ckq9r87v47xsjwnddxqha4slm63v2u67zf0x')

        await wallet.ensureApp()

        const app = appCtorCalls.instances[0]

        app.createPaymentTransaction.mockResolvedValueOnce('signedhex')

        const signed = await wallet.signTransaction({
            derivationPath: "m/44'/145'/0'/0/0",
            changeAddress: 'bchtest:qqntm6ckq9r87v47xsjwnddxqha4slm63v2u67zf0x',
            toAddress: 'bchtest:qqntm6ckq9r87v47xsjwnddxqha4slm63v2u67zf0x',
            amountSatoshis: 1000n,
            feeSatoshis: 1000n,
            inputs: [{ txid: REAL_TXID, vout: 9, amountSatoshis: 80000n }],
            rawTxs: { [REAL_TXID]: REAL_TX_HEX },
        })

        /* The old-style call: split raw txs, the path sans m/, the abc
           additional, the complete output set (to + change). */
        expect(app.createPaymentTransaction).toHaveBeenCalledWith({
            inputs: [[{ rawHex: REAL_TX_HEX }, 9]],
            associatedKeysets: ["44'/145'/0'/0/0"],
            changePath: "44'/145'/0'/0/0",
            outputScriptHex: buildOutputScriptHex([
                { valueSatoshis: 1000n, lockingBytecode: locking },
                { valueSatoshis: 80000n - 1000n - 1000n, lockingBytecode: locking },
            ]),
            additionals: ['abc'],
        })
        expect(signed.hex).toBe('signedhex')
        expect(signed.txid).toBe(await txidOfHex('signedhex'))
    })

    it('refuses to sign without the raw previous transactions (old-style trusted inputs)', async () => {
        const wallet = new LedgerHardwareWallet()

        await wallet.ensureApp()

        await expect(wallet.signTransaction({
            derivationPath: "m/44'/145'/0'/0/0",
            toAddress: 'bchtest:qqntm6ckq9r87v47xsjwnddxqha4slm63v2u67zf0x',
            amountSatoshis: 1000n,
            feeSatoshis: 1n,
            inputs: [{ txid: REAL_TXID, vout: 0, amountSatoshis: 80000n }],
            rawTxs: {},
        })).rejects.toThrow(/Missing raw transaction/)
    })

    it('refuses an underfunded sign request', async () => {
        const wallet = new LedgerHardwareWallet()

        await wallet.ensureApp()

        await expect(wallet.signTransaction({
            derivationPath: "m/44'/145'/0'/0/0",
            toAddress: 'bchtest:qqntm6ckq9r87v47xsjwnddxqha4slm63v2u67zf0x',
            amountSatoshis: 100000n,
            feeSatoshis: 1000n,
            inputs: [{ txid: REAL_TXID, vout: 0, amountSatoshis: 80000n }],
            rawTxs: { [REAL_TXID]: REAL_TX_HEX },
        })).rejects.toThrow(/Insufficient funds/)
    })

    it('drops the change output below the 546 dust threshold', async () => {
        const wallet = new LedgerHardwareWallet()

        await wallet.ensureApp()

        const app = appCtorCalls.instances[appCtorCalls.instances.length - 1]

        app.createPaymentTransaction.mockResolvedValueOnce('signedhex')

        await wallet.signTransaction({
            derivationPath: "m/44'/145'/0'/0/0",
            changeAddress: 'bchtest:qqntm6ckq9r87v47xsjwnddxqha4slm63v2u67zf0x',
            toAddress: 'bchtest:qqntm6ckq9r87v47xsjwnddxqha4slm63v2u67zf0x',
            amountSatoshis: 1000n,
            feeSatoshis: 1n,
            inputs: [{ txid: REAL_TXID, vout: 0, amountSatoshis: 1200n }],
            rawTxs: { [REAL_TXID]: REAL_TX_HEX },
        })

        /* change = 1200 - 1000 - 1 = 199 < 546 → only the recipient. */
        const call = app.createPaymentTransaction.mock.calls[0][0]

        expect(call.outputScriptHex).toBe(buildOutputScriptHex([{
            valueSatoshis: 1000n,
            lockingBytecode: lockingForAddress('bchtest:qqntm6ckq9r87v47xsjwnddxqha4slm63v2u67zf0x'),
        }]))
    })

    it('closes the transport and forgets the app on disconnect', async () => {
        const wallet = new LedgerHardwareWallet()

        await wallet.ensureApp()

        const transport = wallet.transport
        const closeSpy = vi.spyOn(transport, 'close')

        await wallet.disconnect()

        expect(closeSpy).toHaveBeenCalled()
        expect(wallet.transport).toBeNull()
        expect(wallet.app).toBeNull()
    })

    it('makes Ledger wallets through the factory', () => {
        expect(makeWallet('ledger')).toBeInstanceOf(LedgerHardwareWallet)
        expect(() => makeWallet('trezor')).toThrow(/Unknown hardware wallet kind/)
    })
})

describe('lib/hardware — the send builder', () => {
    it('estimates the fee (1 sat/B with the 1000-sat floor)', () => {
        expect(estimateFeeSatoshis(0, 0)).toBe(1000n)
        expect(estimateFeeSatoshis(5, 2)).toBe(1000n) /* 820 below the floor */
        expect(estimateFeeSatoshis(10, 2)).toBe(1560n) /* 10 + 1480 + 70 */
    })

    it('selects the largest-first UTXOs and skips tokens and dust', () => {
        const selection = selectInputs([
            { tx_hash: 'aa', tx_pos: 0, value: 600, token_data: { category: 'cat' } },
            { tx_hash: 'bb', tx_pos: 1, value: 546 },
            { tx_hash: 'cc', tx_pos: 2, value: 5000 },
            { tx_hash: 'dd', tx_pos: 3, value: 30000 },
        ], 10000n)

        /* 30000 alone covers 10000 + fee → one input, no tokens/dust. */
        expect(selection.selected).toEqual([{ tx_hash: 'dd', tx_pos: 3, value: 30000 }])
        expect(selection.feeSatoshis).toBe(1000n)
        expect(selection.shortfall).toBeUndefined()
    })

    it('reports the shortfall when the address cannot fund the send', () => {
        const selection = selectInputs([{ tx_hash: 'aa', tx_pos: 0, value: 1000 }], 100000n)

        expect(selection.shortfall).toBeGreaterThan(0n)
    })

    it('census-counts token UTXOs for the burn-guard message (never selects them)', () => {
        const selection = selectInputs([
            { tx_hash: 'aa', tx_pos: 0, value: 30000 },
            { tx_hash: 'tt', tx_pos: 1, value: 80000, token_data: { category: '050b5934bea9a771', amount: 1000 } },
        ], 10000n)

        /* Funded by the plain UTXO alone; the token UTXO is counted but
           NEVER selected. */
        expect(selection.selected).toEqual([{ tx_hash: 'aa', tx_pos: 0, value: 30000 }])
        expect(selection.tokenUtxoCount).toBe(1)

        /* And in the shortfall case the count rides along for the error. */
        const short = selectInputs([
            { tx_hash: 'aa', tx_pos: 0, value: 1000 },
            { tx_hash: 'tt', tx_pos: 1, value: 80000, token_data: { category: '050b5934bea9a771', amount: 1000 } },
        ], 100000n)

        expect(short.shortfall).toBeGreaterThan(0n)
        expect(short.tokenUtxoCount).toBe(1)
    })

    it('says the burn guard plainly when tokens exist but cannot fund the send', async () => {
        const wallet = { signTransaction: vi.fn() }

        cluster.getUtxosWithTokens.mockResolvedValueOnce([
            { tx_hash: 'aa', tx_pos: 0, value: 1000 },
            { tx_hash: 'tt', tx_pos: 1, value: 80000, token_data: { category: '050b5934bea9a771', amount: 1000 } },
        ])

        await expect(sendBchFromLedger({
            networkId: 'mainnet',
            address: 'bchtest:qqntm6ckq9r87v47xsjwnddxqha4slm63v2u67zf0x',
            derivationPath: "m/44'/145'/0'/0/0",
            wallet,
            toAddress: 'bitcoincash:qpv4n2kyy6w8n50n3xx4ty8etxekksuqnu44erzapf',
            amountSatoshis: 100000n,
        })).rejects.toThrow(/BURN the tokens/)

        expect(wallet.signTransaction).not.toHaveBeenCalled()
    })

    it('fetches the grouped token holdings over the cluster', async () => {
        cluster.getUtxosWithTokens.mockResolvedValueOnce([
            { tx_hash: 'aa', tx_pos: 0, value: 80000, token_data: { category: '050b5934bea9a771', amount: 1000 } },
            { tx_hash: 'dd', tx_pos: 3, value: 5000 },
        ])

        const tokens = await fetchTokenBalances({
            networkId: 'mainnet',
            address: 'bchtest:qqntm6ckq9r87v47xsjwnddxqha4slm63v2u67zf0x',
        })

        expect(tokens).toEqual([{ category: '050b5934bea9a771', amount: 1000n, utxoCount: 1 }])

        cluster.getUtxosWithTokens.mockResolvedValueOnce('garbage')
        await expect(fetchTokenBalances({
            networkId: 'mainnet',
            address: 'bchtest:qqntm6ckq9r87v47xsjwnddxqha4slm63v2u67zf0x',
        })).rejects.toThrow(/UTXO query failed/)
    })

    it('builds, signs, and broadcasts through the Fulcrum cluster', async () => {
        cluster.getUtxosWithTokens.mockResolvedValueOnce([
            { tx_hash: REAL_TXID, tx_pos: 9, value: 80000 },
        ])
        cluster.getTransaction.mockResolvedValueOnce(REAL_TX_HEX)
        cluster.broadcast.mockResolvedValueOnce(REAL_TXID)

        const wallet = {
            signTransaction: vi.fn(async () => ({ hex: REAL_TX_HEX, txid: REAL_TXID })),
        }

        const result = await sendBchFromLedger({
            networkId: 'mainnet',
            address: 'bchtest:qqntm6ckq9r87v47xsjwnddxqha4slm63v2u67zf0x',
            derivationPath: "m/44'/145'/0'/0/0",
            wallet,
            toAddress: 'bitcoincash:qpv4n2kyy6w8n50n3xx4ty8etxekksuqnu44erzapf',
            amountSatoshis: 10000n,
        })

        expect(wallet.signTransaction).toHaveBeenCalledWith(expect.objectContaining({
            derivationPath: "m/44'/145'/0'/0/0",
            toAddress: 'bitcoincash:qpv4n2kyy6w8n50n3xx4ty8etxekksuqnu44erzapf',
            amountSatoshis: 10000n,
            inputs: [{ txid: REAL_TXID, vout: 9, amountSatoshis: 80000n }],
            rawTxs: { [REAL_TXID]: REAL_TX_HEX },
        }))
        expect(result.txid).toBe(REAL_TXID)
        expect(cluster.broadcast).toHaveBeenCalledWith(REAL_TX_HEX)
    })

    it('refuses the send on a failed UTXO query or an unfundable amount', async () => {
        const wallet = { signTransaction: vi.fn() }

        cluster.getUtxosWithTokens.mockResolvedValueOnce('garbage')
        await expect(sendBchFromLedger({
            networkId: 'mainnet',
            address: 'bchtest:qqntm6ckq9r87v47xsjwnddxqha4slm63v2u67zf0x',
            derivationPath: "m/44'/145'/0'/0/0",
            wallet,
            toAddress: 'bitcoincash:qpv4n2kyy6w8n50n3xx4ty8etxekksuqnu44erzapf',
            amountSatoshis: 1n,
        })).rejects.toThrow(/UTXO query failed/)

        cluster.getUtxosWithTokens.mockResolvedValueOnce([])
        await expect(sendBchFromLedger({
            networkId: 'mainnet',
            address: 'bchtest:qqntm6ckq9r87v47xsjwnddxqha4slm63v2u67zf0x',
            derivationPath: "m/44'/145'/0'/0/0",
            wallet,
            toAddress: 'bitcoincash:qpv4n2kyy6w8n50n3xx4ty8etxekksuqnu44erzapf',
            amountSatoshis: 1n,
        })).rejects.toThrow(/Insufficient funds|No spendable UTXOs/)
    })
})
