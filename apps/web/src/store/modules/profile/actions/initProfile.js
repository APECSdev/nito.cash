/* Import crypto helpers (local key/address cryptography). */
import { randomHex } from '@/lib/bch/crypto.js'

/**
 * Initialize Wallet
 *
 * `words` sets the seed-phrase strength (owner ruling 2026-12-15):
 *   12 words (DEFAULT) = 16 bytes = 128 bits of entropy
 *   24 words (optional) = 32 bytes = 256 bits of entropy
 * BIP39 carries 4 bits of entropy per word (plus the checksum); the
 * RESTORE path independently accepts 12/15/18/21/24-word phrases.
 */
const initProfile = async ({ state, commit }, { words = 12 } = {}) => {
    /* Validate profile. */
    if (state.ms && state.miv) {
        console.info('Profile already exists.') // eslint-disable-line no-console

        /* Cancel initialization. */
        return
    } else {
        console.info('Initializing NEW profile...') // eslint-disable-line no-console
    }

    /**
     * Master Seed
     *
     * Generate a wallet master seed from random bytes.
     *
     * 12-word (default): randomHex(16) — 128 bits of entropy.
     * 24-word (option):  randomHex(32) — 256 bits of entropy.
     *
     * !!! WARNING !!! WARNING !!! WARNING !!!
     * We MUST properly evaluate ANY and ALL weaknesses with
     * using randomBytes via a ("mobile") web browser.
     */
    const masterSeed = randomHex(words === 24 ? 32 : 16)

    /* Set new master (private) key. */
    commit('setMasterSeed', masterSeed)

    /**
     * Initialization Vector
     *
     * Used for AES encryption/decryption.
     * Algorithm is `aes-256-cbc`.
     */
    const iv = randomHex(16)

    /* Set new master initialization vector. */
    commit('setMasterIV', iv)

    /**
     * Initialize Flags
     *
     * - Darm mode (dm)
     * - Unconfirmed transactions (ut)
     * - Browser notifications (bn)
     */
    const defaultFlags = {
        bn: false,
        dm: false,
        ut: true,
    }

    /* Set (default) flags. */
    commit('setFlags', defaultFlags)

    /* Initialize (default) locale. */
    const defaultLocale = 'en-US'

    /* Set (default) locale. */
    commit('setLocale', defaultLocale)
}

/* Export module. */
export default initProfile
