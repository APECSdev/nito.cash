/* apps/web/scripts/qv-browser-accept.mjs
 *
 * THE QUANTUM VAULT CHIPNET ACCEPTANCE DRIVER — the tranche-6 run.
 *
 * Drives the REAL product surface (the Concierge Door 01 panel over
 * store/modules/quantumvault.js) against CHIPNET, as SEPARATE browser
 * sessions with a GRACEFUL close between every action — the owner's
 * cross-session ruling: every action must resume in a NEW session. The
 * session-only vault store re-derives its keys from the persisted wallet
 * seed every time; the vault's coins are found on-chain by the scripthash
 * scan. This driver is the proof of that promise.
 *
 * The on-chain lifecycle under test (v1 scope — plain BCH, P2SH20 lock):
 *   1. FAUCET (parent, node-side): claim 250,000 sats to the acceptance
 *      wallet's address, wait for the confirmation.
 *   2. DEPOSIT session: restore → open the door → 100,000 sats into the
 *      P2SH20 vault lock (change back to the wallet).
 *   3. WITHDRAW session (fresh boot): the panel re-derives + scans (the
 *      balance shows 100,000 — the re-derivation proof), then the hybrid
 *      spend: 20,000 out (the wallet's Schnorr AND the 7,856-B SLH-DSA
 *      signature), the remainder re-vaults (100,000 − 20,000 − 11,542).
 *   4. ESCAPE session (fresh boot): the pure-PQ sweep — the hidden escape
 *      key ALONE spends the vault (68,458 − 11,519 = 56,939 out).
 *
 * Every spend is pre-broadcast VM-gated by the store itself (verifyVaultSpend
 * on the BCH-2026 VM); this driver additionally polls the broadcast txid to a
 * block confirmation via Electrum after each session.
 *
 * Usage (from apps/web/ on the apecsdev VM, dist-vite BUILT):
 *   QV_WALLET=~/apps/qv-accept/wallet.json \
 *   CHROME_BIN=~/apps/chrome-portable/opt/google/chrome/chrome \
 *   node scripts/qv-browser-accept.mjs            # genwallet + fund + the 3 sessions
 *   node scripts/qv-browser-accept.mjs genwallet   # CSPRNG → the wallet JSON (QV_WALLET)
 *   node scripts/qv-browser-accept.mjs status      # electrum-only: the wallet UTXOs
 *   node scripts/qv-browser-accept.mjs deposit|withdraw|escape   # one resumed session
 *
 * THE v5 RUN (rev-5.0, the scan-probe bridge): fund the acceptance vault's
 * v5 lock at an account index whose flag lock is empty (the node-side bridge
 * tx), then run the legs with the v5 fee envs + the index:
 *   QV_WALLET=… CHROME_BIN=… QV_ACCOUNT_INDEX=1 \
 *   QV_WITHDRAW_FEE=11380 QV_ESCAPE_FEE=11187 QV_TOKEN_DEPOSIT=30000 \
 *   QV_LEGS=withdraw,tokendeposit,escape,tokenescape node scripts/qv-browser-accept.mjs cross
 * The legs: withdraw (the v5 hybrid, 9,780-B unlock) -> tokendeposit (the
 * fungible CashToken deposit through the panel) -> escape (the Mode-1 BCH
 * sweep) -> tokenescape (THE TOKEN-AWARE Q-DAY ESCAPE — the holding sweeps
 * sats AND payload WHOLE through the ephemeral-key path) -> rekey (the
 * post-flip boundary-crossing leg: a rev-3.0-bound session re-keys into the
 * flag template's next lock).
 *
 * Outputs: scripts/.qv-accept/ — acceptance.json (APPENDS per session),
 * console-<session>.log, shot-<session>.png.
 */

import puppeteer from 'puppeteer-core'
import { ElectrumClient } from '@electrum-cash/network'
import { createHash, randomBytes } from 'node:crypto'
import { spawnSync } from 'node:child_process'
import http from 'http'
import fs from 'fs'
import path from 'path'

/* ── the run's constants ── */

