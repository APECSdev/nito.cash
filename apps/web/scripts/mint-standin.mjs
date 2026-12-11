/* apps/web/scripts/mint-standin.mjs
 *
 * Mint a fresh chipnet CashToken stand-in (dev-only): the ANCHOR + MINT legs
 * of deploy-pool.mjs, extracted standalone. THE CHIPNET GENESIS-CATEGORY RULE
 * (live-verified 2026-11-22): the category = the ANCHOR tx's txid — a plain
 * 1-in/2-out P2PKH spend whose txid BECOMES the category; the MINT then spends
 * the anchor's out[0] and emits the genesis MINTING NFT (empty commitment) +
 * the fungible supply of that category (the known-good shape: gate3's mint
 * 097619e8…).
 *
 * NO category-range retry (unlike the old BN254 single-field constraint):
 * the multi6 generation splits the category into TWO 128-bit limbs
 * (catHi/catLo) in the note commitment, so any txid qualifies.
 *
 * Usage (VM, from apps/web):
 *   node scripts/mint-standin.mjs --secrets ~/.secrets/pusd-shielded-pool-chipnet-mint.json --supply 100000000
 * Prints the new CATEGORY (the anchor txid) + the mint txid.
 */
import { readFileSync } from 'node:fs'
import {
    binToHex, cashAddressToLockingBytecode, encodeDataPush, encodeTransactionBCH,
    generateSigningSerializationBCH, hash256, hexToBin, instantiateSecp256k1,
    instantiateSha256, SigningSerializationTypeBCH,
} from '@bitauth/libauth'
import { ElectrumClient } from '@electrum-cash/network'

const args = {}
for (let i = 2; i < process.argv.length; i += 2) args[process.argv[i]] = process.argv[i + 1]

const SECRETS = args['--secrets']
const SUPPLY = BigInt(args['--supply'] || '100000000')
if (!SECRETS) throw new Error('missing --secrets <mint-key.json>')

const { address, privateKeyHex, publicKeyHex } = JSON.parse(readFileSync(SECRETS, 'utf8'))
if (!address || !privateKeyHex || !publicKeyHex) throw new Error('secrets need address/privateKeyHex/publicKeyHex')

/* Key files in the wild carry a 0x prefix — libauth's hexToBin rejects it. */
const bareHex = (hex) => String(hex || '').replace(/^0x/i, '')

const secp = await instantiateSecp256k1()
const sha256a = await instantiateSha256()
const privateKey = hexToBin(bareHex(privateKeyHex))
const publicKey = hexToBin(bareHex(publicKeyHex))
/* libauth 3.1.0-next.8: cashAddressToLockingBytecode returns { bytecode, hash } —
   take .bytecode (send-tpusd's convention; passing the OBJECT itself makes
   coveredBytecode.length undefined -> BigInt(undefined) at signing). */
const lockingOf = cashAddressToLockingBytecode(address)
if (typeof lockingOf === 'string' || !lockingOf.bytecode) throw new Error('bad address: ' + address)
const fundLocking = lockingOf.bytecode

const client = new ElectrumClient('nito.cash', '1.5', 'chipnet.bch.ninja', { port: 50004, encrypted: true })
await client.connect()

const utxos = await client.request('blockchain.address.listunspent', address, 'include_tokens')
const plain = (Array.isArray(utxos) ? utxos : []).filter((u) => !u.token_data && u.value > 15000).sort((a, b) => b.value - a.value)
if (!plain.length) throw new Error('no tokenless UTXO > 15000 sats at the mint key — faucet it first')
console.log('mint key:', address, '— funding UTXO', plain[0].tx_hash.slice(0, 12) + '…:' + plain[0].tx_pos, plain[0].value, 'sats')

const txidOf = (transaction) =>
    binToHex(hash256(encodeTransactionBCH(transaction), sha256a).reverse())

