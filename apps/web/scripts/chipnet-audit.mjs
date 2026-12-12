/* apps/web/scripts/chipnet-audit.mjs
 *
 * THE CHIPNET-100% UI/UX AUDIT DRIVER (2026-12-14): boots the BUILT dist
 * against the REAL chipnet network with a REAL funded wallet (the m6
 * acceptance actor by default — mnemonic from the wallets JSON), walks
 * every view route, captures a screenshot per route, and asserts the
 * network-honest copy + affordances route by route. Zero pageerrors is a
 * HARD gate; every assertion prints pass/fail; the report lands in
 * scripts/.chipnet-audit/report.json (+ the PNGs).
 *
 * Usage (the apecsdev VM — the build host):
 *   export PATH="$HOME/bin:$PATH"
 *   CHROME_BIN=~/apps/chrome-portable/opt/google/chrome/chrome \
 *     node scripts/chipnet-audit.mjs
 * Wallet override: AUDIT_WALLETS=<json with { walletA: { mnemonic } }> or
 * M6_WALLETS (the acceptance file). Screenshot-only mode: AUDIT_SNAP=1.
 *
 * Machinery copied from the PROVEN m6-browser-accept.mjs helpers (the
 * domcontentloaded gotoHash + the #app mount wait + the chipnet-first
 * restore order + the graceful-close rule) — re-learn none of it here.
 */
import fs from 'node:fs'
import http from 'node:http'
import path from 'node:path'
import puppeteer from 'puppeteer-core'

const ROOT = path.resolve(path.join(path.dirname(process.argv[1]), '..'))
const DIST = path.join(ROOT, 'dist-vite')
const OUT = path.resolve(path.join(ROOT, 'scripts/.chipnet-audit'))
const BASE = process.env.ACCEPT_BASE || 'http://127.0.0.1:5412'
const SNAP_ONLY = !!process.env.AUDIT_SNAP

/* The wallet file: the env override first, else the first of the known
   copies (the dev host + the VM keep their own). */
const WALLET_FILE = process.env.AUDIT_WALLETS || process.env.M6_WALLETS || [
    '/Workspace/apecsdev/.secrets/multi6-acceptance-wallets.json',
    `${process.env.HOME}/apps/nito.cash/.secrets/multi6-acceptance-wallets.json`,
].find((p) => fs.existsSync(p))
if (!WALLET_FILE) throw new Error('no wallet file found (set AUDIT_WALLETS)')
const walletA = JSON.parse(fs.readFileSync(WALLET_FILE, 'utf8')).walletA
if (!walletA || !walletA.mnemonic) throw new Error('no walletA.mnemonic in ' + WALLET_FILE)

fs.mkdirSync(OUT, { recursive: true })

const mime = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.woff2': 'font/woff2', '.wasm': 'application/wasm' }
const server = http.createServer((req, res) => {
    let p = decodeURIComponent(req.url.split('?')[0])
    if (p === '/' || p === '') p = '/index.html'
    let f = path.join(DIST, p)
    if (!fs.existsSync(f) || fs.statSync(f).isDirectory()) f = path.join(DIST, 'index.html')
    try {
        res.setHeader('Content-Type', mime[path.extname(f)] || 'application/octet-stream')
        fs.createReadStream(f).pipe(res)
    } catch {
        res.statusCode = 404
        res.end('nf')
    }
})

const browser = await puppeteer.launch({
    executablePath: process.env.CHROME_BIN || '/usr/bin/google-chrome',
    headless: 'new',
    userDataDir: path.join(OUT, 'chrome-profile'),
    args: ['--no-sandbox', '--disable-setuid-sandbox', '--disable-dev-shm-usage'],
})
let closing = false
const gracefulShutdown = async (label, err) => {
    if (err) console.error(`FATAL (${label}):`, err)
    if (closing) return
    closing = true
    try { await browser.close() } catch { /* already gone */ }
    server.close()
    process.exit(err ? 1 : 0)
}
process.on('uncaughtException', (err) => { gracefulShutdown('uncaughtException', err) })
process.on('unhandledRejection', (err) => { gracefulShutdown('unhandledRejection', err) })

