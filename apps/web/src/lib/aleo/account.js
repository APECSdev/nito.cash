// apps/web/src/lib/aleo/account.js
//
// The Aleo account core for the USDCx rail — deterministic account
// derivation from the wallet's OWN master seed, keys LOCAL-ONLY, plus the
// lazy SDK loader that keeps the 21.8 MB SnarkVM wasm OUT of the app bundle
// until a USDCx surface is actually opened.
//
// ARCHITECTURE (the no-backend rule, applied to Aleo):
//   - The Aleo account (private key → view key → address) is derived
//     DETERMINISTICALLY from the wallet's master seed, exactly like the
//     shielded-pool seal key (src/lib/pool/seal.js):
//         material = sha256('nito-aleo/v1/account' || accountLE32 || entropy)
//     so restoring the wallet from its seed phrase re-derives the SAME Aleo
//     account — nothing new to back up, nothing server-side.
//   - The SPEND key (APrivateKey1…) NEVER leaves the device; it only ever
//     feeds the local SnarkVM wasm (the official @provablehq packages).
//   - The VIEW key (AViewKey1…) is the Aleo scanning credential. It is
//     registered — CryptoBox-SEALED to an ephemeral service key, never in
//     plaintext — with Provable's public Record Scanner Service
//     (edge.provable.com/api/scanner), the same hosted scan service the
//     official Aleo wallets (Shield, Alcove) use. The service scans the
//     chain for records owned by the view key; a full-chain client-side
//     scan is infeasible in a browser (24M+ mainnet blocks). This is the
//     same trust class as our Fulcrum cluster (indexed third-party
//     servers) — documented honestly here.
//
// NETWORKS (the chipnet pattern, applied to the Aleo rail): Aleo keys are
// NETWORK-AGNOSTIC (the same seed derives the same account on mainnet and
// testnet — verified live against both SDK builds 2026-12-11); only the
// SDK BUILD (mainnet/testnet consensus parameters), the API endpoints and
// the USDCx program id differ. The store maps the app's BCH network to the
// Aleo network (mainnet → mainnet, chipnet → testnet) so the whole app runs
// in test mode together, exactly like the chipnet tPUSD stand-in.
//
// VERIFIED LIVE (2026-12-11): mainnet explorer api.explorer.provable.com/v1
// (no key needed), scanner gateway /pubkey 200 on BOTH /mainnet and
// /testnet + register accepted; usdcx_stablecoin.aleo IS deployed on
// mainnet (Token record: owner + amount u128; decimals 6, live supply
// ~6.35M USDCx) AND test_usdcx_stablecoin.aleo IS deployed on TESTNET
// (same shape; decimals 6, live supply ~836K test units) — plus the
// testnet xReserve source domain: USDC test token on Ethereum Sepolia
// (Circle's supported-blockchains reference).
//
// SDK loading: @provablehq/wasm's browser entry runs a TOP-LEVEL-AWAIT init
// that fetches the 21.8 MB aleo_wasm.wasm AT IMPORT TIME. Importing it
// statically would put the download on EVERY app boot; the SDK is therefore
// loaded exclusively through the memoized dynamic import below, triggered by
// the first Aleo action (initAleo / scanUsdcx). Vite emits each network
// build's wasm as a lazily-fetched chunk asset.
//
// LEGACY AUDIT (2026-12-11, grep-verified against the built chunks): the
// SDK's Node-era dependencies NEVER reach the browser bundle —
// xmlhttprequest-ssl + node:fs live only in the node entry (the ONLY
// 'xmlhttprequest' string in the shipped JS is the browser's own
// Resource-Timing API constant), and the single core-js import
// (proposals/json-parse-with-source — a functional SDK dependency) rides
// the lazy aleo chunk. Nothing to clean at the bundle level; the node-path
// deps are the official package's own test/node tooling.

import { sha256 } from '@bitauth/libauth'

import { hexToBytes } from '@/lib/bch/crypto.js'

/*
 * The Aleo networks. `sdk` is the package subpath whose BUILD carries the
 * network's consensus parameters (the DEFAULT package entry is the TESTNET
 * build — the explicit subpath is required); `scanner` is the same public
 * Record Scanner Service base for both (the SDK build appends the network
 * segment); `program` is the verified-live USDCx program for that network;
 * `freezelist` is its companion sanctions-freezelist program (the
 * non-membership-proof authority — see lib/aleo/freezelist.js). `api` is
 * the NETWORK-SCOPED explorer url (fetch-shaped callers append the rest);
 * `apiBase` is the UNSCOPED base — the ProgramManager/NetworkClient appends
 * the `/mainnet`/`/testnet` segment ITSELF, so passing the scoped url there
 * doubles the segment (a live-caught 404 — see lib/aleo/send.js).
 */
