// apps/web/tests/unit/quantum-vault-script.spec.js
//
// The PQAI vault script-builder pins — every canonical module against the
// paper's registry, every builder BYTE-EXACT against the committed mainnet
// byte-oracle (tests/fixtures/quantum-vault/), the 'HYB-MIG\x02' digest against the
// live escape's esc_msg_hash, and THE VM GATE: the real on-chain spends
// re-verified on the BCH_2026_05 virtual machine from OUR assembled bytes,
// both standard modes, plus negative controls.

import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import {
  createVirtualMachineBch2026,
  decodeTransaction,
  hash256,
  sha256,
} from '@bitauth/libauth'
import {
  buildEscapeUnlockScript,
  buildHybridUnlockScript,
  buildPrevout0,
  buildVaultOutputLock,
  checkModuleIntegrity,
  ESCAPE_BUILDER,
  HYBRID_PREFIX,
  MODULE_SHA256,
  ORACLE_VAULT,
  SLHDSA_CDS_BODY,
  SLHDSA_CDS_CORE,
  SLHDSA_INIT,
} from '@/lib/quantum-vault/script.js'
import { buildHybMigDigest } from '@/lib/quantum-vault/hyb-mig.js'

const ORACLE = join(process.cwd(), 'tests/fixtures/quantum-vault/oracle')
const FIXTURES = join(process.cwd(), 'tests/fixtures/quantum-vault')

const bin = (hex) => Uint8Array.from(hex.match(/../g).map((b) => parseInt(b, 16)))
const readBin = (...parts) => bin(readFileSync(join(...parts), 'utf8').trim())
const toHex = (bytes) => Buffer.from(bytes).toString('hex')
const sha = (bytes) => toHex(sha256.hash(bytes))

const onchainRouter = readBin(ORACLE, 'hybrid-push6-317B.hex')
const txOf = (name) => {
  const decoded = decodeTransaction(readBin(FIXTURES, name))
  if (typeof decoded === 'string') throw new Error(`fixture decode failed: ${decoded}`)
  return decoded
}
const hybridTx = txOf('tx-aebd17ed98e54d0175371052c1798bf49a47f300d8d4ae5be00a6949c5987732.hex')
const escapeTx = txOf('tx-265b690d764ea3ce0a16fd1600335a160d45468b3359b1f982993cdf03e44535.hex')
const fundingTx = txOf('tx-efe37f6a1cd9b6d415e7c06c1671c41aae0b11a997d30406febc9f1f240649df.hex')

describe('quantum vault script — the canonical module registry (public on-chain constants)', () => {
  it('every embedded module matches its registry SHA-256 and size', () => {
    expect(HYBRID_PREFIX.length).toBe(56)
    expect(sha(HYBRID_PREFIX)).toBe(MODULE_SHA256.hybrid_prefix)
    expect(SLHDSA_INIT.length).toBe(294)
    expect(sha(SLHDSA_INIT)).toBe(MODULE_SHA256.slhdsa_init)
    expect(SLHDSA_CDS_CORE.length).toBe(319)
    expect(sha(SLHDSA_CDS_CORE)).toBe(MODULE_SHA256.slhdsa_cds_core)
    expect(SLHDSA_CDS_BODY.length).toBe(613)
    expect(sha(SLHDSA_CDS_BODY)).toBe(MODULE_SHA256.slhdsa_cds_body)
    expect(ESCAPE_BUILDER.length).toBe(118)
    expect(sha(ESCAPE_BUILDER)).toBe(MODULE_SHA256.escape_builder)
    // the 613-B body is exactly init || core
    expect(toHex(SLHDSA_CDS_BODY)).toBe(toHex(SLHDSA_INIT) + toHex(SLHDSA_CDS_CORE))
    expect(checkModuleIntegrity()).toBe(true)
  })

  it('every module byte-matches its on-chain oracle extraction', () => {
    expect(toHex(HYBRID_PREFIX)).toBe(toHex(onchainRouter.slice(104, 160)))
    expect(toHex(SLHDSA_CDS_BODY)).toBe(toHex(readBin(ORACLE, 'hybrid-push3-613B.hex')))
    expect(toHex(ESCAPE_BUILDER)).toBe(toHex(readBin(ORACLE, 'escape-push4-118B.hex')))
  })

  it('the oracle vault params are the HASH256 of the on-chain public keys', () => {
    expect(toHex(hash256(readBin(ORACLE, 'hybrid-push2-66B.hex')))).toBe(toHex(ORACLE_VAULT.compoundPkHash))
    expect(toHex(hash256(readBin(ORACLE, 'escape-push2-32B.hex')))).toBe(toHex(ORACLE_VAULT.escPkHash))
  })
})

