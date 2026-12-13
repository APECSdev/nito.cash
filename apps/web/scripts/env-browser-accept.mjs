/* apps/web/scripts/env-browser-accept.mjs
 *
 * The WEB-PLATFORM ENVELOPE-POOL acceptance harness (dev-only) — the m6
 * driver's ENVELOPE fork: the same five-class panel, the same
 * cross-session-every-action discipline, against the ENVELOPE-REVISION
 * multi6 pool (chipnet-multi6-env, category a7c68a3c… — deployed + confirmed
 * 2026-12-15, block 372,625). THE ENVELOPE DIFFERENCE the fork pins:
 *
 *   · EVERY out-note rides the action tx itself (the float's input-6
 *     scriptSig packets) — delivery is ATOMIC; the m6Outbox is RETIRED
 *     (the E step asserts it stays EMPTY);
 *   · B RECEIVES BY SCAN: no recordNote import ever — B's fresh session
 *     trial-decrypts the E's packets from the chain (the `breceive` step
 *     replaces the old bimport);
 *   · THE DESTRUCTIVE-RESTORE (the `wipe` step): after the matrix, A's
 *     storage is WIPED — seed-only restore (the 24 words are the ONLY
 *     survivor) → the scan → EVERY note back. THE AUTOMATED RECOVERY the
 *     envelope exists for, proven live.
 *
 * The registry MUST be built with the chipnet-multi6-env entry FIRST among
 * the chipnet multi6 pools + `walletProverCompatible: true` (the LOCAL
 * acceptance flip; the flag is committed only after the full run passes).
 * Network access is REQUIRED (chipnet Fulcrum + prover.nito.cash).
 *
 * The wallets: the m6 acceptance pair (walletA = the actor, walletB = the E
 * recipient) — /Workspace/apecsdev/.secrets/multi6-acceptance-wallets.json.
 * The funding (all self-funded, OUR tPUSD 050b5934…): 1×DS (1,000 FT + 80k
 * sats) + 1×DE (500 FT + 80k sats) token UTXOs at walletA's address (the
 * mint key's send-tpusd.mjs) + the T's plain sats (the faucet, claimed
 * inline).
 *
 * Usage (from apps/web/, dist-vite built with the flip; CHROME_BIN = the VM's
 * portable Chrome):
 *   node scripts/env-browser-accept.mjs            # the full run (all)
 *   node scripts/env-browser-accept.mjs status     # dry-run: restore + funding check + the panel
 *   node scripts/env-browser-accept.mjs ds|de|t|e|u      # one action (a resumed run)
 *   node scripts/env-browser-accept.mjs breceive   # a B SESSION: B's scan decrypts the E's packets
 *   node scripts/env-browser-accept.mjs wipe       # A's DESTRUCTIVE-RESTORE: wipe → seed-only → every note back
 *   node scripts/env-browser-accept.mjs bcheck     # a B SESSION: prove the received notes RESUMED
 *   node scripts/env-browser-accept.mjs cross      # THE FULL RUN: ds → de → t → e → u → breceive →
 *                                                  # wipe → bcheck — each step its OWN Chrome
 *                                                  # session (launch → restore → action →
 *                                                  # GRACEFUL close), resuming from the
 *                                                  # persisted sealed notes every time.
 *
 * Exit 0 = every requested action broadcast + confirmed; 1 = an on-screen
 * error or a timeout (the error text + the last panel dump are printed).
 */
import puppeteer from 'puppeteer-core'
import { ElectrumClient } from '@electrum-cash/network'
import { createHash } from 'node:crypto'
import { spawnSync } from 'node:child_process'
import http from 'http'
import fs from 'fs'
import path from 'path'

const ROOT = path.resolve(process.cwd(), 'dist-vite')
const OUT = path.resolve(process.cwd(), 'scripts/.env-accept')
const PORT = Number(process.env.ACCEPT_PORT || 5412)
const BASE = process.env.ACCEPT_BASE || `http://127.0.0.1:${PORT}`

/* The acceptance wallets (OUTSIDE the repo — never committed). */
const WALLET_FILE = process.env.M6_WALLETS || '/Workspace/apecsdev/.secrets/multi6-acceptance-wallets.json'
if (!fs.existsSync(WALLET_FILE)) throw new Error('wallet file not found: ' + WALLET_FILE)
const { walletA, walletB } = JSON.parse(fs.readFileSync(WALLET_FILE, 'utf8'))
const MNEMONIC_A = walletA.mnemonic
const MNEMONIC_B = walletB.mnemonic
const ADDRESS_A = walletA.address

/* The deposit asset — READ FROM THE REGISTRY SOURCE (the single source of
 * truth: the ENVELOPE entry's depCategory — OUR self-minted tPUSD
 * 050b5934…, the same proven deposit asset as the chipnet-multi6 matrix).
 * M6_DEP overrides. */
const REGISTRY_SRC = path.resolve(process.cwd(), 'src/lib/pool/registry.js')
const readDepCategory = () => {
    if (process.env.M6_DEP) return process.env.M6_DEP
    const src = fs.readFileSync(REGISTRY_SRC, 'utf8')
    const i = src.indexOf("id: 'chipnet-multi6-env'")
    const m = src.slice(i, i + 4000).match(/depCategory: '([0-9a-f]{64})'/)
    if (!m) throw new Error('depCategory not found in the registry (chipnet-multi6-env)')
    return m[1]
}
const DEP = readDepCategory()
console.log('deposit asset (the registry depCategory) →', DEP.slice(0, 8) + '…' + DEP.slice(-4))
const FEE = 60000n
/* The T topup must cover BOTH later carves: E 60k + U 61k → 130k (the
 * sentinel rule refuses an over-carve wallet-side — size it honestly). */
const TOPUP = 130000n
const TOPUP_UTXO_MIN = FEE + TOPUP + 1000n /* 191k — one faucet claim */

/* The action amounts (the five-class matrix's funding shapes). */
const AMOUNTS = { ds: '1000', de: '500', t: TOPUP.toString(), e: '300', u: '300' }

const ACTION = (process.argv[2] || 'all').toLowerCase()
const SINGLE = ['ds', 'de', 't', 'e', 'u', 'status', 'breceive', 'wipe', 'bcheck'].includes(ACTION)
if (!SINGLE && !['all', 'cross'].includes(ACTION)) throw new Error('action must be all|cross|status|breceive|wipe|bcheck|ds|de|t|e|u')

const CLASS_BUTTON = {
    ds: 'Deposit · new asset',
    ds2: 'Deposit · new asset',
    t: 'Add BCH',
    e: 'Transfer',
    u: 'Unshield',
    de: 'Deposit · existing',
}
const RUN_LABEL = { ds: 'Run DS', ds2: 'Run DS', t: 'Run T', e: 'Run E', u: 'Run U', de: 'Run DE' }