export const ALEO_NETWORKS = {
    mainnet: {
        key: 'mainnet',
        label: 'Aleo Mainnet',
        sdk: '@provablehq/sdk/mainnet.js',
        api: 'https://api.explorer.provable.com/v1/mainnet',
        apiBase: 'https://api.explorer.provable.com/v1',
        /* THE SCANNER PROXY (audit A7, 2026-12-14): Provable's hosted record
           scanner (edge.provable.com/api/scanner) serves NO
           access-control-allow-origin (measured: HTTP 200 with the Origin
           header set, zero CORS headers) — every BROWSER call to it failed,
           in production exactly like in dev, so the USDCx surfaces could
           never scan records in-app. The scanner URL is now OUR CORS-open
           proxy on prover.nito.cash (the proving-asset mirror's Worker,
           /scanner/* → edge.provable.com/api/scanner/*); the traffic is
           opaque ciphertexts (the scan protocol encrypts to the service's
           ephemeral pubkey — the same bytes Provable already sees). */
        scanner: 'https://prover.nito.cash/scanner',
        program: 'usdcx_stablecoin.aleo',
        freezelist: 'usdcx_freezelist.aleo',
    },
    testnet: {
        key: 'testnet',
        label: 'Aleo Testnet',
        sdk: '@provablehq/sdk/testnet.js',
        api: 'https://api.explorer.provable.com/v1/testnet',
        apiBase: 'https://api.explorer.provable.com/v1',
        scanner: 'https://prover.nito.cash/scanner',
        program: 'test_usdcx_stablecoin.aleo',
        freezelist: 'test_usdcx_freezelist.aleo',
    },
}

/* Aleo mainnet public API (Provable's explorer — verified live, no key). */
export const ALEO_API_URL = ALEO_NETWORKS.mainnet.api

/* Provable's public Record Scanner Service (verified live, no key). */
export const ALEO_SCANNER_URL = ALEO_NETWORKS.mainnet.scanner

/* The USDCx stablecoin program, verified live on Aleo mainnet
   (usdcx_stablecoin.aleo — the Circle/Aleo private stablecoin; Token
   record { owner, amount u128 }; token_info.decimals = 6). */
export const USDCX_PROGRAM = ALEO_NETWORKS.mainnet.program

/* USDCx has 6 decimals (verified from the live token_info mapping on BOTH
   networks). */
export const USDCX_DECIMALS = 6

/*
 * The ALEO gas thresholds (microcredits — 1M = 1 credit). The MEASURED
 * simple-execution fee (credits.aleo transfer_public_to_private, live
 * testnet 2026-12-11): 2,304 micro. The USDCx transfer_private fee is
 * HEAVIER (a bigger circuit) and NOT YET MEASURED — these thresholds are
 * PROVISIONAL until the funded USDCx send is measured; revisit then.
 */
/* The measured simple-execution fee (the calibration datum). */
export const ALEO_FEE_SIMPLE_MEASURED_MICRO = '2304'
/* Below this the wallet calls the gas INSUFFICIENT (~10× the measured
   simple fee — a conservative floor for the heavier USDCx execution). */
export const ALEO_GAS_INSUFFICIENT_MICRO = '25000'
/* Below this (but not insufficient) the wallet calls the gas LOW. */
export const ALEO_GAS_LOW_MICRO = '250000'

/*
 * Format microcredits as a credit display string (2 decimals, the same math
 * as formatUsdcx but named for what it is — gas, not the stablecoin).
 */
export function formatCredits(micro) {
    const microBigInt = BigInt(micro || 0)
    const credits = microBigInt / BigInt(10 ** 6)
    const fraction = (microBigInt % BigInt(10 ** 6)) / BigInt(10 ** 4)

    return `${credits.toLocaleString('en-US')}.${String(fraction).padStart(2, '0')}`
}

/*
 * Resolve a network key ('mainnet' | 'testnet') to its config — unknown
 * values fall back to mainnet (the value-producing default).
 */
export function getAleoNetwork(key) {
    return ALEO_NETWORKS[key] || ALEO_NETWORKS.mainnet
}

/*
 * The per-network SDK loaders. Each import() carries its specifier as a
 * LITERAL — Vite/rolldown's static analysis REQUIRES this (a variable
 * specifier makes the build treat the SDK as external: the wasm chunks
 * silently vanish and the browser runtime-imports a bare specifier that
 * cannot resolve). Both builds emit as separate lazy chunks.
 *
 * '@provablehq/sdk/<network>.js' re-exports the SnarkVM wasm objects
 * (PrivateKey, ViewKey, Address, RecordScanner…) whose build carries that
 * network's consensus parameters — the default package entry is the TESTNET
 * build, so the explicit subpath is required for mainnet.
 */
const SDK_LOADERS = {
    mainnet: () => import('@provablehq/sdk/mainnet.js'),
    testnet: () => import('@provablehq/sdk/testnet.js'),
}

const sdkPromises = {}

