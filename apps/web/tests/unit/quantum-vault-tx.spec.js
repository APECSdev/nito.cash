// apps/web/tests/unit/quantum-vault-tx.spec.js
//
// The PQAI vault tx-builder pins — the LIVE signing model (0x61 sighash, mid =
// SHA256(preimage), the compound_sig/pk field map, the live Schnorr verify)
// against the committed mainnet oracle, then the GOLD LIFECYCLE with fresh
// keys: a full hybrid WITHDRAW (re-vaulting its change, the on-chain pattern)
// -> the Q-DAY ESCAPE of the re-vaulted output — every spend pre-broadcast
// GATED on the BCH_2026_05 virtual machine in both standard modes, with
// negative controls proving each signature leg is load-bearing.

import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { beforeAll, describe, expect, it } from 'vitest'
import {
  decodeTransaction,
  hash160,
  hash256,
  instantiateSecp256k1,
  instantiateSha256,
  sha256,
} from '@bitauth/libauth'
import { slhKeygenSeeded, slhVerify } from '@/lib/quantum-vault/slhdsa128s.js'
import {
  buildVaultFundTx,
  buildVaultSighash,
  buildVaultWithdrawTx,
  buildVaultEscapeTx,
  deriveVaultParams,
  PQ_SIGHASH_TYPE,
  PQ_SEQUENCE,
  PQ_TX_VERSION,
  vaultTxId,
  verifyVaultSpend,
  tokenFromFulcrum,
} from '@/lib/quantum-vault/vault-tx.js'

const FIXTURES = join(process.cwd(), 'tests/fixtures/quantum-vault')
const ORACLE = join(FIXTURES, 'oracle')

const bin = (hex) => Uint8Array.from(hex.trim().match(/../g).map((b) => parseInt(b, 16)))
const readBin = (...parts) => bin(readFileSync(join(...parts), 'utf8'))
const toHex = (bytes) => Buffer.from(bytes).toString('hex')
const txOf = (name) => {
  const decoded = decodeTransaction(readBin(FIXTURES, name))
  if (typeof decoded === 'string') throw new Error(`fixture decode failed: ${decoded}`)
  return decoded
}
const hybridTx = txOf('tx-aebd17ed98e54d0175371052c1798bf49a47f300d8d4ae5be00a6949c5987732.hex')
const fundingTx = txOf('tx-efe37f6a1cd9b6d415e7c06c1671c41aae0b11a997d30406febc9f1f240649df.hex')

const onchainCompoundSig = readBin(ORACLE, 'hybrid-push0-7922B.hex')
const onchainMid = readBin(ORACLE, 'hybrid-push1-32B.hex')
const onchainCompoundPk = readBin(ORACLE, 'hybrid-push2-66B.hex')
const onchainRouter = readBin(ORACLE, 'hybrid-push6-317B.hex')

const hybridSources = [{
  lockingBytecode: fundingTx.outputs[0].lockingBytecode,
  valueSatoshis: fundingTx.outputs[0].valueSatoshis,
}]

describe('quantum vault tx — the LIVE signing model (the mainnet oracle)', () => {
  let secp

  beforeAll(async () => {
    secp = await instantiateSecp256k1()
  })

  it('the live tx shape: version 2, locktime 0, sequence 0xffffffff', () => {
    expect(hybridTx.version).toBe(PQ_TX_VERSION)
    expect(hybridTx.locktime).toBe(0)
    expect(hybridTx.inputs[0].sequenceNumber).toBe(PQ_SEQUENCE)
  })

  it('the compound wire format: 0x40 ‖ schnorr64 ‖ slhdsa7856 ‖ 0x61; secp33 ‖ 0x08 ‖ slh32', () => {
    expect(onchainCompoundSig.length).toBe(7922)
    expect(onchainCompoundSig[0]).toBe(0x40) // the secp-sig length marker
    expect(onchainCompoundSig[onchainCompoundSig.length - 1]).toBe(PQ_SIGHASH_TYPE) // the sighash byte
    expect(onchainCompoundPk.length).toBe(66)
    expect(onchainCompoundPk[0] === 0x02 || onchainCompoundPk[0] === 0x03).toBe(true) // compressed secp pk
    expect(onchainCompoundPk[33]).toBe(0x08) // the pq_tag
  })

  it(
    'mid == SHA256(preimage @ 0x61, scriptCode = router) — byte-exact vs the live spend',
    async () => {
      const { mid, digest } = await buildVaultSighash({
        transaction: hybridTx,
        sourceOutputs: hybridSources,
        inputIndex: 0,
        router: onchainRouter,
        sighashType: 0x61,
      })
      expect(toHex(mid)).toBe(toHex(onchainMid))
      // the one digest both opcodes bind: SHA256(mid) == hash256(preimage)
      expect(toHex(sha256.hash(mid))).toBe(toHex(digest))
      // the LIVE Schnorr (compound_sig[1..65]) verifies over it under the live secp pk
      const liveSchnorr = onchainCompoundSig.slice(1, 65)
      expect(secp.verifySignatureSchnorr(liveSchnorr, onchainCompoundPk.slice(0, 33), digest)).toBe(true)
    },
    60000
  )
})