describe('quantum vault script — prevout_0 (the 317-B router)', () => {
  it('rebuilds the live mainnet vault router BYTE-EXACT (aebd17ed / 265b690d share it)', () => {
    const router = buildPrevout0(ORACLE_VAULT)
    expect(router.length).toBe(317)
    expect(toHex(router)).toBe(toHex(onchainRouter))
    // the escape spend pins the SAME router bytes
    expect(toHex(readBin(ORACLE, 'escape-push7-317B.hex'))).toBe(toHex(onchainRouter))
    // the P2PKH32 lock embedded in the funding output is HASH256 of the router
    expect(toHex(hash256(router))).toBe('c1a354f0d3dfc1dd16d82042158a667799756fee2e1d059111f6a46f0ae02d83')
  })

  it('builds the P2SH20 variant: same size + VM cost, only the 12-B preamble swaps', () => {
    const router = buildPrevout0({ ...ORACLE_VAULT, lockingType: 'p2sh20' })
    expect(router.length).toBe(317)
    // preamble: <a914> OP_ACTIVEBYTECODE OP_HASH160 <87> OP_CAT OP_CAT OP_INPUTINDEX OP_UTXOBYTECODE OP_EQUALVERIFY
    expect(toHex(router.slice(0, 12))).toBe('02a914c1a901877e7ec0c788')
    // body after the 12-B preamble is IDENTICAL to the P2SH32 build
    const p2sh32 = buildPrevout0(ORACLE_VAULT)
    expect(toHex(router.slice(12))).toBe(toHex(p2sh32.slice(12)))
    // the P2SH20 output lock embeds HASH160 of the router
    const lock = buildVaultOutputLock(router, 'p2sh20')
    expect(lock.length).toBe(23)
    expect(toHex(lock.slice(0, 2))).toBe('a914')
    expect(toHex(lock.slice(22))).toBe('87')
  })

  it('builds the 305-B blank form when the fillers are omitted (F = 0)', () => {
    const router = buildPrevout0({ ...ORACLE_VAULT, mainFillerBytes: 0, escFillerBytes: 0 })
    expect(router.length).toBe(305)
    // the F=800 filler-check sequence (OP_0 <800> OP_NUM2BIN OP_EQUALVERIFY) is gone
    expect(toHex(router)).not.toContain('000220038088')
    const full = buildPrevout0(ORACLE_VAULT)
    // 317 - 305 = 12 = two 6-B filler checks
    expect(317 - router.length).toBe(12)
    expect(full.length - router.length).toBe(12)
  })

  it('rejects malformed vault params', () => {
    expect(() => buildPrevout0()).toThrow(/compoundPkHash/)
    expect(() => buildPrevout0({ compoundPkHash: new Uint8Array(32) })).toThrow(/escPkHash/)
    expect(() => buildPrevout0({ ...ORACLE_VAULT, compoundPkHash: new Uint8Array(31) })).toThrow(/32 bytes/)
  })

  it('pushes a 2-B tag for non-small-int scheme tags (the 318-B form)', () => {
    // 0x01..0x10 ride the OP_N opcodes (1 byte); anything else is a 1-B push
    // -> +1 byte (paper: "or 2B otherwise (+1B -> 318B)")
    const router = buildPrevout0({ ...ORACLE_VAULT, pqTag: 0x81 })
    expect(router.length).toBe(318)
    // the tag push sits right before the 56-B prefix (offset 103 in the 317-B build)
    expect(toHex(router.slice(103, 105))).toBe('0181') // OP_PUSHBYTES_1 0x81
    const standard = buildPrevout0(ORACLE_VAULT)
    expect(toHex(standard.slice(103, 104))).toBe('58') // OP_8
  })
})