/* The full acceptance sequence — the mission's five classes in the exact
 * order (DS spawns the category → DE grows its holdings → T tops the
 * sentinel → E transfers cross-wallet → U pays out publicly). */
const SEQUENCE = ['ds', 'de', 't', 'e', 'u']

/* ── CROSS MODE — the owner ruling 2026-12-11 ("we cannot expect the user
 *   to act in a single session — EVERY ACTION MUST BE ABLE TO RESUME IN A
 *   NEW SESSION"): the matrix as SEPARATE SESSIONS, one Chrome session per
 *   step, each resuming from the persisted sealed notes. This parent never
 *   launches Chrome itself — each child is a FULL session (launch → restore
 *   → action → GRACEFUL close, the shutdown hooks below) and APPENDS its
 *   result to the accumulated acceptance.json. */
if (ACTION === 'cross') {
    /* THE FULL ENVELOPE ACCEPTANCE, each step its own session (the owner's
       cross-session ruling, 2026-12-11): the five-class matrix ds, de, t,
       e, u — then the three PROOF legs: breceive (B's scan decrypts the E's
       packets from the chain — THE ENVELOPE DELIVERY), wipe (A's
       destructive-restore — seed-only, every note back — THE AUTOMATED
       RECOVERY), bcheck (B's received notes resume across a session break). */
    const seq = ['ds', 'de', 't', 'e', 'u', 'breceive', 'wipe', 'bcheck']
    for (let i = 0; i < seq.length; i++) {
        const step = seq[i]
        console.log(`\n══ cross: session ${i + 1}/${seq.length} — ${step.toUpperCase()} ══`)
        const r = spawnSync(process.execPath, [process.argv[1], step], {
            stdio: 'inherit',
            env: { ...process.env, M6_CROSS_CHILD: '1' },
        })
        if (r.status !== 0) {
            console.error(`\ncross: session ${step} FAILED (exit ${r.status}) — the accumulated acceptance.json holds every session that did land`)
            process.exit(r.status ?? 1)
        }
    }
    console.log('\n══ cross: ALL SESSIONS COMPLETE — every action resumed in a new session ══')
    process.exit(0)
}

/* Chipnet block time ~2.5 min in practice (the pool matrix's five actions
 * landed within 12 blocks); allow three. */
const CONFIRM_TIMEOUT_MS = 480000
const ELECTRUM_HOST = 'chipnet.bch.ninja'
const ELECTRUM_PORT = 50004

const mime = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.woff2': 'font/woff2', '.wasm': 'application/wasm' }
/* the staged proving assets live under OUT (PERSISTENT — dist-vite/ is
   WIPED by every vite build, which silently deleted the staged 150 MB zkey
   and forced a slow CDN re-fetch; measured live 2026-12-10). */
const STAGE_DIR = path.join(OUT, 'local-proving')
let server = null
if (!process.env.ACCEPT_BASE) server = http.createServer((req, res) => {
    /* a raw-'%' request URL (the app's asset fetches) makes
       decodeURIComponent throw URIError — measured live 2026-12-15:
       the breceive session died to exactly this. Fall back raw. */
    let p
    try { p = decodeURIComponent(req.url.split('?')[0]) } catch { p = req.url.split('?')[0] }
    if (p === '/' || p === '') p = '/index.html'
    let f = p.startsWith('/local-proving/') ? path.join(STAGE_DIR, p.slice('/local-proving/'.length)) : path.join(ROOT, p)
    if (!fs.existsSync(f) || fs.statSync(f).isDirectory()) f = path.join(ROOT, 'index.html')
    try {
        res.setHeader('Content-Type', mime[path.extname(f)] || 'application/octet-stream')
        /* CORS-open: the intercepted proving-asset fetches land here (the
           role2 harness's measured redirect rule). */
        res.setHeader('Access-Control-Allow-Origin', '*')
        fs.createReadStream(f).pipe(res)
    } catch {
        res.statusCode = 404
        res.end('nf')
    }
})
if (server) await new Promise((r) => server.listen(PORT, '127.0.0.1', r))
fs.mkdirSync(OUT, { recursive: true })

/* A PERSISTENT profile (.m6-accept/chrome-profile): the sealed note store
   MUST survive a crashed run — a fresh temp profile strands every note the
   demo just created (measured 2026-12-10: the DS's three notes were lost to
   a temp profile on the first demo attempt). */
/* A PERSISTENT profile (B is isolated via a browser context — the ctxB
   pattern; only pageA's realm persists). The sealed note store MUST survive
   a crashed run — a fresh temp profile strands every note the demo just
   created (measured 2026-12-10: the DS's three notes were lost to a temp
   profile on the first demo attempt). */
fs.mkdirSync(path.join(OUT, 'chrome-profile'), { recursive: true })
const browser = await puppeteer.launch({
    executablePath: process.env.CHROME_BIN || '/usr/bin/google-chrome',
    headless: 'new',
    userDataDir: path.join(OUT, 'chrome-profile'),
    args: ['--no-sandbox', '--disable-setuid-sandbox', '--disable-dev-shm-usage'],
})

/* ── THE GRACEFUL-CLOSE RULE (the owner ruling 2026-12-11) ──
   Chrome is NEVER killed externally again. ANY exit path — success, a
   failed step, a thrown error, a crashed ffmpeg — must reach
   browser.close() FIRST: a CDP Browser.close FLUSHES the profile's
   leveldb, so the persisted sealed notes survive. The old external
   `pkill -9` wiped the leveldb and silently destroyed the session's
   notes (measured 2026-12-10: a driver crash at the ffmpeg step orphaned
   Chrome; the pkill cleanup then erased the just-created notes). The
   normal end-of-run closes below cover the success paths; these hooks
   cover EVERY crash path (an uncaught top-level ESM error lands here —
   the process stays alive while the async close runs, because
   process.exit only fires inside the close). */
let browserB = null /* B's own persistent-profile instance (see the B block) */
let closing = false
const gracefulShutdown = async (label, err) => {
    if (err) console.error(`FATAL (${label}):`, err)
    if (closing) return
    closing = true
    try { await browser.close() } catch { /* already gone */ }
    if (browserB) { try { await browserB.close() } catch { /* already gone */ } }
    if (server) server.close()
    process.exit(err ? 1 : 0)
}
process.on('uncaughtException', (err) => { gracefulShutdown('uncaughtException', err) })
process.on('unhandledRejection', (err) => { gracefulShutdown('unhandledRejection', err) })

