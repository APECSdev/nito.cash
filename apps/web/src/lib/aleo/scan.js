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
 * Parse the PUBLIC credit balance mapping response — the explorer serves
 * the value as a Leo literal string ('"10000000u64"' — a JSON string whose
 * body is `<n>u64`); tolerate a raw JSON number too (PURE — unit-tested).
 */
export function parsePublicCredits(value) {
    if (value === null || value === undefined) {
        return '0'
    }

    const match = String(value).match(/(\d+)u64/)

    if (match) {
        return match[1]
    }

    if (/^\d+$/.test(String(value).trim())) {
        return String(value).trim()
    }

    return '0'
}

/*
 * Parse owned credits.aleo records into a private-balance summary (PURE).
 * A credits plaintext looks like:
 *   { owner: aleo1….private, microcredits: 1000000u64.private, _nonce: …group.public }
 */
export function parseCreditsRecords(records, address) {
    let balanceMicro = BigInt(0)
    let recordCount = 0

    for (const record of Array.isArray(records) ? records : []) {
        const plaintext = record && record.record_plaintext

        if (typeof plaintext !== 'string' || plaintext.indexOf('microcredits:') === -1) {
            continue
        }

        const ownerMatch = plaintext.match(/owner:\s*(aleo1[a-z0-9]{58})/)
        const amountMatch = plaintext.match(/microcredits:\s*(\d+)u64/)

        if (!ownerMatch || !amountMatch || ownerMatch[1] !== address) {
            continue
        }

        balanceMicro += BigInt(amountMatch[1])
        recordCount += 1
    }

    return { balanceMicro: balanceMicro.toString(), recordCount }
}

/*
 * Scan the account's ALEO (credits) gas balance — BOTH sides (verified
 * live on testnet 2026-12-11, the funded probe):
 *  · the PUBLIC credit balance: the explorer mapping
 *    {api}/program/credits.aleo/mapping/account/{address} (a plain GET);
 *  · the PRIVATE credits records: the same RecordScanner machinery as
 *    the USDCx scan, filtered to credits.aleo / credits records, unspent.
 * Returns { publicMicro, privateMicro, totalMicro } — strings (BigInt-safe).
 */
export async function scanAleoCredits({ viewKey, address, network = 'mainnet' }) {
    if (!viewKey || !address) {
        throw new Error('aleo scan: the account keys are required')
    }

    const net = getAleoNetwork(network)

    /* The public balance (a fetch-shaped call — the network-scoped api). */
    const response = await fetch(`${net.api}/program/credits.aleo/mapping/account/${address}`)

    if (!response.ok) {
        throw new Error(`aleo scan: the credits mapping fetch failed (${response.status})`)
    }

    const publicMicro = parsePublicCredits(await response.json())

    /* The private records (the production RecordScanner path). */
    const { ViewKey, RecordScanner } = await loadAleoSdk(net.key)

    const viewKeyObj = ViewKey.from_string(viewKey)

    const scanner = new RecordScanner({
        url: net.scanner,
        viewKeys: [viewKeyObj],
        decryptEnabled: true,
    })

    const registration = await scanner.register(viewKeyObj, 0)

    if (!registration || registration.ok !== true) {
        throw new Error(`aleo scan: registration failed — ${JSON.stringify(registration && registration.error)}`)
    }

    const owned = await scanner.owned({
        filter: { programs: ['credits.aleo'], records: ['credits'] },
        unspent: true,
    })

    if (!owned || owned.ok !== true) {
        throw new Error(`aleo scan: the credits scan failed — ${JSON.stringify(owned && owned.error)}`)
    }

    const parsed = parseCreditsRecords(owned.data, address)

    const totalMicro = BigInt(publicMicro) + BigInt(parsed.balanceMicro)

    return {
        publicMicro,
        privateMicro: parsed.balanceMicro,
        recordCount: parsed.recordCount,
        totalMicro: totalMicro.toString(),
    }
}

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