describe('quantum vault script — the unlocking wire (the byte-breakdown table)', () => {
  it('rebuilds the hybrid (<1>) scriptSig BYTE-EXACT (9,765 B)', () => {
    const unlock = buildHybridUnlockScript({
      compoundSig: readBin(ORACLE, 'hybrid-push0-7922B.hex'),
      mid: readBin(ORACLE, 'hybrid-push1-32B.hex'),
      compoundPk: readBin(ORACLE, 'hybrid-push2-66B.hex'),
      cdsBody: readBin(ORACLE, 'hybrid-push3-613B.hex'),
      fillerBytes: 800,
      router: onchainRouter,
    })
    expect(unlock.length).toBe(9765)
    expect(toHex(unlock)).toBe(toHex(hybridTx.inputs[0].unlockingBytecode))
  })

  it('rebuilds the escape (<0>) scriptSig BYTE-EXACT (9,785 B)', () => {
    const unlock = buildEscapeUnlockScript({
      escSig: readBin(ORACLE, 'escape-push0-7856B.hex'),
      escMsgHash: readBin(ORACLE, 'escape-push1-32B.hex'),
      escPk: readBin(ORACLE, 'escape-push2-32B.hex'),
      escCdsBody: readBin(ORACLE, 'escape-push3-613B.hex'),
      escBuilder: readBin(ORACLE, 'escape-push4-118B.hex'),
      fillerBytes: 800,
      router: onchainRouter,
    })
    expect(unlock.length).toBe(9785)
    expect(toHex(unlock)).toBe(toHex(escapeTx.inputs[0].unlockingBytecode))
  })

  it('rebuilds the funding output lock (the 35-B P2SH32 vault lock)', () => {
    const lock = buildVaultOutputLock(onchainRouter, 'p2sh32')
    expect(lock.length).toBe(35)
    expect(toHex(lock)).toBe(toHex(readBin(ORACLE, 'funding-out0-lock.hex')))
  })

  it('omits the filler push when F = 0 (the blank-form unlock)', () => {
    const router = buildPrevout0({ ...ORACLE_VAULT, mainFillerBytes: 0 })
    expect(router.length).toBe(311) // only the MAIN filler check is omitted (317 - 6)
    const unlock = buildHybridUnlockScript({
      compoundSig: readBin(ORACLE, 'hybrid-push0-7922B.hex'),
      mid: readBin(ORACLE, 'hybrid-push1-32B.hex'),
      compoundPk: readBin(ORACLE, 'hybrid-push2-66B.hex'),
      fillerBytes: 0,
      router,
    })
    // 9,765 - 803 (the filler push) - 6 (the main filler check) = 8,956
    expect(unlock.length).toBe(8956)
  })
})

describe('quantum vault script — the HYB-MIG\\x02 digest (the escape message)', () => {
  it('recomputes the live escape esc_msg_hash BYTE-EXACT', () => {
    const sources = [{
      lockingBytecode: hybridTx.outputs[1].lockingBytecode,
      valueSatoshis: hybridTx.outputs[1].valueSatoshis,
    }]
    const digest = buildHybMigDigest(escapeTx, sources, 0)
    expect(toHex(digest)).toBe(toHex(readBin(ORACLE, 'escape-push1-32B.hex')))
  })

  it('is chain-sensitive: any output mutation changes it', () => {
    const sources = [{
      lockingBytecode: hybridTx.outputs[1].lockingBytecode,
      valueSatoshis: hybridTx.outputs[1].valueSatoshis,
    }]
    const base = buildHybMigDigest(escapeTx, sources, 0)
    const mutated = { ...escapeTx, outputs: escapeTx.outputs.map((o, i) => (i === 0 ? { ...o, valueSatoshis: o.valueSatoshis - 1n } : o)) }
    expect(toHex(buildHybMigDigest(mutated, sources, 0))).not.toBe(toHex(base))
  })

  it('folds CashTokens fields (amount, category, NFT commitment) into out_hash', () => {
    const sources = [{
      lockingBytecode: hybridTx.outputs[1].lockingBytecode,
      valueSatoshis: hybridTx.outputs[1].valueSatoshis,
    }]
    const base = buildHybMigDigest(escapeTx, sources, 0)
    // a synthetic token-bearing output: FT amount + category + an NFT commitment
    const tokenized = {
      ...escapeTx,
      outputs: escapeTx.outputs.map((o, i) => (i === 1 ? {
        ...o,
        token: {
          category: new Uint8Array(32).fill(0xab),
          amount: 1000n,
          nft: { capability: 'mutable', commitment: Uint8Array.of(0x01, 0x02) },
        },
      } : o)),
    }
    const withToken = buildHybMigDigest(tokenized, sources, 0)
    expect(toHex(withToken)).not.toBe(toHex(base))
    // deterministic across calls
    expect(toHex(buildHybMigDigest(tokenized, sources, 0))).toBe(toHex(withToken))
  })

  it('throws when the input and source-output counts disagree', () => {
    expect(() => buildHybMigDigest(escapeTx, [], 0)).toThrow(/source outputs/)
  })
})

// ---------------------------------------------------------------------------
// THE VM GATE — the real on-chain spends re-verified from OUR assembled bytes
// on the BCH_2026_05 virtual machine, plus negative controls.
// ---------------------------------------------------------------------------
// vm.verify returns a plain boolean (true = the input verifies).
const vmVerify = (transaction, sourceOutputs, inputIndex, standard) =>
  createVirtualMachineBch2026(standard).verify({ transaction, sourceOutputs, inputIndex })

const hybridSources = [{
  lockingBytecode: fundingTx.outputs[0].lockingBytecode,
  valueSatoshis: fundingTx.outputs[0].valueSatoshis,
}]
const escapeSources = [{
  lockingBytecode: hybridTx.outputs[1].lockingBytecode,
  valueSatoshis: hybridTx.outputs[1].valueSatoshis,
}]