const logs = []
const attach = (pg, tag) => {
    pg.on('console', (msg) => { logs.push(`[${tag}] ` + msg.text()) })
    pg.on('pageerror', (err) => { logs.push(`[${tag}] PAGEERROR ` + err.message) })
    pg.on('response', (res) => { if (res.status() >= 400) console.log(`NET ${res.status()} ${res.url().slice(0, 120)}`) })
    pg.on('requestfailed', (req) => { console.log(`NETFAIL ${req.failure()?.errorText} ${req.url().slice(0, 120)}`) })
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
    /* 'domcontentloaded', NOT 'networkidle2': a booted wallet app holds
       open sockets + interval fetches forever, so networkidle NEVER settles
       (measured 2026-12-11: 2 of 4 cross runs stalled the full 180 s at a
       goto — once at B's first restore, once mid-A); the explicit #app-mount
       wait below is the real gate for everything the flow does next.
       ONE RETRY with a longer timeout: a navigation can HANG when the
       shared VM is loaded (measured: a 60 s domcontentloaded stall under
       load ~3 — the retry carried the same session through). */
    try {
        await pg.goto(`${BASE}/#${hash}`, { waitUntil: 'domcontentloaded', timeout: 60000 })
    } catch (err) {
        console.log('goto stalled once for', hash, '— retrying:', String(err).slice(0, 100))
        await pg.goto(`${BASE}/#${hash}`, { waitUntil: 'domcontentloaded', timeout: 120000 })
    }
    /* 120 s — the app boot stretches past 60 s when the VM is loaded
       (measured: the mount-wait died at 60 s under load 7.7 — a parallel
       vitest run on the shared box). */
    await pg.waitForFunction(() => document.querySelector('#app') && document.querySelector('#app').children.length > 0, { timeout: 120000 })
}

/* Restore + switch to chipnet (the role2 harness's restoreOn, verbatim). */
async function restoreOn(pg, mnemonic) {
    /* CHIPNET FIRST. A fresh profile/context boots MAINNET and the restore's
       discovery scan (scanBranch) runs on the CURRENT network — the mainnet
       Fulcrum sockets are the flaky leg (a B-restore timed out live on
       exactly this, 2026-12-10: ERR_SOCKET_NOT_CONNECTED on both imaginary
       servers through the whole 60 s dashboard wait). Switching before the
       restore makes the discovery scan CHIPNET — healthy, and the demo's
       actual network anyway. Guarded: only click when not already chipnet
       (the toggle is a dumb switch — a blind click toggles it OFF). */
    await gotoHash('/settings', pg)
    await pg.waitForSelector('.toggle', { timeout: 30000 })
    const net = await pg.evaluate(() => {
        const facade = window.__nito_store_facade__
        return facade ? facade.getters['profile/getNetwork'] : null
    })
    if (net !== 'chipnet') {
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
    if (network !== 'chipnet') throw new Error('network switch did not land on chipnet: ' + network)
    await gotoHash('/restore', pg)
    await pg.waitForSelector('textarea', { timeout: 30000 })
    await pg.type('textarea', mnemonic)
    await clickButton('Connect Wallet', pg)
    /* the restore triggers an app RELOAD — a waitForFunction bound to the
       pre-reload frame throws 'detached Frame' (measured live 2026-12-15:
       B's restore crashed the status run here). The retry re-binds to the
       NEW main frame; any other error propagates. */
    try {
        await pg.waitForFunction(() => location.hash.includes('/dashboard'), { timeout: 60000 })
    } catch (err) {
        if (!/detached/i.test(String(err))) throw err
        await pg.waitForFunction(() => location.hash.includes('/dashboard'), { timeout: 60000 })
    }

    /* Re-arm the note seal — pool/unlockPool no-ops at boot when no seed is
       persisted yet, and NOTHING re-dispatches it after a wallet restore: a
       fresh-profile restore leaves _sealKey null and EVERY reseal silently
       no-ops (measured 2026-12-10: three runs' notes were lost to exactly
       this — the boot unlock fires before the restore, the restore never
       re-fires it). The real app masks this (a persisted seed makes the boot
       unlock work); a fresh-install user hits it until a reload. */
    await pg.evaluate(() => window.__nito_store_facade__.dispatch('pool/unlockPool'))
}

/* The funding pre-checks (Electrum, page-free) — refuse to burn a 20 s proof
 * on a missing UTXO shape. */
async function electrum(fn) {
    const client = new ElectrumClient('nito.cash', '1.5', ELECTRUM_HOST, { port: ELECTRUM_PORT, encrypted: true })
    await client.connect()
    try {
        return await fn(client)
    } finally {
        await client.disconnect()
    }
}

const utxosOf = (client) => client.request('blockchain.address.listunspent', ADDRESS_A, 'include_tokens').then((u) => (Array.isArray(u) ? u : []))
const hasTokenUtxo = (utxos, amount) => utxos.some((u) => u.token_data && u.token_data.category === DEP && BigInt(u.token_data.amount) === BigInt(amount) && BigInt(u.value) >= FEE + 1000n)
const hasPlainUtxo = (utxos, minSats) => utxos.some((u) => !u.token_data && BigInt(u.value) >= minSats)

async function checkFunding(step) {
    const utxos = await electrum((c) => utxosOf(c))
    if (step === 'ds' || step === 'ds2') {
        /* TWO distinct 1,000-FT UTXOs must exist (the second DS needs the other). */
        /* the pre-check verifies at least ONE remains (the first DS spent the
           other); the hunt handles the rest. */
        const matching = utxos.filter((u) => u.token_data && u.token_data.category === DEP && BigInt(u.token_data.amount) === 1000n && BigInt(u.value) >= FEE + 1000n)
        if (matching.length < 1) throw new Error(`funding: no DS-shaped UTXO (1,000 FT exact of ${DEP.slice(0, 8)}… + sats) left at ${ADDRESS_A} — Hush's prep-tx must land first`)
    } else if (step === 'de') {
        if (!hasTokenUtxo(utxos, AMOUNTS.de)) throw new Error(`funding: no DE-shaped UTXO (${AMOUNTS.de} FT exact of ${DEP.slice(0, 8)}…) at ${ADDRESS_A}`)
    } else if (step === 't') {
        if (!hasPlainUtxo(utxos, TOPUP_UTXO_MIN)) throw new Error(`funding: no tokenless UTXO ≥ ${TOPUP_UTXO_MIN} sats at ${ADDRESS_A} — claim the faucet first (the harness claims inline in 'all')`)
    }
    /* e + u need no external funding (in-pool notes + the sentinel). */
}

/* The chipnet faucet (the PoW claim — scripts/faucet-claim.mjs inline). */
async function faucetClaim(sats) {
    const challenge = await (await fetch('https://chipnet.bch.ninja/api/challenge', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ address: ADDRESS_A, sats: String(sats) }),
    })).json()
    if (!challenge.payload || !challenge.target) throw new Error('faucet: no challenge: ' + JSON.stringify(challenge).slice(0, 120))
    console.log('faucet: challenge', challenge.id, '— solving the PoW…')
    let nonce = 0
    for (;;) {
        const hex = createHash('sha256').update(challenge.payload + ':' + nonce).digest('hex')
        if (BigInt('0x' + hex) <= BigInt('0x' + challenge.target)) break
        nonce += 1
    }
    const claim = await (await fetch('https://chipnet.bch.ninja/api/claim', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ id: challenge.id, nonce }),
    })).json()
    if (!claim.txid && !claim.success) throw new Error('faucet claim failed: ' + JSON.stringify(claim).slice(0, 200))
    console.log('faucet: claimed', String(sats), 'sats — txid', claim.txid || '(pending)')
    return claim.txid
}

