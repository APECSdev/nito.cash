// apps/web/src/lib/hardware/types.js
//
// The hardware-wallet SHAPES + the pure helpers for the BCH hardware
// signers (Ledger first). Ported from the Sidecoin production
// implementation (../sidecoin/apps/wallet/src/hardware/), specialized for
// the nito.cash BCH stack: libauth locking, sats-first amounts, our network
// ids, plain-P2PKH (no segwit) signing.
//
// SHAPES (JSDoc contract, used by ledger.js and the store):
//
//  HardwareAccount   { path, address, publicKey }
//                    — path: the full BIP-32 path (m/44'/{coin}'/0'/0/{index})
//                    — address: the FULL CashAddress (bitcoincash:q… / bchtest:q…)
//                    — publicKey: the compressed public key, hex
//
//  HardwareInput     { txid, vout, amountSatoshis }
//                    — a single P2PKH input (UTXO) to sign
//
//  HardwareSignRequest { network, derivationPath, inputs[], toAddress,
//                        amountSatoshis, feeSatoshis, rawTxs{} }
//                    — build the outputs (to + change back to the SAME
//                      address, v1) and sign every input at derivationPath
//                      on the device; rawTxs (raw hex per input txid) is
//                      REQUIRED for the old-style Ledger apps (trusted inputs)
//
//  HardwareSignedTx  { hex, txid }
//                    — the fully-signed, broadcast-ready transaction
//
// Like the MetaMask module, the hardware layer holds NO private keys and
// derives NOTHING locally — every address and every signature comes from
// the device itself. The app-side code is session plumbing only.

import { cashAddressToLockingBytecode, hash256, hexToBin, instantiateSha256 } from '@bitauth/libauth'

/**
 * The full BIP-32 account/address path for a Ledger BCH account.
 *
 * Mainnet: coin type 145' (the BCH standard — the same coin type as the
 * wallet's own HD keys, though the Ledger keys are INDEPENDENT of the
 * wallet seed). Chipnet: coin type 1' — Ledger's TESTNET apps follow the
 * testnet convention (44'/1'), same as Ledger's own Bitcoin Test app.
 *
 * (The old-style apps do not hard-validate the coin type — but staying on
 * the per-network convention matches what Ledger Live itself derives, so
 * the device shows the same account the user sees there.)
 *
 * @param {string} networkId 'mainnet' | 'chipnet'
 * @param {number} addressIndex the address index (v1: 0)
 * @returns {string} the m/-prefixed display path
 */
export function ledgerAccountPath(networkId, addressIndex = 0) {
    const coinType = networkId === 'mainnet' ? '145\'' : '1\''

    return `m/44'/${coinType}/0'/0/${addressIndex}`
}

/**
 * Strip the m/ prefix for the old-style Ledger app calls
 * (the BtcOld API takes "44'/145'/0'/0/0" — no m/ prefix).
 */
export function pathForDevice(path) {
    return path.replace(/^m\//, '')
}

/**
 * The P2PKH locking bytecode for a CashAddress (libauth returns
 * { bytecode, hash } — take .bytecode, the send-tpusd convention).
 */
export function lockingForAddress(address) {
    const result = cashAddressToLockingBytecode(address)

    if (typeof result === 'string' || !result.bytecode) {
        throw new Error('bad CashAddress: ' + address)
    }

    return result.bytecode
}

/**
 * Encode a Bitcoin CompactSize varint (the sidecoin encodeVarint port).
 */
export function encodeVarint(n) {
    if (n < 0xfd) return Uint8Array.of(n)

    if (n <= 0xffff) {
        return Uint8Array.of(0xfd, n & 0xff, (n >> 8) & 0xff)
    }

    return Uint8Array.of(0xfe, n & 0xff, (n >> 8) & 0xff, (n >> 16) & 0xff, (n >> 24) & 0xff)
}

/**
 * Build the serialized output script (varint count + per output: value LE64 +
 * varint length + script) that the old-style Ledger createPaymentTransaction
 * expects for outputScriptHex (the sidecoin buildOutputScriptHex port).
 *
 * @param {Array} outputs [{ valueSatoshis: bigint, lockingBytecode: Uint8Array }]
 * @returns {string} hex
 */
export function buildOutputScriptHex(outputs) {
    const parts = [encodeVarint(outputs.length)]

    for (const out of outputs) {
        const value = new Uint8Array(8)
        const view = new DataView(value.buffer)

        view.setBigUint64(0, out.valueSatoshis, true)
        parts.push(value)
        parts.push(encodeVarint(out.lockingBytecode.length))
        parts.push(out.lockingBytecode)
    }

    let hex = ''

    for (const part of parts) {
        for (const byte of part) {
            hex += byte.toString(16).padStart(2, '0')
        }
    }

    return hex
}

/**
 * The display-order txid of a fully-signed transaction hex
 * (double-sha256 reversed — libauth hash256 IS the double).
 */
export async function txidOfHex(hex) {
    const sha256 = await instantiateSha256()

    return Array.from(hash256(hexToBin(hex), sha256)).reverse()
        .map((b) => b.toString(16).padStart(2, '0'))
        .join('')
}

/**
 * Whether THIS browser can talk to a hardware wallet at all
 * (WebHID or WebUSB — Chromium desktop over HTTPS/localhost).
 */
export function hardwareTransportSupported() {
    if (typeof navigator === 'undefined') return false

    return ('hid' in navigator) || !!(navigator.usb && typeof navigator.usb.requestDevice === 'function')
}

/**
 * Format raw satoshis for the connect surfaces (BCH with at least 4
 * decimals, up to 8 — the exactDecimals convention of
 * utils/getFormattedValue, without its unit switching).
 */
export function formatBchSats(satoshis) {
    const value = Number(satoshis) / 100000000
    let t = value.toFixed(8)

    while (t.endsWith('0') && (t.length - t.indexOf('.') - 1) > 4) {
        t = t.slice(0, -1)
    }

    return t
}

/**
 * Group a Fulcrum UTXO list by token category — the Ledger account's
 * CashToken holdings (READ-ONLY VISIBILITY; see the note in
 * ledger-send.js for why token UTXOs are never spent from the device).
 *
 * The Fulcrum shape: u.token_data = { category: <hex string>, amount:
 * <fungible integer>, nft?: { capability, commitment } }. UTXOs without
 * token_data are skipped; NFT-carrying UTXOs count toward the category
 * they ride on.
 *
 * @param {Array} utxos the raw Fulcrum UTXO list
 * @returns {Array} [{ category, amount: BigInt, utxoCount }] sorted by
 *   amount (largest first), then category
 */
export function groupTokenBalances(utxos) {
    const groups = {}

    for (const u of utxos || []) {
        const token = u.token_data

        if (!token || !token.category) continue

        const amount = BigInt(token.amount ?? 0)

        if (!groups[token.category]) {
            groups[token.category] = { category: token.category, amount: 0n, utxoCount: 0 }
        }

        groups[token.category].amount += amount
        groups[token.category].utxoCount += 1
    }

    return Object.values(groups)
        .sort((a, b) => (a.amount > b.amount ? -1 : a.amount < b.amount ? 1 : a.category < b.category ? -1 : 1))
}

/**
 * A short display form for a category hex: the first 8 + last 4 chars
 * (the connect surfaces show it beside the amount — the full hex stays
 * available in the row's title/tooltip).
 */
export function shortCategory(categoryHex) {
    if (!categoryHex || categoryHex.length <= 14) return categoryHex

    return categoryHex.slice(0, 8) + '…' + categoryHex.slice(-4)
}
