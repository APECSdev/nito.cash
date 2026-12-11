// src/lib/wc2/pairing.js
//
// WalletConnect v2 pairing URI — hand-rolled, zero new packages.
//
// Pinned against BOTH the spec and the deployed SDK:
//   • walletconnect-specs docs/specs/clients/core/pairing/pairing-uri.md
//     (EIP-1328 schema: "wc:" topic "@" version "?" parameters);
//   • @walletconnect/utils@2.26.1 `formatUri` (fetched 2026-12-11): the
//     parameters object is { relay-protocol, relay-data?, symKey,
//     expiryTimestamp?, methods? } with keys SORTED alphabetically
//     (localeCompare) and undefined values dropped; `methods` is a single
//     comma-joined string.
//
// The pairing topic = sha256(symKey) (spec crypto-keys.md: topics are sha-256
// hashes of keys). The dApp generates the symKey, embeds it in the URI (QR
// code), and subscribes on the topic before the wallet scans.

import { generateRandomBytes32, hashKey } from './crypto.js'

export const WC_PROTOCOL = 'wc'
export const WC_VERSION = 2
export const DEFAULT_RELAY_PROTOCOL = 'irn'

/**
 * Create a fresh pairing: a random 32-byte symKey, its sha-256 topic, and
 * the EIP-1328 URI a wallet scans (the QR payload).
 *
 *   methods  — e.g. ['wc_sessionPropose'] for the Sign (session) protocol.
 *   expiryTimestamp — unix seconds; the spec suggests ~5 minutes out.
 */
export function createPairing({ methods = ['wc_sessionPropose'], relayProtocol = DEFAULT_RELAY_PROTOCOL, relayData, expiryTimestamp, protocol = WC_PROTOCOL, version = WC_VERSION } = {}) {
    const symKey = generateRandomBytes32()
    const topic = hashKey(symKey)

    const uri = formatUri({
        protocol,
        topic,
        version,
        symKey,
        methods,
        relay: { protocol: relayProtocol, data: relayData },
        expiryTimestamp,
    })

    return { topic, symKey, uri }
}

/**
 * The URI builder — byte-compatible with utils 2.26.1 formatUri:
 *   `${protocol}:${topic}@${version}?` + URLSearchParams(sorted entries)
 * The relay object is flattened to relay-protocol / relay-data params.
 */
export function formatUri({ protocol, topic, version, symKey, methods, relay, expiryTimestamp }) {
    const params = {
        ...(relay ? flattenRelayParams(relay) : {}),
        symKey,
        ...(expiryTimestamp ? { expiryTimestamp: `${expiryTimestamp}` } : {}),
        ...(methods ? { methods: methods.join(',') } : {}),
    }

    const search = new URLSearchParams()
    Object.entries(params)
        .sort(([a], [b]) => a.localeCompare(b))
        .forEach(([key, value]) => {
            if (typeof value !== 'undefined') search.append(key, `${value}`)
        })

    return `${protocol}:${topic}@${version}?${search}`
}

/**
 * Flatten a relay descriptor to the URI's relay-* params
 * (utils 2.26.1: 'relay' + '-' + key).
 */
function flattenRelayParams(relay) {
    const out = {}
    Object.keys(relay).forEach((key) => {
        if (relay[key]) out[`relay-${key}`] = relay[key]
    })
    return out
}

/**
 * Parse a pairing URI back into its parts (the inverse of formatUri).
 */
export function parseUri(uri) {
    const protocol = uri.substring(0, uri.indexOf(':'))
    if (protocol !== WC_PROTOCOL) throw new Error(`wc2: invalid protocol ${protocol}`)

    const withoutProtocol = uri.substring(uri.indexOf(':') + 1)
    const [topicAndVersion, queryString] = withoutProtocol.split('?')
    const [topic, versionStr] = topicAndVersion.split('@')
    const version = parseInt(versionStr, 10)

    const search = new URLSearchParams(queryString)
    const symKey = search.get('symKey') || undefined

    const relay = {
        protocol: search.get('relay-protocol') || undefined,
        data: search.get('relay-data') || undefined,
    }

    const expiryTimestampStr = search.get('expiryTimestamp')
    const methodsStr = search.get('methods')

    return {
        protocol,
        topic,
        version,
        symKey,
        relay,
        ...(expiryTimestampStr ? { expiryTimestamp: parseInt(expiryTimestampStr, 10) } : {}),
        ...(methodsStr ? { methods: methodsStr.split(',') } : {}),
    }
}
