// apps/web/src/lib/quantum-vault/derivation.js
//
// The Quantum Vault HD key derivation — the m/20561'/coin'/account'/100'/
// change'/index'/leg' HARDENED-ONLY chain, authored from the upstream BIP-32
// derivation spec (the reference deployment's BIP32_DERIVATION.md, repo
// citation github.com/mainnet-pat/pq-vault) + FIPS 205 §9.1 (the 48-B seed
// layout SK.seed ‖ SK.prf ‖ PK.seed).
//
// The three legs of scheme 100' (the Universal Hybrid + Q-Day Escape profile):
//   leg 0'  secp256k1       — privateKey32 = legNode.privateKey (the CS+CDS leg)
//   leg 1'  SLH-DSA (main)  — seed48 = privateKey ‖ chainCode[0..16]
//   leg 2'  SLH-DSA (Q-Day escape, HIDDEN) — same construction; only
//                             HASH256(esc_pk) ever enters the script.
//
// HARDENED-ONLY at every level (asserted): non-hardened CKDpub leaks the
// parent private key to a quantum computer or an xpub+child-leak attacker;
// hardened hops reduce to HMAC-SHA512's symmetric security — and a full
// elliptic-curve break on Q-Day leaks NOTHING about the PQ legs or the
// escape key. P2SH20 (our product default) and P2SH32 share the SAME keys.
//
// The root seed is the wallet's own BIP-39 seed (64 B — the upstream spec's
// rootSeed64), through the app's existing scure-bip32 HDKey path
// (hdNodeFromEntropy + derivePath in @/lib/bch/crypto.js) — the vault keys
// are therefore recoverable from the wallet's 24-word phrase alone, need no
// extra backup, and are isolated from the m/44' payment keys by the purpose
// level (20561' = 0x5051 = ASCII "PQ", disjoint from 44'/49'/84'/86').

import { derivePath, hdNodeFromEntropy } from '@/lib/bch/crypto.js'
import { SLHDSA_SEED_SIZE, slhKeygenSeeded } from './slhdsa128s.js'
import { deriveVaultParams, deriveVaultParamsV5 } from './vault-tx.js'

/* The scheme-100' path components (the upstream registry: 100' = the
   recommended default — the (secp AND SLH) OR SLH-escape hybrid). */
export const QV_PURPOSE = 20561 // 0x5051 = ASCII "PQ"
export const QV_SCHEME = 100

/* SLIP-0044 coin types (mainnet 145', testnet/chipnet 1'). */
export const QV_COIN_TYPES = { mainnet: 145, chipnet: 1 }

/**
 * The vault's base derivation path (everything below the leg level).
 * m/20561'/coin'/account'/100'/change'/index' — every level hardened.
 */
export const vaultDerivationPath = ({ network = 'mainnet', account = 0, change = 0, index = 0 } = {}) => {
    const coinType = QV_COIN_TYPES[network] ?? QV_COIN_TYPES.mainnet
    return `m/${QV_PURPOSE}'/${coinType}'/${account}'/${QV_SCHEME}'/${change}'/${index}'`
}

/**
 * Assert a path is hardened-only at every level (the upstream spec's
 * assertHardenedOnlyPqPath — a non-hardened hop anywhere voids the PQ
 * separation guarantee).
 */
export const assertHardenedOnly = (path) => {
    const parts = path.split('/')
    if (parts[0] !== 'm') {
        throw new Error(`quantum-vault: derivation paths start at the master node: ${path}`)
    }
    for (const part of parts.slice(1)) {
        if (!part.endsWith("'")) {
            throw new Error(`quantum-vault: the derivation must be hardened-only at every level: ${path}`)
        }
    }
    return true
}

/**
 * The 48-B PQ leaf seed: privateKey(32) ‖ chainCode[0..16] — full 384-bit
 * entropy from the hardened leaf node's HMAC-SHA512 output, never
 * zero-padded (the upstream spec's Section 6 construction).
 */
