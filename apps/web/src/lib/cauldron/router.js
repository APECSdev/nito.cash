// apps/web/src/lib/cauldron/router.js
//
// The Cauldron Router WebSocket client — the official quote + swap-builder
// surface (docs.riftenlabs.com/router/): "a low-latency WebSocket service
// for the Cauldron BCH DEX. It tracks Cauldron and delegation pools in real
// time, serves live quotes, and builds unsigned swap transactions".
//
// VERIFIED LIVE 2026-12-12 (host node, native WebSocket, IPv4):
//   wss://router.riften.net/v1/route  ->  route.quote {sell:"bch",
//   buy:<PUSD category>, amount:"100000", side:"buy"}  returned a REAL
//   48-pool routed quote (input_amount 547449763 sats, pre/post prices,
//   fill). The Router is BETA (their words): methods/shapes may change.
//
// THE WIRE (Electrum-style JSON-RPC over ONE socket — pinned from the docs):
// - request : {"id":1,"method":"route.quote","params":{…}}          (one per text frame)
// - reply   : {"id":1,"result":{…}} | {"id":1,"error":{"code","message"}}
// - push    : {"method":"route.update"|"tx.update","params":{…}}    (NO id field)
// - amounts : INTEGER STRINGS in base units (sats / smallest token unit)
// - assets : "bch" (case-insensitive) | a 64-hex CashToken category
// - categories/txids : 32-byte hex in DISPLAY order
// - limits : 1024 concurrent conns, 32 per address, 5-MIN idle timeout,
//   1 MiB max inbound frame
//
// SECURITY MODEL: the Router BUILDS but never signs — tx.build returns
// unsigned_tx_hex + source_outputs (index-aligned prevouts, the
// WizardConnect whole-tx signing aids) + inputs_to_sign (OUR funding
// inputs only; the pool covenant scriptSigs come PREFILLED and must never
// be reordered or replaced). Their own docs mandate what our architecture
// demands anyway: "verify and sign it in the wallet" — see verify.js, the
// gate every build passes BEFORE any signature is applied.
//
// The client is transport-injectable for the specs (MockWebSocket) and
// deliberately short-lived per operation: connect -> quote/build/broadcast
// -> close. Nothing persists, nothing is keyed, no state crosses sessions.

/* The live Router endpoint (verified 2026-12-12). */
export const ROUTER_URL = 'wss://router.riften.net/v1/route'

/* The documented 5-minute idle timeout — every request resets it; we keep
   each connection's lifetime well inside one user action. */
export const ROUTER_IDLE_TIMEOUT_MS = 5 * 60 * 1000

/* The Router's own request timeout guard (a quote/build must answer fast —
   the service is "low-latency"; anything slower is a failed swap). */
const DEFAULT_REQUEST_TIMEOUT_MS = 20000

/**
 * The Cauldron Router JSON-RPC client (the src/lib/nostr/relay.js pattern:
 * a per-id pending map over a single socket, notifications routed aside).
 */
export class CauldronRouter {
    /**
     * @param {object} [options]
     * @param {string} [options.url]               - the wss endpoint.
     * @param {Function} [options.WebSocketImpl]    - the WebSocket constructor
     *        (the specs inject a mock; the app uses the global).
     * @param {number} [options.requestTimeoutMs]   - per-request deadline.
     */
    constructor({ url = ROUTER_URL, WebSocketImpl, requestTimeoutMs = DEFAULT_REQUEST_TIMEOUT_MS } = {}) {
        this.url = url
        this.requestTimeoutMs = requestTimeoutMs
        this._WebSocketImpl = WebSocketImpl || (typeof WebSocket !== 'undefined' ? WebSocket : undefined)
        if (!this._WebSocketImpl) {
            throw new Error('cauldron router: no WebSocket implementation available')
        }

        this._socket = null
        this._connectPromise = null
        this._pending = new Map() // id -> { resolve, reject, timer }
        this._nextId = 1
        this._closed = false

        /* Server-pushed subscription updates (route.update / tx.update).
           Assignable: router.onNotification = (msg) => … */
        this.onNotification = null
    }

    /* Open (or reuse) the single socket. Idempotent while open. */
    _connect() {
        if (this._socket && this._socket.readyState === this._WebSocketImpl.OPEN) {
            return Promise.resolve()
        }
        if (this._connectPromise) {
            return this._connectPromise
        }
        if (this._closed) {
            return Promise.reject(new Error('cauldron router: closed'))
        }

        this._connectPromise = new Promise((resolve, reject) => {
            let settled = false
            const socket = new this._WebSocketImpl(this.url)
            this._socket = socket

            socket.onopen = () => {
                settled = true
                resolve()
            }
            socket.onerror = (event) => {
                const error = new Error(`cauldron router: socket error (${event?.message || 'unknown'})`)
                if (!settled) {
                    settled = true
                    this._connectPromise = null
                    reject(error)
                }
                this._failAll(error)
            }
            socket.onclose = () => {
                this._connectPromise = null
                this._socket = null
                this._failAll(new Error('cauldron router: socket closed'))
            }
            socket.onmessage = (event) => {
                this._onMessage(event)
            }
        })
        return this._connectPromise
    }