// ---------------------------------------------------------------------------
// THE GOLD LIFECYCLE — fresh keys, our builder, our signer, THEIR on-chain
// verifier scripts: a full withdraw (re-vaulting the change) -> the escape of
// the re-vaulted output, every spend VM-gated before (the pretend) broadcast.
// ---------------------------------------------------------------------------

const p2pkhLock = (publicKey) =>
  Uint8Array.from([0x76, 0xa9, 0x14, ...hash160(publicKey), 0x88, 0xac])

describe('quantum vault tx — the gold lifecycle (fresh keys, VM-gated)', () => {
  let secp
  let secpPriv, secpPub, altPriv, altPub
  let slhMain, slhEsc
  let router, vaultLock, compoundPk
  let vaultUtxo
  let withdrawResult, withdrawTxid, escapeResult

  beforeAll(async () => {
    const sha256Wasm = await instantiateSha256()
    expect(sha256Wasm).toBeTruthy() // (warm the WASM alongside the secp instance)
    secp = await instantiateSecp256k1()
    secpPriv = Uint8Array.from({ length: 32 }, (_, i) => i + 1)
    secpPub = secp.derivePublicKeyCompressed(secpPriv)
    altPriv = Uint8Array.from({ length: 32 }, (_, i) => 0xf0 - i)
    altPub = secp.derivePublicKeyCompressed(altPriv)

    // the two PQ legs (deterministic seeds — reproducible signatures)
    slhMain = slhKeygenSeeded(Uint8Array.from({ length: 48 }, (_, i) => 0x10 + i))
    slhEsc = slhKeygenSeeded(Uint8Array.from({ length: 48 }, (_, i) => 0xa0 + i))

    // the product default: P2SH20 (the paper's sole-owner legacy-compatible form)
    const params = deriveVaultParams({
      secpPublicKey: secpPub,
      slhPublicKey: slhMain.publicKey,
      escSlhPublicKey: slhEsc.publicKey,
    })
    router = params.router
    vaultLock = params.vaultLock
    compoundPk = params.compoundPk
    expect(params.lockingType).toBe('p2sh20')
    expect(vaultLock.length).toBe(23)

    vaultUtxo = {
      txid: toHex(readBin(ORACLE, 'hybrid-push6-317B.hex')).slice(0, 64), // any prevout hash
      vout: 0,
      satoshis: 100000,
      lockingBytecode: vaultLock,
    }
  }, 120000)

  it(
    'WITHDRAW: secp AND SLH legs, the change re-vaulted (the on-chain pattern) — VM-gated both modes',
    async () => {
      const payoutLock = p2pkhLock(secpPub)
      withdrawResult = await buildVaultWithdrawTx({
        vaultUtxo,
        router,
        secpPrivateKey: secpPriv,
        secpPublicKey: secpPub,
        slhSecretKey: slhMain.secretKey,
        slhPublicKey: slhMain.publicKey,
        outputs: [
          { satoshis: 50000, lockingBytecode: payoutLock },
          { satoshis: 38458, lockingBytecode: vaultLock }, // the re-vault (the live spend's shape)
        ],
        // fee 11,542 == the live mainnet spend's fee
      })
      // the wire shape == the live spend exactly (9,765-B scriptSig)
      expect(withdrawResult.unlockScript.length).toBe(9765)
      expect(withdrawResult.transaction.inputs[0].unlockingBytecode.length).toBe(9765)
      expect(withdrawResult.transaction.version).toBe(2)
      expect(withdrawResult.transaction.outputs[1].lockingBytecode).toEqual(vaultLock)

      // locally: our SLH signer + our verifier agree on SHA256(mid)
      const slhSig = withdrawResult.compoundSig.slice(65, 65 + 7856)
      expect(slhVerify(slhMain.publicKey, slhSig, sha256.hash(withdrawResult.mid))).toBe(true)

      // THE GATE: the on-chain verifier scripts accept our fresh signatures
      expect(verifyVaultSpend(withdrawResult.transaction, withdrawResult.sourceOutputs, 0, true)).toBe(true)
      expect(verifyVaultSpend(withdrawResult.transaction, withdrawResult.sourceOutputs, 0, false)).toBe(true)

      withdrawTxid = vaultTxId(withdrawResult.transaction)
      expect(withdrawTxid).toMatch(/^[0-9a-f]{64}$/)
    },
    240000
  )

  it(
    'ESCAPE: pure-PQ over the re-vaulted output — zero OP_CHECKSIG — VM-gated both modes',
    async () => {
      // the escape spends the withdraw's re-vaulted output (vout 1)
      const reVaulted = {
        txid: withdrawTxid,
        vout: 1,
        satoshis: 38458,
        lockingBytecode: vaultLock,
      }
      const result = await buildVaultEscapeTx({
        vaultUtxo: reVaulted,
        router,
        escSlhSecretKey: slhEsc.secretKey,
        escSlhPublicKey: slhEsc.publicKey,
        outputs: [{ satoshis: 26939, lockingBytecode: p2pkhLock(secpPub) }],
        // fee 11,519 == the live mainnet escape's fee
      })
      expect(result.unlockScript.length).toBe(9785)
      expect(result.transaction.outputs[0].valueSatoshis).toBe(26939n)

      // locally: our escape signer agrees the message IS the digest
      expect(slhVerify(slhEsc.publicKey, result.escSig, result.escMsgHash)).toBe(true)

      // THE GATE (both standard modes)
      expect(verifyVaultSpend(result.transaction, result.sourceOutputs, 0, true)).toBe(true)
      expect(verifyVaultSpend(result.transaction, result.sourceOutputs, 0, false)).toBe(true)
      escapeResult = result
    },
    240000
  )

  it(
    'negative: a tampered PQ escape signature is rejected (the strict-NULLFAIL leg)',
    async () => {
      // every earlier pin passes (same tx -> same digest; the real esc pk) —
      // ONLY the in-script SLH-DSA verify can catch the tampered sig.
      const tampered = Uint8Array.from(escapeResult.escSig)
      tampered[100] ^= 0x01
      const reVaulted = { txid: withdrawTxid, vout: 1, satoshis: 38458, lockingBytecode: vaultLock }
      const result = await buildVaultEscapeTx({
        vaultUtxo: reVaulted,
        router,
        escSlhSecretKey: slhEsc.secretKey,
        escSlhPublicKey: slhEsc.publicKey,
        escSignature: tampered,
        outputs: [{ satoshis: 26939, lockingBytecode: p2pkhLock(secpPub) }],
      })
      // (the digest is unchanged: same tx shape)
      expect(toHex(result.escMsgHash)).toBe(toHex(escapeResult.escMsgHash))
      const outcome = verifyVaultSpend(result.transaction, result.sourceOutputs, 0, true)
      expect(outcome).not.toBe(true)
      expect(typeof outcome).toBe('string')
    }
  )

  it(
    'negative: a wrong-key classical leg is rejected by the on-chain verifier',
    async () => {
      // the PQ sig is STASHED from the positive spend (stateless SLH-DSA:
      // same tx bytes -> same SHA256(mid) message -> the sig stays valid),
      // so only the secp leg re-signs — with the WRONG key.
      const stashedSlh = withdrawResult.compoundSig.slice(65, 65 + 7856)
      const result = await buildVaultWithdrawTx({
        vaultUtxo,
        router,
        secpPrivateKey: altPriv, // the WRONG secp key signs…
        secpPublicKey: secpPub, // …while the compound pk pins the REAL key
        slhSecretKey: slhMain.secretKey,
        slhPublicKey: slhMain.publicKey,
        slhSignature: stashedSlh,
        outputs: [
          { satoshis: 50000, lockingBytecode: p2pkhLock(secpPub) },
          { satoshis: 38458, lockingBytecode: vaultLock },
        ],
      })
      const outcome = verifyVaultSpend(result.transaction, result.sourceOutputs, 0, true)
      expect(outcome).not.toBe(true)
      expect(typeof outcome).toBe('string')
    }
  )

  it('FUND: a plain P2PKH spend pays the vault lock (CREATE/DEPOSIT)', async () => {
    const fundLock = p2pkhLock(secpPub)
    const fundingUtxos = [
      {
        txid: 'ab'.repeat(32),
        vout: 0,
        satoshis: 30000,
        lockingBytecode: fundLock,
        privateKey: secpPriv,
        publicKey: secpPub,
      },
      {
        txid: 'cd'.repeat(32),
        vout: 1,
        satoshis: 30000,
        lockingBytecode: fundLock,
        privateKey: secpPriv,
        publicKey: secpPub,
      },
    ]
    const result = await buildVaultFundTx({
      fundingUtxos,
      outputs: [
        { satoshis: 10000, lockingBytecode: vaultLock },
        { satoshis: 49980, lockingBytecode: fundLock }, // fee 20 for the 2-in/2-out P2PKH shape
      ],
    })
    expect(result.transaction.outputs[0].lockingBytecode).toEqual(vaultLock)
    // both inputs carry real Schnorr scriptSigs
    for (const input of result.transaction.inputs) {
      expect(input.unlockingBytecode.length).toBeGreaterThan(90)
    }
    expect(verifyVaultSpend(result.transaction, result.sourceOutputs, 0, true)).toBe(true)
    expect(verifyVaultSpend(result.transaction, result.sourceOutputs, 1, true)).toBe(true)
  })
})

