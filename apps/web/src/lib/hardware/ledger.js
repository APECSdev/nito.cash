// apps/web/src/lib/hardware/ledger.js
//
// Ledger hardware wallet adapter (read + sign) for BITCOIN CASH.
//
// Ported from the Sidecoin PRODUCTION implementation
// (../sidecoin/apps/wallet/src/hardware/ledger.ts) — their transport
// strategy, the connection UX errors, the in-flight guards and the
// disconnect hygiene are carried over; the BCH specialization replaces
// their segwit/PSBT signing:
//
//  · The BCH device apps ("Bitcoin Cash" / "Bitcoin Cash Test") are
//    OLD-STYLE apps (BtcOld protocol) — the new app-bitcoin-new PSBT
//    flow does NOT apply to BCH, so there is no PSBTv2/wallet-policy
//    path here, only the old-protocol createPaymentTransaction.
//  · Addresses: getWalletPublicKey(path, { format: 'cashaddr' }) — the
//    app returns the FULL CashAddress (bitcoincash:q… / bchtest:q…).
//  · Signing: createPaymentTransaction with additionals ['abc'] — the
//    SDK sets useBip143 and the BCH app computes the BIP143
//    SIGHASH_ALL|FORKID digest on device; the returned tx carries
//    ECDSA-DER scriptSigs (consensus-valid for BCH P2PKH — opCheckSig
//    accepts both ECDSA and 64-byte Schnorr since the 2019 upgrade).
//  · Every input needs its raw previous transaction (old-style trusted
//    inputs) — the caller supplies rawTxs{}.
//  · The change returns to the SAME address in v1 (the app auto-approves
//    the change output it can derive at changePath).
//
//  REQUIRED DEVICE APP: "Bitcoin Cash" for mainnet / "Bitcoin Cash Test"
//  for chipnet (Ledger Live → My Ledger → install; the test app needs
//  Developer mode enabled in Ledger Live settings).
//
//  IMPORTANT: Ledger Live desktop must be CLOSED before connecting. It
//  holds exclusive access to the HID interface and prevents the browser
//  from opening the device (the #1 connect failure — sidecoin's field
//  experience).
//
//  Chromium desktop + HTTPS/localhost only (WebHID/WebUSB availability).

import BtcOld from '@ledgerhq/hw-app-btc/lib/BtcOld'
import { splitTransaction } from '@ledgerhq/hw-app-btc/lib/splitTransaction'

import { buildOutputScriptHex, lockingForAddress, pathForDevice, txidOfHex } from './types.js'

export class LedgerHardwareWallet {
    constructor() {
        this.name = 'Ledger'
        this.transport = null
        this.app = null
        this.addressInFlight = false
        this.signInFlight = false
    }

    /**
     * Open the transport + the old-style app. WebHID first (the same
     * interface Ledger Live uses — the robust path on Chromium), WebUSB
     * as the fallback for browsers without WebHID (the sidecoin order).
     */
    async ensureApp() {
        if (this.app) return this.app

        if (this.transport) {
            try {
                await this.transport.close()
            } catch (_err) {
                /* already closed */
            }
            this.transport = null
        }

        if (typeof navigator !== 'undefined' && 'hid' in navigator) {
            const { default: TransportWebHID } = await import('@ledgerhq/hw-transport-webhid')

            try {
                this.transport = await TransportWebHID.create()
            } catch (hidErr) {
                const msg = hidErr?.message ?? String(hidErr)

                if (/already open/i.test(msg)) {
                    throw new Error(
                        'Could not open the Ledger device.\n\n' +
                        'The device reports it is already open. This can happen if:\n' +
                        '• Ledger Live is running (quit the app completely)\n' +
                        '• Another browser tab is using the device\n' +
                        '• A previous session didn\'t release the connection\n\n' +
                        'Please:\n' +
                        '1. CLOSE Ledger Live completely (quit, don\'t minimize)\n' +
                        '2. Close other browser tabs that may use the device\n' +
                        '3. Disconnect and reconnect your Ledger\n' +
                        '4. Refresh this page and click Connect again',
                    )
                }
                if (/Failed to open|busy|unable|access/i.test(msg)) {
                    throw new Error(
                        'Could not open the Ledger device.\n\n' +
                        'This usually means Ledger Live is running and holding the ' +
                        'device. Please:\n' +
                        '1. CLOSE Ledger Live completely (quit the app, don\'t just ' +
                        'minimize it)\n' +
                        '2. Disconnect and reconnect your Ledger device\n' +
                        '3. Click Connect again\n\n' +
                        'Ledger Live holds exclusive access to the device.',
                    )
                }
                throw hidErr
            }
        } else {
            const { default: TransportWebUSB } = await import('@ledgerhq/hw-transport-webusb')

            this.transport = await TransportWebUSB.create()
        }

        /* Diagnostics only (the sidecoin pattern): read the running app
           name + version for the console. The BCH apps are old-style and
           answer getAppAndVersion; a failure here is not fatal. */
        try {
            const { getAppAndVersion } = await import('@ledgerhq/hw-app-btc/lib/getAppAndVersion.js')

            const info = await getAppAndVersion(this.transport)

            console.log('[Ledger] Connected to "' + info.name + '" v' + info.version)
        } catch (diagErr) {
            console.error('[Ledger] Failed to read app version:', diagErr)
        }

        this.app = new BtcOld(this.transport)

        return this.app
    }

