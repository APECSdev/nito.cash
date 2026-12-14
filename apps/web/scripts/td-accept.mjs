// apps/web/scripts/td-accept.mjs
//
// THE T-D MAINNET ACCEPTANCE DRIVER (the Cauldron handoff §8 protocol —
// the owner-funded micro-swap acceptance; the engine's code-disabled
// state flips ONLY after this passes). Runs the engine's EXACT lib path —
// CauldronRouter.txBuild → verifySwapBuild (the verify-before-sign gate) →
// THE PRE-BROADCAST BCH-2026 VM GATE (the §8 second opinion) →
// signFundingInput → our own electrum broadcast — with every stage
// recorded and every txid decoded back from the chain.
//
// NO SECRETS IN THIS FILE: the wallet record is passed via --wallet (it
// lives OUTSIDE the repo — /Workspace/apecsdev/.secrets/ on the dev host).
//
// Usage (the clean gate box, live deps):
//   node scripts/td-accept.mjs --wallet /root/.td-accept/wallet.json --leg 2
//   node scripts/td-accept.mjs --wallet … --leg 1
//   node scripts/td-accept.mjs --wallet … --leg 3
//
// The legs (the store's own recipes, mirrored 1:1):
//   LEG 2  the receipt auto-swap: the tokenless BCH coins -> PUSD
//          (quote, 3% slippage floor, funding = the coins, receive+change
//          at the wallet address — store/modules/cauldron.js maybeSwapReceipt).
//   LEG 1  the gas top-up: sell PUSD -> a small BCH shortfall (side 'buy').
//   LEG 3  the send assist: the remaining PUSD -> BCH to the wallet's NEXT
//          receiving address (the "pay BCH without holding it" shape).

import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'

import { ElectrumClient } from '@electrum-cash/network'
import { binToHex, hexToBin, decodeTransactionCommon, createVirtualMachineBch2026, encodeTransactionBCH } from '@bitauth/libauth'

/* The engine's own lib path (relative imports — no '@/' aliases). */
import { CauldronRouter } from '../src/lib/cauldron/router.js'
import { verifySwapBuild } from '../src/lib/cauldron/verify.js'
import { signFundingInput, quoteSwap, CAULDRON_SIGHASH_TYPE } from '../src/lib/cauldron/swap.js'
import {
    hdNodeFromEntropy,
    derivePath,
    toCashAddress,
    toPrivateKeyBytes,
    toPublicKeyBytes,
    addressToLockingBytecode,
} from '../src/lib/bch/crypto.js'

/* ─── Constants (the store's own — cauldron.js) ─── */

const PUSD_CATEGORY = '2469acc5afa4b10cb5b5c04afb89c3a3ffd61c5da9c01e26d00951cae2a02544'
const MIN_AUTO_SWAP_SATS = 10000n
const SLIPPAGE_BPS = 300n
const ACCOUNT_BASE = "m/44'/145'/0'"

/* ─── CLI ─── */

const args = process.argv.slice(2)
const argOf = (name) => {
    const i = args.indexOf(`--${name}`)
    return i === -1 ? null : args[i + 1]
}
const walletPath = argOf('wallet')
const leg = argOf('leg') || '2'

if (!walletPath) {
    console.error('usage: td-accept.mjs --wallet <wallet.json> --leg 2|1|3')
    process.exit(1)
}

/* ─── The wallet (from the out-of-repo record) ─── */

const wallet = JSON.parse(readFileSync(resolve(walletPath), 'utf8'))
const hdNode = hdNodeFromEntropy(wallet.entropyHex)
const child0 = derivePath(hdNode, `${ACCOUNT_BASE}/0/0`)
const child1 = derivePath(hdNode, `${ACCOUNT_BASE}/0/1`)
const addr0 = toCashAddress(child0, 'mainnet')
const addr1 = toCashAddress(child1, 'mainnet')
const keys0 = {
    privateKeyBytes: toPrivateKeyBytes(child0),
    publicKeyBytes: toPublicKeyBytes(child0),
}
const lock0 = binToHex(addressToLockingBytecode(addr0))