export function loadAleoSdk(networkKey = 'mainnet') {
    const network = getAleoNetwork(networkKey)

    if (!sdkPromises[network.key]) {
        sdkPromises[network.key] = SDK_LOADERS[network.key]()
            .catch((err) => {
                /* Do not memoize a failed load — the next call retries. */
                delete sdkPromises[network.key]
                throw err
            })
    }

    return sdkPromises[network.key]
}

/*
 * Derive the deterministic Aleo account for this wallet.
 *
 * Domain-separated exactly like deriveSealKey ('nito-aleo/v1/account' ||
 * accountLE32 || entropyBytes), hashed once with sha256 and fed to
 * SnarkVM's PrivateKey.from_seed_unchecked — the officially supported
 * seed-based constructor (verified deterministic + format-correct against
 * the live mainnet AND testnet SDK builds; Aleo keys are NETWORK-AGNOSTIC,
 * so the derivation is identical on both — the network only selects which
 * SDK build's wasm loads).
 *
 * Returns { privateKey, viewKey, address } — the canonical Aleo bech32m
 * STRING forms (APrivateKey1…, AViewKey1…, aleo1…), serializable and
 * persistence-safe (no wasm object handles).
 */
export async function deriveAleoAccount(entropyHex, accountIndex = 0, networkKey = 'mainnet') {
    if (!entropyHex) {
        throw new Error('aleo account: wallet entropy is required')
    }

    const domain = new TextEncoder().encode('nito-aleo/v1/account')

    const accountLE = new Uint8Array(4)
    new DataView(accountLE.buffer).setUint32(0, accountIndex, true)

    const entropy = hexToBytes(entropyHex)

    const preimage = new Uint8Array(domain.length + 4 + entropy.length)
    preimage.set(domain, 0)
    preimage.set(accountLE, domain.length)
    preimage.set(entropy, domain.length + 4)

    const seed = sha256.hash(preimage)

    const { PrivateKey } = await loadAleoSdk(networkKey)

    const privateKey = PrivateKey.from_seed_unchecked(seed)

    return {
        privateKey: privateKey.to_string(),
        viewKey: privateKey.to_view_key().to_string(),
        address: privateKey.to_address().to_string(),
    }
}

/*
 * Format micro-USDCx (6-decimal base units) as a display string: exactly 2
 * decimals (the stablecoin convention — mirrors the PUSD 2-decimal display),
 * locale-grouped. 2_500_500 micro → '2.50'.
 */
export function formatUsdcx(micro) {
    const microBigInt = BigInt(micro || 0)
    const units = microBigInt / BigInt(10 ** USDCX_DECIMALS)
    const cents = (microBigInt % BigInt(10 ** USDCX_DECIMALS)) / BigInt(10 ** (USDCX_DECIMALS - 2))

    return `${units.toLocaleString('en-US')}.${String(cents).padStart(2, '0')}`
}

/*
 * Parse a USDCx amount INPUT (the stablecoin convention — 2 decimals max)
 * into micro-USDCx base units: '12.5' → 12_500_000n. Mirrors parsePusd's
 * reject shape: garbage, >2 decimals, and zero all throw (the caller
 * surfaces through displayError).
 */
export function parseUsdcx(input) {
    if (typeof input !== 'string' || input.trim() === '') {
        throw new Error('aleo account: the USDCx amount is required')
    }

    const text = input.trim()

    if (!/^\d+(\.\d{1,2})?$/.test(text)) {
        throw new Error('aleo account: enter the USDCx amount as a number, up to 2 decimals')
    }

    const [whole, cents = ''] = text.split('.')

    const micro =
        BigInt(whole) * BigInt(10 ** USDCX_DECIMALS) +
        BigInt(cents.padEnd(2, '0')) * BigInt(10 ** (USDCX_DECIMALS - 2))

    if (micro <= 0n) {
        throw new Error('aleo account: the USDCx amount must be greater than zero')
    }

    return micro
}

/*
 * The DEFAULT send priority fee (microcredits, per WEIGHT UNIT — the
 * 2026-12-11 funded-acceptance landmine, handoff §13.17): Aleo's priority
 * fee multiplies by the transaction weight, so a naive '50,000' on the
 * heavy transfer_private circuit ≈ 9 CREDITS = a broadcast-REJECTED
 * 'insufficient balance'. Sized per-weight (1,000–5,000) it is ~0.2–0.9
 * credits TOTAL and jumps the queue over the zero-priority txs that can
 * starve ~2h on sparse testnet blocks. Provisional pending a measured
 * priority-fee confirmation on mainnet.
 */
export const ALEO_PRIORITY_FEE_MICRO = '3000'

/*
 * Validate an Aleo address STRING (cheap shape check — prefix + bech32m
 * length; the wasm does full validation when constructing transactions).
 */
export function isAleoAddress(address) {
    return typeof address === 'string' && /^aleo1[a-z0-9]{58}$/.test(address)
}
