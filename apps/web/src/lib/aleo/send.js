/*
 * USDCx (Aleo) — the SEND path: build + submit a `transfer_private`
 * execution against the stablecoin program.
 *
 * apps/web/src/lib/aleo/send.js
 *
 * The execution's FOUR inputs (decoded from the live testnet bytecode,
 * handoff §13.10):
 *   r0: the recipient address (address.private)
 *   r1: the amount to transfer (u128.private — the on-chain token is
 *       6-decimal base units; see formatUsdcx)
 *   r2: the sender's Token.record — the EXACT `record_plaintext` our
 *       scanner returns (owner + amount + _nonce; the _nonce is REQUIRED
 *       for the wasm plaintext parser — a record literal without it fails
 *       'Failed to parse input #2')
 *   r3: the [MerkleProof; 2] freezelist non-membership bracket pair for
 *       the RECORD OWNER (the recipient is NOT proof-checked in the
 *       private flow — only the record owner; see freezelist.js)
 *
 * The change is computed IN-CIRCUIT (the outputs are a ComplianceRecord +
 * a change Token + the recipient Token) — the wallet passes the FULL input
 * record and the desired amount, never a pre-split.
 *
 * FEES: `privateFee: false` (the public-fee path) — the fee is paid from
 * the account's PUBLIC credit balance at inclusion. The private-fee path
 * (a credits.aleo record spent into the fee) is a follow-up that needs
 * the scanner's credits-record machinery; it changes NOTHING about the
 * witness build above.
 *
 * PROVING — the measured phase costs (live probe, handoff §13.13):
 *  · ensureInclusionKeys (the inclusion/fee proving keys) ≈ 15 MINUTES
 *    single-threaded in node — ONE-TIME per session (the ProgramManager
 *    caches them; `inclusionKeysLoaded`); multi-threaded wasm via
 *    initThreadPool in the browser is faster.
 *  · the state-path fetch for the input record's commitment (network,
 *    seconds — automatic via the callback query for REAL records; a
 *    synthetic record can never have one, which is where the probe stops).
 *  · the transfer_private function-key synthesis + proof: only measurable
 *    with a REAL record (the funded testnet test measures it).
 * The DELEGATED proving path (Provable's encrypted /prove/request service
 * — the witness CryptoBox-sealed to the prover's ephemeral key, fetched
 * from /pubkey) is a SEPARATE trust decision (the same class as the
 * scanner service / our BCH prover.nito.cash mirror) and is NOT wired
 * here.
 */

/* Import the network table + address validation (pure — no SDK at import). */
import { ALEO_NETWORKS, isAleoAddress, loadAleoSdk } from './account.js'

/* Import the freezelist gate + proof builder. */
import { fetchFreezelistRoot, buildUsdcxFreezelistProofs } from './freezelist.js'

/*
 * THE USDCx KEY MIRROR (the owner-approved plan 2026-12-11): the
 * transfer_private proving/verifying keys are PUBLIC, deterministic circuit
 * artifacts — NOT on Provable's official parameters CDN (that serves only
 * the core credits.aleo keys), so WE synthesize them once and serve them
 * from the prover.nito.cash Worker mirror (the BCH zkey/wasm pattern). The
 * wallet then FETCHES the keys instead of synthesizing ~24 minutes in-wasm.
 *
 * The standard credits keys (the fee + inclusion machinery) DO come from
 * the official CDN (parameters.provable.com) — the wasm fetches those
 * itself in the browser; nothing to mirror there.
 */
export const USDCX_KEY_MIRROR = {
    mainnet: {
        prover: 'https://prover.nito.cash/assets/usdcx-transfer_private.prover',
        verifier: 'https://prover.nito.cash/assets/usdcx-transfer_private.verifier',
    },
    testnet: {
        prover: 'https://prover.nito.cash/assets/usdcx-transfer_private-testnet.prover',
        verifier: 'https://prover.nito.cash/assets/usdcx-transfer_private-testnet.verifier',
    },
}

/*
 * Load the USDCx transfer_private keys from the mirror into the cached
 * ProgramManager's key provider (idempotent — the provider's own cache
 * short-circuits the second fetch; the IndexedDB-backed store persists
 * them across browser sessions).
 *
 * Returns [provingKey, verifyingKey] — the exact pair
 * buildExecutionTransaction accepts to SKIP in-wasm synthesis.
 */
export async function loadUsdcxKeys(networkKey = 'mainnet') {
    const network = ALEO_NETWORKS[networkKey]

    if (!network) {
        throw new Error(`aleo send: unknown network "${networkKey}"`)
    }

    const mirror = USDCX_KEY_MIRROR[networkKey]

    const { AleoKeyProvider } = await loadAleoSdk(networkKey)

    /* A STANDALONE provider for the mirror fetch — the cached ProgramManager's
       provider is shared with the credits-key machinery; a separate provider
       keeps the mirror's cache key space clean. */
    const keyProvider = new AleoKeyProvider()
    keyProvider.useCache(true)

    /* NOTE: the SDK's OWN docstring calls this `keyProvider.fetchKeys(...)` —
       the REAL method is `fetchRemoteKeys(proverUrl, verifierUrl, cacheKey)`
       with POSITIONAL args (a docstring-vs-API mismatch in 0.13.2). */
    return keyProvider.fetchRemoteKeys(
        mirror.prover,
        mirror.verifier,
        `${network.program}/transfer_private`,
    )
}

/*
 * Parse the owner + amount out of a Token record plaintext (the scanner's
 * `record_plaintext` format):
 *   { owner: aleo1….private, amount: 1000u128.private, _nonce: …group.public }
 * Used ONLY for client-side pre-flight checks (the circuit is the real
 * enforcer).
 */