/* The wait-confirmed poll (Electrum, page-free). */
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

/* ── the local-proving staging: the VM's throttled egress cannot fetch the
   150 MB zkey in-browser (~49 min measured on the role2 run) — stage the
   EXACT mirror assets locally (sha256-verified by the app's B4 pins) and
   intercept the Worker-mirror URLs onto the local static path. ── */
const STAGED_ASSETS = [
    ['pool-multi6_bls12381.wasm', `https://github.com/APECSdev/pusd-shielded-pool/releases/download/role2-proving-assets-multi6-bls12381-v1/pool-multi6_bls12381.wasm`],
    ['pool-multi6_bls_final.zkey', `https://github.com/APECSdev/pusd-shielded-pool/releases/download/role2-proving-assets-multi6-bls12381-v1/pool-multi6_bls_final.zkey`],
]
fs.mkdirSync(STAGE_DIR, { recursive: true })
for (const [name, url] of STAGED_ASSETS) {
    const f = path.join(STAGE_DIR, name)
    if (!fs.existsSync(f) || fs.statSync(f).size < 1000) {
        console.log('local-proving: fetching', name, '…')
        /* the CDN can STALL mid-body (undici's 5-min idle body timeout kills
           a slow 150 MB pull as TypeError: terminated — measured live
           2026-12-10); retry with a long total deadline instead. */
        let staged = false
        for (let attempt = 1; attempt <= 3 && !staged; attempt++) {
            try {
                const res = await fetch(url, { signal: AbortSignal.timeout(20 * 60 * 1000) })
                if (!res.ok) throw new Error('HTTP ' + res.status)
                fs.writeFileSync(f, Buffer.from(await res.arrayBuffer()))
                staged = true
            } catch (e) {
                console.log('local-proving: attempt', attempt, 'failed:', e.message)
                if (attempt === 3) throw new Error('cannot stage ' + name + ': ' + e.message)
            }
        }
        console.log('local-proving:', name, fs.statSync(f).size, 'B staged')
    }
}

/* ── THE VIDEO (demo mode): the raw CDP screencast → JPEG frames → ffmpeg.
   The VM's static ffmpeg 7.0.2 (~/apps/ffmpeg/ffmpeg — no root needed). ── */
const FFMPEG = process.env.FFMPEG_BIN || (process.env.HOME || '') + '/apps/ffmpeg/ffmpeg'
let recording = null

async function startRecording(pg, name) {
    const dir = path.join(OUT, 'frames-' + name)
    fs.rmSync(dir, { recursive: true, force: true })
    fs.mkdirSync(dir, { recursive: true })
    const cdp = await pg.target().createCDPSession()
    let n = 0
    cdp.on('Page.screencastFrame', async (frame) => {
        try {
            fs.writeFileSync(path.join(dir, String(n).padStart(5, '0') + '.jpg'), Buffer.from(frame.data, 'base64'))
            n += 1
            await cdp.send('Page.screencastFrameAck', { sessionId: frame.sessionId })
        } catch { /* the recording never breaks the run */ }
    })
    await cdp.send('Page.startScreencast', { format: 'jpeg', quality: 80, everyNthFrame: 1, maxWidth: 1024 })
    let stopped = false
    recording = {
        dir,
        stop: async () => {
            if (stopped) return
            stopped = true
            await new Promise((r) => setTimeout(r, 1200)) /* the last frames land */
            await cdp.send('Page.stopScreencast').catch(() => {})
            await cdp.detach().catch(() => {})
            await new Promise((r) => setTimeout(r, 300))
        },
        assemble: async () => {
            if (!fs.existsSync(path.join(dir, '00000.jpg'))) return null
            const out = path.join(OUT, `${name}.mp4`)
            fs.rmSync(out, { force: true })
            /* the screencast emits on-change frames; play at 8 fps — UI
               pacing reads naturally, the holds are stills. */
            const ok = spawnSync(FFMPEG, ['-y', '-framerate', '8', '-i', path.join(dir, '%05d.jpg'), '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-crf', '23', '-vf', "scale=trunc(iw/2)*2:trunc(ih/2)*2", out], { stdio: 'ignore' })
            if (ok.status !== 0) throw new Error('ffmpeg assembly failed (rc ' + ok.status + ')')
            console.log('video →', out)
            return out
        },
    }
    console.log('recording →', dir)
}

/* The on-video typing (real keyboard events, visible in the input). The
   form field CARRIES OVER between class switches — select-all + delete
   FIRST or the new value CONCATENATES with the previous class's amount
   (measured 2026-12-10: the T typed "130000" onto the DS's leftover "1000"
   → bchAmount 1000130000 → every T hunt correctly refused it). */
async function typeSlow(pg, selector, value, delayMs = 90) {
    await pg.click(selector)
    await pg.keyboard.down('Control')
    await pg.keyboard.press('KeyA')
    await pg.keyboard.up('Control')
    await pg.keyboard.press('Backspace')
    await pg.type(selector, String(value), { delay: delayMs })
}

/* A recorded hold (let the shot breathe). */
const hold = (ms) => new Promise((r) => setTimeout(r, ms))

/* ── page A: restore + verify the address + the multi6 panel ── */
/* A rides the browser's DEFAULT context — THE PERSISTENT PROFILE. The old
   ctxA (createBrowserContext) was EPHEMERAL: its storage partition died
   with the context at close, so NOTHING the acceptance sessions wrote ever
   reached the chrome-profile leveldb — the cross-session ruling's failure
   was exactly this (measured 2026-12-11: FOUR cross runs lost every DS's
   sealed notes to the ephemeral context; every session-2 boot resumed 0
   notes while the on-chain DSs confirmed; the demo's "persistence" was
   context-internal — a RELOAD keeps the context alive, a CLOSE does not). */
