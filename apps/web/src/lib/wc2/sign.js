// src/lib/wc2/sign.js
//
// WalletConnect v2 Sign-client, dApp side — hand-rolled, zero new packages.
//
// Pinned against walletconnect-specs docs/specs/clients/sign/:
//   • session-proposal.md — the flow: the dApp publishes wc_sessionPropose
//     (publicKey X + requiredNamespaces) on the PAIRING topic; the wallet
//     responds with its responder publicKey Y; the session symmetric key is
//     derived from X/Y (X25519 + HKDF), the session topic is its sha-256,
//     the wallet settles wc_sessionSettle on the session topic, and the dApp
//     ACKs.
//   • rpc-methods.md — the wire shapes + IRN ttl/tag per method:
//       wc_sessionPropose  ttl 300  tag 1100 → response tag 1101 / reject 1120
//       wc_sessionSettle   ttl 300  tag 1102 → response tag 1103
//       wc_sessionRequest  ttl 300  tag 1108 → response tag 1109
//       wc_sessionPing     ttl 30   tag 1114 → response tag 1115
//       wc_sessionDelete   ttl 86400 tag 1112 → response tag 1113
//
// All peer traffic arrives as chacha20poly1305 envelopes (crypto.js) on the
// subscribed topics — the relay only ever carries ciphertext. Inner frames
// are JSON-RPC 2.0 (id-correlated like the relay layer).

import {
    TYPE_0,
    decrypt, deriveSymKey, encrypt, generateKeyPair, hashKey,
} from './crypto.js'
import { createPairing } from './pairing.js'

/* IRN ttl + tag constants (rpc-methods.md). */
export const IRN = Object.freeze({
    PROPOSE: { ttl: 300, tag: 1100 },
    PROPOSE_RESPONSE: { ttl: 300, tag: 1101 },
    PROPOSE_REJECT: { ttl: 300, tag: 1120 },
    SETTLE: { ttl: 300, tag: 1102 },
    SETTLE_RESPONSE: { ttl: 300, tag: 1103 },
    REQUEST: { ttl: 300, tag: 1108 },
    REQUEST_RESPONSE: { ttl: 300, tag: 1109 },
    PING: { ttl: 30, tag: 1114 },
    PING_RESPONSE: { ttl: 30, tag: 1115 },
    DELETE: { ttl: 86400, tag: 1112 },
    DELETE_RESPONSE: { ttl: 86400, tag: 1113 },
})

/* Default session lifetime (7 days — the SDK default). */
export const SESSION_EXPIRY = 604800

/* A 19-digit inner JSON-RPC id (13-digit epoch ms + 6-digit entropy). */
function nextId() {
    const epoch = `${Date.now()}`
    const entropy = `${Math.floor(Math.random() * 1000000)}`.padStart(6, '0')
    return `${epoch}${entropy}`
}

export class SignClient {
    /**
     * @param {object} opts
     *   relay     — a connected WcRelay (src/lib/wc2/relay.js).
     *   metadata  — the dApp's Metadata (name, description, url, icons).
     */
    constructor({ relay, metadata }) {
        if (!relay) throw new Error('wc2 sign: a relay is required')
        this.relay = relay
        this.metadata = metadata || {}

        /* The active pairing (topic + symKey + the QR URI). */
        this.pairing = null

        /* The dApp's ephemeral X25519 keypair X (per proposal). */
        this.selfKeyPair = null

        /* The settled session (topic, symKey, peer, namespaces, expiry). */
        this.session = null

        /* Inner JSON-RPC correlation: id → { resolve, reject, timer }. */
        this.pending = new Map()

        /* connect()/request() bookkeeping. */
        this.connectPromise = null
    }