describe('quantum vault tx — parameter validation', () => {
  it('deriveVaultParams rejects malformed keys', () => {
    const pub33 = new Uint8Array(33)
    const pub32 = new Uint8Array(32)
    expect(() => deriveVaultParams({ secpPublicKey: pub32, slhPublicKey: pub32, escSlhPublicKey: pub32 })).toThrow(/33/)
    expect(() => deriveVaultParams({ secpPublicKey: pub33, slhPublicKey: pub33, escSlhPublicKey: pub32 })).toThrow(/32/)
    expect(() => deriveVaultParams({ secpPublicKey: pub33, slhPublicKey: pub32, escSlhPublicKey: pub33 })).toThrow(/32/)
  })

  it('buildVaultWithdrawTx / buildVaultEscapeTx reject malformed secret keys', async () => {
    const router = onchainRouter
    const secpPub = new Uint8Array(33).fill(2)
    await expect(buildVaultWithdrawTx({
      vaultUtxo: { txid: '00'.repeat(32), vout: 0, satoshis: 1000, lockingBytecode: new Uint8Array(23) },
      router,
      secpPrivateKey: new Uint8Array(31),
      secpPublicKey: secpPub,
      slhSecretKey: new Uint8Array(64),
      slhPublicKey: new Uint8Array(32),
      outputs: [],
    })).rejects.toThrow(/32 bytes/)
    await expect(buildVaultEscapeTx({
      vaultUtxo: { txid: '00'.repeat(32), vout: 0, satoshis: 1000, lockingBytecode: new Uint8Array(23) },
      router,
      escSlhSecretKey: new Uint8Array(31),
      escSlhPublicKey: new Uint8Array(32),
      outputs: [],
    })).rejects.toThrow(/64 bytes/)
  })
})