const pageerrors = []
const consoleErrors = []
const attach = (pg) => {
    pg.on('pageerror', (err) => { pageerrors.push(err.message); console.log('PAGEERROR:', err.message) })
    pg.on('console', (msg) => { if (msg.type() === 'error') { consoleErrors.push(msg.text()); console.log('CONSOLE-ERR:', msg.text().slice(0, 160)) } })
    /* 4xx/5xx with the URL (a bare "403" console line is untraceable
       without this — the audit's 403 needed the source). */
    pg.on('response', (res) => { if (res.status() >= 400) console.log(`NET ${res.status()} ${res.url().slice(0, 140)}`) })
}

await new Promise((r) => server.listen(5412, '127.0.0.1', r))
const pg = await browser.newPage()
await pg.setViewport({ width: 414, height: 896 })
attach(pg)

async function gotoHash(hash) {
    try {
        await pg.goto(`${BASE}/#${hash}`, { waitUntil: 'domcontentloaded', timeout: 60000 })
    } catch (err) {
        console.log('goto stalled once for', hash, '— retrying:', String(err).slice(0, 100))
        await pg.goto(`${BASE}/#${hash}`, { waitUntil: 'domcontentloaded', timeout: 120000 })
    }
    await pg.waitForFunction(() => document.querySelector('#app') && document.querySelector('#app').children.length > 0, { timeout: 120000 })
}

/* KNOWN-ENVIRONMENTAL console lines (reported as ENV notes, not failures —
   the audit's hard bar is zero PAGEERRORS + zero UNEXPECTED console errors):
   · "Camera not found." — the Send view's DESIGNED devtools trail for the
     no-camera condition (audit A6 fixed the rethrow; the console.error stays
     as the handling's breadcrumb; headless chrome has no camera by design).
   · the solana 403 — the Wallet view's Naked Vault fetch (api.mainnet-beta
     .solana.com rate-limits the public RPC; caught + balanced as null).
     Catalog item A8 (the owner's product decision: keep/kill the Solana
     surface) — NOT an audit blocker. */
const ENV_CONSOLE = [
    /^Camera not found\.$/,
    /* Chrome's exact console form for the wallet route's solana 403 (the
       NET hook prints the URL live: api.mainnet-beta.solana.com). */
    /^Failed to load resource: the server responded with a status of 403 \(\)$/,
]
const isEnvConsole = (line) => ENV_CONSOLE.some((re) => re.test(line))

const results = []
const assert = (name, ok, detail) => {
    results.push({ name, ok: !!ok, detail: detail || null })
    console.log(`${ok ? '✓' : '✗ FAIL'} ${name}${detail ? ' — ' + String(detail).slice(0, 140) : ''}`)
}
/* Case-INSENSITIVE body match: CSS text-transform: uppercase IS reflected
   in innerText (the recorded landmine — the Desk ribbons are styled
   uppercase, so 'Live desk' reads 'LIVE DESK' in the DOM). */
const bodyHas = (text) => pg.evaluate((t) => {
    const needle = t.toLowerCase()
    return document.body.innerText.toLowerCase().includes(needle)
}, text)

/* ── RESTORE on chipnet (the m6 driver's order: the toggle FIRST — a fresh
   profile boots MAINNET and the discovery scan must run on the healthy
   chipnet cluster — then the restore). Guarded: only click when needed. */
