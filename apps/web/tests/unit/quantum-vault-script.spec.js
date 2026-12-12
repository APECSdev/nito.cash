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