const ROOT = path.resolve(process.cwd(), 'dist-vite')
const OUT = path.resolve(process.cwd(), 'scripts/.qv-accept')
const PORT = Number(process.env.QV_PORT || 5471)
/* The per-network acceptance record (chipnet's ledger stays intact). Declared
 * HERE: the cross-parent at the top of this file calls the hoisted
 * readRecord() during module evaluation — a mid-file const would be TDZ-dead
 * there, its ReferenceError swallowed by readRecord's catch, and the between-
 * session confirm blocks silently skip (measured live on the mainnet run:
 * three sessions on mempool state, no heights written). */
const RECORD_FILE = path.join(OUT, process.env.QV_NETWORK && process.env.QV_NETWORK.toLowerCase() === 'mainnet' ? 'acceptance-mainnet.json' : 'acceptance.json')
const BASE = process.env.QV_BASE || `http://127.0.0.1:${PORT}`

const WALLET_FILE = process.env.QV_WALLET || '/Workspace/apecsdev/.secrets/qv-acceptance-wallet.json'

const DEPOSIT_SATS = BigInt(process.env.QV_DEPOSIT || '100000')
const WITHDRAW_SATS = BigInt(process.env.QV_WITHDRAW || '20000')

/* The live-measured fee constants (store/modules/quantumvault.js pins the
 * same numbers; they are asserted in the UI specs) — env-overridable for the
 * v5 runs (the byte-oracle constants, 11380/11187). */
const WITHDRAW_FEE = BigInt(process.env.QV_WITHDRAW_FEE || '11542')
const ESCAPE_FEE = BigInt(process.env.QV_ESCAPE_FEE || '11519')

/* THE v5 ACCEPTANCE EXTRAS: the vault account index (drives the store's
 * init — the same dispatch the panel's own re-key lands on; at an index
 * whose rev-3.0 flag lock scans EMPTY while the v5 lock holds the bridge
 * funds, the scan PROBE binds the session to v5 — the migration seam,
 * live, through the product), the fungible CashToken category for the
 * token-deposit leg (default: the wallet-tracked chipnet PUSD v2), and the
 * token-deposit carrier sats (must cover the escape fee + TOKEN_DUST for the
 * token-escape leg to sweep it whole). */
const ACCOUNT_INDEX = Number(process.env.QV_ACCOUNT_INDEX || '0')
const TOKEN_CATEGORY = process.env.QV_TOKEN_CATEGORY || '050b5934bea9a7713e842371d8fb233b14f5596b7339fcbf8c1c7dac58c504a9'
const TOKEN_DEPOSIT_SATS = BigInt(process.env.QV_TOKEN_DEPOSIT || '30000')

const FAUCET_SATS = 250000n /* the chipnet faucet's per-claim cap */

/* QV_NETWORK selects the chain: 'chipnet' (default) or 'mainnet' (the
 * mainnet cut — no faucet; the wallet must be pre-funded; the confirms poll
 * at mainnet's ~10 min blocks). */
const QV_NETWORK = (process.env.QV_NETWORK || 'chipnet').toLowerCase()
const ELECTRUM_HOST = { chipnet: 'chipnet.bch.ninja', mainnet: 'bch.imaginary.cash' }[QV_NETWORK]
const ELECTRUM_PORT = 50004
const CONFIRM_TIMEOUT_MS = { chipnet: 480000, mainnet: 2400000 }[QV_NETWORK] /* chipnet ~2.5 min blocks (allow 3); mainnet ~10 min (allow 4) */

const ACTION = (process.argv[2] || 'all').toLowerCase()
/* The per-session START balance (the cross-session resume proof). The v5
 * leg sequence: withdraw -> tokendeposit -> escape -> tokenescape (the
 * bridge deposit is node-side, so 'deposit' stays the rev-3.0 flow's leg). */
const EXPECTED_BALANCE = {
    deposit: 0n,
    withdraw: DEPOSIT_SATS,
    /* After the withdraw + the token deposit: the BCH balance is the
       re-vaulted remainder ONLY — the token deposit's carrier sats ride IN
       the holding (token-bearing UTXOs never count as spendable BCH). */
    tokendeposit: DEPOSIT_SATS - WITHDRAW_SATS - WITHDRAW_FEE,
    escape: DEPOSIT_SATS - WITHDRAW_SATS - WITHDRAW_FEE,
    /* The token-escape leg starts at BCH ZERO — its target (the token
       deposit's carrier UTXO) is a HOLDING: token-bearing, invisible to
       the BCH balance, present only in the holdings scan. */
    tokenescape: 0n,
    rekey: 0n,
}
if (process.env.QV_EXPECTED) EXPECTED_BALANCE[ACTION] = BigInt(process.env.QV_EXPECTED)

