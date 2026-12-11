// src/lib/wc2/relay.js
//
// WalletConnect v2 relay client — hand-rolled, zero new packages.
//
// Pinned against BOTH the spec and the deployed SDK:
//   • walletconnect-specs docs/specs/servers/relay/relay-server-rpc.md —
//     JSON-RPC 2.0 over wss: irn_publish { topic, message, ttl, tag },
//     irn_subscribe { topic } → id, irn_unsubscribe { id }, and the server
//     push irn_subscription { id, data: { topic, message } }; ids are
//     19-digit strings (13-digit epoch ms + 6-digit entropy);
//   • @walletconnect/utils@2.26.1 `formatRelayRpcUrl` — the connection URL
//     carries `auth` (the DID-JWT), `ua`, and `projectId` query params.
//
// The class is transport-injectable (a WebSocket implementation can be
// passed) so the protocol is testable in jsdom without a network — the same
// pattern as src/lib/nostr/relay.js. Messages are end-to-end encrypted
// envelopes (crypto.js) — the relay only ever sees ciphertext + topics.

import { generateAuthKeyPair, signJWT } from './crypto.js'

export const RELAY_STATES = Object.freeze(['closed', 'connecting', 'open', 'closing'])

/* The official public relay (a free WalletConnect Cloud projectId is
   required by the current relay infra — register at cloud.walletconnect.com;
   see the handoff open items). */
export const DEFAULT_RELAY_URL = 'wss://relay.walletconnect.com'

/* The default publish time-to-live (24h, the SDK's relay constant class). */
export const DEFAULT_TTL = 86400

/* Sign-protocol message tags (the SDK's tag constants for session traffic;
   1100 = pairing protocol, 1101 = session propose/extended payloads). */
export const TAG_PAIRING = 1100
export const TAG_SESSION = 1101

/* The DID-JWT audience the relay expects (relay-auth's aud claim). */
const RELAY_AUD = 'wss://relay.walletconnect.com'

/**
 * Build the relay wss URL with the auth/ua/projectId query params — mirrors
 * utils 2.26.1 formatRelayRpcUrl: `${base}?auth=…&ua=…&projectId=…`.
 */
export function relayRpcUrl({ baseUrl = DEFAULT_RELAY_URL, auth, ua, projectId }) {
    const [base, existingQuery] = baseUrl.split('?')
    const params = new URLSearchParams(existingQuery || '')
    if (auth) params.set('auth', auth)
    if (ua) params.set('ua', ua)
    if (projectId) params.set('projectId', projectId)
    return `${base}?${params}`
}

/**
 * A 19-digit JSON-RPC id: 13-digit epoch ms + 6-digit entropy (relay RPC
 * spec definition of `id`).
 */
function nextRpcId() {
    const epoch = `${Date.now()}`
    const entropy = `${Math.floor(Math.random() * 1000000)}`.padStart(6, '0')
    return `${epoch}${entropy}`
}

export class WcRelay {
    /**
     * @param {object} opts
     *   baseUrl          — the relay wss origin (DEFAULT_RELAY_URL).
     *   projectId        — WalletConnect Cloud project id (the official relay
     *                      requires one; see handoff).
     *   ua               — the user-agent string for the relay URL.
     *   authKeyPair      — an Ed25519 keypair (crypto.js generateAuthKeyPair)
     *                      for the DID-JWT `auth` param; generated if absent.
     *   authTtl          — the auth JWT ttl in seconds (default 1 day).
     *   WebSocketImpl    — injectable WebSocket (tests pass a mock).
     *   onMessage        — (topic, message) callback for subscribed traffic.
     *   onClose          — socket closed callback.
     */
    constructor({ baseUrl = DEFAULT_RELAY_URL, projectId, ua, authKeyPair, authTtl = 86400, WebSocketImpl, onMessage, onClose } = {}) {
        this.baseUrl = baseUrl
        this.projectId = projectId
        this.ua = ua
        this.authTtl = authTtl
        this.WebSocketImpl = WebSocketImpl || (typeof WebSocket !== 'undefined' ? WebSocket : null)
        this.onMessage = onMessage || (() => {})
        this.onClose = onClose || (() => {})

        /* Auth identity: lazily generated Ed25519 keypair (crypto.js). */
        this.authKeyPair = authKeyPair || null

        this.socket = null
        this.state = 'closed'
        this.pending = new Map() // rpc id → { resolve, reject }
        this.subscriptions = new Map() // topic → { id, listeners: Set }
        this.subscriptionIds = new Map() // server subscription id → topic
    }

    /**
     * The DID-JWT for the relay URL (relay-auth 1.1.0 signJWT with the relay
     * as audience). Generated lazily so the constructor stays side-effect
     * free for tests.
     */
    authJwt() {
        if (!this.authKeyPair) {
            this.authKeyPair = generateAuthKeyPair()
        }
        return signJWT('wc2-relay-client', RELAY_AUD, this.authTtl, this.authKeyPair)
    }