    /* Route one frame: a reply resolves its pending request; a
       server-pushed notification (no id) goes to onNotification. */
    _onMessage(event) {
        let message
        try {
            message = JSON.parse(typeof event.data === 'string' ? event.data : String(event.data))
        } catch (error) {
            return // a malformed frame never resolves or breaks a pending
        }
        if (message === null || typeof message !== 'object') {
            return
        }

        if (message.id !== undefined && message.id !== null) {
            const pending = this._pending.get(message.id)
            if (!pending) {
                return
            }
            this._pending.delete(message.id)
            clearTimeout(pending.timer)
            if (message.error) {
                pending.reject(new Error(`cauldron router: ${message.error.code || 'error'}: ${message.error.message || 'unknown'}`))
            } else {
                pending.resolve(message.result)
            }
            return
        }

        /* A server push (route.update / tx.update). */
        if (typeof this.onNotification === 'function') {
            this.onNotification(message)
        }
    }

    /* Reject every in-flight request (socket death). */
    _failAll(error) {
        for (const [, pending] of this._pending) {
            clearTimeout(pending.timer)
            pending.reject(error)
        }
        this._pending.clear()
    }

    /**
     * Send one JSON-RPC request and await its reply.
     * @param {string} method
     * @param {object} [params]
     * @returns {Promise<any>} the reply's `result`.
     */
    async request(method, params) {
        await this._connect()
        if (this._closed) {
            throw new Error('cauldron router: closed')
        }

        const id = this._nextId
        this._nextId += 1

        return new Promise((resolve, reject) => {
            const timer = setTimeout(() => {
                this._pending.delete(id)
                reject(new Error(`cauldron router: ${method} timed out`))
            }, this.requestTimeoutMs)

            this._pending.set(id, { resolve, reject, timer })
            this._socket.send(JSON.stringify({ id, method, ...(params !== undefined ? { params } : {}) }))
        })
    }

    /**
     * Price a trade (route.quote — the LIVE-verified method).
     * @param {object} quote
     * @param {string} quote.sell      - "bch" | 64-hex category.
     * @param {string} quote.buy       - "bch" | 64-hex category.
     * @param {string} quote.amount    - integer string, base units of `side`'s asset.
     * @param {string} quote.side      - "sell": pools take at most `amount` of the
     *                                   sold asset; "buy": a build delivers at
     *                                   least `amount` of the bought asset.
     * @returns {Promise<{kind,input_amount,input_is_bch,output_amount,output_is_bch,market_pre_price,market_post_price,use_fee_sats,pools,fill:{side,requested,filled}}>}
     */
    routeQuote({ sell, buy, amount, side }) {
        return this.request('route.quote', { sell, buy, amount, side })
    }

    /**
     * Build the UNSIGNED swap transaction (tx.build). The Router re-routes
     * against the current pool state; a build can go stale before broadcast
     * (a pool/carrier spent first) — on a broadcast failure the caller
     * rebuilds fresh.
     * @param {object} build
     * @param {string} build.sell / build.buy / build.amount / build.side - as in routeQuote.
     * @param {Array<{txid,vout,value,script_hex,unlocking_script_size?,token?}>} build.funding
     *        OUR UTXOs (1–500): {txid (display hex), vout, value (integer
     *        string sats), script_hex (the bare locking script), token?
     *        {category, amount} for token-bearing coins}. A P2PKH funding
     *        output needs no unlocking_script_size (the fee prices our exact
     *        100-byte Schnorr unlock); anything else must declare it.
     * @param {string} build.receiveAddr - CashAddr for the bought asset / token change.
     * @param {string} build.changeAddr  - CashAddr for BCH change / token->BCH proceeds.
     * @param {string} [build.minOutput] - slippage floor (side:"sell" only).
     * @returns {Promise<{unsigned_tx_hex,source_outputs,inputs_to_sign,expected_output,fee_sats,fee_token_amount,affiliate_fee_sats,affiliate_fee_token_amount,fee_token_category,miner_fee_sats,use_fee_sats,route}>}
     */
    txBuild({ sell, buy, amount, side, funding, receiveAddr, changeAddr, minOutput }) {
        return this.request('tx.build', {
            sell,
            buy,
            amount,
            side,
            funding,
            receive_addr: receiveAddr,
            change_addr: changeAddr,
            ...(minOutput !== undefined ? { min_output: minOutput } : {}),
        })
    }

    /**
     * Relay a SIGNED transaction on the same socket (tx.broadcast).
     * @param {string} signedTxHex - the signed raw transaction.
     * @returns {Promise<{txid:string}>}
     */
    txBroadcast(signedTxHex) {
        return this.request('tx.broadcast', { tx: signedTxHex })
    }

    /* Close the socket (in-flight requests fail). */
    close() {
        this._closed = true
        this._failAll(new Error('cauldron router: closed'))
        if (this._socket) {
            try {
                this._socket.close()
            } catch (error) {
                /* already dead — nothing to do */
            }
            this._socket = null
        }
    }
}