// hash256 is imported for the (unused-directly) shape parity with the
// tranche-2 spec — keep the import list honest.
void hash256

/* ── v2: the CashToken holdings — the Fulcrum->libauth normalization + the
 *      token-bearing builders through the REAL VM gate ───────────────────── */

describe('quantum vault tx — tokenFromFulcrum (the Fulcrum -> libauth normalization)', () => {
  /* The LIVE-verified chipnet shapes (the tPUSD mint-key probe, 2026-12-12):
   * a minting-NFT UTXO and a fungible UTXO of the multi6 tPUSD category. */
  const LIVE_NFT = {
    amount: '0',
    category: '479aeebabc682ddb90a3671bffd2a0bd918737de13f19a92231ed36a8580cc11',
    nft: { capability: 'minting', commitment: '' },
  }
  const LIVE_FUNGIBLE = {
    amount: '130000',
    category: '050b5934bea9a7713e842371d8fb233b14f5596b7339fcbf8c1c7dac58c504a9',
  }

  it('maps the live Fulcrum shapes to the libauth token form (display order, bigint amount)', () => {
    const nft = tokenFromFulcrum(LIVE_NFT)
    expect(nft.category).toHaveLength(32)
    expect(toHex(nft.category)).toBe(LIVE_NFT.category)
    expect(nft.amount).toBe(0n)
    expect(nft.nft.capability).toBe('minting')
    expect(nft.nft.commitment).toHaveLength(0)

    const fungible = tokenFromFulcrum(LIVE_FUNGIBLE)
    expect(toHex(fungible.category)).toBe(LIVE_FUNGIBLE.category)
    expect(fungible.amount).toBe(130000n)
    expect(fungible.nft).toBeUndefined()

    /* An NFT with a real commitment: the hex -> bytes edge. */
    const mutated = tokenFromFulcrum({ amount: '1', category: LIVE_FUNGIBLE.category, nft: { capability: 'mutable', commitment: 'aabbcc' } })
    expect(toHex(mutated.nft.commitment)).toBe('aabbcc')
  })

  it('rejects malformed token_data and unknown capabilities (fail closed)', () => {
    expect(() => tokenFromFulcrum(null)).toThrow(/malformed/)
    expect(() => tokenFromFulcrum({})).toThrow(/malformed/)
    expect(() => tokenFromFulcrum({ amount: '1', category: 'zz' })).toThrow(/malformed/)
    expect(() => tokenFromFulcrum({ amount: '1', category: 'ab'.repeat(32), nft: { capability: 'forged', commitment: '' } })).toThrow(/capability/)
  })
})