const pageA = await browser.newPage()
/* THE LS-SPY (the E-packet readback diagnosis): journal EVERY 'vuex' write
   — bytes + whether the sealed blob + the m6Outbox packets are inside —
   from the very first document load (evaluateOnNewDocument re-installs it on
   every navigation, so the journal spans the whole session realm). */
await pageA.evaluateOnNewDocument(() => {
    const orig = Storage.prototype.setItem
    Storage.prototype.setItem = function (k, v) {
        if (k === 'vuex' && typeof v === 'string') {
            let sealed = '?'
            let m6o = '?'
            try { const p = JSON.parse(v); sealed = !!(p.pool && p.pool.sealed); m6o = ((p.pool && p.pool.m6Outbox) || []).length } catch { /* keep ? */ }
            ;(window.__lsWrites = window.__lsWrites || []).push({ bytes: v.length, sealed, m6o })
        }
        return orig.call(this, k, v)
    }
})
attach(pageA, 'A')
await pageA.setViewport({ width: 1024, height: 900, deviceScaleFactor: 1 })
await pageA.setRequestInterception(true)
pageA.on('request', (req) => {
    const url = req.url()
    if (url.startsWith('https://prover.nito.cash/assets/')) {
        const name = url.split('/assets/')[1].split('?')[0]
        if (fs.existsSync(path.join(STAGE_DIR, name))) {
            req.continue({ url: `http://127.0.0.1:${PORT}/local-proving/${name}` })
            return
        }
    }
    req.continue()
})

console.log('A: restoring…')
/* THE CONSOLE CAPTURE — the app logs its internals densely (the store actions,
   the scan, the prover); a silent hang/throw shows here in seconds. */
const captureConsole = (pg, tag) => {
    pg.on('console', (msg) => {
        const t = String(msg.text())
        if (/^NET |NETFAIL|matomo|simpleanalytics|solana/.test(t)) return
        console.log('[' + tag + ']', t.slice(0, 220))
    })
    pg.on('pageerror', (e) => console.log('[' + tag + '] PAGEERROR:', String(e).slice(0, 300)))
}
captureConsole(pageA, 'A')
await restoreOn(pageA, MNEMONIC_A)

/* the durable notification/error spy (the toasts fade in 5-7 s; the 10 s poll
   can miss them — the b3 pattern). */
await pageA.evaluate(() => {
    const facade = window.__nito_store_facade__
    window.__notifs = []
    const orig = facade.dispatch.bind(facade)
    facade.dispatch = (type, payload, opts) => {
        if (type === 'system/displayNotification' || type === 'displayNotification') window.__notifs.push(String(payload))
        if (type === 'system/displayError' || type === 'displayError') window.__notifs.push('ERROR: ' + (payload?.message || payload))
        return orig(type, payload, opts)
    }
})

/* The restored wallet MUST be the funded one (the derivation guard). */
await gotoHash('/receive', pageA)
const shownAddress = await pageA.evaluate(() => {
    const facade = window.__nito_store_facade__
    return facade ? facade.getters['wallets/getAddresses']('BCH')[0]?.address : null
})
if (shownAddress !== ADDRESS_A) throw new Error(`A's restored address ${shownAddress} != the funded ${ADDRESS_A} — the derivation chain drifted`)
console.log('A: address verified →', ADDRESS_A)

await gotoHash('/wallets/nito-cash', pageA)
await pageA.waitForFunction(() => document.body.innerText.includes('In-pool BCH:'), { timeout: 90000 })
const gate = await pageA.evaluate(() => document.body.innerText.includes('Awaiting the multi6 browser acceptance'))
if (gate) throw new Error('the multi6 panel is GATED — build dist-vite with walletProverCompatible: true on chipnet-multi6-env, the env entry FIRST among the chipnet pools (the LOCAL acceptance flip)')
const panelPool = await pageA.evaluate(() => window.__nito_store_facade__.state.pool?.scanPoolId || null)
const shownPool = await pageA.evaluate(() => (document.body.innerText.match(/Chipnet multi6[^\\n]*/) || ['?'])[0])
console.log('A: the multi6 panel is live (the gate is open) — panel:', shownPool)

/* The resumption proof (the cross-session ruling): the boot unlockPool must
   have decrypted the PREVIOUS session(s)' notes — a session that cannot see
   its predecessor's notes is the exact failure the ruling forbids. */
const resumed = await pageA.evaluate(() => {
    const s = window.__nito_store_facade__.state.pool
    return { notes: (s.notes || []).length, unspent: (s.notes || []).filter((n) => !n.spent).length, sealed: !!s.sealed, leaves: (s.leaves || []).length }
})
console.log(`A: resumption — boot-unlocked ${resumed.notes} notes (${resumed.unspent} unspent), ${resumed.leaves} leaves, sealed blob ${resumed.sealed ? 'PRESENT' : 'none'}`)

/* ── B: restore + read the delivery point (the E recipient) ── */
/* B rides its OWN PERSISTENT profile (the cross-session ruling, item 4:
   B's RECEIVED notes must persist + re-unlock in B's NEXT session). The
   old browser-context realm was EPHEMERAL — its storage died with the
   context, so an imported note could never survive a session break. A
   separate userDataDir keeps A and B's localStorage strictly apart. */
fs.mkdirSync(path.join(OUT, 'chrome-profile-B'), { recursive: true })
browserB = await puppeteer.launch({
    executablePath: process.env.CHROME_BIN || '/usr/bin/google-chrome',
    headless: 'new',
    userDataDir: path.join(OUT, 'chrome-profile-B'),
    args: ['--no-sandbox', '--disable-setuid-sandbox', '--disable-dev-shm-usage'],
})
const pageB = await browserB.newPage()
attach(pageB, 'B')
await pageB.setViewport({ width: 1024, height: 900, deviceScaleFactor: 1 })
captureConsole(pageB, 'B')
console.log('B: restoring…')
await restoreOn(pageB, MNEMONIC_B)
await gotoHash('/wallets/nito-cash', pageB)
await pageB.waitForFunction(() => /^[0-9a-f]{64}$/m.test(document.body.innerText), { timeout: 90000 })
const bDp = await pageB.evaluate(() => {
    const m = document.body.innerText.match(/^[0-9a-f]{64}$/m)
    return m ? m[0] : null
})
if (!bDp) throw new Error('B delivery point did not render')
console.log('B delivery point →', bDp)
await pageB.screenshot({ path: path.join(OUT, 'B-panel.png') })