const signInputs = async (transaction, sourceOutputs) => {
    for (let i = 0; i < transaction.inputs.length; i += 1) {
        const serialization = generateSigningSerializationBCH(
            { inputIndex: i, sourceOutputs, transaction },
            { coveredBytecode: fundLocking, signingSerializationType: Uint8Array.of(SigningSerializationTypeBCH.allOutputs) },
            sha256a,
        )
        const digest = hash256(serialization, sha256a)
        const signature = secp.signMessageHashSchnorr(privateKey, digest)
        if (typeof signature === 'string') throw new Error('Schnorr signing failed: ' + signature)
        const sigWithType = Uint8Array.from([...signature, SigningSerializationTypeBCH.allOutputs])
        transaction.inputs[i].unlockingBytecode = Uint8Array.from([...encodeDataPush(sigWithType), ...encodeDataPush(publicKey)])
    }
}

const broadcast = async (hex) => client.request('blockchain.transaction.broadcast', hex)

/* FEE: probe with SIGNED-SIZE placeholders (100 B/input — the deploy-pool
   convention; probing the unsigned tx undersizes it and the min-relay floor
   rejects; 2 sat/B margin). */
const P2PKH_SIGNED = 100
const probeFee = (transaction) => BigInt(encodeTransactionBCH({ ...transaction, inputs: transaction.inputs.map((i) => ({ ...i, unlockingBytecode: new Uint8Array(P2PKH_SIGNED) })) }).length) * 2n

/* ---- tx 1: the CATEGORY ANCHOR (its txid becomes the new category) ---- */
const anchor = {
    version: 2,
    inputs: [{ outpointTransactionHash: hexToBin(plain[0].tx_hash), outpointIndex: plain[0].tx_pos, sequenceNumber: 0xffffffff, unlockingBytecode: new Uint8Array(0) }],
    outputs: [{ lockingBytecode: fundLocking, valueSatoshis: 0n }],
    locktime: 0,
}
anchor.outputs.push({ lockingBytecode: fundLocking, valueSatoshis: 1000n })
anchor.outputs[0].valueSatoshis = BigInt(plain[0].value) - 1000n - probeFee(anchor)

await signInputs(anchor, [{ lockingBytecode: fundLocking, valueSatoshis: BigInt(plain[0].value) }])
const anchorHex = binToHex(encodeTransactionBCH(anchor))
const CATEGORY = txidOf(anchor)
const CAT_BYTES = hexToBin(CATEGORY)
console.log('anchor tx:  ' + CATEGORY + '  → THE NEW CATEGORY')

/* ---- tx 2: the MINT (spends the anchor out[0]; the genesis token outputs) ----
   The known-good shape: genesis NFTs are MINTING-capable with an EMPTY
   commitment (minting a mutable+commitment NFT at genesis is rejected with
   "bad-txns-token-invalid-category"). */
const mint = {
    version: 2,
    inputs: [{ outpointTransactionHash: hexToBin(CATEGORY), outpointIndex: 0, sequenceNumber: 0xffffffff, unlockingBytecode: new Uint8Array(0) }],
    outputs: [
        { lockingBytecode: fundLocking, valueSatoshis: 1000n, token: { category: CAT_BYTES, amount: 0n, nft: { capability: 'minting', commitment: new Uint8Array(0) } } },
        { lockingBytecode: fundLocking, valueSatoshis: 1000n, token: { category: CAT_BYTES, amount: SUPPLY } },
    ],
    locktime: 0,
}
mint.outputs.push({ lockingBytecode: fundLocking, valueSatoshis: BigInt(anchor.outputs[0].valueSatoshis) - 2000n - probeFee(mint) })

await signInputs(mint, [{ lockingBytecode: fundLocking, valueSatoshis: BigInt(anchor.outputs[0].valueSatoshis) }])
const mintHex = binToHex(encodeTransactionBCH(mint))
const mintTxid = txidOf(mint)
console.log('mint tx:    ' + mintTxid + ' (minting NFT + ' + SUPPLY + ' fungible of ' + CATEGORY.slice(0, 8) + '…)')

const r1 = await broadcast(anchorHex)
if (typeof r1 === 'object') throw new Error('anchor broadcast failed: ' + JSON.stringify(r1))
console.log('anchor broadcast OK')
const r2 = await broadcast(mintHex)
if (typeof r2 === 'object') throw new Error('mint broadcast failed: ' + JSON.stringify(r2))
console.log('mint broadcast OK')

await client.disconnect()
console.log(JSON.stringify({ category: CATEGORY, mintTxid: mintTxid, supply: SUPPLY.toString(), mintedAt: new Date().toISOString() }, null, 2))
