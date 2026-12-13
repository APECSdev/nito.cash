// tests/unit/pool-multi6-env-placeholder.spec.js
//
// The NOT-GENERATED guard of programBundleForMulti6 (multi6/programs.js):
// a `multi6-env` pool whose constants have not been generated yet (the
// placeholder program-env.js with ready:false — the state before a deploy
// runs gen-multi6-env-program.mjs) must THROW, never silently fall back to
// the deployed generation's WRONG constants.
//
// The main envelope spec (pool-multi6-envelope.spec.js) pins the GENERATED
// state (ready:true — the 2026-12-15 chipnet deploy). This file MOCKS the
// placeholder shape (vi.mock is per-test-FILE, so the throw path gets its
// own isolated spec instead of fighting the hoisting in the main one).

import { describe, expect, it, vi } from 'vitest'

vi.mock('@/lib/pool/multi6/program-env', async (importOriginal) => {
    const actual = await importOriginal()
    return {
        ...actual,
        /* the pre-deploy placeholder: every field empty, ready false */
        MULTI6_ENV_PROGRAM: { ready: false },
    }
})

describe('the env bundle not-generated guard (multi6/programs.js)', () => {
    it('THROWS on the env bundle before the deploy generates it (never a silent wrong-constants fallback)', async () => {
        const { programBundleForMulti6, PROGRAM_DEPLOYED } = await import('@/lib/pool/multi6/programs')

        expect(() => programBundleForMulti6({ program: 'multi6-env' })).toThrow(/not generated yet/)

        /* every other value still resolves the deployed default — the guard
           never narrows the deployed pool's behavior */
        expect(programBundleForMulti6({ program: 'multi6-deployed' })).toBe(PROGRAM_DEPLOYED)
        expect(programBundleForMulti6({ id: 'chipnet-multi6' })).toBe(PROGRAM_DEPLOYED)
        expect(programBundleForMulti6(null)).toBe(PROGRAM_DEPLOYED)
    })
})
