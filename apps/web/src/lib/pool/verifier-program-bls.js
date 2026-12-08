// src/lib/pool/verifier-program-bls.js
//
// The deployed BLS12-381 chipnet pool's program + guard descriptors — every
// value transcribed from the Hush state file (/root/bls-test/bls-pool-state.json,
// the pool's own record) and INDEPENDENTLY chain-verified during the 2026-12-08
// handoff review (docs/BLS12-381-CHIPNET-HANDOFF-NITO-REVIEW-2026-12-08.md):
//   · the 7,089-B runtime program ASSEMBLED from the live chunk pushes
//     (4,229 + 2,200 + 660 B on inputs 1/2/3) hashes to codePin 2c5b2538…;
//   · the 168-B trampoline redeem sha256d-pins the program locking aa20172e…;
//   · the 278/291-B walk redeems sha256d-pin the walk lockings below (and
//     their SINGLE-sha256 script hashes are the walkPins the hook checks);
//   · the guard batch 7ee14133… minted 64 P2PKH blanks + the continuation.
//
// The architecture is the v4h hidden layer: the P2SH redeem is a small
// trampoline; the runtime program is assembled from the witness-borne chunks
// (NATIVE_PLACE blob parts) — no static redeem disassembly reveals it.

/* The BLS12-381 chipnet pool — the six-input shape (fuel pair 0/1, the
   tokenless STEP 2, the STATE NFT 3, walkA 4, walkB 5), deployed
   2026-12-07T22:37Z under the BLS12-381 three-contribution ceremony VK.
   The state NFT commitment is 64 B = LE32(noteRoot) ‖ nullSetRoot (the
   nullifier SMT is ON-CHAIN-ENFORCED through the two walk inputs). */
