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
// VERIFIED LIVE (2026-12-11): mainnet explorer api.explorer.provable.com/v1
// (no key needed), scanner gateway /pubkey 200 + register accepted, and the
// usdcx_stablecoin.aleo program IS deployed on mainnet (Token record:
// owner + amount u128; token_info mapping: decimals 6, live supply
// 6,348,550,918,994 micro-units ≈ 6.35M USDCx).
//
// SDK loading: @provablehq/wasm's browser entry runs a TOP-LEVEL-AWAIT init
// that fetches the 21.8 MB aleo_wasm.wasm AT IMPORT TIME. Importing it
// statically would put the download on EVERY app boot; the SDK is therefore
// loaded exclusively through the memoized dynamic import below, triggered by
// the first Aleo action (initAleo / scanUsdcx). Vite emits the wasm as a
// lazily-fetched chunk asset.

import { sha256 } from '@bitauth/libauth'

import { hexToBytes } from '@/lib/bch/crypto.js'

/* Aleo mainnet public API (Provable's explorer — verified live, no key). */
export const ALEO_API_URL = 'https://api.explorer.provable.com/v1/mainnet'

/* Provable's public Record Scanner Service (verified live, no key). */
export const ALEO_SCANNER_URL = 'https://edge.provable.com/api/scanner'

/* The USDCx stablecoin program, verified live on Aleo mainnet
   (usdcx_stablecoin.aleo — the Circle/Aleo private stablecoin; Token
   record { owner, amount u128 }; token_info.decimals = 6). */
export const USDCX_PROGRAM = 'usdcx_stablecoin.aleo'

/* USDCx has 6 decimals (verified from the live token_info mapping). */
export const USDCX_DECIMALS = 6

/*
 * Memoized SDK loader.
 *
 * `@provablehq/sdk/mainnet.js` re-exports the SnarkVM wasm objects
 * (PrivateKey, ViewKey, Address, RecordScanner…) for MAINNET — the default
 * package entry is the TESTNET build, so the explicit subpath is required.
 */
let sdkPromise = null

export function loadAleoSdk() {
    if (!sdkPromise) {
        sdkPromise = import('@provablehq/sdk/mainnet.js')
            .catch((err) => {
                /* Do not memoize a failed load — the next call retries. */
                sdkPromise = null
                throw err
            })
    }

    return sdkPromise
}

/*
 * Derive the deterministic Aleo account for this wallet.
 *
 * Domain-separated exactly like deriveSealKey ('nito-aleo/v1/account' ||
 * accountLE32 || entropyBytes), hashed once with sha256 and fed to
 * SnarkVM's PrivateKey.from_seed_unchecked — the officially supported
 * seed-based constructor (verified deterministic + format-correct against
 * the live mainnet SDK build).
 *
 * Returns { privateKey, viewKey, address } — the canonical Aleo bech32m
 * STRING forms (APrivateKey1…, AViewKey1…, aleo1…), serializable and
 * persistence-safe (no wasm object handles).
 */
export async function deriveAleoAccount(entropyHex, accountIndex = 0) {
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

    const { PrivateKey } = await loadAleoSdk()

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
 * Validate an Aleo address STRING (cheap shape check — prefix + bech32m
 * length; the wasm does full validation when constructing transactions).
 */
export function isAleoAddress(address) {
    return typeof address === 'string' && /^aleo1[a-z0-9]{58}$/.test(address)
}
