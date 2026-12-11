// apps/web/src/lib/hardware/ledger-send.js
//
// The Ledger BCH send flow: UTXO selection over the wallet's own Fulcrum
// cluster, the raw previous transactions, on-device signing, broadcast.
// (The Sidecoin HardwareWalletView send pipeline, adapted: their Esplora
// reads become Fulcrum requests, their coin selection becomes
// largest-first, the fee policy matches the wallet's own 1 sat/B floor.)
//
// v1 SCOPE: plain BCH sends only — token-bearing UTXOs are NEVER selected
// (the Ledger app signs the BCH side; a CashToken-aware send is a v2).

import { getCluster } from '../bch/provider.js'
import { formatBchSats } from './types.js'

/* A conservative P2PKH signed-size estimate (bytes): 10 overhead + 148
   per signed input + 35 per output, at the wallet's 1 sat/B policy, with
   the 1,000-sat floor (the dust-guard convention used across the app). */
export function estimateFeeSatoshis(inputCount, outputCount) {
    const size = 10 + inputCount * 148 + outputCount * 35

    return BigInt(Math.max(size, 1000))
}

/**
 * Select UTXOs largest-first until the amount + fee is covered.
 *
 * @returns {object} { selected, totalSatoshis, feeSatoshis } or
 *   { shortfall } when the address cannot fund the send
 */
export function selectInputs(utxos, amountSatoshis) {
    const plain = utxos
        .filter((u) => !u.token_data && u.value > 546)
        .sort((a, b) => b.value - a.value)

    let total = 0n
    const selected = []
    const target = BigInt(amountSatoshis)

    /* Two passes: the fee grows with the input count, so keep adding
       until total covers amount + fee at the CURRENT selection size. */
    for (const u of plain) {
        selected.push(u)
        total += BigInt(u.value)

        const fee = estimateFeeSatoshis(selected.length, 2)

        if (total >= target + fee) {
            return {
                selected,
                totalSatoshis: total,
                feeSatoshis: fee,
            }
        }
    }

    /* Not fundable even with everything. */
    const fee = estimateFeeSatoshis(selected.length || 1, 2)

    return {
        selected,
        totalSatoshis: total,
        feeSatoshis: fee,
        shortfall: target + fee - total,
    }
}

/**
 * Build, sign on the device, and broadcast a plain-BCH send from a
 * Ledger-derived address.
 *
 * @param {object} params { networkId, address, derivationPath, wallet,
 *   toAddress, amountSatoshis }
 * @returns {Promise<object>} { txid, hex, feeSatoshis }
 */
export async function sendBchFromLedger({ networkId, address, derivationPath, wallet, toAddress, amountSatoshis }) {
    if (!address || !derivationPath || !wallet) {
        throw new Error('The Ledger account must be connected before sending.')
    }

    const cluster = await getCluster(networkId)
    const utxos = await cluster.getUtxosWithTokens(address)

    if (!Array.isArray(utxos)) {
        throw new Error('The UTXO query failed for ' + address)
    }

    const selection = selectInputs(utxos, amountSatoshis)

    if (selection.shortfall !== undefined && selection.shortfall > 0n) {
        throw new Error(
            'Insufficient funds: the address holds ' + formatBchSats(selection.totalSatoshis) +
            ' BCH, the send needs ' + formatBchSats(BigInt(amountSatoshis) + selection.feeSatoshis) + ' BCH.',
        )
    }

    if (!selection.selected.length) {
        throw new Error('No spendable UTXOs at ' + address + '.')
    }

    /* The old-style signing needs every input's raw previous tx. */
    const rawTxs = {}
    const uniqueTxids = [...new Set(selection.selected.map((u) => u.tx_hash))]

    for (const txid of uniqueTxids) {
        const raw = await cluster.getTransaction(txid)

        if (typeof raw !== 'string' || !raw) {
            throw new Error('Could not fetch the raw transaction ' + txid + '.')
        }
        rawTxs[txid] = raw
    }

    const signed = await wallet.signTransaction({
        networkId,
        derivationPath,
        changeAddress: address,
        toAddress,
        amountSatoshis: BigInt(amountSatoshis),
        feeSatoshis: selection.feeSatoshis,
        inputs: selection.selected.map((u) => ({
            txid: u.tx_hash,
            vout: u.tx_pos,
            amountSatoshis: BigInt(u.value),
        })),
        rawTxs,
    })

    const broadcastResult = await cluster.broadcast(signed.hex)

    if (typeof broadcastResult === 'object') {
        throw new Error('Broadcast failed: ' + JSON.stringify(broadcastResult))
    }

    return {
        txid: signed.txid,
        hex: signed.hex,
        feeSatoshis: selection.feeSatoshis,
    }
}