describe('quantum vault tx — token-bearing spends (the v2 holdings, VM-gated)', () => {
  it(
    'WITHDRAW: the token exit path — a token-bearing vault UTXO spends through the hybrid two-lock, the payload re-vaulted (VM-gated both modes)',
    async () => {
      const sha256Wasm = await instantiateSha256()
      const secp = await instantiateSecp256k1()
      const secpPriv = Uint8Array.from({ length: 32 }, (_, i) => i + 3)
      const secpPub = secp.derivePublicKeyCompressed(secpPriv)
      const slhMain = slhKeygenSeeded(Uint8Array.from({ length: 48 }, (_, i) => 0x20 + i))
      const slhEsc = slhKeygenSeeded(Uint8Array.from({ length: 48 }, (_, i) => 0x50 + i))
      const params = deriveVaultParams({
        secpPublicKey: secpPub,
        slhPublicKey: slhMain.publicKey,
        escSlhPublicKey: slhEsc.publicKey,
      })
      const token = tokenFromFulcrum({
        amount: '4321',
        category: '050b5934bea9a7713e842371d8fb233b14f5596b7339fcbf8c1c7dac58c504a9',
      })
      const holding = {
        txid: 'ef'.repeat(32),
        vout: 0,
        satoshis: 40000,
        lockingBytecode: params.vaultLock,
        token,
      }
      const result = await buildVaultWithdrawTx({
        vaultUtxo: holding,
        router: params.router,
        secpPrivateKey: secpPriv,
        secpPublicKey: secpPub,
        slhSecretKey: slhMain.secretKey,
        slhPublicKey: slhMain.publicKey,
        outputs: [
          { satoshis: 20000, lockingBytecode: p2pkhLock(secpPub) },
          { satoshis: 40000 - 20000 - 11542, lockingBytecode: params.vaultLock, token },
        ],
      })
      /* The source carried the token (the BIP143 sighash covers the prefix
       * — the NULLFAIL landmine) and the re-vault re-emits it — never
       * burned. The escape CANNOT do this: its pinned on-chain 'HYB-MIG'
       * commitment builder is token-blind (measured — the digest pin fails
       * on token sources), which is exactly why the hybrid withdrawal is
       * THE token exit path. */
      expect(result.sourceOutputs[0].token).toEqual(token)
      expect(result.transaction.outputs[1].token.amount).toBe(4321n)
      /* THE GATE: the real BCH_2026 VM validates the two-lock unlock AND
       * the token conservation (dropping the re-vault token would FAIL). */
      expect(verifyVaultSpend(result.transaction, result.sourceOutputs, 0, true)).toBe(true)
      expect(verifyVaultSpend(result.transaction, result.sourceOutputs, 0, false)).toBe(true)
      void sha256Wasm
    },
    240000
  )

  it(
    'FUND: a token-bearing P2PKH input pays a token-carrying vault output — both inputs VM-gated',
    async () => {
      const secp = await instantiateSecp256k1()
      const secpPriv = Uint8Array.from({ length: 32 }, (_, i) => i + 7)
      const secpPub = secp.derivePublicKeyCompressed(secpPriv)
      const fundLock = p2pkhLock(secpPub)
      const slhMain = slhKeygenSeeded(Uint8Array.from({ length: 48 }, (_, i) => 0x30 + i))
      const slhEsc = slhKeygenSeeded(Uint8Array.from({ length: 48 }, (_, i) => 0x60 + i))
      const params = deriveVaultParams({
        secpPublicKey: secpPub,
        slhPublicKey: slhMain.publicKey,
        escSlhPublicKey: slhEsc.publicKey,
      })
      const token = tokenFromFulcrum({
        amount: '700',
        category: '050b5934bea9a7713e842371d8fb233b14f5596b7339fcbf8c1c7dac58c504a9',
      })
      const fundingUtxos = [
        { txid: 'ab'.repeat(32), vout: 0, satoshis: 30000, lockingBytecode: fundLock, privateKey: secpPriv, publicKey: secpPub },
        { txid: 'cd'.repeat(32), vout: 1, satoshis: 5000, lockingBytecode: fundLock, privateKey: secpPriv, publicKey: secpPub, token },
      ]
      const result = await buildVaultFundTx({
        fundingUtxos,
        outputs: [
          { satoshis: 10000, lockingBytecode: params.vaultLock, token },
          { satoshis: 24978, lockingBytecode: fundLock }, // fee 22 for the shape
        ],
      })
      /* The token input's SOURCE carries the prefix (the sighash needs it or
       * the input NULLFAILs — the pool's measured landmine). */
      expect(result.sourceOutputs[1].token).toEqual(token)
      expect(result.transaction.outputs[0].token.amount).toBe(700n)
      expect(verifyVaultSpend(result.transaction, result.sourceOutputs, 0, true)).toBe(true)
      expect(verifyVaultSpend(result.transaction, result.sourceOutputs, 1, true)).toBe(true)
    },
    120000
  )
})