    async connect() {
        await this.ensureApp()
    }

    /**
     * Derive an address ON DEVICE.
     *
     * @param {string} path the full m/-prefixed BIP-32 path
     * @param {object} opts { verify: boolean } — verify shows the address
     *   on the device screen for the receive/verify flow
     * @returns {Promise<object>} { path, address, publicKey }
     */
    async getAddress(path, opts = {}) {
        if (this.addressInFlight) {
            throw new Error('Address request already in progress.')
        }
        this.addressInFlight = true

        try {
            const app = await this.ensureApp()
            const result = await app.getWalletPublicKey(pathForDevice(path), {
                verify: !!opts.verify,
                format: 'cashaddr',
            })

            return {
                path,
                address: result.bitcoinAddress,
                publicKey: result.publicKey,
            }
        } finally {
            this.addressInFlight = false
        }
    }

    /**
     * Sign a BCH P2PKH transaction on the device (old-protocol path).
     *
     * @param {object} req the HardwareSignRequest (see types.js): network,
     *   derivationPath, inputs[], toAddress, amountSatoshis, feeSatoshis,
     *   rawTxs{}
     * @returns {Promise<object>} { hex, txid }
     */
    async signTransaction(req) {
        if (this.signInFlight) {
            throw new Error('Signing request already in progress.')
        }
        this.signInFlight = true

        try {
            const app = await this.ensureApp()

            /* Inputs: the old-style apps need the SPLIT raw previous
               transaction per input (trusted inputs). */
            const inputs = []
            const associatedKeysets = []

            for (const u of req.inputs) {
                const rawTx = req.rawTxs?.[u.txid]

                if (!rawTx) {
                    throw new Error(
                        'Missing raw transaction for input ' + u.txid + '. ' +
                        'Required for the old-style Ledger signing.',
                    )
                }
                inputs.push([splitTransaction(rawTx), u.vout])
                associatedKeysets.push(pathForDevice(req.derivationPath))
            }

            /* Outputs: the recipient + the change back to the SAME address
               (v1). outputScriptHex = the complete output set. */
            const outputs = [{
                valueSatoshis: req.amountSatoshis,
                lockingBytecode: lockingForAddress(req.toAddress),
            }]

            let totalInput = 0n

            for (const u of req.inputs) totalInput += u.amountSatoshis

            const change = totalInput - req.amountSatoshis - req.feeSatoshis

            if (change < 0n) {
                throw new Error(
                    'Insufficient funds: inputs ' + totalInput + ' < amount ' +
                    req.amountSatoshis + ' + fee ' + req.feeSatoshis + '.',
                )
            }

            if (change > 546n) {
                if (!req.changeAddress) {
                    throw new Error('Missing changeAddress for the change output.')
                }
                outputs.push({
                    valueSatoshis: change,
                    lockingBytecode: lockingForAddress(req.changeAddress),
                })
            }

            const signedHex = await app.createPaymentTransaction({
                inputs,
                associatedKeysets,
                changePath: pathForDevice(req.derivationPath),
                outputScriptHex: buildOutputScriptHex(outputs),
                additionals: ['abc'],
            })

            return { hex: signedHex, txid: await txidOfHex(signedHex) }
        } finally {
            this.signInFlight = false
        }
    }

    async disconnect() {
        try {
            await this.transport?.close?.()
        } catch (_err) {
            /* ignore */
        }
        this.transport = null
        this.app = null
    }
}