const cat_ = (...parts) => {
  const total = parts.reduce((a, p) => a + p.length, 0)
  const out = new Uint8Array(total)
  let off = 0
  for (const p of parts) { out.set(p, off); off += p.length }
  return out
}
const withUnlock = (tx, unlock) => ({
  ...tx,
  inputs: tx.inputs.map((input, i) => (i === 0 ? { ...input, unlockingBytecode: unlock } : input)),
})

describe('quantum vault script — the BCH_2026_05 VM gate', () => {
  it(
    'the LIVE hybrid spend verifies on-chain-equivalent from OUR assembled scriptSig (both modes)',
    () => {
      const unlock = buildHybridUnlockScript({
        compoundSig: readBin(ORACLE, 'hybrid-push0-7922B.hex'),
        mid: readBin(ORACLE, 'hybrid-push1-32B.hex'),
        compoundPk: readBin(ORACLE, 'hybrid-push2-66B.hex'),
        cdsBody: readBin(ORACLE, 'hybrid-push3-613B.hex'),
        fillerBytes: 800,
        router: buildPrevout0(ORACLE_VAULT),
      })
      for (const standard of [true, false]) {
        expect(vmVerify(withUnlock(hybridTx, unlock), hybridSources, 0, standard)).toBe(true)
      }
    },
    60000
  )

  it(
    'the LIVE escape spend verifies on-chain-equivalent from OUR assembled scriptSig',
    () => {
      const unlock = buildEscapeUnlockScript({
        escSig: readBin(ORACLE, 'escape-push0-7856B.hex'),
        escMsgHash: readBin(ORACLE, 'escape-push1-32B.hex'),
        escPk: readBin(ORACLE, 'escape-push2-32B.hex'),
        escCdsBody: readBin(ORACLE, 'escape-push3-613B.hex'),
        escBuilder: readBin(ORACLE, 'escape-push4-118B.hex'),
        fillerBytes: 800,
        router: buildPrevout0(ORACLE_VAULT),
      })
      expect(vmVerify(withUnlock(escapeTx, unlock), escapeSources, 0, true)).toBe(true)
    },
    60000
  )

  it(
    'rejects a tampered PQ signature on the escape (the in-script SLH-DSA verify is load-bearing)',
    () => {
      // Mutate the esc_sig, then RECOMPUTE the esc_msg_hash over the mutated
      // tx (our digest builder) so every earlier pin passes — the only layer
      // left to catch the forgery is the in-script SLH-DSA verification.
      const escSig = readBin(ORACLE, 'escape-push0-7856B.hex')
      const tampered = Uint8Array.from(escSig)
      tampered[100] ^= 0x01
      const partialUnlock = buildEscapeUnlockScript({
        escSig: tampered,
        escMsgHash: new Uint8Array(32), // placeholder; replaced below
        escPk: readBin(ORACLE, 'escape-push2-32B.hex'),
        escCdsBody: readBin(ORACLE, 'escape-push3-613B.hex'),
        escBuilder: readBin(ORACLE, 'escape-push4-118B.hex'),
        fillerBytes: 800,
        router: onchainRouter,
      })
      const mutatedTx = withUnlock(escapeTx, partialUnlock)
      const digest = buildHybMigDigest(mutatedTx, escapeSources, 0)
      const unlock = buildEscapeUnlockScript({
        escSig: tampered,
        escMsgHash: digest,
        escPk: readBin(ORACLE, 'escape-push2-32B.hex'),
        escCdsBody: readBin(ORACLE, 'escape-push3-613B.hex'),
        escBuilder: readBin(ORACLE, 'escape-push4-118B.hex'),
        fillerBytes: 800,
        router: onchainRouter,
      })
      // libauth's verify returns `true` on success or an error string on failure
      const outcome = vmVerify(withUnlock(escapeTx, unlock), escapeSources, 0, true)
      expect(outcome).not.toBe(true)
      expect(typeof outcome).toBe('string')
    },
    60000
  )

  it('rejects a non-canonical branch selector (closes the non-MINIMALIF gap)', () => {
    const unlock = buildHybridUnlockScript({
      compoundSig: readBin(ORACLE, 'hybrid-push0-7922B.hex'),
      mid: readBin(ORACLE, 'hybrid-push1-32B.hex'),
      compoundPk: readBin(ORACLE, 'hybrid-push2-66B.hex'),
      cdsBody: readBin(ORACLE, 'hybrid-push3-613B.hex'),
      fillerBytes: 800,
      router: onchainRouter,
    })
    const selectorOffset = unlock.length - 321 // followed by 0x4d + 2B length + the 317-B redeem
    // splice `01 02` (a valid push of the 1-B item 0x02 — truthy but NOT
    // byte-equal to its own length) in place of the OP_1 selector: the wire
    // stays all-pushes and parseable, so ONLY the strict check can reject it
    const spliced = cat_(unlock.slice(0, selectorOffset), Uint8Array.of(0x01, 0x02), unlock.slice(selectorOffset + 1))
    for (const standard of [true, false]) {
      const outcome = vmVerify(withUnlock(hybridTx, spliced), hybridSources, 0, standard)
      expect(outcome).not.toBe(true)
    }
  })

  it('rejects a non-zero filler (non-malleable VM-budget padding)', () => {
    const unlock = Uint8Array.from(buildHybridUnlockScript({
      compoundSig: readBin(ORACLE, 'hybrid-push0-7922B.hex'),
      mid: readBin(ORACLE, 'hybrid-push1-32B.hex'),
      compoundPk: readBin(ORACLE, 'hybrid-push2-66B.hex'),
      cdsBody: readBin(ORACLE, 'hybrid-push3-613B.hex'),
      fillerBytes: 800,
      router: onchainRouter,
    }))
    // the filler payload sits between the 613-B body push and the selector:
    // sig(7925) + mid(33) + pk(67) + body(616) + pushdata2-opcode(3) = 8644
    unlock[8644] = 0x01
    const outcome = vmVerify(withUnlock(hybridTx, unlock), hybridSources, 0, true)
    expect(outcome).not.toBe(true)
    expect(typeof outcome).toBe('string')
  })

  it('rejects a hybrid spend whose PQ leg uses the escape key (the pk pins bind the branches)', () => {
    const unlock = buildHybridUnlockScript({
      compoundSig: readBin(ORACLE, 'hybrid-push0-7922B.hex'),
      mid: readBin(ORACLE, 'hybrid-push1-32B.hex'),
      compoundPk: readBin(ORACLE, 'escape-push2-32B.hex'), // the WRONG key in the pk slot
      cdsBody: readBin(ORACLE, 'hybrid-push3-613B.hex'),
      fillerBytes: 800,
      router: onchainRouter,
    })
    const outcome = vmVerify(withUnlock(hybridTx, unlock), hybridSources, 0, true)
    expect(outcome).not.toBe(true)
    expect(typeof outcome).toBe('string')
  })
})

