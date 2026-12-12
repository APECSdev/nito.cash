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