    /**
     * Propose a session: create the pairing, subscribe both the pairing
     * topic (for the proposal response) and — once the responder key is
     * known — the session topic (for the settle + all session traffic).
     *
     * requiredNamespaces — e.g. { eip155: { chains: ['eip155:1'],
     *   methods: ['eth_sendTransaction', 'personal_sign'], events: [] } }.
     *
     * Resolves with the settled session once the wallet settles.
     */
    async connect({ requiredNamespaces, relayProtocol = 'irn' } = {}) {
        if (!requiredNamespaces) throw new Error('wc2 sign: requiredNamespaces is required')
        if (this.session) return this.session

        /* 1. The pairing (symKey + topic + URI) — the QR payload. */
        this.pairing = createPairing({ methods: ['wc_sessionPropose'], relayProtocol })

        /* 2. The ephemeral keypair X for the session key derivation. */
        this.selfKeyPair = generateKeyPair()

        /* 3. Subscribe the pairing topic before proposing. */
        await this.relay.subscribe(this.pairing.topic, (message) => this.onEnvelope(this.pairing.topic, this.pairing.symKey, message))

        /* 4. Publish wc_sessionPropose (type-0 envelope on the pairing). */
        const id = nextId()
        const proposal = {
            id,
            jsonrpc: '2.0',
            method: 'wc_sessionPropose',
            params: {
                relays: [{ protocol: relayProtocol }],
                proposer: {
                    publicKey: this.selfKeyPair.publicKey,
                    metadata: this.metadata,
                },
                requiredNamespaces,
            },
        }

        this.connectPromise = new Promise((resolve, reject) => {
            this.pending.set(id, { resolve, reject })
        })

        /* The propose response derives + subscribes the session topic; the
           SETTLE (with the namespaces/accounts) resolves the connection —
           they can arrive in parallel (session-proposal.md steps 6-9). */
        this.settlePromise = new Promise((resolve, reject) => {
            this.settleResolve = resolve
            this.settleReject = reject
        })
        /* If the wallet rejects the PROPOSAL, connect() rethrows from its own
           await and the settle promise is never awaited — mark it handled so
           a rejection here never surfaces as an unhandled rejection. */
        this.settlePromise.catch(() => {})

        await this.publishJsonRpc(this.pairing.topic, this.pairing.symKey, proposal, IRN.PROPOSE)

        await this.connectPromise
        return this.settlePromise
    }

    /**
     * The pairing URI to render as the QR code / deep link.
     */
    get uri() {
        return this.pairing ? this.pairing.uri : null
    }

    /**
     * Publish an inner JSON-RPC frame as a type-0 envelope on a topic.
     */
    async publishJsonRpc(topic, symKey, frame, { ttl, tag }) {
        const message = encrypt({ type: TYPE_0, message: JSON.stringify(frame), symKey })
        await this.relay.publish(topic, message, { ttl, tag })
    }