// ---------------------------------------------------------------------------
// THE v5 TEMPLATE (rev 5.0) — the port under the MIT grant. Every canonical
// module against the upstream registry, every assembled script BYTE-EXACT
// against the committed upstream-compile fixtures (tests/fixtures/quantum-vault/v5/,
// PROVENANCE.md §"THE v5 FIXTURES"), and the upstream-pinned wire sizes.
// ---------------------------------------------------------------------------

import {
  buildCsCdsSpendScript,
  buildPrevoutB,
  buildRouterB,
  buildSighashBuilderSpendScript,
  buildV5EscapeUnlockScript,
  buildV5HybridUnlockScript,
  checkModuleIntegrityV5,
  CS_CDS_SIGHASH,
  detectVaultTemplate,
  HYBRID_CDS_PREFIX_V5,
  HYBRID_CDS_V5,
  MODULE_SHA256_V5,
  SIGHASH_BUILDER,
  SLHDSA_CDS_CORE_V5,
  SLHDSA_CDS_V5,
  SLHDSA_INIT_V5,
  v5EscapeBranchHash,
  v5MainBranchHash,
  v5ParamBRoot,
  V5_SHELL_PREFIX_HEX,
  V5_SHELL_SUFFIX_HEX,
} from '@/lib/quantum-vault/script.js'
import { SLHDSA_SIG_SIZE } from '@/lib/quantum-vault/slhdsa128s.js'

const V5 = join(process.cwd(), 'tests/fixtures/quantum-vault/v5')