/* ── status (the dry-run): report funding + the panel, then exit. ── */
if (ACTION === 'status') {
    const utxos = await electrum((c) => utxosOf(c))
    const ds = utxos.filter((u) => u.token_data && u.token_data.category === DEP && BigInt(u.token_data.amount) === 1000n)
    const de = utxos.filter((u) => u.token_data && u.token_data.category === DEP && BigInt(u.token_data.amount) === BigInt(AMOUNTS.de))
    const plain = utxos.filter((u) => !u.token_data)
    console.log(`status: ${ds.length}/2 DS-shaped (1,000 FT exact), ${de.length}/1 DE-shaped (${AMOUNTS.de} FT), plain sats ${plain.map((u) => u.value).join(', ') || 'NONE'} (need one UTXO ≥ ${TOPUP_UTXO_MIN})`)
    const balances = await pageA.evaluate(() => ({
        bch: document.body.innerText.match(/In-pool BCH: (\d+)/)?.[1] || '0',
        notes: window.__nito_store_facade__.state.pool.notes.filter((n) => n.catHi !== undefined && !n.spent).length,
    }))
    console.log('status: A in-pool', JSON.stringify(balances))
    await pageA.screenshot({ path: path.join(OUT, 'status-A.png'), fullPage: true })
    await browser.close()
    if (browserB) await browserB.close()
    if (server) server.close()
    process.exit(0)
}

/* The accumulated run record (every cross child + the b-sessions APPEND —
   a single-action child would otherwise clobber the prior sessions). */
const appendAcceptance = (entry) => {
    const accPath = path.join(OUT, 'acceptance.json')
    let acc = { results: [], completedAt: new Date().toISOString() }
    if (fs.existsSync(accPath)) {
        try { acc = JSON.parse(fs.readFileSync(accPath, 'utf8')) } catch { /* corrupt — start fresh */ }
    }
    acc.results.push(entry)
    acc.completedAt = new Date().toISOString()
    fs.writeFileSync(accPath, JSON.stringify(acc, null, 2))
    console.log('results →', accPath)
}

/* ── breceive (a B SESSION): THE ENVELOPE DELIVERY PROOF — B restores
   seed-only in a FRESH session and RECEIVES BY SCAN: the panel's scan
   trial-decrypts the E's packets from the CONFIRMED action tx (no import,
   no out-of-band anything — the chain IS the delivery). B must hold the
   E's recipient note + the sealed blob must persist it. ── */
if (ACTION === 'breceive') {
    await gotoHash('/wallets/nito-cash', pageB)
    /* the scan warms on mount; give it the poll window */
    let bState = null
    const bDeadline = Date.now() + 180000
    while (Date.now() < bDeadline) {
        bState = await pageB.evaluate(() => {
            const s = window.__nito_store_facade__.state.pool
            return { notes: (s.notes || []).filter((n) => n.catHi !== undefined).length, sealed: !!s.sealed }
        })
        if (bState.notes > 0) break
        await new Promise((r) => setTimeout(r, 10000))
    }
    await pageB.screenshot({ path: path.join(OUT, 'B-after-receive.png'), fullPage: true })
    const bText = await pageB.evaluate(() => document.body.innerText)
    console.log('breceive: B in-pool line →', (bText.match(/In-pool BCH: \d+|[0-9,]+ FT [0-9a-f]{8}…/g) || []).join(' | '))
    if (!bState.notes) throw new Error('breceive: B decrypted NOTHING from the chain — the envelope delivery FAILED (no recordNote fallback exists by design)')
    if (!bState.sealed) throw new Error('breceive: B sealed blob missing after the scan-decrypt — the recovered note will NOT survive the session')
    console.log(`breceive: B holds ${bState.notes} note(s) recovered BY SCAN from the on-chain envelope — sealed blob PRESENT`)
    appendAcceptance({ step: 'breceive', bNotes: bState.notes, recoveredBy: 'scan-trial-decrypt' })
    await browser.close()
    await browserB.close()
    if (server) server.close()
    process.exit(0)
}

/* ── wipe (an A SESSION): THE DESTRUCTIVE-RESTORE — the automated recovery
   the envelope exists for. A's ENTIRE store is wiped (localStorage 'vuex' —
   the seed included), then A restores SEED-ONLY (the 24 words are the ONLY
   survivor) and the scan must bring EVERY note back: the recorded pre-wipe
   snapshot (env-pre-wipe.json, written by the matrix sessions) is the
   oracle — same count, same values, same spend-state. ── */
if (ACTION === 'wipe') {
    const snapFile = path.join(OUT, 'env-pre-wipe.json')
    if (!fs.existsSync(snapFile)) throw new Error('wipe: no env-pre-wipe.json — run the matrix first (the U step writes the snapshot)')
    const snap = JSON.parse(fs.readFileSync(snapFile, 'utf8'))
    console.log(`wipe: the pre-wipe snapshot — ${snap.notes.length} notes (${snap.values.join(', ')}), in-pool BCH ${snap.bch}`)

    /* 1. WIPE: everything — the store, the seed, the sealed blob, the notes. */
    const wiped = await pageA.evaluate(() => {
        const before = (localStorage.getItem('vuex') || '').length
        localStorage.removeItem('vuex')
        return { before, after: (localStorage.getItem('vuex') || '').length }
    })
    console.log(`wipe: 'vuex' removed (${wiped.before} B → ${wiped.after} B) — reloading into the EMPTY profile…`)
    await gotoHash('/splash', pageA)

    /* 2. SEED-ONLY RESTORE: the mnemonic through the REAL restore flow. */
    await restoreOn(pageA, MNEMONIC_A)
    await gotoHash('/wallets/nito-cash', pageA)
    await pageA.waitForFunction(() => document.body.innerText.includes('In-pool BCH:'), { timeout: 90000 })

    /* 3. THE SCAN MUST BRING EVERY NOTE BACK (the trial-decrypt recovery). */
    let restored = null
    const wDeadline = Date.now() + 240000
    while (Date.now() < wDeadline) {
        restored = await pageA.evaluate(() => {
            const s = window.__nito_store_facade__.state.pool
            const notes = (s.notes || []).filter((n) => n.catHi !== undefined || n.catLo !== undefined)
            return {
                count: notes.length,
                values: notes.map((n) => String(n.value)),
                spent: notes.map((n) => !!n.spent),
                bch: document.body.innerText.match(/In-pool BCH: (\d+)/)?.[1] || '0',
                sealed: !!s.sealed,
            }
        })
        if (restored.count >= snap.notes.length) break
        await new Promise((r) => setTimeout(r, 10000))
    }
    await pageA.screenshot({ path: path.join(OUT, 'A-after-wipe-restore.png'), fullPage: true })
    console.log(`wipe: restored — ${restored.count} notes (${restored.values.join(', ')}), in-pool BCH ${restored.bch}, sealed ${restored.sealed ? 'PRESENT' : 'none'}`)

    /* 4. THE ORACLE: same notes, same values, same spend-state. */
    const wantVals = [...snap.values].sort().join(',')
    const gotVals = [...restored.values].sort().join(',')
    if (gotVals !== wantVals) throw new Error(`wipe: the restored note set differs — want [${wantVals}], got [${gotVals}]`)
    const wantSpent = [...snap.spent].sort().join(',')
    const gotSpent = [...restored.spent].sort().join(',')
    if (gotSpent !== wantSpent) throw new Error(`wipe: the restored spend-state differs — want [${wantSpent}], got [${gotSpent}]`)
    if (!restored.sealed) throw new Error('wipe: the sealed blob did not re-form — the restored notes will NOT survive the next session')
    console.log('wipe: THE DESTRUCTIVE-RESTORE PASSED — seed-only recovery returned EVERY note (values + spend-state exact)')
    appendAcceptance({ step: 'wipe', restored: restored.count, values: restored.values, bch: restored.bch, oracle: 'exact' })
    await browser.close()
    if (browserB) await browserB.close()
    if (server) server.close()
    process.exit(0)
}