/* ── genwallet: CSPRNG entropy → BIP39 → the chipnet address (the m6-derive
 *   pattern — the app's exact derivation chain). Run ONCE before funding. */
if (ACTION === 'genwallet') {
    const { entropyToMnemonic, mnemonicToSeedSync } = await import('@scure/bip39')
    const { wordlist } = await import('@scure/bip39/wordlists/english.js')
    const { HDKey } = await import('@scure/bip32')
    const { publicKeyToP2pkhCashAddress } = await import('@bitauth/libauth')

    const entropy = randomBytes(32)
    const mnemonic = entropyToMnemonic(entropy, wordlist)
    const seed = mnemonicToSeedSync(mnemonic)
    const node = HDKey.fromMasterSeed(seed).derive("m/44'/145'/0'/0/0")
    const prefix = { chipnet: 'bchtest', mainnet: 'bitcoincash' }[QV_NETWORK]
    const { address } = publicKeyToP2pkhCashAddress({ publicKey: node.publicKey, prefix })
    const wallet = { label: `the Quantum Vault ${QV_NETWORK} acceptance wallet`, network: QV_NETWORK, entropyHex: entropy.toString('hex'), mnemonic, address }
    fs.mkdirSync(path.dirname(WALLET_FILE), { recursive: true })
    fs.writeFileSync(WALLET_FILE, JSON.stringify(wallet, null, 2))
    console.log('acceptance wallet →', WALLET_FILE)
    console.log('address:', address)
    process.exit(0)
}

if (!fs.existsSync(WALLET_FILE)) {
    console.error(`no wallet at ${WALLET_FILE} — run "genwallet" first (QV_WALLET sets the path)`)
    process.exit(1)
}
const wallet = JSON.parse(fs.readFileSync(WALLET_FILE, 'utf8'))
const MNEMONIC = wallet.mnemonic
const ADDRESS = wallet.address

/* ── electrum (node-side) ── */

async function electrum(fn) {
    const client = new ElectrumClient('nito.cash', '1.5', ELECTRUM_HOST, { port: ELECTRUM_PORT, encrypted: true })
    await client.connect()
    try {
        return await fn(client)
    } finally {
        await client.disconnect()
    }
}

const utxosOf = (client) => client.request('blockchain.address.listunspent', ADDRESS, 'include_tokens').then((u) => (Array.isArray(u) ? u : []))

async function waitConfirmed(txid, timeoutMs = CONFIRM_TIMEOUT_MS) {
    return electrum(async (client) => {
        const start = Date.now()
        while (Date.now() - start < timeoutMs) {
            const merkle = await client.request('blockchain.transaction.get_merkle', txid).catch(() => null)
            if (merkle && merkle.block_height) return merkle.block_height
            await new Promise((r) => setTimeout(r, 5000))
        }
        throw new Error('tx not confirmed in time: ' + txid)
    })
}

/* ── the chipnet faucet (the PoW claim — scripts/faucet-claim.mjs inline). */
async function faucetClaim(sats) {
    const challenge = await (await fetch('https://chipnet.bch.ninja/api/challenge', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ address: ADDRESS, sats: String(sats) }),
    })).json()
    if (!challenge.payload || !challenge.target) throw new Error('faucet: no challenge: ' + JSON.stringify(challenge).slice(0, 120))
    console.log('faucet: challenge', challenge.id, '— solving the PoW…')
    let nonce = 0
    for (;;) {
        const hex = createHash('sha256').update(challenge.payload + ':' + nonce).digest('hex')
        if (BigInt('0x' + hex) <= BigInt('0x' + challenge.target)) break
        nonce += 1
    }
    /* (The claim shape — measured 2026-11-28, two wrong shapes rejected
     * with "Invalid proof format": the FULL challenge object + the nonce AS
     * A STRING; the m6 driver's { id, nonce } shape is the broken one.) */
    const claim = await (await fetch('https://chipnet.bch.ninja/api/claim', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ ...challenge, nonce: String(nonce) }),
    })).json()
    if (!claim.txid && !claim.success) throw new Error('faucet claim failed: ' + JSON.stringify(claim).slice(0, 200))
    console.log('faucet: claimed', String(sats), 'sats — txid', claim.txid || '(pending)')
    return claim.txid
}