describe('quantum vault v5 script — the canonical module registry (rev 5.0)', () => {
  it('every embedded v5 module matches its registry SHA-256 and size', () => {
    expect(CS_CDS_SIGHASH.length).toBe(12)
    expect(sha(CS_CDS_SIGHASH)).toBe(MODULE_SHA256_V5.cs_cds_sighash)
    expect(HYBRID_CDS_PREFIX_V5.length).toBe(36)
    expect(sha(HYBRID_CDS_PREFIX_V5)).toBe(MODULE_SHA256_V5.hybrid_cds_prefix)
    expect(SLHDSA_INIT_V5.length).toBe(253)
    expect(sha(SLHDSA_INIT_V5)).toBe(MODULE_SHA256_V5.slhdsa_init)
    expect(SLHDSA_CDS_CORE_V5.length).toBe(317)
    expect(sha(SLHDSA_CDS_CORE_V5)).toBe(MODULE_SHA256_V5.slhdsa_cds_core)
    expect(SLHDSA_CDS_V5.length).toBe(570)
    expect(sha(SLHDSA_CDS_V5)).toBe(MODULE_SHA256_V5.slhdsa_cds)
    expect(HYBRID_CDS_V5.length).toBe(607)
    expect(sha(HYBRID_CDS_V5)).toBe(MODULE_SHA256_V5.hybrid_cds)
    expect(SIGHASH_BUILDER.length).toBe(270)
    expect(sha(SIGHASH_BUILDER)).toBe(MODULE_SHA256_V5.sighash_builder)
  })

  it('the v5 splits hold: slhdsa_cds = init ‖ core; hybrid_cds = OP_8 ‖ prefix ‖ slhdsa_cds', () => {
    expect(toHex(SLHDSA_CDS_V5)).toBe(toHex(SLHDSA_INIT_V5) + toHex(SLHDSA_CDS_CORE_V5))
    // the 1-byte OP_8 opcode (0x58) is the minimal <0x08> scheme-tag push —
    // exactly how the upstream template compiles param_pq_scheme_tag_1b.
    expect(HYBRID_CDS_V5[0]).toBe(0x58)
    expect(toHex(HYBRID_CDS_V5)).toBe('58' + toHex(HYBRID_CDS_PREFIX_V5) + toHex(SLHDSA_CDS_V5))
  })

  it('checkModuleIntegrityV5 passes (a corrupted constant can never build a spendable-looking script)', () => {
    expect(checkModuleIntegrityV5()).toBe(true)
  })

  it('the embedded modules are byte-identical to the committed upstream-compile fixtures', () => {
    expect(toHex(CS_CDS_SIGHASH)).toBe(readFileSync(join(V5, 'cs-cds-sighash.hex'), 'utf8').trim())
    expect(toHex(HYBRID_CDS_PREFIX_V5)).toBe(readFileSync(join(V5, 'hybrid-cds-prefix.hex'), 'utf8').trim())
    expect(toHex(SLHDSA_INIT_V5)).toBe(readFileSync(join(V5, 'slhdsa-init.hex'), 'utf8').trim())
    expect(toHex(SLHDSA_CDS_CORE_V5)).toBe(readFileSync(join(V5, 'slhdsa-cds-core.hex'), 'utf8').trim())
    expect(toHex(SIGHASH_BUILDER)).toBe(readFileSync(join(V5, 'sighash-builder.hex'), 'utf8').trim())
  })
})

describe('quantum vault v5 script — the 69-B router_b + the 62-B shell (byte-exact vs the upstream compile)', () => {
  // The upstream check-verifier's dummy vault: the 2-leaf Merkle root over
  // EMPTY pubkeys — fully derivable from the embedded modules (PROVENANCE.md).
  const empty = new Uint8Array(0)
  const dummyRoot = v5ParamBRoot(v5MainBranchHash(empty), v5EscapeBranchHash(empty))
  const oracleRouter = readBin(V5, 'router-b-oracle.hex')
  const oraclePrevout = readBin(V5, 'prevout-b-oracle.hex')
  const ROUTER_B_SHA256 = 'd5eb83befa040bba95777fdb14d312999acd7a66daf2f9ba7d3632b3916f2172'

  it('derives the upstream dummy root from the empty-key branch hashes', () => {
    expect(toHex(dummyRoot)).toBe('4fad4e4298973e28033ce0d89d053fa143b924289c53e6b3f954191d95175baf')
  })

  it('buildRouterB reproduces the canonical 69-B router byte-exact', () => {
    const router = buildRouterB(dummyRoot)
    expect(router.length).toBe(69)
    expect(toHex(router)).toBe(toHex(oracleRouter))
    // the SHA-256 the canonical 62-B shell embeds as its leader_router_hash
    expect(sha(router)).toBe(ROUTER_B_SHA256)
  })

  it('buildPrevoutB reproduces the canonical 62-B shell byte-exact (prefix ‖ SHA256(router_b) ‖ suffix)', () => {
    const prevout = buildPrevoutB(buildRouterB(dummyRoot))
    expect(prevout.length).toBe(62)
    expect(toHex(prevout)).toBe(toHex(oraclePrevout))
    expect(toHex(prevout.subarray(0, 6))).toBe(V5_SHELL_PREFIX_HEX)
    expect(toHex(prevout.subarray(6, 38))).toBe(ROUTER_B_SHA256)
    expect(toHex(prevout.subarray(38))).toBe(V5_SHELL_SUFFIX_HEX)
  })

  it('rejects malformed router/shell inputs', () => {
    expect(() => buildRouterB(new Uint8Array(31))).toThrow(/paramBRoot must be 32 bytes/)
    expect(() => buildPrevoutB(new Uint8Array(68))).toThrow(/routerB must be 69 bytes/)
  })
})