/* ── bcheck (a B SESSION): prove B's RECEIVED notes RESUMED across a
   session break — the boot unlock decrypts them (item 4, second half). ── */
if (ACTION === 'bcheck') {
    await gotoHash('/wallets/nito-cash', pageB)
    const bState = await pageB.evaluate(() => {
        const s = window.__nito_store_facade__.state.pool
        return { notes: (s.notes || []).length, unspent: (s.notes || []).filter((n) => !n.spent).length, sealed: !!s.sealed }
    })
    console.log(`bcheck: B resumption — ${bState.notes} notes (${bState.unspent} unspent), sealed blob ${bState.sealed ? 'PRESENT' : 'NONE'}`)
    if (!bState.notes || !bState.sealed) throw new Error('bcheck: B did NOT resume its received notes across sessions — the cross-session receive FAILED')
    await pageB.screenshot({ path: path.join(OUT, 'B-bcheck.png'), fullPage: true })
    appendAcceptance({ step: 'bcheck', bNotes: bState.notes, unspent: bState.unspent })
    await browser.close()
    await browserB.close()
    if (server) server.close()
    process.exit(0)
}

/* ── the faucet (before the T — one claim covers the topup + both carve
   reserves; skipped if a big-enough plain UTXO already exists). ── */
const steps = ACTION === 'all' ? SEQUENCE : [ACTION]
if (steps.includes('t')) {
    const utxos = await electrum((c) => utxosOf(c))
    if (!hasPlainUtxo(utxos, TOPUP_UTXO_MIN)) {
        await faucetClaim(TOPUP_UTXO_MIN + 9000n)
        console.log('faucet: waiting for the claim to confirm…')
        /* the claim needs to be confirmed before it is spendable — poll the
           UTXO set until it appears (the faucet broadcast is usually
           instant; the confirmation is what we wait for). */
        const start = Date.now()
        while (Date.now() - start < CONFIRM_TIMEOUT_MS) {
            await new Promise((r) => setTimeout(r, 15000))
            const now = await electrum((c) => utxosOf(c))
            if (hasPlainUtxo(now, TOPUP_UTXO_MIN)) break
        }
    }
}

/* ── the class runner ── */
const setInput = (pg, selector, value) => pg.evaluate((sel, val) => {
    const el = document.querySelector(sel)
    if (!el) throw new Error('input not found: ' + sel)
    const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set
    setter.call(el, String(val))
    el.dispatchEvent(new Event('input', { bubbles: true }))
}, selector, value)

async function runStep(step, recipientDp, demo = false) {
    console.log(`\n── ${step.toUpperCase()} — pre-checks…`)
    await checkFunding(step)
    console.log(`${step}: funding OK`)

    /* the in-pool state must reflect every CONFIRMED predecessor before the
       next action (the store's fresh scan reads the tip) — AND the full
       reload rebuilds the page's electrum cluster (the sockets idle through
       each multi-minute confirm wait; a zombie socket hangs the next submit's
       scan forever — the reload is not cosmetic, it is the socket reset). */
    await gotoHash('/wallets/nito-cash', pageA)
    await pageA.waitForFunction(() => [...document.querySelectorAll('button')].some((b) => b.textContent.trim() === 'Deposit · new asset'), { timeout: 60000 })

    await clickButton(CLASS_BUTTON[step], pageA)
    const placeholder = step === 't' ? 'e.g. 50000' : 'e.g. 125'
    await pageA.waitForSelector(`input[placeholder="${placeholder}"]`, { timeout: 15000 })
    if (demo) {
        await hold(1200)
        await typeSlow(pageA, `input[placeholder="${placeholder}"]`, AMOUNTS[step])
        if (step === 'e') {
            await pageA.waitForSelector('input[placeholder="64 hex characters"]', { timeout: 15000 })
            await typeSlow(pageA, 'input[placeholder="64 hex characters"]', recipientDp, 25)
        }
    } else {
        await setInput(pageA, `input[placeholder="${placeholder}"]`, AMOUNTS[step])
        if (step === 'e') {
            await pageA.waitForSelector('input[placeholder="64 hex characters"]', { timeout: 15000 })
            await setInput(pageA, 'input[placeholder="64 hex characters"]', recipientDp)
        }
    }
    if (demo) await hold(1500)
    await pageA.screenshot({ path: path.join(OUT, `${step}-form.png`) })
    if (demo) await hold(1000)
    await clickButton(RUN_LABEL[step], pageA)
    console.log(`${step}: submitted ${AMOUNTS[step]}${step === 'e' ? ' → ' + recipientDp.slice(0, 16) + '…' : step === 't' ? ' sats' : ' FT'} — proving (~20 s + the VM gate)…`)

    /* the poll: the stage rail ('proving — …' → 'building' → 'gating' →
       'broadcasting') → the result line or the error. */
    const deadline = Date.now() + 900000
    let lastStage = ''
    let txid = null
    while (Date.now() < deadline && !txid) {
        await new Promise((r) => setTimeout(r, 10000))
        const probe = await pageA.evaluate(() => {
            const text = document.body.innerText
            const m = text.match(/Broadcast — txid ([0-9a-f]{64})/)
            const stage = (text.match(/^(proving|building|gating|broadcasting|done)[^\n]*/m) || [])[0] || ''
            const error = /multi6[^\n]*(exceeds|exceeded|not found|no wallet UTXO|no [0-9a-f]{8}… holdings|top up first)[^\n]*/i.test(text)
                ? (text.match(/multi6[^\n]*/i) || [''])[0]
                : (window.__notifs || []).some((n) => n.startsWith('ERROR:'))
                    ? (window.__notifs || []).filter((n) => n.startsWith('ERROR:')).slice(-1)[0]
                    : /In-pool BCH/.test(text) === false ? 'PANEL-VANISHED' : null
            return { txid: m ? m[1] : null, stage, error }
        })
        if (probe.stage && probe.stage !== lastStage) {
            console.log(`  [${Math.round((deadline - Date.now() > 0 ? (900000 - (deadline - Date.now())) : 900000) / 1000)}s] ${probe.stage}`)
            lastStage = probe.stage
        }
        if (probe.error) {
            await pageA.screenshot({ path: path.join(OUT, `${step}-ERROR.png`), fullPage: true })
            throw new Error(`${step} failed on-screen: ${probe.error}`)
        }
        txid = probe.txid
    }
    if (!txid) {
        await pageA.screenshot({ path: path.join(OUT, `${step}-TIMEOUT.png`), fullPage: true })
        throw new Error(`${step}: no broadcast within 15 min (last stage: ${lastStage})`)
    }
    console.log(`${step}: BROADCAST — ${txid}`)
    await pageA.screenshot({ path: path.join(OUT, `${step}-result.png`), fullPage: true })
    if (demo) await hold(6000)

    const height = await waitConfirmed(txid)
    console.log(`${step}: CONFIRMED at block ${height}`)
    return { step, txid, height }
}