/* ── status: the electrum-only funding report ── */
if (ACTION === 'status') {
    const utxos = await electrum((c) => utxosOf(c))
    const total = utxos.reduce((a, u) => a + BigInt(u.value), 0n)
    console.log('wallet', ADDRESS)
    console.log('UTXOs:', utxos.length, '· total', String(total), 'sats')
    for (const u of utxos) console.log(' ·', u.tx_hash.slice(0, 16) + '…:' + u.tx_pos, String(u.value), 'sats', u.token_data ? '(TOKEN — not vault-spendable)' : '')
    process.exit(0)
}

/* ── CROSS MODE: the parent never launches Chrome — each child is a FULL
 *   session (launch → restore → action → GRACEFUL close) that APPENDS to
 *   the accumulated acceptance.json (the m6 cross pattern). */
if (ACTION === 'all' || ACTION === 'cross') {
    /* 1. Fund (node-side, before any browser session) — QV_SKIP_FUND=1
     * skips the gate for pre-funded runs (the v5 flow funds the VAULT's v5
     * lock node-side + holds the token UTXO; the wallet's plain balance is
     * irrelevant to the legs). */
    console.log('\n══ qv-cross: funding the acceptance wallet ══')
    const utxos = await electrum((c) => utxosOf(c))
    const total = utxos.reduce((a, u) => a + BigInt(u.value), 0n)
    if (process.env.QV_SKIP_FUND) {
        console.log('QV_SKIP_FUND — the pre-funded run proceeds (wallet holds', String(total), 'sats across its UTXOs)')
    } else if (total < DEPOSIT_SATS + 20000n) {
        if (QV_NETWORK !== 'chipnet') {
            throw new Error(`mainnet run: the acceptance wallet holds only ${total} sats — there is NO mainnet faucet; fund ${ADDRESS} first`)
        }
        const claimTxid = await faucetClaim(FAUCET_SATS)
        if (claimTxid) {
            console.log('faucet tx', claimTxid, '— waiting for the confirmation…')
            console.log('  confirmed at block height', await waitConfirmed(claimTxid))
        }
    } else {
        console.log('wallet already funded:', String(total), 'sats — skipping the faucet')
    }

    /* 2. The action sessions (QV_LEGS overrides the sequence — the v5 run:
     * withdraw,tokendeposit,escape,tokenescape). */
    for (const step of (process.env.QV_LEGS || 'deposit,withdraw,escape').split(',')) {
        console.log(`\n══ qv-cross: session ${step.toUpperCase()} ══`)
        const r = spawnSync(process.execPath, [process.argv[1], step], {
            stdio: 'inherit',
            env: { ...process.env, QV_CHILD: '1' },
        })
        if (r.status !== 0) {
            console.error(`\nqv-cross: session ${step} FAILED (exit ${r.status}) — the accumulated acceptance.json holds every session that did land`)
            process.exit(r.status ?? 1)
        }
        /* The block confirmation between sessions (the on-chain state must
         * settle before the next session's scan reads it). */
        const rec = readRecord()
        const last = rec.sessions[rec.sessions.length - 1]
        if (last && last.txid) {
            console.log('waiting for the confirmation of', last.txid.slice(0, 16) + '…')
            last.height = await waitConfirmed(last.txid)
            writeRecord(rec)
            console.log('  confirmed at block height', last.height)
        }
    }

    const rec = readRecord()
    console.log('\n══ qv-cross: ALL SESSIONS COMPLETE ══')
    console.log('acceptance record →', path.join(OUT, 'acceptance.json'))
    console.log(JSON.stringify(rec, null, 2))
    process.exit(0)
}

/* ── THE BROWSER SESSION (a single action child) ── */

if (!['deposit', 'withdraw', 'tokendeposit', 'escape', 'tokenescape', 'rekey'].includes(ACTION)) {
    console.error('unknown action:', ACTION, '— use all|cross|genwallet|status|deposit|withdraw|tokendeposit|escape|tokenescape|rekey')
    process.exit(1)
}