describe('quantum vault v5 script — the Layer-3 spend_scripts', () => {
  const mid = bin('ab'.repeat(32))
  const secpPk = bin('03' + '11'.repeat(32))
  const digest = bin('cd'.repeat(32))

  it('buildCsCdsSpendScript assembles the 92-B Mode-1 spend_script byte-exact (F = 850)', () => {
    const ss = buildCsCdsSpendScript({ mid, ht: 0x61, secpPk })
    expect(ss.length).toBe(92)
    expect(toHex(ss)).toBe(
      '000252038088' // <0> <850> OP_NUM2BIN OP_EQUALVERIFY
      + '20' + 'ab'.repeat(32) // <mid>
      + '0161' // <ht>
      + '21' + '03' + '11'.repeat(32) // <secp_pk>
      + '0c' + toHex(CS_CDS_SIGHASH) // <cs_cds_sighash> (12 B -> 1-byte push)
      + '5389538a' // <3> OP_DEFINE <3> OP_INVOKE
    )
  })

  it('omits the filler check when F = 0 (the blank form)', () => {
    const ss = buildCsCdsSpendScript({ mid, ht: 0x61, secpPk, fillerBytes: 0 })
    expect(ss.length).toBe(86) // 92 - 6
    expect(toHex(ss.subarray(0, 1))).toBe('20') // straight into the <mid> push
  })

  it('buildSighashBuilderSpendScript assembles the Mode-2 spend_script byte-exact (310 B at F = 850)', () => {
    const ss = buildSighashBuilderSpendScript({ digest })
    expect(ss.length).toBe(310)
    expect(toHex(ss)).toBe(
      '000252038088' // the filler check
      + toHex(SIGHASH_BUILDER) // the 270-B builder INLINE (executable, never pushed)
      + '20' + 'cd'.repeat(32) // <sighash_digest>
      + '88' // OP_EQUALVERIFY
    )
  })

  it('rejects malformed spend_script inputs', () => {
    expect(() => buildCsCdsSpendScript({ mid: new Uint8Array(31), ht: 0x61, secpPk })).toThrow(/mid must be 32 bytes/)
    expect(() => buildCsCdsSpendScript({ mid, ht: 0x61, secpPk: new Uint8Array(32) })).toThrow(/secpPk must be 33 bytes/)
    expect(() => buildCsCdsSpendScript({ mid, ht: 256, secpPk })).toThrow(/ht must be a byte/)
    expect(() => buildSighashBuilderSpendScript({ digest: new Uint8Array(31) })).toThrow(/digest must be 32 bytes/)
  })
})