// ---------------------------------------------------------------------------
// THE v5 TEMPLATE (rev 5.0) — the port's gold lifecycle, VM-gated on the real
// BCH_2026_05 machine with FRESH keys and OUR OWN FIPS 205 signer (no on-chain
// v5 vectors exist yet — we are the first production deployment; the rev-3
// oracle above stays the legacy template's ground truth).
// ---------------------------------------------------------------------------

import {
  buildPqvShDigest,
  buildVaultEscapeTxV5,
  buildVaultEscapeTxV5Mode2,
  buildVaultWithdrawTxV5,
  buildV5SignedMsg,
  deriveVaultParamsV5,
} from '@/lib/quantum-vault/vault-tx.js'
import { detectVaultTemplate } from '@/lib/quantum-vault/script.js'

describe('quantum vault v5 tx — the Profile-B gold lifecycle (Mode 1 + Mode 2, VM-gated)', () => {
  let secp
  let secpPriv
  let secpPub
  let slhMain
  let slhEsc
  let params
  let routerB
  let prevoutB
  let vaultLock
  let compoundPk
  let vaultUtxo

  beforeAll(async () => {
    secp = await instantiateSecp256k1()
    secpPriv = Uint8Array.from({ length: 32 }, (_, i) => 0x40 + i)
    secpPub = secp.derivePublicKeyCompressed(secpPriv)
    slhMain = slhKeygenSeeded(Uint8Array.from({ length: 48 }, (_, i) => 0x21 + i))
    slhEsc = slhKeygenSeeded(Uint8Array.from({ length: 48 }, (_, i) => 0xb1 + i))

    params = deriveVaultParamsV5({
      secpPublicKey: secpPub,
      slhPublicKey: slhMain.publicKey,
      escSlhPublicKey: slhEsc.publicKey,
    })
    routerB = params.routerB
    prevoutB = params.prevoutB
    vaultLock = params.vaultLock
    compoundPk = params.compoundPk

    expect(params.template).toBe('v5')
    expect(params.lockingType).toBe('p2sh20') // the product default
    expect(vaultLock.length).toBe(23)
    expect(prevoutB.length).toBe(62)
    expect(routerB.length).toBe(69)
    expect(detectVaultTemplate(prevoutB)).toBe('v5')
    // the branch hashes round-trip through the helpers
    expect(params.mainBranchHash.length).toBe(32)
    expect(params.escBranchHash.length).toBe(32)

    vaultUtxo = {
      txid: toHex(readBin(ORACLE, 'escape-push7-317B.hex')).slice(0, 64), // any prevout hash
      vout: 0,
      satoshis: 100000,
      lockingBytecode: vaultLock,
    }
  }, 120000)

  it(
    'WITHDRAW (Mode 1, cs_cds_sighash): secp AND SLH legs, change re-vaulted — the 9,780-B wire shape, VM-gated both modes',
    async () => {
      const payoutLock = p2pkhLock(secpPub)
      const result = await buildVaultWithdrawTxV5({
        vaultUtxo,
        routerB,
        prevoutB,
        secpPrivateKey: secpPriv,
        secpPublicKey: secpPub,
        slhSecretKey: slhMain.secretKey,
        slhPublicKey: slhMain.publicKey,
        escSlhPublicKey: slhEsc.publicKey,
        outputs: [
          { satoshis: 50000, lockingBytecode: payoutLock },
          { satoshis: 38500, lockingBytecode: vaultLock }, // the re-vault
        ],
      })
      // the upstream-pinned Profile-B Mode-1 unlock size (F = 850)
      expect(result.unlockScript.length).toBe(9780)
      expect(result.transaction.inputs[0].unlockingBytecode.length).toBe(9780)
      expect(result.signedMsg.length).toBe(69)
      expect(result.spendScript.length).toBe(92)

      // our SLH signer signed the RAW 69-B payload (never pre-hashed)
      const slhSig = result.compoundSig.slice(65)
      expect(slhSig.length).toBe(7856)
      expect(slhVerify(slhMain.publicKey, slhSig, result.signedMsg)).toBe(true)

      // THE GATE: the v5 on-chain scripts accept our fresh signatures
      expect(verifyVaultSpend(result.transaction, result.sourceOutputs, 0, true)).toBe(true)
      expect(verifyVaultSpend(result.transaction, result.sourceOutputs, 0, false)).toBe(true)
      expect(vaultTxId(result.transaction)).toMatch(/^[0-9a-f]{64}$/)
    },
    240000
  )

  it(
    'THE TOKEN-AWARE Q-DAY ESCAPE (Mode 1, ephemeral P_eph): a token-bearing vault UTXO exits WHOLE — VM-gated both modes',
    async () => {
      const category = sha256.hash(Uint8Array.of(0x71, 0x05)) // any 32-B category
      const tokenVaultUtxo = {
        ...vaultUtxo,
        vout: 1,
        satoshis: 60000,
        token: { category, amount: 1234n },
      }
      const destLock = p2pkhLock(secpPub)
      const result = await buildVaultEscapeTxV5({
        vaultUtxo: tokenVaultUtxo,
        routerB,
        prevoutB,
        escSlhSecretKey: slhEsc.secretKey,
        escSlhPublicKey: slhEsc.publicKey,
        secpPublicKey: secpPub,
        slhPublicKey: slhMain.publicKey,
        outputs: [
          { satoshis: 59000, lockingBytecode: destLock, token: { category, amount: 1234n } }, // re-emitted WHOLE
        ],
        ephPrivateKey: Uint8Array.from({ length: 32 }, (_, i) => 0x77 - i), // deterministic for the vector
      })
      expect(result.ephPublicKey.length).toBe(33)
      expect(result.unlockScript.length).toBe(9644) // secp_tx_sig(65) + filler(853) + esc_sig(7859) + esc_pk(33) + spend_script(94) + <0>(1) + main_bh(33) + slhdsa_cds(573) + router_b(70) + prevout_b(63)
      // the ephemeral key NEVER rides the result (it is discarded at signing; only the public key does)
      expect(result.signedMsg.length).toBe(69)

      // THE GATE — the leg NOBODY has ever run on-chain: tokens exit through
      // the pure-PQ escape, SIGHASH_UTXOS binding the source token prefix.
      expect(verifyVaultSpend(result.transaction, result.sourceOutputs, 0, true)).toBe(true)
      expect(verifyVaultSpend(result.transaction, result.sourceOutputs, 0, false)).toBe(true)
    },
    240000
  )

  it(
    'ESCAPE (Mode 2, sighash_builder): zero OP_CHECKSIG, BCH-only — VM-gated both modes + the S16 flush path',
    async () => {
      const destLock = p2pkhLock(secpPub)
      const result = await buildVaultEscapeTxV5Mode2({
        vaultUtxo,
        routerB,
        prevoutB,
        escSlhSecretKey: slhEsc.secretKey,
        escSlhPublicKey: slhEsc.publicKey,
        secpPublicKey: secpPub,
        slhPublicKey: slhMain.publicKey,
        outputs: [{ satoshis: 90000, lockingBytecode: destLock }],
      })
      // the Mode-2 unlock: no secp leg, the 310-B spend_script
      expect(result.spendScript.length).toBe(310)
      expect(result.unlockScript[0]).toBe(0x4d) // deepest push = the filler (no secp_tx_sig)
      expect(result.signedMsg.length).toBe(69)

      // THE GATE
      expect(verifyVaultSpend(result.transaction, result.sourceOutputs, 0, true)).toBe(true)
      expect(verifyVaultSpend(result.transaction, result.sourceOutputs, 0, false)).toBe(true)

      // the S16 flush path: 40 plain outputs overflow Stream 3 past the
      // 1,014-B flush boundary — the mirror must match the on-chain fold.
      const many = Array.from({ length: 40 }, (_, i) => ({ satoshis: 1000, lockingBytecode: destLock }))
      const flushed = await buildVaultEscapeTxV5Mode2({
        vaultUtxo: { ...vaultUtxo, satoshis: 50000 + 40 * 1000 },
        routerB,
        prevoutB,
        escSlhSecretKey: slhEsc.secretKey,
        escSlhPublicKey: slhEsc.publicKey,
        secpPublicKey: secpPub,
        slhPublicKey: slhMain.publicKey,
        outputs: many,
      })
      expect(verifyVaultSpend(flushed.transaction, flushed.sourceOutputs, 0, true)).toBe(true)
    },
    240000
  )

  it('MODE-2 honest token refusal: token-bearing sources and token outputs are refused, never burned', { timeout: 120000 }, async () => {
    const category = sha256.hash(Uint8Array.of(0x99))
    await expect(buildVaultEscapeTxV5Mode2({
      vaultUtxo: { ...vaultUtxo, token: { category, amount: 5n } },
      routerB,
      prevoutB,
      escSlhSecretKey: slhEsc.secretKey,
      escSlhPublicKey: slhEsc.publicKey,
      secpPublicKey: secpPub,
      slhPublicKey: slhMain.publicKey,
      outputs: [{ satoshis: 90000, lockingBytecode: p2pkhLock(secpPub) }],
    })).rejects.toThrow(/BCH-only/)
    await expect(buildVaultEscapeTxV5Mode2({
      vaultUtxo,
      routerB,
      prevoutB,
      escSlhSecretKey: slhEsc.secretKey,
      escSlhPublicKey: slhEsc.publicKey,
      secpPublicKey: secpPub,
      slhPublicKey: slhMain.publicKey,
      outputs: [{ satoshis: 90000, lockingBytecode: p2pkhLock(secpPub), token: { category, amount: 5n } }],
    })).rejects.toThrow(/BCH-only/)
  })

  it('the PQV-SH commitment is unlock-independent and count-checked', { timeout: 240000 }, async () => {
    const destLock = p2pkhLock(secpPub)
    const result = await buildVaultEscapeTxV5Mode2({
      vaultUtxo,
      routerB,
      prevoutB,
      escSlhSecretKey: slhEsc.secretKey,
      escSlhPublicKey: slhEsc.publicKey,
      secpPublicKey: secpPub,
      slhPublicKey: slhMain.publicKey,
      outputs: [{ satoshis: 90000, lockingBytecode: destLock }],
    })
    // the digest over the FINAL tx re-computes identical — no unlocking bytecode folds in
    expect(toHex(buildPqvShDigest(result.transaction, result.sourceOutputs, 0))).toBe(toHex(result.digest))
    // mutating any output mutates the commitment
    const mutated = { ...result.transaction, outputs: [{ ...result.transaction.outputs[0], valueSatoshis: 89999n }] }
    expect(toHex(buildPqvShDigest(mutated, result.sourceOutputs, 0))).not.toBe(toHex(result.digest))
    // count mismatch is refused
    expect(() => buildPqvShDigest(result.transaction, [], 0)).toThrow(/source outputs/)
  })

  it('negative controls: wrong-key and corrupted signatures fail the VM gate', async () => {
    const destLock = p2pkhLock(secpPub)
    // the WRONG escape key signing a Mode-1 escape (the branch hash pin must reject it)
    const wrongKey = slhKeygenSeeded(Uint8Array.from({ length: 48 }, (_, i) => 0xe1 + i))
    const good = await buildVaultEscapeTxV5({
      vaultUtxo,
      routerB,
      prevoutB,
      escSlhSecretKey: slhEsc.secretKey,
      escSlhPublicKey: slhEsc.publicKey,
      secpPublicKey: secpPub,
      slhPublicKey: slhMain.publicKey,
      outputs: [{ satoshis: 90000, lockingBytecode: destLock }],
      ephPrivateKey: Uint8Array.from({ length: 32 }, (_, i) => 0x55 + i),
    })
    expect(verifyVaultSpend(good.transaction, good.sourceOutputs, 0, true)).toBe(true)
    // flip one byte inside the on-chain SLH sig -> the VM must refuse
    const badUnlock = Uint8Array.from(good.unlockScript)
    badUnlock[65 + 3 + 100] ^= 0x01 // inside the esc_sig push payload
    const badTx = { ...good.transaction, inputs: [{ ...good.transaction.inputs[0], unlockingBytecode: badUnlock }] }
    expect(verifyVaultSpend(badTx, good.sourceOutputs, 0, true)).not.toBe(true)
    // the wrong escape key on the same shape (esc_pk pinned in the unlock) must fail
    const wrong = await buildVaultEscapeTxV5({
      vaultUtxo,
      routerB,
      prevoutB,
      escSlhSecretKey: wrongKey.secretKey,
      escSlhPublicKey: wrongKey.publicKey,
      secpPublicKey: secpPub,
      slhPublicKey: slhMain.publicKey,
      outputs: [{ satoshis: 90000, lockingBytecode: destLock }],
      ephPrivateKey: Uint8Array.from({ length: 32 }, (_, i) => 0x55 + i),
    })
    expect(verifyVaultSpend(wrong.transaction, wrong.sourceOutputs, 0, true)).not.toBe(true)
  }, 360000)
})