const mime = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.woff2': 'font/woff2', '.wasm': 'application/wasm' }
let server = null
if (!process.env.QV_BASE) server = http.createServer((req, res) => {
    let p = decodeURIComponent(req.url.split('?')[0])
    if (p === '/' || p === '') p = '/index.html'
    const f = path.join(ROOT, p)
    const file = fs.existsSync(f) && !fs.statSync(f).isDirectory() ? f : path.join(ROOT, 'index.html')
    try {
        res.setHeader('Content-Type', mime[path.extname(file)] || 'application/octet-stream')
        res.setHeader('Access-Control-Allow-Origin', '*')
        fs.createReadStream(file).pipe(res)
    } catch {
        res.statusCode = 404
        res.end('nf')
    }
})
if (server) await new Promise((r) => server.listen(PORT, '127.0.0.1', r))
fs.mkdirSync(OUT, { recursive: true })

/* A PERSISTENT profile — the graceful close below flushes the leveldb so the
 * wallet + the chipnet toggle persist to the next session (measured
 * 2026-12-10: a SIGKILL wipes it). */
const browser = await puppeteer.launch({
    executablePath: process.env.CHROME_BIN || '/usr/bin/google-chrome',
    headless: 'new',
    /* Per-network profiles: the chipnet profile persists ON CHIPNET (the
     * toggle only fires for chipnet runs); a mainnet run needs the boot
     * default (mainnet), so it gets its own fresh profile dir. */
    userDataDir: path.join(OUT, QV_NETWORK === 'mainnet' ? 'chrome-profile-mainnet' : 'chrome-profile'),
    args: ['--no-sandbox', '--disable-setuid-sandbox', '--disable-dev-shm-usage'],
})

/* THE GRACEFUL-CLOSE RULE: any exit path reaches browser.close() FIRST. */
let closing = false
const gracefulShutdown = async (label, err) => {
    if (err) console.error(`FATAL (${label}):`, err)
    if (closing) return
    closing = true
    try { await browser.close() } catch { /* already gone */ }
    if (server) server.close()
    process.exit(err ? 1 : 0)
}
process.on('uncaughtException', (err) => { gracefulShutdown('uncaughtException', err) })
process.on('unhandledRejection', (err) => { gracefulShutdown('unhandledRejection', err) })

const logs = []
const attach = (pg) => {
    pg.on('console', (msg) => { logs.push(msg.text()); console.log('  [console]', msg.text().slice(0, 200)) })
    pg.on('pageerror', (err) => { logs.push('PAGEERROR ' + err.message); console.log('  [pageerror]', err.message.slice(0, 200)) })
    pg.on('response', (res) => { if (res.status() >= 400) console.log('  NET', res.status(), res.url().slice(0, 120)) })
    pg.on('requestfailed', (req) => console.log('  NETFAIL', req.failure()?.errorText, req.url().slice(0, 120)))
}

async function clickButton(text, pg) {
    const ok = await pg.evaluate((label) => {
        const btn = [...document.querySelectorAll('button')].find((b) => b.textContent.trim() === label)
        if (!btn) return false
        btn.click()
        return true
    }, text)
    if (!ok) throw new Error(`button not found: ${text}`)
}

async function gotoHash(hash, pg) {
    /* 'domcontentloaded', NOT 'networkidle2' — a booted wallet app never
     * settles (the m6 landmine); the #app-mount wait is the real gate. */
    try {
        await pg.goto(`${BASE}/#${hash}`, { waitUntil: 'domcontentloaded', timeout: 60000 })
    } catch (err) {
        console.log('goto stalled once for', hash, '— retrying:', String(err).slice(0, 100))
        await pg.goto(`${BASE}/#${hash}`, { waitUntil: 'domcontentloaded', timeout: 120000 })
    }
    await pg.waitForFunction(() => document.querySelector('#app') && document.querySelector('#app').children.length > 0, { timeout: 120000 })
}

/* Chipnet FIRST, then the restore (the m6 restoreOn pattern verbatim — the
 * guarded toggle never flips a warm profile OFF chipnet). */
