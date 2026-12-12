/*
 * USDCx (Aleo) — the RECEIVE-SIDE CONVERSION (the public→private shield):
 * build + submit a `transfer_public_to_private` execution against the
 * stablecoin program.
 *
 * apps/web/src/lib/aleo/convert.js
 *
 * WHY THIS EXISTS (the product gap the funded acceptance exposed, handoff
 * §13.17): the Circle xReserve bridge delivers USDCx PUBLIC — the amount
 * sits in the program's `balances` mapping, visible to anyone. The private
 * rail (the records our scanner decrypts, the send path spends) starts
 * only after THIS conversion mints the private Token record. Receiving is
 * free (senders pay); SHIELDING your own public balance costs the flat
 * public execution fee in ALEO credits (~2,304 micro, the measured
 * calibration datum).
 *
 * THE EXECUTION (decoded from the LIVE testnet bytecode — the AVM source
 * fetched 2026-12-11):
 *   function transfer_public_to_private:
 *       input r0 as address.private   — the RECEIVER of the minted record
 *       input r1 as u128.public      — the amount (6-decimal base units)
 *       outputs: a ComplianceRecord + the Token.record (owned by r0)
 *   finalize transfer_public_to_private:
 *       — freeze_list[self.caller] must be false (the CALLER not frozen;
 *         no freezelist proof is an INPUT here — the chain checks it)
 *       — pause must be false
 *       — balances[self.caller] -= r1
 * So the SIGNER spends their OWN public balance; the private record goes
 * to r0 (the wallet's own address — the self-shield — unless overridden).
 *
 * THE PUBLIC BALANCE READ: the explorer mapping route
 *   GET {api}/program/{program}/mapping/balances/{address}
 * verified LIVE 2026-12-11: a converted-to-zero key returns "0u128"; a
 * never-funded key returns null (absent = zero under get.or_use
 * semantics).
 *
 * KEYS: the transfer_public_to_private proving key (76,377,660 B testnet)
 * is mirrored on prover.nito.cash exactly like transfer_private (see
 * send.js) — the mainnet pair is NOT yet synthesized (handoff §13.18 item
 * 3); until it ships, a mainnet mirror fetch fails and the builder falls
 * back to in-wasm synthesis.
 */

/* The network table + address validation + the SDK loader (pure — no wasm
   at import; loadAleoSdk lazy-imports the SDK chunk). */
import { ALEO_NETWORKS, isAleoAddress, loadAleoSdk } from './account.js'

/* The shared ProgramManager cache + the broadcast edge (the manager's
   key-provider cache rides it — reusing it is what makes the second
   execution fast; the conversion does NOT need its own manager). */
import { getUsdcxProgramManager, submitUsdcxTransaction } from './send.js'

/*
 * THE CONVERSION KEY MIRROR (the send.js pattern): the
 * transfer_public_to_private proving/verifying keys are public,
 * deterministic circuit artifacts — synthesized once, served from the
 * prover.nito.cash Worker mirror. The mainnet URLs are pinned ahead of
 * the §13.18 synthesis (a mainnet fetch 404s → local-synthesis
 * fallback).
 */
export const USDCX_CONVERSION_KEY_MIRROR = {
    mainnet: {
        prover: 'https://prover.nito.cash/assets/usdcx-transfer_public_to_private.prover',
        verifier: 'https://prover.nito.cash/assets/usdcx-transfer_public_to_private.verifier',
    },
    testnet: {
        prover: 'https://prover.nito.cash/assets/usdcx-transfer_public_to_private-testnet.prover',
        verifier: 'https://prover.nito.cash/assets/usdcx-transfer_public_to_private-testnet.verifier',
    },
}

/*
 * Load the transfer_public_to_private keys from the mirror (idempotent —
 * the provider's own cache short-circuits the second fetch; the
 * IndexedDB-backed store persists them across browser sessions).
 *
 * Returns [provingKey, verifyingKey] — the pair
 * buildExecutionTransaction accepts to SKIP in-wasm synthesis.
 */
export async function loadUsdcxConversionKeys(networkKey = 'mainnet') {
    const network = ALEO_NETWORKS[networkKey]

    if (!network) {
        throw new Error(`aleo convert: unknown network "${networkKey}"`)
    }

    const mirror = USDCX_CONVERSION_KEY_MIRROR[networkKey]

    const { AleoKeyProvider } = await loadAleoSdk(networkKey)

    /* A STANDALONE provider for the mirror fetch (the send.js pattern — a
       separate cache key space from the credits machinery). */
    const keyProvider = new AleoKeyProvider()
    keyProvider.useCache(true)

    /* fetchRemoteKeys is POSITIONAL (proverUrl, verifierUrl, cacheKey) —
       the SDK docstring-vs-API mismatch, see send.js. */
    return keyProvider.fetchRemoteKeys(
        mirror.prover,
        mirror.verifier,
        `${network.program}/transfer_public_to_private`,
    )
}