    /**
     * Open the relay socket. Idempotent (returns if already connected).
     */
    connect() {
        if (!this.WebSocketImpl) throw new Error('wc2 relay: no WebSocket implementation')
        if (this.socket) return this

        this.state = 'connecting'
        const url = relayRpcUrl({
            baseUrl: this.baseUrl,
            auth: this.authJwt(),
            ua: this.ua,
            projectId: this.projectId,
        })

        const socket = new this.WebSocketImpl(url)
        this.socket = socket

        socket.onopen = () => {
            this.state = 'open'
        }
        socket.onclose = () => {
            this.state = 'closed'
            this.socket = null
            this.onClose()
        }
        socket.onmessage = (event) => this.handleFrame(event.data)

        return this
    }

    /**
     * Handle one incoming JSON-RPC frame: responses resolve their pending
     * request; irn_subscription pushes route to topic subscribers.
     */
    handleFrame(data) {
        let frame
        try {
            frame = JSON.parse(data)
        } catch (err) {
            return
        }

        /* A response to one of our requests. */
        if (typeof frame.id === 'string' || typeof frame.id === 'number') {
            if (typeof frame.result !== 'undefined' || typeof frame.error !== 'undefined') {
                const pending = this.pending.get(`${frame.id}`)
                if (pending) {
                    this.pending.delete(`${frame.id}`)
                    if (frame.error) {
                        pending.reject(new Error(frame.error.message || 'wc2 relay: rpc error'))
                    } else {
                        pending.resolve(frame.result)
                    }
                }
                return
            }
        }

        /* A server push: irn_subscription { id, data: { topic, message } }. */
        if (frame.method === 'irn_subscription' && frame.params && frame.params.data) {
            const { topic, message } = frame.params.data
            const subscription = this.subscriptions.get(topic)
            if (subscription) {
                subscription.listeners.forEach((listener) => listener(message, topic))
                this.onMessage(topic, message)
            }
            /* Acknowledge per the JSON-RPC contract (result: true). */
            this.send({ jsonrpc: '2.0', id: frame.id, result: true })
        }
    }

    /**
     * Raw frame send (assumes an open socket).
     */
    send(frame) {
        if (!this.socket) throw new Error('wc2 relay: not connected')
        this.socket.send(JSON.stringify(frame))
    }

    /**
     * Issue a JSON-RPC request and resolve on its response.
     */
    request(method, params) {
        if (!this.socket) throw new Error('wc2 relay: not connected')

        const id = nextRpcId()
        const frame = { jsonrpc: '2.0', id, method, params }

        const promise = new Promise((resolve, reject) => {
            this.pending.set(id, { resolve, reject })
        })

        this.send(frame)
        return promise
    }

    /**
     * irn_publish — publish an (already encrypted) envelope on a topic.
     *   ttl — server-side cache duration in seconds (default 24h).
     *   tag — the protocol tag (TAG_PAIRING / TAG_SESSION).
     */
    publish(topic, message, { ttl = DEFAULT_TTL, tag = TAG_PAIRING } = {}) {
        return this.request('irn_publish', { topic, message, ttl, tag })
    }

    /**
     * irn_subscribe — subscribe to a topic; resolves with the server
     * subscription id. `listener(message, topic)` fires for each relayed
     * envelope on that topic.
     */
    async subscribe(topic, listener = () => {}) {
        const id = await this.request('irn_subscribe', { topic })

        let subscription = this.subscriptions.get(topic)
        if (!subscription) {
            subscription = { id, listeners: new Set() }
            this.subscriptions.set(topic, subscription)
            this.subscriptionIds.set(`${id}`, topic)
        }
        subscription.listeners.add(listener)

        return id
    }

    /**
     * irn_unsubscribe — drop one listener; when the last listener for the
     * topic goes away, the server subscription is cancelled too.
     */
    async unsubscribe(topic, listener) {
        const subscription = this.subscriptions.get(topic)
        if (!subscription) return false

        if (listener) subscription.listeners.delete(listener)
        if (!listener || subscription.listeners.size === 0) {
            this.subscriptions.delete(topic)
            this.subscriptionIds.delete(`${subscription.id}`)
            await this.request('irn_unsubscribe', { id: subscription.id })
        }
        return true
    }

    /**
     * Close the socket (pending requests reject).
     */
    close() {
        if (!this.socket) return
        this.state = 'closing'
        const socket = this.socket
        this.socket = null
        socket.close()
        this.state = 'closed'
        this.pending.forEach(({ reject }) => reject(new Error('wc2 relay: closed')))
        this.pending.clear()
    }
}