const results = []
const demo = ACTION === 'demo'
/* resumed single runs record too (M6_VIDEO=1) — the segments stitch into the
   full demo (ffmpeg concat in sequence: ds → t → e → u). */
const videoName = demo ? 'm6-demo' : (process.env.M6_VIDEO ? ACTION : null)
if (videoName) {
    console.log('\n▶ RECORDING —', videoName)
    await startRecording(pageA, 'frames-' + videoName)
    await hold(4000) /* the opening shot: the wallet + the multi6 panel */
}
for (const step of steps) {
    results.push(await runStep(step, step === 'e' ? bDp : '', demo))

    /* THE ENVELOPE RETIREMENT PIN: the m6Outbox stays EMPTY — every
       recipient note rode the action tx itself (the float's input-6 packets).
       The old out-of-band export/deliver block is GONE by design; B's
       breceive session decrypts the packets from the chain. */
    if (step === 'e') {
        const outboxJson = await pageA.evaluate(() => JSON.stringify(window.__nito_store_facade__.state.pool.m6Outbox || []))
        const outbox = JSON.parse(outboxJson)
        if (outbox.length !== 0) throw new Error(`E: the m6Outbox should be RETIRED (empty) under the envelope — found ${outbox.length} packet(s) (the out-of-band export is dead by design)`)
        console.log('E: m6Outbox EMPTY \u2713 — the recipient note rode the action tx (delivery ATOMIC; B receives by scan)')
    }

    /* THE PRE-WIPE SNAPSHOT (the destructive-restore oracle) — written after
       the LAST matrix class so the wipe step has the exact expected set. */
    if (step === 'u') {
        const snap = await pageA.evaluate(() => {
            const s = window.__nito_store_facade__.state.pool
            const notes = (s.notes || []).filter((n) => n.catHi !== undefined || n.catLo !== undefined)
            return {
                notes: notes.map((n) => ({ value: String(n.value), spent: !!n.spent })),
                values: notes.map((n) => String(n.value)),
                spent: notes.map((n) => !!n.spent),
                bch: document.body.innerText.match(/In-pool BCH: (\d+)/)?.[1] || '0',
            }
        })
        fs.writeFileSync(path.join(OUT, 'env-pre-wipe.json'), JSON.stringify(snap, null, 2))
        console.log(`U: the pre-wipe snapshot — ${snap.values.length} notes (${snap.values.join(', ')}), in-pool BCH ${snap.bch} → env-pre-wipe.json`)
    }
}

if (recording) {
    /* the closing shot: the panel's updated state — the carved BCH, the
       remaining FT, the txids on screen. */
    await hold(2000)
    const finalBalances = await pageA.evaluate(() => document.body.innerText.match(/In-pool BCH: \d+|\d+ FT [0-9a-f]{8}…/g)?.join(' | ') || '')
    console.log('final balances →', finalBalances)
    await hold(demo ? 8000 : 5000)
    await recording.stop()
    await recording.assemble()
}

console.log('\n══ THE MULTI6 ACCEPTANCE RUN ══')
for (const r of results) console.log(`${r.step.toUpperCase()}: ${r.txid} @ block ${r.height}`)
/* CROSS children APPEND their session's result to the accumulated run
   record (the appendAcceptance helper); all/demo modes REPLACE it (a fresh
   full run resets the record). */
if (process.env.M6_CROSS_CHILD === '1') {
    for (const r of results) appendAcceptance(r)
} else {
    fs.writeFileSync(path.join(OUT, 'acceptance.json'), JSON.stringify({ results, completedAt: new Date().toISOString() }, null, 2))
    console.log('results →', path.join(OUT, 'acceptance.json'))
}

/* The session-end persistence dump (the cross-session diagnosis): what the
   A profile ACTUALLY holds just before the graceful close — brackets the
   loss between reseal (async readback) → THIS → the next session's boot
   resumption line. */
try {
    const endDump = await pageA.evaluate(() => {
        let p = null
        try { p = JSON.parse(localStorage.getItem('vuex') || '{}') } catch { /* unreadable */ }
        const s = window.__nito_store_facade__.state.pool
        return {
            memSealed: !!s.sealed,
            memNotes: (s.notes || []).length,
            lsSealed: !!(p && p.pool && p.pool.sealed),
            lsSealedBytes: p && p.pool && p.pool.sealed ? JSON.stringify(p.pool.sealed).length : 0,
            vuexBytes: (localStorage.getItem('vuex') || '').length,
            lsM6o: p && p.pool ? ((p.pool.m6Outbox || []).length) : -1,
            memM6o: (s.m6Outbox || []).length,
            writes: (window.__lsWrites || []).slice(-12),
        }
    })
    console.log('session-end persistence →', JSON.stringify(endDump))
} catch (e) { console.log('session-end dump failed:', String(e)) }

await browser.close()
if (browserB) await browserB.close()
if (server) server.close()
process.exit(0)
