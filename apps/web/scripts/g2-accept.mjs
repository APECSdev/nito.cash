// apps/web/scripts/g2-accept.mjs
//
// THE GUANACO G2 MICRO-SWAP ACCEPTANCE DRIVER — the client-side builder's
// live on-chain proof (the T-D td-accept.mjs pattern, NO router edition).
// There is no Guanaco router: the wallet fetches the live pools, selects
// the route, assembles the swap ITSELF (buildGuanacoSwap), and runs the
// SAME §8 gate stack before broadcasting through OUR electrum:
//
//   pools → route → build → THE VERIFY GATE → SIGN → THE BCH-2026 VM GATE
//   → broadcast → decode from chain → confirm
//
// THE LEGS (both directions through the REAL engine seam):
//   --leg b : the BUY  (the LEG-2 direction) — addr1's plain BCH swaps
//             into PUSD base units delivered to addr0 (receive) with the
//             BCH change back at addr1.
//   --leg s : the SELL-TO-TARGET (the LEG-1/3 direction) — addr0's PUSD
//             coin buys a BCH ARRIVAL at addr1 through the binary-search
//             solve (the partial sell returns its change on the carrier).
//   --leg status : the wallet + pool report, nothing broadcast.
//   --leg confirm --txid <txid> : the merkle-confirmation poll.
//
// NO SECRETS IN THIS FILE: the wallet record is passed via --wallet (the
// T-D acceptance wallet record, out-of-repo, e.g. /root/.td-accept-wallet.json).
//
// Usage (the clean gate box):
//   node scripts/g2-accept.mjs --wallet /root/.td-accept-wallet.json --leg status
//   node scripts/g2-accept.mjs --wallet … --leg b
//   node scripts/g2-accept.mjs --wallet … --leg s --target 10000
//   node scripts/g2-accept.mjs --wallet … --leg confirm --txid <txid>

import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'

import { ElectrumClient } from '@electrum-cash/network'
import {
    binToHex,
    createVirtualMachineBch2026,
    decodeTransactionCommon,
    encodeTransactionBCH,
    hexToBin,
} from '@bitauth/libauth'

import {
    addressToLockingBytecode,
    derivePath,
    hdNodeFromEntropy,
    toCashAddress,
    toPrivateKeyBytes,
    toPublicKeyBytes,
} from '../src/lib/bch/crypto.js'

import {
    GUANACO_TOKEN_CARRIER_SATS,
    buildGuanacoSwap,
    routablePools,
} from '../src/lib/cauldron/guanaco-build.js'
import { fetchGuanacoPools } from '../src/lib/cauldron/guanaco.js'
import { signFundingInput } from '../src/lib/cauldron/swap.js'
import { verifySwapBuild } from '../src/lib/cauldron/verify.js'

/* ─── Constants (the store's own — cauldron.js) ─── */

const PUSD_CATEGORY = '2469acc5afa4b10cb5b5c04afb89c3a3ffd61c5da9c01e26d00951cae2a02544'
const ACCOUNT_BASE = "m/44'/145'/0'"

/* The route depth: the top-N pools by sats reserve (the live a9fac41e
   routed through 4; the router's LEG-2 through 10 — the equal-impact
   split across a few depth-dominant pools is near-optimal when the pools
   sit at parity). Depth-guarded: the route must cover ≥ 100× the trade. */
const ROUTE_POOLS = 4

/* ─── Args ─── */

const args = process.argv.slice(2)
const argOf = (name) => {
    const i = args.indexOf(`--${name}`)
    return i === -1 ? null : args[i + 1]
}
const walletPath = argOf('wallet')
const leg = argOf('leg') || 'status'

if (!walletPath && leg !== 'confirm') {
    console.error('usage: g2-accept.mjs --wallet <wallet.json> --leg status|b|s|confirm [--target N] [--txid T]')
    process.exit(1)
}

/* ─── The wallet (from the out-of-repo record) ─── */

const loadWallet = () => {
    const wallet = JSON.parse(readFileSync(resolve(walletPath), 'utf8'))
    const hdNode = hdNodeFromEntropy(wallet.entropyHex)
    const child0 = derivePath(hdNode, `${ACCOUNT_BASE}/0/0`)
    const child1 = derivePath(hdNode, `${ACCOUNT_BASE}/0/1`)
    const addr0 = toCashAddress(child0, 'mainnet')
    const addr1 = toCashAddress(child1, 'mainnet')

    if (addr0 !== wallet.address) {
        throw new Error(`wallet mismatch: derived ${addr0} != record ${wallet.address}`)
    }
    return {
        addr0,
        addr1,
        keys0: { privateKeyBytes: toPrivateKeyBytes(child0), publicKeyBytes: toPublicKeyBytes(child0) },
        keys1: { privateKeyBytes: toPrivateKeyBytes(child1), publicKeyBytes: toPublicKeyBytes(child1) },
        lock0: binToHex(addressToLockingBytecode(addr0)),
        lock1: binToHex(addressToLockingBytecode(addr1)),
    }
}