export const BLS12381_PROGRAM = {
    id: 'role2-6in-bls12381-chipnet',
    lockingBytecode: 'aa20172e0095513d5f078d0f702e3b370bf3a4f9fa10b5ab67070d2b44d9822de3ef87',
    programBytes: 7089,
    codePin: '2c5b25389582a340a61920bed3a40f0cc830c1304029f3667ba6a3fbef2d29fd',
    /* the NATIVE_PLACE blob parts pushed on action inputs 1/2/3 (the third
       is the remainder to 7,089 B) — constant program bytes per deployment. */
    codePieces: [4229, 2200, 660],
    txInputCount: 6,
    outputs: 3,
    carrierBytes: 201,
    /* the 168-B trampoline: reads the chunk pushes, pins sha256(blob) ==
       codePin, and executes the assembled program. */
    trampolineRedeemHex: 'c3569d006576c7c0c7888b76549c667554c7a820bea0a461f84b25707c0fe2573be429fe1c636efab2f76d5f4d64aca5a8e759fa8855c7a820b50e6c32faa172549422858b420de5fc7a02949955a46eadaeabd5f76a59ebc68851ca0243157f770285107f7552ca02e91c7f770298087f757e53ca02091f7f770294027f757e76a8202c5b25389582a340a61920bed3a40f0cc830c1304029f3667ba6a3fbef2d29fd880089008a',
    /* the P2SH32-wrapped walk scripts (inputs 4/5): walkLockings are the
       double-sha P2SH payloads; walkPins are the SINGLE-sha256 script hashes
       the hook pins in-program; walkScriptHex are the raw 278/291-B redeems. */
    walkLockings: [
        'aa20b564ac35a38256908acfad81c6bdf529d0146d79efa917f3a467f8ac1530ccde87',
        'aa20c1de6d82421041d84c847ec5bc34908a9e13615996e3791623eb218778af427a87',
    ],
    walkPins: [
        'bea0a461f84b25707c0fe2573be429fe1c636efab2f76d5f4d64aca5a8e759fa',
        'b50e6c32faa172549422858b420de5fc7a02949955a46eadaeabd5f76a59ebc6',
    ],
    walkScriptHex: [
        'c2529dc0549d53ce214fb9efa944c2910828e0ff99231032a48d7adcb80f2353bfa71cfbe6e1a4f356018800cd8202cc009d537f7c036a4cc98801207f7553cf01207f7720000000000000000000000000000000000000000000000000000000000000000020010000000000000000000000000000000000000000000000000000000000000000557a8202c01f9d5579517f7501007e810002fe00577a597a597a597a597a567a597a587a587a597a6501207f537956798e52976378587a7ea87b577a7ea86778587a7c7ea8577a537a7ea868567a8b76589c637500567a8b5779787f517f757701007e81577a7567567a567a68567a8c76009c577a7c66567a597a88557a577a88557a75547a75537a757b75777551',
        'c2529dc0559d53ce214fb9efa944c2910828e0ff99231032a48d7adcb80f2353bfa71cfbe6e1a4f356018800cd8202cc009d537f7c036a4cc98801207f7701207f7554ca517f7701207f752000000000000000000000000000000000000000000000000000000000000000002001000000000000000000000000000000000000000000000000000000000000000051d201207f77567a8202c01f9d5679517f7501007e810002fe00587a557a597a597a597a567a597a587a587a597a6501207f537956798e52976378587a7ea87b577a7ea86778587a7c7ea8577a537a7ea868567a8b76589c637500567a8b5779787f517f757701007e81577a7567567a567a68567a8c76009c577a7c66567a597a88557a577a88557a75547a75537a757b75777551',
    ],
    walkBytes: [278, 291],
    walkSats: 2000,
    fuelSats: 30000,
    stepSats: 1000,
    /* the proving assets (all sha256-verified on the VPS during the review;
       the VK verifies the live unshield proof — snarkjs "OK!"). */
    vkSha256: 'c30cf2f0681e55f8b4a0c291802419c652957abe4334a15e3cda05c1fadf2bfa',
    zkeySha256: '757882beff8eeca3299f1aabf84d3eb432e29f1266daf5d9873e170d23c919c4',
    wasmSha256: '369ae1989830d032a63c960fac054aacb1449a1082a675373faeff3c564462b4',
    ceremony: 'the BLS12-381 THREE-CONTRIBUTION chain, BOTH phases ordered Nito → Hush → the user personally: pot18 PoT (Nito e9879a4f… → Hush b1ad985e… → user 4eb5baa0…) + the zkey (Nito p2#1 e603513e… → Hush p2#2 e6ccc3a3… → user p2#3 6e0f5cd9…); zkey verify "ZKey Ok!"',
    hookChecks: 'TXINPUTCOUNT==6-pinned graph; the fuel tags SHA256(carrier[0..64]) bind the fuel pair to THIS action\'s nullifiers (4c/4g); the state NFT commitment halves (LE32(noteRoot) ‖ nullSetRoot) checked bytewise; walkA/walkB enforce the nullifier SMT (old-walk non-membership → midRoot → finalNullRoot); the program pins the BLS VK and the walkPins; fees ride the fuel/step sats (~65k/action, value-independent)',
}

/* The BLS pool's minting guard (born-guarded at the deploy; the batch
   7ee14133… minted 64 blanks + the continuation, all confirmed). */
export const BLS12381_GUARD = {
    lockingBytecode: 'aa20023bd733bb448d6d416c6f39a2325998f064b2e956d47a770dbc3827ac5739d087',
    redeemBytes: 5103,
    batchSize: 64,
    adoptTxid: '22258f58930476c9c957b9a165ad8f40412452ba41996c04267aadcaf215f2a0',
    batchTxid: '7ee141330dc04f2188c4981f00e9506c99157f36fb4f8e1399ad66a45078af16',
    bornGuarded: true,
    policy: 'only possible spend: recreate the minting NFT at the guard + mint K NFT-only empty-commitment blanks to the operator; burn and FT-mint are consensus-impossible (minting-guard.mjs 14/14)',
}
