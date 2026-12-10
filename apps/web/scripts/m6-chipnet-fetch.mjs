// scripts/m6-chipnet-fetch.mjs — fetch the live CHIPNET multi6 pool's full
// history (the program-locking scripthash) + save the raw hexes as the scan
// fixtures. Run from apps/web: node scripts/m6-chipnet-fetch.mjs
import tls from 'node:tls'
import { createHash } from 'node:crypto'
import { writeFileSync, mkdirSync } from 'node:fs'

const PROG_LOCK = 'aa20509f4d66b33a17334d70f6dab0c082d18ae39762c68c1be06ef04636f0704e8187'
const scripthash = createHash('sha256').update(Buffer.from(PROG_LOCK, 'hex')).digest().reverse().toString('hex')

const sock = tls.connect({ host: 'chipnet.bch.ninja', port: 50002, rejectUnauthorized: false })
await new Promise((res, rej) => { sock.once('secureConnect', res); sock.once('error', rej) })
let buf = ''
const pending = new Map()
let nextId = 1
sock.on('data', (d) => {
    buf += d.toString()
    let i
    while ((i = buf.indexOf('\n')) >= 0) { const line = buf.slice(0, i); buf = buf.slice(i + 1); try { const m = JSON.parse(line); if (pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id) } } catch { } }
})
const call = (method, params) => new Promise((res) => { const id = nextId++; pending.set(id, res); sock.write(JSON.stringify({ jsonrpc: '2.0', id, method, params }) + '\n') })

const history = (await call('blockchain.scripthash.get_history', [scripthash])).result
console.log('history entries:', history.length)
const out = { scripthash, history: history.map((h) => ({ tx_hash: h.tx_hash, height: h.height })), txs: {} }
for (const h of history) {
    const raw = (await call('blockchain.transaction.get', [h.tx_hash])).result
    out.txs[h.tx_hash] = raw
    console.log(`  ${h.tx_hash.slice(0, 16)}… h${h.height} ${raw.length / 2} B`)
}
mkdirSync('tests/fixtures/pool/multi6-chipnet', { recursive: true })
writeFileSync('tests/fixtures/pool/multi6-chipnet/pool-history.json', JSON.stringify(out, null, 1))
console.log('WROTE tests/fixtures/pool/multi6-chipnet/pool-history.json')
process.exit(0)
