// apps/web/tests/unit/cauldron-fixture.js
//
// The Cauldron swap fixture builder — a minimal 1-pool routed trade whose
// EVERY number is pinned from the LIVE mainnet oracle (the routed trade
// 668ae5ef… + its prevout 5a8f91d9…, decoded 2026-12-12): the pool
// prevout (182,791,763 sats / 33,945 PUSD) recreates at the same index as
// (182,980,998 / 33,910) — a REAL constant-product hop; the trader takes
// the 35-token difference to a P2PKH dust output (657 sats) exactly like
// the live trade's out[41]; the covenant scriptSig is the real bare 69-B
// redeem-push shape. The CMM therefore reproduces the chain, not a fiction.

import { binToHex, encodeTransactionBCH, hexToBin } from '@bitauth/libauth'

/* The REAL mainnet PUSD category (registry.js:115 — the owner's token). */
export const PUSD_CATEGORY = '2469acc5afa4b10cb5b5c04afb89c3a3ffd61c5da9c01e26d00951cae2a02544'

/* A REAL PUSD pool covenant lock (35 B P2SH32: aa20<32>87) — the pool
 * recreated at out[0]/out[4]/out[17]/out[21] of the live routed trade. */
export const POOL_LOCK_HEX = 'aa20a64a65309163329806275a5a99b278524b21a46559de47efcce098d3eb5b2a0e87'

/* The real covenant unlock SHAPE: a bare push of the 68-B two-branch
 * redeem (OP_DEPTH OP_IF <owner P2PKH> OP_ROT <introspection CMM body>),
 * spent signature-free. Verify only requires it non-empty + untouched. */
export const COVENANT_SCRIPTSIG_HEX = `44${'746376a9148842495f988d907c8ecf8f6ff17e90a39e89d2a488ac67c0d1c0ce88c25288c0'.padEnd(136, '0')}`

/* The LIVE pool pair (prevout → recreation) from the routed trade. */
export const POOL_IN_SATS = 182791763n
export const POOL_IN_TOKENS = 33945n
export const POOL_OUT_SATS = 182980998n
export const POOL_OUT_TOKENS = 33910n
export const BOUGHT_TOKENS = 35n // 33945 - 33910, to the trader
export const RECEIVE_DUST_SATS = 657n // the live trader's token-output dust
export const MINER_FEE_SATS = 500n

/**
 * Build a complete fixture swap (BCH → PUSD buy, 1 pool + 1 funding input).
 * @param {object} [options]
 * @param {string} options.fundingLockHex  - OUR funding P2PKH lock (76a914…88ac).
 * @param {string} options.receiveLockHex  - OUR receive P2PKH lock.
 * @param {string} options.changeLockHex   - OUR change P2PKH lock.
 * @param {Function} [options.mutate]      - an optional mutation hook on the
 *        assembled parts ({ tx, sourceOutputs, funding, build }) BEFORE
 *        encoding — the negative tests use it to break one invariant.
 * @returns {{build:object, funding:Array, request:object}}
 */
export const buildFixtureSwap = ({ fundingLockHex, receiveLockHex, changeLockHex, mutate }) => {
    const fundingTxid = 'aa'.repeat(32) // display order (libauth convention)
    const poolTxid = 'bb'.repeat(32)
    const fundingSats = 6000000n
    const poolBchGain = POOL_OUT_SATS - POOL_IN_SATS // 189,235 — what the route costs
    const changeSats = fundingSats - poolBchGain - RECEIVE_DUST_SATS - MINER_FEE_SATS

    const tx = {
        version: 1,
        locktime: 0,
        inputs: [
            {
                outpointTransactionHash: hexToBin(poolTxid),
                outpointIndex: 0,
                sequenceNumber: 0xffffffff,
                unlockingBytecode: hexToBin(COVENANT_SCRIPTSIG_HEX),
            },
            {
                outpointTransactionHash: hexToBin(fundingTxid),
                outpointIndex: 0,
                sequenceNumber: 0xffffffff,
                unlockingBytecode: new Uint8Array(0),
            },
        ],
        outputs: [
            {
                valueSatoshis: POOL_OUT_SATS,
                lockingBytecode: hexToBin(POOL_LOCK_HEX),
                token: { category: hexToBin(PUSD_CATEGORY), amount: POOL_OUT_TOKENS },
            },
            {
                valueSatoshis: RECEIVE_DUST_SATS,
                lockingBytecode: hexToBin(receiveLockHex),
                token: { category: hexToBin(PUSD_CATEGORY), amount: BOUGHT_TOKENS },
            },
            {
                valueSatoshis: changeSats,
                lockingBytecode: hexToBin(changeLockHex),
            },
        ],
    }

    const sourceOutputs = [
        {
            value: String(POOL_IN_SATS),
            locking_script_hex: POOL_LOCK_HEX,
            token: { category: PUSD_CATEGORY, amount: String(POOL_IN_TOKENS) },
        },
        { value: String(fundingSats), locking_script_hex: fundingLockHex },
    ]

    const funding = [
        { txid: fundingTxid, vout: 0, satoshis: fundingSats, lockingBytecodeHex: fundingLockHex },
    ]

    const build = {
        unsigned_tx_hex: '',
        source_outputs: sourceOutputs,
        inputs_to_sign: [1],
        expected_output: String(BOUGHT_TOKENS),
        fee_sats: '0',
        fee_token_amount: '0',
        affiliate_fee_sats: '0',
        affiliate_fee_token_amount: '0',
        fee_token_category: null,
        miner_fee_sats: String(MINER_FEE_SATS),
        use_fee_sats: '0',
        route: {
            kind: 'cauldron',
            input_amount: String(poolBchGain + RECEIVE_DUST_SATS + MINER_FEE_SATS),
            input_is_bch: true,
            output_amount: String(BOUGHT_TOKENS),
            output_is_bch: false,
            pools: 1,
            fill: { side: 'buy', requested: String(BOUGHT_TOKENS), filled: String(BOUGHT_TOKENS) },
        },
    }

    if (mutate) mutate({ tx, sourceOutputs, funding, build })

    build.unsigned_tx_hex = binToHex(encodeTransactionBCH(tx))
    return { build, funding }
}