async function restoreOn(pg) {
    await gotoHash('/settings', pg)
    await pg.waitForSelector('.toggle', { timeout: 30000 })
    const net = await pg.evaluate(() => {
        const facade = window.__nito_store_facade__
        return facade ? facade.getters['profile/getNetwork'] : null
    })
    if (QV_NETWORK === 'chipnet' && net !== 'chipnet') {
        const switched = await pg.evaluate(() => {
            const label = [...document.querySelectorAll('label')].find((l) => l.textContent.includes('Chipnet (testnet)'))
            if (!label) return false
            const toggle = label.querySelector('.toggle')
            if (!toggle) return false
            toggle.click()
            return true
        })
        if (!switched) throw new Error('chipnet toggle not found')
        await new Promise((r) => setTimeout(r, 2500))
        await pg.waitForFunction(() => document.querySelector('#app') && document.querySelector('#app').children.length > 0, { timeout: 60000 })
    }
    const network = await pg.evaluate(() => {
        const facade = window.__nito_store_facade__
        return facade ? facade.getters['profile/getNetwork'] : null
    })
    if (network !== QV_NETWORK) throw new Error(`network mismatch: expected ${QV_NETWORK}, app is on ${network} (mainnet is the boot default — the chipnet toggle only exists for chipnet runs)`)
    await gotoHash('/restore', pg)
    await pg.waitForSelector('textarea', { timeout: 30000 })
    await pg.type('textarea', MNEMONIC)
    await clickButton('Connect Wallet', pg)
    await pg.waitForFunction(() => location.hash.includes('/dashboard'), { timeout: 60000 })
    console.log('  restored', ADDRESS)
}

/* The panel: open Door 01 + wait through the lazy key derivation (the two
 * SLH keygens — up to ~60 s) + the scan. 'Ready' implies BOTH completed. */
async function openVaultPanel(pg) {
    await gotoHash('/concierge', pg)
    await pg.waitForFunction(() => [...document.querySelectorAll('article')].some((el) => el.textContent && el.textContent.includes('Quantum Vault')), { timeout: 60000 })
    /* The DOOR is the <article> with @click="openService(service.id)" — click
     * the ARTICLE (the desk-spec pattern). NEVER search 'div,article' for a
     * text-bearing element: document order puts the page's outer wrapper div
     * FIRST, and clicking it is a silent no-op (measured live — the first
     * run's door never opened). */
    const opened = await pg.evaluate(() => {
        const door = [...document.querySelectorAll('article')].find((a) => a.textContent && a.textContent.includes('Quantum Vault'))
        if (!door) return false
        door.click()
        return true
    })
    if (!opened) throw new Error('the Quantum Vault door did not open')
    /* The plaque renders at EVERY init state — the immediate open-proof.
     * CASE-INSENSITIVE: the plaque label carries an `uppercase` class and
     * CSS text-transform IS reflected in innerText (the standing landmine —
     * the first run waited for 'Live · in-wallet' against 'LIVE · IN-WALLET'
     * and timed out on a fully-working panel). */
    await pg.waitForFunction(() => /live · in-wallet/i.test(document.body.innerText), { timeout: 30000 })
    console.log('  panel open — deriving the vault keys (two SLH keygens)…')
    /* 'Ready' implies init + scan BOTH completed (the mounted chain sets it
     * last). Up to 300 s: the in-browser SLH keygens stretch under load. */
    await pg.waitForFunction(() => /\bready\b/i.test(document.body.innerText), { timeout: 300000 })
    console.log('  vault ready (keys derived + scan complete)')
}

const panelText = (pg) => pg.evaluate(() => document.body.innerText)

/* The balance number shown in the panel (the 'Vault balance' block). */
const panelBalance = async (pg) => {
    const text = await panelText(pg)
    const m = text.match(/vault balance\s*\n?\s*([0-9]+)/i)
    if (!m) throw new Error('vault balance not readable from the panel: ' + text.slice(0, 400))
    return BigInt(m[1])
}

/* Fill a form section's inputs by the section heading (the placeholders
 * collide — 'bitcoincash:…' is used by BOTH the withdraw + escape forms). */
/* (BigInt cannot cross the CDP evaluate boundary — 'Do not know how to
 * serialize a BigInt'; pass strings and stringify inside the page.) */
const fillSection = (pg, heading, values) => pg.evaluate((h, vals) => {
    const el = [...document.querySelectorAll('div')].find((d) => d.textContent.trim() === h)
    if (!el) return false
    /* closest('div') returns the heading ITSELF (closest includes self) — 0
     * inputs → the first run's 'form not found'. The PARENT is the section. */
    const section = el.parentElement
    const inputs = [...section.querySelectorAll('input')]
    if (inputs.length < vals.length) return false
    vals.forEach((v, i) => {
        const input = inputs[i]
        input.value = String(v)
        input.dispatchEvent(new Event('input', { bubbles: true }))
    })
    return true
}, heading, values.map((v) => String(v)))