export const pqLeafSeed48 = (legNode) => {
    if (legNode.privateKey?.length !== 32 || legNode.chainCode?.length !== 32) {
        throw new Error('quantum-vault: expected a 32-B privateKey + 32-B chainCode from the HD leaf node')
    }
    const seed = new Uint8Array(SLHDSA_SEED_SIZE)
    seed.set(legNode.privateKey, 0)
    seed.set(legNode.chainCode.subarray(0, 16), 32)
    return seed
}

/**
 * Derive the vault's BIP-32 leg nodes (FAST — no SLH keygen): the secp leg's
 * keypair bytes + the two PQ legs' 48-B seeds.
 *
 * @param {string} entropyHex - the wallet's master entropy (profile.ms).
 * @returns {{ path, network, secp: { privateKey, publicKey }, slhSeed48, escSeed48 }}
 */
export const deriveVaultLegNodes = ({ entropyHex, network = 'mainnet', account = 0, change = 0, index = 0 } = {}) => {
    if (!entropyHex) {
        throw new Error('quantum-vault: the wallet master entropy is required (restore or create a wallet first)')
    }
    const path = vaultDerivationPath({ network, account, change, index })
    assertHardenedOnly(path)

    const master = hdNodeFromEntropy(entropyHex)
    const secpNode = derivePath(master, `${path}/0'`)
    const slhNode = derivePath(master, `${path}/1'`)
    const escNode = derivePath(master, `${path}/2'`)

    return {
        path,
        network,
        secp: { privateKey: secpNode.privateKey, publicKey: secpNode.publicKey },
        slhSeed48: pqLeafSeed48(slhNode),
        escSeed48: pqLeafSeed48(escNode),
    }
}

/**
 * Derive the FULL Quantum Vault keyset: the secp leg + BOTH SLH-DSA legs
 * (stateless keygen — ~2 s per key on desktop-class hardware, the one heavy
 * step of vault setup) + the on-chain script parameters.
 *
 * Everything the caller needs to build, display, and spend:
 *   secpPrivateKey/secpPublicKey   — the classical CS+CDS leg
 *   slhSecretKey/slhPublicKey     — the PQ main leg
 *   escSlhSecretKey/escSlhPublicKey — the HIDDEN Q-Day escape leg
 *   router/vaultLock/compoundPk/compoundPkHash/escPkHash — deriveVaultParams
 *   v5 (the rev-5.0 template params: routerB/prevoutB/vaultLock — the
 *       SAME keyset, only the script parameters differ; see
 *       deriveVaultParamsV5 in vault-tx.js)
 *
 * The secret keys NEVER leave RAM (the session-only store module holds them;
 * nothing key-shaped persists).
 *
 * @returns the keyset + params (see deriveVaultParams in vault-tx.js).
 */
export const deriveQuantumVaultKeys = ({ entropyHex, network = 'mainnet', account = 0, change = 0, index = 0 } = {}) => {
    const legs = deriveVaultLegNodes({ entropyHex, network, account, change, index })

    const slhMain = slhKeygenSeeded(legs.slhSeed48)
    const slhEsc = slhKeygenSeeded(legs.escSeed48)

    const params = deriveVaultParams({
        secpPublicKey: legs.secp.publicKey,
        slhPublicKey: slhMain.publicKey,
        escSlhPublicKey: slhEsc.publicKey,
    })

    /* The rev-5.0 template (v5) rides the SAME keyset — the 2 SLH keygens
       are shared; only the on-chain script parameters differ (the Profile-B
       router_b/prevout_b shell, P2SH20 of hash256(prevout_b)). Additive:
       the top-level spread stays the rev-3.0 shape the live vaults use. */
    const v5 = deriveVaultParamsV5({
        secpPublicKey: legs.secp.publicKey,
        slhPublicKey: slhMain.publicKey,
        escSlhPublicKey: slhEsc.publicKey,
    })

    return {
        path: legs.path,
        network: legs.network,
        secpPrivateKey: legs.secp.privateKey,
        secpPublicKey: legs.secp.publicKey,
        slhSecretKey: slhMain.secretKey,
        slhPublicKey: slhMain.publicKey,
        escSlhSecretKey: slhEsc.secretKey,
        escSlhPublicKey: slhEsc.publicKey,
        ...params,
        v5,
    }
}