describe('quantum vault v5 script — the unlocking wire shapes', () => {
  const mid = bin('ab'.repeat(32))
  const secpPk = bin('03' + '11'.repeat(32))
  const compoundPk = bin('02' + '22'.repeat(32) + '08' + '33'.repeat(32)) // secp33 ‖ 0x08 ‖ slh32
  const escPk = bin('44'.repeat(32))
  const dummyRoot = v5ParamBRoot(v5MainBranchHash(new Uint8Array(0)), v5EscapeBranchHash(new Uint8Array(0)))
  const routerB = buildRouterB(dummyRoot)
  const prevoutB = buildPrevoutB(routerB)
  const spendScript = buildCsCdsSpendScript({ mid, ht: 0x61, secpPk })
  const escSpendScript = buildCsCdsSpendScript({ mid, ht: 0x61, secpPk: bin('02' + '55'.repeat(32)) })
  const compoundSig = Uint8Array.from([0x40, ...new Uint8Array(64), ...new Uint8Array(SLHDSA_SIG_SIZE)])
  const escSig = new Uint8Array(SLHDSA_SIG_SIZE)
  const escBranchHash = v5EscapeBranchHash(escPk)
  const mainBranchHash = v5MainBranchHash(compoundPk)

  it('buildV5HybridUnlockScript produces the upstream-pinned 9,780-B Mode-1 wire shape (F = 850)', () => {
    const unlock = buildV5HybridUnlockScript({
      secpTxSig: new Uint8Array(64),
      compoundSig,
      compoundPk,
      spendScript,
      escBranchHash,
      routerB,
      prevoutB,
    })
    // secp_tx_sig(65) + filler(853) + compound_sig(7924) + compound_pk(67)
    // + spend_script(94: PUSHDATA1) + <1>(1) + esc_bh(33) + hybrid_cds(610)
    // + router_b(70) + prevout_b(63) = 9,780 — the upstream's asserted size.
    expect(unlock.length).toBe(9780)
    // the stack order pins: the deepest push is the 64-B secp_tx_sig…
    expect(unlock[0]).toBe(64)
    // …and the LAST push is the 62-B shell (the P2SH redeem; 1-byte push 0x3e).
    expect(toHex(unlock.subarray(unlock.length - 63))).toBe('3e' + toHex(prevoutB))
  })

  it('buildV5EscapeUnlockScript emits the ephemeral secp leg for Mode 1 and omits it for Mode 2', () => {
    const mode1 = buildV5EscapeUnlockScript({
      secpTxSig: new Uint8Array(64),
      escSig,
      escPk,
      spendScript: escSpendScript,
      mainBranchHash,
      routerB,
      prevoutB,
    })
    expect(mode1[0]).toBe(64) // deepest push = secp_tx_sig (Mode 1)
    const mode2 = buildV5EscapeUnlockScript({
      escSig,
      escPk,
      spendScript: escSpendScript,
      mainBranchHash,
      routerB,
      prevoutB,
    })
    expect(mode2.length).toBe(mode1.length - 65) // exactly the secp_tx_sig push drops
    expect(mode2[0]).toBe(0x4d) // deepest push = OP_PUSHDATA2 (the 850-B filler)
  })

  it('buildV5HybridUnlockScript omits the secp leg for the Mode-2 (sighash_builder) hybrid', () => {
    const mode2Hybrid = buildV5HybridUnlockScript({
      compoundSig,
      compoundPk,
      spendScript: buildSighashBuilderSpendScript({ digest: bin('cd'.repeat(32)) }),
      escBranchHash,
      routerB,
      prevoutB,
    })
    expect(mode2Hybrid[0]).toBe(0x4d) // deepest push = the filler, no secp_tx_sig
    // the secp_tx_sig push (65) drops; the 92-B Mode-1 spend_script push (94,
    // PUSHDATA1 header) swaps for the 310-B Mode-2 form (313, PUSHDATA2 header).
    expect(mode2Hybrid.length).toBe(9780 - 65 + 313 - 94)
  })

  it('rejects malformed unlock inputs (every leg length-pinned)', () => {
    const base = { escSig, escPk, spendScript: escSpendScript, mainBranchHash, routerB, prevoutB }
    expect(() => buildV5EscapeUnlockScript({ ...base, secpTxSig: new Uint8Array(63) })).toThrow(/secpTxSig must be 64 bytes/)
    expect(() => buildV5EscapeUnlockScript({ ...base, escSig: new Uint8Array(7855) })).toThrow(`escSig must be ${SLHDSA_SIG_SIZE} bytes`)
    expect(() => buildV5EscapeUnlockScript({ ...base, escPk: new Uint8Array(31) })).toThrow(/escPk must be 32 bytes/)
    expect(() => buildV5EscapeUnlockScript({ ...base, mainBranchHash: new Uint8Array(31) })).toThrow(/mainBranchHash must be 32 bytes/)
    expect(() => buildV5EscapeUnlockScript({ ...base, routerB: new Uint8Array(68) })).toThrow(/routerB must be 69 bytes/)
    expect(() => buildV5EscapeUnlockScript({ ...base, prevoutB: new Uint8Array(61) })).toThrow(/prevoutB must be 62 bytes/)
    const hy = { secpTxSig: new Uint8Array(64), compoundSig, compoundPk, spendScript, escBranchHash, routerB, prevoutB }
    expect(() => buildV5HybridUnlockScript({ ...hy, secpTxSig: new Uint8Array(63) })).toThrow(/secpTxSig must be 64 bytes/)
    expect(() => buildV5HybridUnlockScript({ ...hy, compoundSig: new Uint8Array(7921) })).toThrow(/compoundSig must be 0x40/)
    expect(() => buildV5HybridUnlockScript({ ...hy, compoundSig: Uint8Array.from([0x41, ...new Uint8Array(7920)]) })).toThrow(/compoundSig must be 0x40/)
    expect(() => buildV5HybridUnlockScript({ ...hy, compoundPk: new Uint8Array(65) })).toThrow(/compoundPk must be 66 bytes/)
  })
})

describe('quantum vault — template detection (the rev3 -> v5 migration seam)', () => {
  it('classifies a redeemScript by its template', () => {
    const router = buildRouterB(v5ParamBRoot(v5MainBranchHash(new Uint8Array(0)), v5EscapeBranchHash(new Uint8Array(0))))
    expect(detectVaultTemplate(buildPrevoutB(router))).toBe('v5')
    expect(detectVaultTemplate(onchainRouter)).toBe('rev3') // the live mainnet vault's 317-B prevout_0
    expect(detectVaultTemplate(new Uint8Array(62))).toBe(null) // 62 B but not the shell prefix
    expect(detectVaultTemplate(new Uint8Array(0))).toBe(null)
    expect(detectVaultTemplate(undefined)).toBe(null)
  })
})