/* The v5 token-escape leg: pick the FIRST holding in the escape card's
 * sweep-target picker (a <select> that renders only when the session is
 * v5-bound AND the scan found token holdings — its absence fails the leg
 * honestly). The holding's option value is 'txid:vout'. */
const pickEscapeHolding = (pg) => pg.evaluate(() => {
    const el = [...document.querySelectorAll('div')].find((d) => d.textContent.trim() === 'Q-Day escape (PQ-only)')
    if (!el) return false
    const section = el.parentElement
    const select = section.querySelector('select')
    if (!select || select.options.length < 2) return false
    select.value = select.options[1].value
    select.dispatchEvent(new Event('change', { bubbles: true }))
    return true
})

/* The txid from the panel's 'Last broadcast' block. */
const panelTxid = async (pg) => {
    const txid = await pg.evaluate(() => {
        const label = [...document.querySelectorAll('div')].find((d) => d.textContent.trim() === 'Last broadcast')
        if (!label) return null
        const line = label.parentElement.querySelector('.break-all')
        return line ? line.textContent.trim() : null
    })
    if (!txid || !/^[a-f0-9]{64}$/.test(txid)) throw new Error('no broadcast txid on the panel: ' + (await panelText(pg)).slice(0, 400))
    return txid
}

function readRecord() {
    try {
        return JSON.parse(fs.readFileSync(RECORD_FILE, 'utf8'))
    } catch {
        return { network: QV_NETWORK, wallet: { address: ADDRESS }, amounts: { deposit: String(DEPOSIT_SATS), withdraw: String(WITHDRAW_SATS) }, fees: { withdraw: String(WITHDRAW_FEE), escape: String(ESCAPE_FEE) }, sessions: [] }
    }
}
function writeRecord(rec) {
    fs.writeFileSync(RECORD_FILE, JSON.stringify(rec, null, 2))
}

/* ── the session flow ── */