if (addr0 !== wallet.address) {
    throw new Error(`wallet mismatch: derived ${addr0} != record ${wallet.address}`)
}
console.log(`acceptance wallet : ${addr0}`)
console.log(`second address    : ${addr1}`)

/* ─── Electrum (our own cluster — the broadcast + UTXO seam) ─── */

const electrum = new ElectrumClient('nito.cash', '1.5', 'bch.imaginary.cash', { port: 50004 })
await electrum.connect()
await electrum.ready
console.log('electrum          : connected (bch.imaginary.cash:50004)')

const headers = await electrum.request('blockchain.headers.subscribe')
console.log('chain height      :', headers.height)

/* Tokenless + token-bearing UTXOs (the VARIADIC include_tokens form — the
   recorded landmine: the array form returns a truthy {} always). */
const fetchUtxos = async (addr) => {
    const list = await electrum.request('blockchain.address.listunspent', addr, 'include_tokens')
    return list.map((u) => ({
        txid: u.tx_hash,
        vout: u.tx_pos,
        satoshis: BigInt(u.value),
        token: u.token_data
            ? {
                category: u.token_data.category,
                amount: BigInt(u.token_data.amount),
                ...(u.token_data.nft_capability ? { hasNft: true } : {}),
            }
            : null,
    }))
}

const broadcast = async (hex) => {
    const res = await electrum.request('blockchain.transaction.broadcast', hex)
    return String(res)
}

/* ─── THE §8 FLOW: build → verify → THE VM GATE → sign → broadcast ─── */

const runSwap = async ({ sell, buy, amount, side, minOutput, funding, receiveAddr, changeAddr, keys, label }) => {
    console.log(`\n=== ${label} — ${side} ${amount} ${sell === 'bch' ? 'sats' : 'base units'} → ${buy === 'bch' ? 'BCH' : 'PUSD'} ===`)

    /* 1. The live quote (the engine's own adapter). */
    const router = new CauldronRouter()
    const quote = await quoteSwap({ sell, buy, amount, side, router })
    console.log('quote             :', JSON.stringify(quote).slice(0, 200))
    router.close()

    /* 2. tx.build (a fresh router connection — the short-lived pattern). */
    const buildRouter = new CauldronRouter()
    const build = await buildRouter.txBuild({
        sell,
        buy,
        amount: String(amount),
        side,
        funding: funding.map((entry) => ({
            txid: entry.txid,
            vout: entry.vout,
            value: String(entry.satoshis),
            script_hex: entry.lockingBytecodeHex,
            ...(entry.token ? { token: { category: entry.token.category, amount: String(entry.token.amount) } } : {}),
        })),
        receiveAddr,
        changeAddr,
        ...(minOutput !== undefined ? { minOutput: String(minOutput) } : {}),
    })
    buildRouter.close()
    console.log('build             : fee', build.fee_sats, '| pools', (build.pools || []).length)

    /* 3. THE VERIFY-BEFORE-SIGN GATE (verify.js). */
    const verified = verifySwapBuild({
        build,
        request: { sell, buy, amount, side, ...(minOutput !== undefined ? { minOutput } : {}) },
        funding,
        receiveLockingBytecode: addressToLockingBytecode(receiveAddr),
        changeLockingBytecode: addressToLockingBytecode(changeAddr),
    })
    console.log('verify gate       : PASS (miner', verified.minerFeeSats.toString(), 'sats | router', verified.routerFeeSats.toString(), 'sats)')

    /* 4. Sign OUR funding inputs FIRST (the covenant scriptSigs are
          untouched — they arrive prefilled; the signature-free covenant
          inputs could VM-verify already, but OUR P2PKH inputs can only
          verify once signed — measured live: the empty unlockingBytecode
          fails the VM with "empty stack" exactly as expected). */
    for (const inputIndex of verified.inputsToSign) {
        await signFundingInput({
            transaction: verified.tx,
            sourceOutputs: verified.sourceOutputs,
            inputIndex,
            privateKey: keys.privateKeyBytes,
            publicKey: keys.publicKeyBytes,
        })
    }
    console.log('signed            : inputs', verified.inputsToSign.join(','))

    /* 5. THE PRE-BROADCAST BCH-2026 VM GATE (§8's second opinion — every
          input of the SIGNED tx, BOTH standard modes — the QV
          verifyVaultSpend discipline). */
    for (const standard of [true, false]) {
        const vm = createVirtualMachineBch2026(standard)
        for (let i = 0; i < verified.tx.inputs.length; i += 1) {
            const res = vm.verify({ transaction: verified.tx, sourceOutputs: verified.sourceOutputs, inputIndex: i })
            if (res !== true) {
                throw new Error(`VM GATE FAIL (input ${i}, standard=${standard}): ${JSON.stringify(res).slice(0, 200)}`)
            }
        }
    }
    console.log('VM gate (2026)    : PASS — every input, both modes')

    /* 6. Broadcast via OUR electrum. */
    const signedHex = binToHex(encodeTransactionBCH(verified.tx))
    const txid = await broadcast(signedHex)
    console.log('BROADCAST         :', txid)

    return { txid, signedHex, build, verified }
}

