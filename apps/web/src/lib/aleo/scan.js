// apps/web/src/lib/aleo/scan.js
//
// USDCx record scanning (the Aleo RECEIVE path): register the account's
// view key with Provable's public Record Scanner Service and fetch the
// usdcx_stablecoin.aleo Token records it finds.
//
// PROTOCOL (the SDK's RecordScanner, verified live 2026-12-11 on BOTH the
// /mainnet and /testnet gateways):
//   1. GET  {scanner}/{network}/pubkey        → the service's ephemeral
//      CryptoBox public key + key_id.
//   2. POST {scanner}/{network}/register/encrypted { key_id, ciphertext } —
//      the view key + start block SEALED to that ephemeral key (the view
//      key never travels in plaintext; see account.js for the trust note).
//   3. POST {scanner}/{network}/records/owned { uuid, filter, unspent } →
//      the owned records. With decryptEnabled the SDK decrypts each
//      record_ciphertext IN PLACE (client-side, wasm) into record_plaintext.
//
// Registration is idempotent per view key (the service derives a stable
// scanning UUID from the key), so re-registering on every scan is safe.
// startBlock 0 asks the service to cover full history — correct for a
// wallet restored onto a device (records may pre-date the first open); the
// service handles the scan load (it is their standard product flow — the
// official Aleo wallets use the same service).
//
// NETWORKS: the scan takes the network config from lib/aleo/account.js
// (mainnet: usdcx_stablecoin.aleo · testnet: test_usdcx_stablecoin.aleo —
// both verified live; the SDK BUILD selects the gateway's /mainnet or
// /testnet segment + the consensus parameters).

import { getAleoNetwork, loadAleoSdk } from '@/lib/aleo/account.js'

/*
 * Parse owned usdcx Token records into a balance summary (PURE — exported
 * for direct unit testing).
 *
 * Each record entry carries either a decrypted `record_plaintext` (the
 * SDK decrypts ciphertexts in place when a view key is registered with the
 * scanner) or only a `record_ciphertext` we cannot open (foreign record /
 * stale registration). A Token plaintext looks like:
 *   { owner: aleo1….private, amount: 1234567u128.private, _nonce: …field.public }
 * Only records owned by OUR address count toward the balance.
 */
export function parseTokenRecords(records, address) {
    let balanceMicro = BigInt(0)
    let recordCount = 0

    for (const record of Array.isArray(records) ? records : []) {
        const plaintext = record && record.record_plaintext

        if (typeof plaintext !== 'string' || plaintext.indexOf('amount:') === -1) {
            continue
        }

        const ownerMatch = plaintext.match(/owner:\s*(aleo1[a-z0-9]{58})/)
        const amountMatch = plaintext.match(/amount:\s*(\d+)u128/)

        if (!ownerMatch || !amountMatch || ownerMatch[1] !== address) {
            continue
        }

        balanceMicro += BigInt(amountMatch[1])
        recordCount += 1
    }

    return { balanceMicro: balanceMicro.toString(), recordCount }
}

/*
 * Scan the account's USDCx holdings via the Record Scanner Service.
 *
 * Requires the account's { viewKey, address } strings (from
 * deriveAleoAccount) + the network key ('mainnet' | 'testnet' — the store
 * maps chipnet to testnet). Returns { balanceMicro, recordCount, records }.
 * Throws on transport/registration failure — callers route errors through
 * displayError (the house store pattern).
 */
export async function scanUsdcxRecords({ viewKey, address, network = 'mainnet' }) {
    if (!viewKey || !address) {
        throw new Error('aleo scan: the account keys are required')
    }

    const net = getAleoNetwork(network)

    const { ViewKey, RecordScanner } = await loadAleoSdk(net.key)

    const viewKeyObj = ViewKey.from_string(viewKey)

    const scanner = new RecordScanner({
        url: net.scanner,

        /* decrypt the returned ciphertexts client-side (wasm) — the
           plaintexts then carry the amounts we parse below. */
        viewKeys: [viewKeyObj],
        decryptEnabled: true,
    })

    /* Idempotent per view key: the service derives a stable scanning UUID
       from the key itself (Poseidon(viewKey, domain)), so re-registering
       on every scan is safe and covers full history (startBlock 0). */
    const registration = await scanner.register(viewKeyObj, 0) /* startBlock 0 */

    if (!registration || registration.ok !== true) {
        throw new Error(`aleo scan: registration failed — ${JSON.stringify(registration && registration.error)}`)
    }

    /* The typed OwnedFilter shape (the SDK's own findCreditsRecord
       pattern): filter.programs + filter.records + unspent — the network's
       verified-live USDCx program. */
    const owned = await scanner.owned({
        filter: { programs: [net.program], records: ['Token'] },
        unspent: true,
    })

    if (!owned || owned.ok !== true) {
        throw new Error(`aleo scan: the scanner query failed — ${JSON.stringify(owned && owned.error)}`)
    }

    const parsed = parseTokenRecords(owned.data, address)

    return { ...parsed, records: owned.data }
}
