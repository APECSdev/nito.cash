// apps/web/src/lib/hardware/ledger-send.js
//
// The Ledger BCH send flow: UTXO selection over the wallet's own Fulcrum
// cluster, the raw previous transactions, on-device signing, broadcast.
// (The Sidecoin HardwareWalletView send pipeline, adapted: their Esplora
// reads become Fulcrum requests, their coin selection becomes
// largest-first, the fee policy matches the wallet's own 1 sat/B floor.)
//
// v2 TOKEN TRUTH (verified against Ledger's shipping app source — lib-app-
// bitcoin main 2026-11-16, the app-bitcoin-legacy 2.4.15 lineage): the device
// app's output review REFUSES every output script that is not plain P2PKH /
// P2SH / null-OP_RETURN (check_output_displayable -> output_script_is_regular)
// — a CashToken output's script starts with the 0xEF token prefix, so the
// device will not sign any transaction carrying a token output. Token SENDS
// from a Ledger address are therefore UPSTREAM-BLOCKED until Ledger adds
// CashTokens awareness to the BCH app.
//
// THE BURN GUARD: token-bearing UTXOs are NEVER selected for plain sends —
// and MUST never be: spending a token input without re-emitting it to a
// token output is a consensus-legal BURN (the device app does not know
// tokens exist and would sign it). This selector is the wallet's burn
// protection; the shortfall error says so explicitly when the address also
// holds tokens.

import { getCluster } from '../bch/provider.js'
import { formatBchSats, groupTokenBalances } from './types.js'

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

    /* The burn guard's census: how many token UTXOs this address holds
       (NEVER selected — see the header). Surfaced with the shortfall so the
       error can say WHY the tokens do not help fund the send. */
    const tokenUtxoCount = (utxos || []).filter((u) => u.token_data).length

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
                tokenUtxoCount,
            }
        }
    }

    /* Not fundable even with everything. */
    const fee = estimateFeeSatoshis(selected.length || 1, 2)

    return {
        selected,
        totalSatoshis: total,
        feeSatoshis: fee,
        tokenUtxoCount,
        shortfall: target + fee - total,
    }
}

/**
 * The account's CashToken holdings, grouped by category (READ-ONLY —
 * token sends are upstream-blocked; see the header). One Fulcrum call.
 *
 * @param {object} params { networkId, address }
 * @returns {Promise<Array>} [{ category, amount: BigInt, utxoCount }]
 */
export async function fetchTokenBalances({ networkId, address }) {
    const cluster = await getCluster(networkId)
    const utxos = await cluster.getUtxosWithTokens(address)

    if (!Array.isArray(utxos)) {
        throw new Error('The UTXO query failed for ' + address)
    }

    return groupTokenBalances(utxos)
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
        /* The burn guard says it plainly: tokens at the address are never
           spent (the Ledger app cannot sign token outputs — see the header)
           and spending them without re-emitting would BURN them. */
        const burnNote = selection.tokenUtxoCount > 0
            ? ' This address also holds ' + selection.tokenUtxoCount +
              ' token UTXO(s), which are NEVER spent from the device: the Ledger app cannot sign token transactions yet, and spending a token input without re-emitting it would BURN the tokens.'
            : ''

        throw new Error(
            'Insufficient funds: the address holds ' + formatBchSats(selection.totalSatoshis) +
            ' BCH, the send needs ' + formatBchSats(BigInt(amountSatoshis) + selection.feeSatoshis) + ' BCH.' + burnNote,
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
