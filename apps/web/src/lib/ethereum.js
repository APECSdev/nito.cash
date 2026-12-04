// apps/web/src/lib/ethereum.js
//
// PURE helpers for the MetaMask (EIP-1193) integration — no side effects
// and NO provider access here (the store module owns the provider
// lifecycle). This follows the src/lib/pusd.js pattern: one pure
// conversion/format edge, unit-tested in isolation.

/**
 * Format a hex-wei balance (the eth_getBalance result) as a human ETH
 * string — locale-grouped integer part, up to 6 fraction digits, trailing
 * zeros trimmed ('1.5', not '1.500000').
 *
 * Pure BigInt math: Number() conversion loses integer precision above
 * ~9e15 wei (0.009 ETH), which would corrupt real balances.
 *
 * @param {string|null} hexWei a hex quantity string ('0x…') or null
 * @returns {string} the formatted ETH amount ('0' when absent)
 */
export function formatEth(hexWei) {
    if (!hexWei) {
        return '0'
    }

    const wei = BigInt(hexWei)

    const ETH = 10n ** 18n

    const whole = wei / ETH
    const fraction = wei % ETH

    const grouped = whole.toLocaleString('en-US')

    if (fraction === 0n) {
        return grouped
    }

    /* The first 6 wei-decimals of the 18-digit fraction, zeros trimmed. */
    const decimals = fraction.toString().padStart(18, '0').slice(0, 6).replace(/0+$/, '')

    return decimals ? `${grouped}.${decimals}` : grouped
}

/**
 * Map an EIP-695 hex chain id ('0x1') to a human chain name.
 *
 * @param {string|null} hexChainId
 * @returns {string|null} the chain name, an 'Unknown chain' fallback, or
 *          null when no chain id is set
 */
export function chainName(hexChainId) {
    if (!hexChainId) {
        return null
    }

    const CHAIN_NAMES = {
        '0x1': 'Ethereum Mainnet',
        '0x5': 'Goerli Testnet',
        '0xaa36a7': 'Sepolia Testnet',
        '0xaa36a9': 'Holesky Testnet',
        '0x89': 'Polygon Mainnet',
        '0x38': 'BNB Smart Chain',
        '0xa': 'Optimism',
        '0xa4b1': 'Arbitrum One',
        '0x2105': 'Base',
    }

    return CHAIN_NAMES[String(hexChainId).toLowerCase()] || `Unknown chain (${hexChainId})`
}

/**
 * Shorten an EIP-55 address for display ('0xAbC…f00d').
 *
 * @param {string|null} address
 * @returns {string|null}
 */
export function shortAddress(address) {
    if (!address) {
        return null
    }

    return `${address.slice(0, 6)}…${address.slice(-4)}`
}