/*
 * Fetch an account's PUBLIC USDCx balance (micro base units, BigInt) from
 * the explorer mapping route. An absent key (null) reads as ZERO — the
 * on-chain get.or_use semantics. FAILS CLOSED on a malformed value (a
 * truth the wallet cannot parse must never become a balance).
 */
export async function fetchPublicUsdcxBalance({ networkKey = 'mainnet', address }) {
    const network = ALEO_NETWORKS[networkKey]

    if (!network) {
        throw new Error(`aleo convert: unknown network "${networkKey}"`)
    }

    if (!address || !isAleoAddress(address)) {
        throw new Error('aleo convert: a valid aleo1… address is required for the public balance read')
    }

    const response = await fetch(
        `${network.api}/program/${network.program}/mapping/balances/${address}`,
    )

    if (!response.ok) {
        throw new Error(`aleo convert: the public balance read failed — HTTP ${response.status}`)
    }

    const body = await response.text()

    let value = null

    try {
        value = JSON.parse(body)
    } catch (_parseError) {
        value = null
    }

    /* An absent key reads as zero (never-funded accounts). */
    if (value === null) {
        return BigInt(0)
    }

    const parsed = typeof value === 'string' ? value.match(/^(\d+)u128$/) : null

    if (!parsed) {
        throw new Error(`aleo convert: the public balance read returned an unparseable value "${value}"`)
    }

    return BigInt(parsed[1])
}

/*
 * Build (offline up to the balance read) the transfer_public_to_private
 * execution — the SHIELD. FAIL-CLOSED on every input, including the
 * caller's own public balance (a multi-minute prove for an
 * inevitably-rejected tx is the exact failure this preempts). Returns
 * the transaction object (NOT yet broadcast — use
 * submitUsdcxTransaction from send.js).
 */
export async function buildUsdcxConversion({
    networkKey = 'mainnet',
    privateKey,
    receiver,
    amountMicro,
    priorityFee = 0,

    /* THE KEY MIRROR (default ON — the send.js pattern): fetch the
       pre-synthesized keys instead of the ~10-minute in-wasm synthesis.
       A mirror outage falls back to local synthesis (below). */
    keyMode = 'mirror',
}) {
    /* ── validation ── */
    if (!privateKey) {
        throw new Error('aleo convert: the account private key is required')
    }

    if (typeof amountMicro !== 'bigint' || amountMicro <= 0n) {
        throw new Error('aleo convert: the amount must be a positive integer of micro-USDCx base units')
    }

    const network = ALEO_NETWORKS[networkKey]
    if (!network) {
        throw new Error(`aleo convert: unknown network "${networkKey}"`)
    }

    const sdk = await loadAleoSdk(networkKey)
    const senderAddress = sdk.PrivateKey.from_string(privateKey).to_address().to_string()

    /* The self-shield is the product case (the bridge delivered to THIS
       account); an explicit receiver must still be a valid aleo1 address. */
    const receiverAddress = receiver || senderAddress

    if (!isAleoAddress(receiverAddress)) {
        throw new Error('aleo convert: the receiver must be a valid aleo1… address')
    }

    /* ── the caller's public balance pre-flight (FRESH — the conversion's
       own read; a cached value would race a spend). ── */
    const publicBalanceMicro = await fetchPublicUsdcxBalance({
        networkKey,
        address: senderAddress,
    })

    if (publicBalanceMicro === BigInt(0)) {
        throw new Error(
            'aleo convert: no public USDCx to shield — the balance mapping reads zero (bridge deposits arrive as public USDCx first)',
        )
    }

    if (amountMicro > publicBalanceMicro) {
        throw new Error(
            `aleo convert: the amount (${amountMicro}) exceeds the public balance (${publicBalanceMicro})`,
        )
    }

    /* ── the execution build ── */
    const programManager = await getUsdcxProgramManager(networkKey)

    /* The pre-synthesized keys (best-effort: a mirror outage falls back to
       in-wasm synthesis — slower but never blocking). */
    let provingKey = null
    let verifyingKey = null

    if (keyMode === 'mirror') {
        try {
            ;[provingKey, verifyingKey] = await loadUsdcxConversionKeys(networkKey)
        } catch (error) {
            console.warn('aleo convert: the key mirror fetch failed — falling back to in-wasm synthesis:', error) // eslint-disable-line no-console
        }
    }

    const transaction = await programManager.buildExecutionTransaction({
        programName: network.program,
        functionName: 'transfer_public_to_private',
        inputs: [receiverAddress, `${amountMicro.toString()}u128`],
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
        receiver: receiverAddress,
        amountMicro,
        publicBalanceMicro,
    }
}

export { submitUsdcxTransaction }