/* ─── Electrum (our own cluster — the broadcast + UTXO seam) ─── */

const electrum = new ElectrumClient('nito.cash', '1.5', 'bch.imaginary.cash', { port: 50004 })
await electrum.connect()
await electrum.ready
console.log('electrum          : connected (bch.imaginary.cash:50004)')

const headers = await electrum.request('blockchain.headers.subscribe')
console.log('chain height      :', headers.height)

const fetchUtxos = async (addr) => {
    const list = await electrum.request('blockchain.address.listunspent', addr, 'include_tokens')
    return list.map((u) => ({
        txid: u.tx_hash,
        vout: u.tx_pos,
        satoshis: BigInt(u.value),
        token: u.token_data
            ? { category: u.token_data.category, amount: BigInt(u.token_data.amount) }
            : null,
    }))
}

const broadcast = async (hex) => {
    const res = await electrum.request('blockchain.transaction.broadcast', hex)
    return String(res)
}

/* ─── THE ROUTE: the live pools, feeLevel-null only, top-N by depth ─── */

const selectRoute = async (tradeSats) => {
    const all = await fetchGuanacoPools(PUSD_CATEGORY)
    const routable = routablePools(all)
    console.log('pools             :', all.length, 'total |', routable.length, 'routable (feeLevel null)')

    const pools = [...routable].sort((a, b) => (a.satoshis > b.satoshis ? -1 : a.satoshis < b.satoshis ? 1 : 0)).slice(0, ROUTE_POOLS)
    const depth = pools.reduce((t, p) => t + p.satoshis, 0n)

    if (depth < tradeSats * 100n) {
        throw new Error(`depth guard: route depth ${depth} < 100× the trade ${tradeSats}`)
    }
    if (pools.length < ROUTE_POOLS) {
        throw new Error(`route needs ${ROUTE_POOLS} pools, found ${pools.length}`)
    }
    console.log('route             :', pools.length, 'pools | depth', depth.toString(), 'sats | top', pools[0].satoshis.toString())
    return pools
}

/* ─── THE §8 FLOW: route → build → verify → SIGN → VM gate → broadcast ─── */

const runGuanacoSwap = async ({ sell, buy, amount, side, pools, funding, receiveAddr, changeAddr, keys, label }) => {
    console.log(`\n=== ${label} — ${side} ${amount} → ${buy === 'bch' ? 'BCH' : 'PUSD'} ===`)

    /* 1-2. The client-side build (the route is OURS — no router). */
    const { build, quote } = buildGuanacoSwap({
        pools, sell, buy, amount, side, funding, receiveAddr, changeAddr,
    })
    console.log('build             :', build.unsigned_tx_hex.length / 2, 'B |', quote.poolsUsed, 'pools | payout',
        (buy === 'bch' ? quote.payoutSats : quote.payoutTokens).toString(), '| fee', build.miner_fee_sats)

    /* 3. THE VERIFY-BEFORE-SIGN GATE (verify.js — the SAME gate as the
          Cauldron Router builds; provider-agnostic by design). */
    const verified = verifySwapBuild({
        build,
        request: { sell, buy, amount, side },
        funding,
        receiveLockingBytecode: addressToLockingBytecode(receiveAddr),
        changeLockingBytecode: addressToLockingBytecode(changeAddr),
    })
    console.log('verify gate       : PASS (miner', verified.minerFeeSats.toString(), 'sats | router', verified.routerFeeSats.toString(), 'sats)')

    /* 4. Sign OUR funding inputs (the covenant scriptSigs stay prefilled). */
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

    /* 5. THE PRE-BROADCAST BCH-2026 VM GATE (every input, BOTH modes). */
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

    return { txid, signedHex, build, quote, verified }
}

/* ─── The legs ─── */

if (leg === 'confirm') {
    const txid = argOf('txid')
    if (!txid) throw new Error('--txid required')
    const merkle = await electrum.request('blockchain.transaction.get_merkle', txid)
    if (!merkle || !merkle.block_height) {
        console.log('UNCONFIRMED (merkle', JSON.stringify(merkle).slice(0, 80) + ')')
    } else {
        console.log('CONFIRMED         : block', merkle.block_height, '| pos', merkle.pos, '| merkle', merkle.merkle.length)
    }
    electrum.close?.()
    process.exit(0)
}

const wallet = loadWallet()
console.log('acceptance wallet :', wallet.addr0)
console.log('second address    :', wallet.addr1)