    /**
     * Handle one decrypted envelope from a subscribed topic: inner JSON-RPC
     * frames either resolve pending requests (responses) or arrive as peer
     * requests (the settle — which we ACK).
     */
    async onEnvelope(topic, symKey, encoded) {
        let frame
        try {
            frame = JSON.parse(decrypt({ symKey, encoded }))
        } catch (err) {
            return /* not for us (or a corrupt frame) */
        }

        /* A response to one of our inner requests (propose/request/ping…). */
        if (typeof frame.id === 'string' && this.pending.has(frame.id)) {
            const pending = this.pending.get(frame.id)
            this.pending.delete(frame.id)

            if (frame.error) {
                pending.reject(new Error(frame.error.message || 'wc2 sign: peer error'))
                if (this.settleReject) this.settleReject(new Error(frame.error.message || 'wc2 sign: rejected'))
                return
            }

            /* The proposal success carries the responder public key —
               derive the session key + topic and subscribe BEFORE the
               settle arrives (session-proposal.md steps 7-9). */
            if (frame.method === undefined && frame.result && frame.result.responderPublicKey) {
                try {
                    const sessionSymKey = deriveSymKey(this.selfKeyPair.privateKey, frame.result.responderPublicKey)
                    const sessionTopic = hashKey(sessionSymKey)
                    this.session = { topic: sessionTopic, symKey: sessionSymKey, peer: null, namespaces: null, expiry: null }
                    await this.relay.subscribe(sessionTopic, (message) => this.onEnvelope(sessionTopic, sessionSymKey, message))
                } catch (err) {
                    pending.reject(err)
                    return
                }
            }

            pending.resolve(frame.result)
            return
        }

        /* A peer REQUEST on the session topic: the settle (we ACK true) or a
           session event (we ACK; v1 does not surface them). */
        if (frame.method === 'wc_sessionSettle' && this.session && topic === this.session.topic) {
            const { controller, namespaces, expiry } = frame.params
            this.session.peer = controller
            this.session.namespaces = namespaces
            this.session.expiry = expiry

            /* ACK the settle (rpc-methods.md: response result true, tag 1103). */
            await this.publishJsonRpc(topic, this.session.symKey, { id: frame.id, jsonrpc: '2.0', result: true }, IRN.SETTLE_RESPONSE)

            if (this.settleResolve) this.settleResolve(this.session)
            return
        }

        /* A wallet-initiated ping — ACK true (tag 1115). */
        if (frame.method === 'wc_sessionPing' && this.session && topic === this.session.topic) {
            await this.publishJsonRpc(topic, this.session.symKey, { id: frame.id, jsonrpc: '2.0', result: true }, IRN.PING_RESPONSE)
            return
        }

        /* A wallet-initiated delete — the session is over. */
        if (frame.method === 'wc_sessionDelete' && this.session && topic === this.session.topic) {
            this.session = null
            this.pairing = null
            this.selfKeyPair = null
            this.pending.forEach(({ reject }) => reject(new Error('wc2 sign: peer deleted the session')))
            this.pending.clear()
            await this.publishJsonRpc(topic, symKey, { id: frame.id, jsonrpc: '2.0', result: true }, IRN.DELETE_RESPONSE)
            return
        }

        if (frame.method && topic === this.session?.topic) {
            /* Unknown/unsupported session request — ACK with a polite error. */
            await this.publishJsonRpc(topic, this.session.symKey, {
                id: frame.id,
                jsonrpc: '2.0',
                error: { code: -32601, message: `wc2 sign: method not supported (${frame.method})` },
            }, IRN.REQUEST_RESPONSE)
        }
    }

    /**
     * wc_sessionRequest — send a CAIP-27 request over the settled session.
     *   chainId  — e.g. 'eip155:1'.
     *   method   — e.g. 'eth_sendTransaction' / 'personal_sign'.
     *   params   — the method params.
     *   expiry   — optional unix seconds (the responder deadline).
     */
    async request({ chainId, method, params, expiry } = {}) {
        if (!this.session) throw new Error('wc2 sign: no settled session')
        if (!chainId || !method) throw new Error('wc2 sign: chainId and method are required')

        const id = nextId()
        const frame = {
            id,
            jsonrpc: '2.0',
            method: 'wc_sessionRequest',
            params: {
                request: { method, params, ...(expiry ? { expiry } : {}) },
                chainId,
            },
        }

        const promise = new Promise((resolve, reject) => {
            this.pending.set(id, { resolve, reject })
        })

        await this.publishJsonRpc(this.session.topic, this.session.symKey, frame, IRN.REQUEST)
        return promise
    }

    /**
     * wc_sessionPing — liveness check (30s ttl per rpc-methods.md).
     */
    async ping() {
        if (!this.session) throw new Error('wc2 sign: no settled session')

        const id = nextId()
        const frame = { id, jsonrpc: '2.0', method: 'wc_sessionPing', params: {} }

        const promise = new Promise((resolve, reject) => {
            this.pending.set(id, { resolve, reject })
        })

        await this.publishJsonRpc(this.session.topic, this.session.symKey, frame, IRN.PING)
        return promise
    }

    /**
     * wc_sessionDelete — tell the peer the session is over, then clean up.
     */
    async disconnect({ code = 5900, message = 'User disconnected' } = {}) {
        if (!this.session) return

        try {
            const id = nextId()
            const frame = { id, jsonrpc: '2.0', method: 'wc_sessionDelete', params: { code, message } }
            await this.publishJsonRpc(this.session.topic, this.session.symKey, frame, IRN.DELETE)
        } catch (err) {
            /* The relay being gone is fine on disconnect. */
        }

        this.session = null
        this.pairing = null
        this.selfKeyPair = null
        this.pending.forEach(({ reject }) => reject(new Error('wc2 sign: disconnected')))
        this.pending.clear()
    }
}