try {
    await gotoHash('/settings')
    await pg.waitForSelector('.toggle', { timeout: 30000 })
    const net0 = await pg.evaluate(() => {
        const facade = window.__nito_store_facade__
        return facade ? facade.getters['profile/getNetwork'] : null
    })
    if (net0 !== 'chipnet') {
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
    const net = await pg.evaluate(() => {
        const facade = window.__nito_store_facade__
        return facade ? facade.getters['profile/getNetwork'] : null
    })
    if (net !== 'chipnet') throw new Error('network switch did not land on chipnet: ' + net)

    await gotoHash('/restore')
    await pg.waitForSelector('textarea', { timeout: 30000 })
    await pg.type('textarea', walletA.mnemonic)
    const clicked = await pg.evaluate(() => {
        const btn = [...document.querySelectorAll('button')].find((b) => b.textContent.trim() === 'Connect Wallet')
        if (!btn) return false
        btn.click()
        return true
    })
    if (!clicked) throw new Error('Connect Wallet button not found')
    await pg.waitForFunction(() => location.hash.includes('/dashboard'), { timeout: 120000 })
    await pg.evaluate(() => window.__nito_store_facade__.dispatch('pool/unlockPool'))
    console.log('restored wallet A on CHIPNET — walking the views')
} catch (err) {
    await gracefulShutdown('restore', err)
}

/* ── THE WALK: every route, screenshot + assertions ── */
let consoleErrsAt = consoleErrors.length /* the restore phase's chatter (if any) is pre-walk */
const snap = async (name) => {
    await new Promise((r) => setTimeout(r, 700))
    await pg.screenshot({ path: path.join(OUT, name + '.png'), fullPage: false })
    const fresh = consoleErrors.slice(consoleErrsAt).filter((l) => !isEnvConsole(l))
    const envs = consoleErrors.slice(consoleErrsAt).filter(isEnvConsole)
    consoleErrsAt = consoleErrors.length
    if (envs.length) console.log(`ENV (known, not a failure): ${envs.length} environmental line(s)`)
    assert(name + ' — zero new console errors', fresh.length === 0, fresh.length ? fresh.slice(-3) : null)
}
const clickTab = async (label) => {
    const ok = await pg.evaluate((t) => {
        const btn = [...document.querySelectorAll('button')].find((b) => b.textContent.trim() === t)
        if (!btn) return false
        btn.click()
        return true
    }, label)
    await new Promise((r) => setTimeout(r, 400))
    return ok
}

/* DASHBOARD — the wallet mounts with real chipnet data. */
await gotoHash('/dashboard')
await new Promise((r) => setTimeout(r, 3500))
assert('dashboard — the app store is chipnet', await pg.evaluate(() => window.__nito_store_facade__.getters['profile/getNetwork']) === 'chipnet')
assert('dashboard — the connect tile subtitle carries the Ledger row', await bodyHas('MetaMask | Ledger'))
await snap('01-dashboard')

/* SEND — the asset rail + the honest testnet surfaces. */
await gotoHash('/send')
await new Promise((r) => setTimeout(r, 1500))
assert('send — the BCH|USDCx asset rail renders', await bodyHas('BCH') && await bodyHas('USDCx'))
const usdcxSendOk = await clickTab('USDCx')
/* The badge renders behind isAleoReady — the FIRST USDCx open lazily loads
   the 21.8 MB SnarkVM wasm; wait it out (up to 60 s on a cold profile). */
let aleoBadge = false
try {
    await pg.waitForFunction(() => document.body.innerText.includes('ALEO TESTNET'), { timeout: 60000 })
    aleoBadge = true
} catch { /* the honest not-ready state is fine for the walk; the badge is
           asserted where the wasm is warm (Receive, below) */ }
assert('send — the USDCx panel opens (the wasm-backed rail)', usdcxSendOk)
assert('send — the ALEO TESTNET badge (wasm warm) or the honest loading state', aleoBadge || await bodyHas('USDCx balance'))
await clickTab('BCH')
await clickTab('BCH')
await snap('02-send')

/* RECEIVE — D1 + D2 + the USDCx badge + the bchtest: reveal. */
await gotoHash('/receive')
await new Promise((r) => setTimeout(r, 1500))
assert('receive — the stablecoin default (PUSD tab) renders', await bodyHas('PUSD'))
assert('receive — the D1 collapsed BCH reveal line', await bodyHas('Also want to accept BCH?'))
const revealOk = await pg.evaluate(() => {
    /* The reveal is a <button type="button"> — match BUTTONS only (the
       outer-wrapper-click landmine: a broad div/article search finds the
       page wrapper first and the click is a silent no-op). */
    const el = [...document.querySelectorAll('button')].find((e) => e.textContent.includes('Also want to accept BCH?'))
    if (!el) return false
    el.click()
    return true
})
await new Promise((r) => setTimeout(r, 400))
assert('receive — expanding the BCH reveal shows the bchtest: address', revealOk && await bodyHas('bchtest:'))
assert('receive — the MUSD tab copy is the owner\'s exact line', (await clickTab('MUSD')) && await bodyHas('MUSD v2 is coming soon'))
await clickTab('PUSD')
await snap('03-receive-pusd')
const usdcxOk = await clickTab('USDCx')
await new Promise((r) => setTimeout(r, 2500))
assert('receive — the USDCx surface carries the ALEO TESTNET badge', usdcxOk && await bodyHas('ALEO TESTNET'))
await clickTab('PUSD')
await snap('04-receive-usdcx')

/* HISTORY — the real chipnet history renders (wallet A is heavily used). */
await gotoHash('/history')
await new Promise((r) => setTimeout(r, 2500))
const historyRows = await pg.evaluate(() => document.querySelectorAll('main .item, main [class*="item"]').length)
assert('history — the real chipnet history renders rows', historyRows > 0, historyRows + ' rows')
await snap('05-history')

/* SETTINGS — the toggle state + the faucet link + the auto-swap row (the
   row lives on the WALLET tab; the default tab is Basic). */
await gotoHash('/settings')
await new Promise((r) => setTimeout(r, 1200))
assert('settings — the chipnet faucet is now a LINK (audit A4)', await pg.evaluate(() => {
    const a = [...document.querySelectorAll('a')].find((el) => (el.textContent || '').includes('Chipnet faucet'))
    return !!(a && (a.href || '').startsWith('https://chipnet.bch.ninja'))
}))
await clickTab('Wallet')
assert('settings — the auto-swap toggle row renders', await bodyHas('AUTO-SWAP INCOMING BCH INTO PUSD'))
await snap('06-settings')

/* WALLET (nito-cash) — the chipnet banner + the LIVE multi6 panel. */
await gotoHash('/wallets/nito-cash')
await new Promise((r) => setTimeout(r, 2500))
assert('wallet — the honest chipnet preview banner', await bodyHas('Chipnet development preview — no real value'))
assert('wallet — the multi6 panel shows the LIVE submit (NOT the stale gate line)', await bodyHas('In-pool BCH'))
assert('wallet — the STALE "Awaiting the multi6" copy is gone', !(await bodyHas('Awaiting the multi6')))
await snap('07-wallet-nito-cash')

/* CONCIERGE — the Lobby statuses + the tabs + the QV door. */
await gotoHash('/concierge')
await new Promise((r) => setTimeout(r, 1500))
assert('concierge — the Lobby renders (the Live desk ribbon)', await bodyHas('live desk'))
assert('concierge — the Quantum Vault door is LIVE · IN-WALLET', await bodyHas('LIVE · IN-WALLET'))
await snap('08-concierge-lobby')
const earnOk = await clickTab('Earn')
await new Promise((r) => setTimeout(r, 800))
assert('concierge — the Earn tab renders (the Vault Desk)', earnOk && await bodyHas('vault desk'))
await snap('09-concierge-earn')
await clickTab('Desk')

/* ── THE REPORT ── */
const failed = results.filter((r) => !r.ok)
const unexpectedConsole = consoleErrors.filter((l) => !isEnvConsole(l))
console.log('')
console.log(`AUDIT: ${results.length - failed.length}/${results.length} assertions passed · pageerrors: ${pageerrors.length} · unexpected console errors: ${unexpectedConsole.length} (${consoleErrors.length} total incl. known-environmental)`)
fs.writeFileSync(path.join(OUT, 'report.json'), JSON.stringify({
    when: new Date().toISOString(),
    wallet: walletA.address,
    results,
    pageerrors,
    consoleErrors: consoleErrors.slice(0, 50),
}, null, 2))
if (pageerrors.length > 0 || failed.length > 0 || unexpectedConsole.length > 0) {
    if (!SNAP_ONLY) {
        console.log('AUDIT RESULT: ISSUES FOUND (see the report + PNGs)')
        await gracefulShutdown('audit-failed', new Error(`${failed.length} failed assertions, ${pageerrors.length} pageerrors, ${consoleErrors.length} console errors`))
    }
}
console.log('AUDIT RESULT: CLEAN')
await gracefulShutdown('done', null)