const utxos0 = await fetchUtxos(wallet.addr0)
const utxos1 = await fetchUtxos(wallet.addr1)
const stable0 = utxos0.filter((u) => u.token && u.token.category === PUSD_CATEGORY)
const plain0 = utxos0.filter((u) => !u.token)
const stable0Base = stable0.reduce((t, u) => t + u.token.amount, 0n)
const plain1 = utxos1.filter((u) => !u.token)
const sats1 = plain1.reduce((t, u) => t + u.satoshis, 0n)

console.log('addr0             :', stable0Base.toString(), 'PUSD base on', stable0.length, 'coin(s) |', plain0.reduce((t, u) => t + u.satoshis, 0n).toString(), 'plain sats')
console.log('addr1             :', sats1.toString(), 'plain sats on', plain1.length, 'coin(s)')

const record = { wallet: wallet.addr0, leg, started: new Date().toISOString() }

if (leg === 'status') {
    const pools = await fetchGuanacoPools(PUSD_CATEGORY)
    const routable = routablePools(pools)
    console.log('\nSTATUS: pools', pools.length, '| routable', routable.length, '| wallet PUSD', stable0Base.toString(), 'base | addr1 BCH', sats1.toString())
    electrum.close?.()
    process.exit(0)
}

if (leg === 'b') {
    /* LEG B — the BUY (the LEG-2 direction): addr1's plain BCH → PUSD at
       addr0. Sized to the funds: the trade leaves the carrier + fee +
       dust change at addr1. */
    if (sats1 === 0n) throw new Error('addr1 holds no plain BCH')
    const funding = plain1.map((c) => ({ ...c, lockingBytecodeHex: wallet.lock1 }))

    /* The affordable target (the live price ≈ 5,461 sats/base — probe the
       quote via the builder's own math: buy 1, then size up). */
    const budget = sats1 - GUANACO_TOKEN_CARRIER_SATS - 4000n /* fee + slack */
    const probePools = await selectRoute(budget)
    const probe = buildGuanacoSwap({
        pools: probePools, sell: 'bch', buy: PUSD_CATEGORY, amount: 1n, side: 'buy',
        funding, receiveAddr: wallet.addr0, changeAddr: wallet.addr1,
    })
    const unitCost = probe.quote.tradedSats /* the sats for 1 base unit + the pools' rounding */
    const units = budget / (unitCost + 10n)
    const target = units < 1n ? 1n : units
    console.log('buy target        :', target.toString(), 'base units (unit cost', unitCost.toString(), 'sats)')

    const pools = await selectRoute(target * unitCost)
    const res = await runGuanacoSwap({
        sell: 'bch', buy: PUSD_CATEGORY, amount: target, side: 'buy',
        pools, funding, receiveAddr: wallet.addr0, changeAddr: wallet.addr1,
        keys: wallet.keys1, label: 'LEG B (BCH → PUSD, the client-side buy)',
    })
    record.legB = { txid: res.txid, inSats: sats1.toString(), outBase: target.toString(), pools: pools.length }
} else if (leg === 's') {
    /* LEG S — the SELL-TO-TARGET (the LEG-1/3 direction): addr0's PUSD
       coin buys a BCH ARRIVAL at addr1 (the binary-search solve; the
       partial sell's change rides the carrier back at addr0). */
    if (stable0Base === 0n) throw new Error('addr0 holds no PUSD')
    const target = BigInt(argOf('target') || '10000')
    const funding = stable0.map((c) => ({ ...c, lockingBytecodeHex: wallet.lock0 }))

    const pools = await selectRoute(target)
    const res = await runGuanacoSwap({
        sell: PUSD_CATEGORY, buy: 'bch', amount: target, side: 'buy',
        pools, funding, receiveAddr: wallet.addr0, changeAddr: wallet.addr1,
        keys: wallet.keys0, label: 'LEG S (PUSD → BCH arrival, the client-side sell)',
    })
    record.legS = { txid: res.txid, targetSats: target.toString(), inBase: stable0Base.toString(), pools: pools.length }
} else {
    throw new Error(`unknown leg: ${leg}`)
}

/* ─── The on-chain decode (the byte-oracle discipline) ─── */

console.log('\n=== decode from chain ===')
const legKey = leg === 'b' ? 'legB' : 'legS'
const raw = String(await electrum.request('blockchain.transaction.get', record[legKey].txid))
const decoded = decodeTransactionCommon(hexToBin(raw))
if (typeof decoded === 'string') throw new Error('decode fail: ' + decoded)
console.log('tx size           :', raw.length / 2, 'B |', decoded.inputs.length, 'in /', decoded.outputs.length, 'out')
decoded.outputs.forEach((o, i) => {
    console.log(`  out ${i}: ${o.valueSatoshis} sats${o.token ? ` | cat ${binToHex(o.token.category).slice(0, 8)}… ft ${o.token.amount}` : ''}`)
})
console.log('\nRECORD:', JSON.stringify(record, null, 2))

electrum.close?.()
process.exit(0)
