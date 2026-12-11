// apps/web/src/lib/hardware/index.js
//
// Barrel + factory for the hardware wallet adapters (the Sidecoin
// hardware/index.ts pattern). The multi-vendor seam is kept: Trezor /
// OneKey adapters slot in beside the Ledger without touching the store or
// the UI (they only need to satisfy the same contract).

export * from './types.js'
import { LedgerHardwareWallet } from './ledger.js'
export { LedgerHardwareWallet }
export { sendBchFromLedger, selectInputs, estimateFeeSatoshis } from './ledger-send.js'

/* hardwareTransportSupported now lives in types.js (pure — the store
   imports it from there to keep the SDK out of the main bundle); the
   `export * from './types.js'` above re-exports it. */

/**
 * Instantiate a hardware wallet adapter (v1: Ledger only).
 *
 * @param {string} kind the device kind ('ledger')
 * @returns {object} the HardwareWallet adapter
 */
export function makeWallet(kind = 'ledger') {
    switch (kind) {
    case 'ledger':
        return new LedgerHardwareWallet()

    default:
        throw new Error('Unknown hardware wallet kind: ' + kind)
    }
}