/* ─── The legs ─── */

const record = { wallet: addr0, leg, started: new Date().toISOString() }

if (leg === '2') {
    /* LEG 2 — the receipt auto-swap (the store's maybeSwapReceipt recipe). */
    const coins = (await fetchUtxos(addr0)).filter((u) => !u.token)
    const totalSats = coins.reduce((t, c) => t + c.satoshis, 0n)

    if (totalSats < MIN_AUTO_SWAP_SATS) {
        throw new Error(`dust guard: ${totalSats} < ${MIN_AUTO_SWAP_SATS}`)
    }
    console.log('tokenless coins   :', coins.length, '| total', totalSats.toString(), 'sats')

    const funding = coins.map((c) => ({ ...c, lockingBytecodeHex: lock0 }))

    const router = new CauldronRouter()
    const quote = await quoteSwap({ sell: 'bch', buy: PUSD_CATEGORY, amount: totalSats, side: 'sell', router })
    router.close()
    const minOutput = BigInt(quote.output_amount) * (10000n - SLIPPAGE_BPS) / 10000n
    console.log('expected PUSD     :', quote.output_amount, '| minOutput', minOutput.toString())

    const res = await runSwap({
        sell: 'bch', buy: PUSD_CATEGORY, amount: totalSats, side: 'sell',
        minOutput, funding, receiveAddr: addr0, changeAddr: addr0, keys: keys0,
        label: 'LEG 2 (receipt → PUSD)',
    })
    record.leg2 = { txid: res.txid, inSats: totalSats.toString(), expected: quote.output_amount }
} else if (leg === '1') {
    /* LEG 1 — the gas top-up: sell PUSD → a small BCH amount (side 'buy'). */
    const utxos = await fetchUtxos(addr0)
    const stable = utxos.filter((u) => u.token && u.token.category === PUSD_CATEGORY)
    const tokenless = utxos.filter((u) => !u.token)
    const stableBase = stable.reduce((t, u) => t + u.token.amount, 0n)

    console.log('PUSD base units   :', stableBase.toString(), '| tokenless', tokenless.length)

    /* A modest gas target — well inside the holdings (--target).
       NOTE (measured live): a 10,000-sat buy FAILED the verify gate
       ('proceeds 9548 net of fees < 10000') — PUSD's 2-decimal
       granularity rounds the ~1.82-unit cost up to 2 whole units and
       the fill comes up short; the gate REFUSED to sign (funds
       unchanged). Targets must sit inside the granularity band. */
    const targetSats = BigInt(argOf('target') || '10000') + 1000n /* the fee pad — mirrors the store's CAULDRON_SWAP_FEE_PAD_SATS */

    const router = new CauldronRouter()
    const quote = await quoteSwap({ sell: PUSD_CATEGORY, buy: 'bch', amount: targetSats, side: 'buy', router })
    router.close()
    const neededStableBase = BigInt(quote.input_amount)
    console.log('gas target        :', targetSats.toString(), 'sats | PUSD cost', neededStableBase.toString())

    if (stableBase < neededStableBase) {
        throw new Error(`insufficient: ${stableBase} < ${neededStableBase}`)
    }

    const funding = [...stable, ...tokenless].map((c) => ({ ...c, lockingBytecodeHex: lock0 }))

    const res = await runSwap({
        sell: PUSD_CATEGORY, buy: 'bch', amount: targetSats, side: 'buy',
        funding, receiveAddr: addr0, changeAddr: addr0, keys: keys0,
        label: 'LEG 1 (PUSD → gas BCH)',
    })
    record.leg1 = { txid: res.txid, inStableBase: neededStableBase.toString(), outSats: (targetSats - 1000n).toString() }
} else if (leg === '3') {
    /* LEG 3 — the send assist (the store's swapStableToBch EXACTLY):
       the wallet wants to SEND `neededSats` of BCH it does not hold;
       the shortfall is bought from PUSD and lands at the WALLET'S OWN
       address (receive=change=source — "the existing send flow finds
       it there"), side 'buy' (an exact BCH target, NOT sell-the-heap). */
    const neededSats = BigInt(argOf('send') || '15000')
    const utxos = await fetchUtxos(addr0)
    const stable = utxos.filter((u) => u.token && u.token.category === PUSD_CATEGORY)
    const tokenless = utxos.filter((u) => !u.token)
    const stableBase = stable.reduce((t, u) => t + u.token.amount, 0n)
    const availableSats = tokenless.reduce((t, u) => t + u.satoshis, 0n)

    const shortfallSats = neededSats > availableSats ? neededSats - availableSats : 0n
    if (shortfallSats <= 0n) {
        throw new Error(`covered — no shortfall (${availableSats} >= ${neededSats})`)
    }

    console.log('PUSD base units   :', stableBase.toString(), '| available BCH', availableSats.toString())
    console.log('send target       :', neededSats.toString(), 'sats | shortfall', shortfallSats.toString())

    const funding = [...stable, ...tokenless].map((c) => ({ ...c, lockingBytecodeHex: lock0 }))

    const router = new CauldronRouter()
    const quote = await quoteSwap({ sell: PUSD_CATEGORY, buy: 'bch', amount: shortfallSats, side: 'buy', router })
    router.close()
    console.log('PUSD cost         :', quote.input_amount)

    const res = await runSwap({
        sell: PUSD_CATEGORY, buy: 'bch', amount: shortfallSats + 1000n /* the store's fee pad */, side: 'buy',
        funding, receiveAddr: addr0, changeAddr: addr0, keys: keys0,
        label: 'LEG 3 (send assist — the shortfall bought to the wallet)',
    })
    record.leg3 = { txid: res.txid, shortfallSats: shortfallSats.toString(), inStableBase: quote.input_amount }
} else {
    throw new Error(`unknown leg: ${leg}`)
}

/* ─── The on-chain decode (every acceptance txid decoded back from the
       chain — the byte-oracle discipline) ─── */

console.log('\n=== decode from chain ===')
const raw = String(await electrum.request('blockchain.transaction.get', record[`leg${leg}`].txid))
const decoded = decodeTransactionCommon(hexToBin(raw))
if (typeof decoded === 'string') throw new Error('decode fail: ' + decoded)
console.log('tx size           :', raw.length / 2, 'B |', decoded.inputs.length, 'in /', decoded.outputs.length, 'out')
decoded.outputs.forEach((o, i) => {
    console.log(`  out ${i}: ${o.valueSatoshis} sats${o.token ? ` | cat ${binToHex(o.token.category).slice(0, 8)}… ft ${o.token.amount}` : ''}`)
})
console.log('\nRECORD:', JSON.stringify(record, null, 2))

electrum.close?.()