export function parseTokenRecord(recordPlaintext) {
    if (typeof recordPlaintext !== 'string') {
        throw new Error('aleo send: the Token record plaintext must be a string')
    }

    const owner = recordPlaintext.match(/owner:\s*(aleo1[a-z0-9]+)\.private/)
    const amount = recordPlaintext.match(/amount:\s*(\d+)u128\.private/)

    if (!owner || !amount) {
        throw new Error('aleo send: the record plaintext is not a Token record (no owner/amount pair)')
    }

    return { owner: owner[1], amountMicro: BigInt(amount[1]) }
}

/* The cached ProgramManager per network (the key provider holds the
   synthesized proving keys — reusing the manager across builds is what
   makes the second send fast). */
const programManagers = new Map()

export function getUsdcxProgramManager(networkKey = 'mainnet') {
    const network = ALEO_NETWORKS[networkKey]

    if (!network) {
        throw new Error(`aleo send: unknown network "${networkKey}"`)
    }

    let manager = programManagers.get(networkKey)

    if (!manager) {
        /* NOTE: loadAleoSdk is async ONLY because the SDK chunk is lazy —
           the caller (buildUsdcxTransfer) awaits it. */
        manager = loadAleoSdk(networkKey).then((sdk) => {
            const keyProvider = new sdk.AleoKeyProvider()
            keyProvider.useCache(true)

            /* The ProgramManager host is the BASE api url (the network
               client appends `/{network}/…` itself — passing the
               network-scoped url doubles the segment: a live-caught 404). */
            return new sdk.ProgramManager(network.apiBase, keyProvider)
        })

        programManagers.set(networkKey, manager)
    }

    return manager
}

/*
 * Test-only: clear the cached ProgramManagers (production NEVER resets —
 * the synthesized-key cache rides them; resetting would re-synthesize).
 */
export function __resetSendCacheForTests() {
    programManagers.clear()
}

/*
 * Build (offline up to the network inclusion query) the transfer_private
 * execution. FAIL-CLOSED on every input; returns the transaction object
 * (NOT yet broadcast).
 */
export async function buildUsdcxTransfer({
    networkKey = 'mainnet',
    privateKey,
    recipient,
    amountMicro,
    recordPlaintext,
    frozenAddresses = [],
    priorityFee = 0,

    /* THE KEY MIRROR (default ON — the owner-approved plan): fetch the
       pre-synthesized keys from prover.nito.cash instead of the ~24-minute
       in-wasm synthesis. `keyMode: 'local'` opts out (synthesize in-wasm —
       the trustless fallback if the mirror is unreachable the code falls
       back too, see below). */
    keyMode = 'mirror',
}) {
    /* ── validation ── */
    if (!privateKey) {
        throw new Error('aleo send: the account private key is required')
    }

    if (!recipient || !isAleoAddress(recipient)) {
        throw new Error('aleo send: a valid aleo1… recipient address is required')
    }

    if (typeof amountMicro !== 'bigint' || amountMicro <= 0n) {
        throw new Error('aleo send: the amount must be a positive integer of micro-USDCx base units')
    }

    /* The record pre-flight (owner match + amount cover). */
    const record = parseTokenRecord(recordPlaintext)

    const network = ALEO_NETWORKS[networkKey]
    if (!network) {
        throw new Error(`aleo send: unknown network "${networkKey}"`)
    }

    /* The record owner must match the sending account — derive the
       account address from the private key. */
    const sdk = await loadAleoSdk(networkKey)
    const senderAddress = sdk.PrivateKey.from_string(privateKey).to_address().to_string()

    if (record.owner !== senderAddress) {
        throw new Error(`aleo send: the record does not belong to this account (owner ${record.owner} ≠ ${senderAddress})`)
    }

    if (amountMicro > record.amountMicro) {
        throw new Error(`aleo send: the amount (${amountMicro}) exceeds the input record (${record.amountMicro})`)
    }

    /* ── the freezelist proofs (the record owner's bracket pair) ── */
    const root = await fetchFreezelistRoot(networkKey)

    const { proofs, bracket } = await buildUsdcxFreezelistProofs({
        frozenAddresses,
        address: senderAddress,
        expectedRoot: root,
        networkKey,
    })

    /* ── the execution build ── */
    const programManager = await getUsdcxProgramManager(networkKey)

    /* The pre-synthesized keys (best-effort: a mirror outage falls back to
       in-wasm synthesis — slower but never blocking). */
    let provingKey = null
    let verifyingKey = null

    if (keyMode === 'mirror') {
        try {
            ;[provingKey, verifyingKey] = await loadUsdcxKeys(networkKey)
        } catch (error) {
            console.warn('aleo send: the key mirror fetch failed — falling back to in-wasm synthesis:', error) // eslint-disable-line no-console
        }
    }

    const transaction = await programManager.buildExecutionTransaction({
        programName: network.program,
        functionName: 'transfer_private',
        inputs: [recipient, `${amountMicro.toString()}u128`, recordPlaintext, proofs],
        privateKey: sdk.PrivateKey.from_string(privateKey),
        privateFee: false,
        priorityFee,
        provingKey: provingKey || undefined,
        verifyingKey: verifyingKey || undefined,
    })

    return {
        transaction,
        txid: transaction.id(),
        senderAddress,
        recipient,
        amountMicro,
        freezelistRoot: root,
        bracket,
    }
}

/*
 * Broadcast a built transaction. Returns the network's parsed response
 * (the explorer /transaction/broadcast JSON — carries the tx id).
 */
export async function submitUsdcxTransaction({ networkKey = 'mainnet', transaction }) {
    const programManager = await getUsdcxProgramManager(networkKey)

    return programManager.networkClient.submitTransaction(transaction)
}
