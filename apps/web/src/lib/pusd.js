/* ParyonUSD (PUSD) display units — the DECIMALS edge.
 *
 * PUSD is a 2-decimal stablecoin: the on-chain CashToken amount is RAW base
 * units and 1 PUSD = 100 base units (the decimals live in the token's
 * BCMR metadata, off-chain). EVERY pool amount the wallet handles — the note
 * values, the shield/transfer/unshield amounts, the transparent token
 * balance — stays in RAW base units (BigInt) end-to-end; this module is the
 * ONLY place that converts for DISPLAY and parses USER INPUT, so the app
 * never mixes display floats into consensus math.
 *
 * (Was: every surface rendered raw base units under a "PUSD" label and the
 * form asked for "base units" — wrong by a factor of 100 for users.) */

export const PUSD_DECIMALS = 2

/* 10^PUSD_DECIMALS — base units per whole PUSD. */
export const PUSD_BASE = 100n

/**
 * Format RAW base units as a PUSD display string with exactly
 * PUSD_DECIMALS decimals and locale thousands separators
 * (95n → "0.95", 40n → "0.40", 100n → "1.00", 123456789n → "1,234,567.89").
 *
 * Accepts BigInt, number or a decimal-string (the shapes the store's notes
 * and balances carry). Values are never negative in the pool, but a sign is
 * passed through for safety.
 */
export function formatPusd(baseUnits) {
    const v = BigInt(baseUnits)
    const negative = v < 0n
    const abs = negative ? -v : v
    const whole = abs / PUSD_BASE
    const frac = (abs % PUSD_BASE).toString().padStart(Number(PUSD_DECIMALS), '0')

    /* Locale-group the whole part. Wallet magnitudes (< 2^53/100) are
       exactly representable, so the Number round-trip is lossless here. */
    const wholeStr = Number(whole).toLocaleString()

    return `${negative ? '-' : ''}${wholeStr}.${frac}`
}

/**
 * Parse a user-entered PUSD amount into RAW base units.
 * ("1" → 100n, "0.95" → 95n, "1.5" → 150n, "1,000.00" → 100000n.)
 *
 * Accepts up to PUSD_DECIMALS decimals (trailing digits beyond are a user
 * error, not silently truncated) and optional locale thousands separators.
 * Returns the BigInt base units, or null when the input is not a valid
 * positive PUSD amount.
 */
export function parsePusd(input) {
    const raw = String(input ?? '').trim().replace(/,/g, '')

    if (!/^\d+(?:\.\d{1,2})?$/.test(raw)) {
        return null
    }

    const [wholeStr, fracStr = ''] = raw.split('.')
    const frac = fracStr.padEnd(Number(PUSD_DECIMALS), '0')

    const base = BigInt(wholeStr) * PUSD_BASE + BigInt(frac || '0')

    /* Zero is not a spendable amount — reject it like the old whole-amount
       gate did (amount <= 0n). */
    return base > 0n ? base : null
}