let pg = null
try {
    pg = await browser.newPage()
    await pg.setViewport({ width: 1024, height: 900 })
    attach(pg)

    await restoreOn(pg)
    await openVaultPanel(pg)

    /* The account-index bridge (the v5 acceptance): drive the store to the
     * acceptance vault's index — the same dispatch the panel's own re-key
     * lands on. At an index whose flag lock scans empty while the OTHER
     * template's lock holds funds, the scan probe re-binds the session (the
     * migration seam, live). */
    if (ACCOUNT_INDEX !== 0) {
        await pg.evaluate(async (index) => {
            const facade = window.__nito_store_facade__
            await facade.dispatch('quantumvault/init', { accountIndex: index })
            await facade.dispatch('quantumvault/scanVaultUtxos')
        }, ACCOUNT_INDEX)
        await new Promise((r) => setTimeout(r, 1500))
        const bound = await pg.evaluate(() => window.__nito_store_facade__.getters['quantumvault/vaultTemplate'])
        console.log(`  vault #${ACCOUNT_INDEX} bound to template: ${bound}`)
    }

    /* The cross-session re-derivation proof: this fresh boot re-derived the
     * same keys + scanned the SAME on-chain balance as the prior session
     * left behind. */
    const balanceBefore = await panelBalance(pg)
    console.log(`  vault balance: ${balanceBefore} sats (expected ${EXPECTED_BALANCE[ACTION]})`)
    if (balanceBefore !== EXPECTED_BALANCE[ACTION]) {
        throw new Error(`balance mismatch — the prior session's vault state did not resume: got ${balanceBefore}, expected ${EXPECTED_BALANCE[ACTION]}`)
    }
    const net = await pg.evaluate(() => window.__nito_store_facade__.getters['profile/getNetwork'])
    if (net !== QV_NETWORK) throw new Error(`not on ${QV_NETWORK}: ${net}`)

    /* The action. */
    if (ACTION === 'deposit') {
        if (!(await fillSection(pg, 'Create / deposit', [DEPOSIT_SATS]))) throw new Error('deposit form not found')
        await clickButton('Deposit to vault', pg)
    } else if (ACTION === 'tokendeposit') {
        if (!(await fillSection(pg, 'Create / deposit', [TOKEN_DEPOSIT_SATS, TOKEN_CATEGORY]))) throw new Error('token-deposit form not found')
        await clickButton('Deposit to vault', pg)
        console.log(`  depositing ${TOKEN_DEPOSIT_SATS} sats + the ${TOKEN_CATEGORY.slice(0, 8)}… fungible payload into the vault…`)
    } else if (ACTION === 'withdraw') {
        if (!(await fillSection(pg, 'Withdraw (hybrid)', [WITHDRAW_SATS, ADDRESS]))) throw new Error('withdraw form not found')
        await clickButton('Withdraw', pg)
        console.log('  signing: the wallet Schnorr + the 7,856-B SLH-DSA signature (~15-20 s)…')
    } else if (ACTION === 'tokenescape') {
        /* THE v5 HEADLINE LEG: the Mode-1 escape is token-aware — pick the
         * holding in the escape card's sweep-target picker (renders only in
         * a v5-bound session with holdings), then the recipient + Escape. */
        if (!(await pickEscapeHolding(pg))) throw new Error('the escape holding picker did not render (not v5-bound, or no holdings scanned)')
        if (!(await fillSection(pg, 'Q-Day escape (PQ-only)', [ADDRESS]))) throw new Error('escape form not found')
        await clickButton('Escape', pg)
        console.log('  signing: THE TOKEN-AWARE Q-DAY ESCAPE — the ephemeral-key path, sats AND payload WHOLE…')
    } else if (ACTION === 'rekey') {
        await clickButton('Re-key vault', pg)
        console.log('  re-keying: the two-lock sweeps + the index switch (one withdrawal per vault UTXO)…')
    } else {
        if (!(await fillSection(pg, 'Q-Day escape (PQ-only)', [ADDRESS]))) throw new Error('escape form not found')
        await clickButton('Escape', pg)
        console.log('  signing: the hidden escape key alone (the pure-PQ sweep)…')
    }

    /* The sign (~15-20 s) + the VM gate + the broadcast + the txid render. */
    const txid = await (async () => {
        const start = Date.now()
        for (;;) {
            const found = await pg.evaluate(() => {
                const label = [...document.querySelectorAll('div')].find((d) => d.textContent.trim() === 'Last broadcast')
                return !!label
            })
            if (found) return panelTxid(pg)
            if (Date.now() - start > 300000) throw new Error('no broadcast within 300 s — panel: ' + (await panelText(pg)).slice(0, 600))
            await new Promise((r) => setTimeout(r, 3000))
        }
    })()
    console.log('  BROADCAST', ACTION.toUpperCase(), txid)

    /* The in-panel result line + the post-action balance. */
    await new Promise((r) => setTimeout(r, 1500))
    const text = await panelText(pg)
    if (/signing or scanning/i.test(text)) throw new Error('the panel is still busy after the broadcast')
    console.log(await pg.screenshot({ path: path.join(OUT, `shot-${ACTION}.png`) }).then(() => '  screenshot → shot-' + ACTION + '.png'))

    /* Append this session to the accumulated record (the template binding +
     * the account index ride every row — the v5 legs are their proof). */
    const rec = readRecord()
    rec.sessions.push({
        name: ACTION,
        txid,
        vaultBalanceAfter: String(await panelBalance(pg)),
        ts: new Date().toISOString(),
        template: await pg.evaluate(() => window.__nito_store_facade__.getters['quantumvault/vaultTemplate'] || null),
        accountIndex: await pg.evaluate(() => window.__nito_store_facade__.state.quantumvault.accountIndex),
    })
    writeRecord(rec)

    fs.writeFileSync(path.join(OUT, `console-${ACTION}.log`), logs.join('\n'))
    console.log(`  session ${ACTION.toUpperCase()} complete — graceful close (the profile persists)`)
} catch (err) {
    fs.writeFileSync(path.join(OUT, `console-${ACTION}.log`), logs.join('\n'))
    try {
        await pg?.screenshot({ path: path.join(OUT, `fail-${ACTION}.png`) })
        console.log('  FAILURE SHOT → fail-' + ACTION + '.png')
        console.log('  BODY:', (await panelText(pg)).slice(0, 1200).replace(/\n/g, ' | '))
    } catch { /* the page may be gone */ }
    await gracefulShutdown(ACTION, err)
}

await browser.close()
if (server) server.close()
process.exit(0)
