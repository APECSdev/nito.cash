// apps/web/tests/unit/wc2-sign.spec.js
//
// The dApp-side SignClient (src/lib/wc2/sign.js) — a protocol-level
// simulation of the full connect flow (session-proposal.md):
//   propose → wallet's responder key → derived session topic → settle → ACK,
// then wc_sessionRequest round-trips, ping, and a wallet-initiated delete.
// The "wallet" side is scripted by the test itself: it decrypts the dApp's
// envelopes (with the pairing symKey exposed on the client), crafts the
// responder keypair, and publishes the settle — exactly what a real wallet's
// SDK does (rpc-methods.md shapes, IRN ttl/tags pinned).

import { describe, expect, it } from 'vitest'

import { TYPE_0, decrypt, deriveSymKey, encrypt, generateKeyPair, hashKey } from '@/lib/wc2/crypto'
import { IRN, SignClient } from '@/lib/wc2/sign'
import { WcRelay } from '@/lib/wc2/relay'

class MockWebSocket {
    static instances = []
    constructor(url) {
        this.url = url
        this.sent = []
        this.onopen = null
        this.onmessage = null
        this.onclose = null
        MockWebSocket.instances.push(this)
    }
    /* An IDEAL relay: every RPC request is ACKed instantly so the SignClient's
       await chains progress (the wire frames are still asserted via sent[]). */
    send(data) {
        const frame = JSON.parse(data)
        this.sent.push(frame)
        if (frame.method === 'irn_subscribe') {
            this.receive({ id: frame.id, jsonrpc: '2.0', result: `sub-${this.sent.length}` })
        } else if (frame.method === 'irn_publish' || frame.method === 'irn_unsubscribe') {
            this.receive({ id: frame.id, jsonrpc: '2.0', result: true })
        }
    }
    close() { this.onclose?.() }
    open() { this.onopen?.() }
    receive(frame) { this.onmessage?.({ data: JSON.stringify(frame) }) }
}

const METADATA = { name: 'Nito Cash', description: 'test dApp', url: 'https://nito.cash', icons: [] }

/* Flush the client's await chain (the propose publish follows the first
   subscribe await — not synchronous from the test's perspective). */
const flush = () => new Promise((resolve) => setTimeout(resolve, 0))

const REQUIRED_NAMESPACES = {
    eip155: {
        chains: ['eip155:1'],
        methods: ['eth_sendTransaction', 'personal_sign'],
        events: [],
    },
}

const makeClient = () => {
    const relay = new WcRelay({ WebSocketImpl: MockWebSocket, projectId: 'test-pid' })
    relay.connect()
    relay.socket.open()

    const client = new SignClient({ relay, metadata: METADATA })
    return { relay, client }
}

/* The relay-side plumbing: when the client publishes an envelope on a topic,
   the (mock) relay answers its irn_publish + delivers the envelope to the
   test's "wallet" listener. */
const lastRelayPublish = (relay) => {
    const frames = relay.socket.sent
    for (let i = frames.length - 1; i >= 0; i -= 1) {
        if (frames[i].method === 'irn_publish') return frames[i]
    }
    throw new Error('no irn_publish frame found')
}

const deliverFromWallet = (relay, topic, message) => {
    relay.socket.receive({
        id: `push-${Math.floor(Math.random() * 100000)}`,
        jsonrpc: '2.0',
        method: 'irn_subscription',
        params: { id: 'sub-1', data: { topic, message } },
    })
}

describe('lib/wc2/sign — the connect flow (session-proposal.md)', () => {
    it('proposes on the pairing topic (type-0 envelope, tag 1100, ttl 300) and resolves after the settle', async () => {
        const { relay, client } = makeClient()

        const connectPromise = client.connect({ requiredNamespaces: REQUIRED_NAMESPACES })
        await flush()

        /* The dApp subscribed the pairing topic first… */
        expect(client.pairing).toBeTruthy()
        expect(client.pairing.uri.startsWith('wc:')).toBe(true)
        expect(client.pairing.topic).toBe(hashKey(client.pairing.symKey))

        /* …then published the proposal. */
        const publish = lastRelayPublish(relay)
        expect(publish.params.topic).toBe(client.pairing.topic)
        expect(publish.params.ttl).toBe(IRN.PROPOSE.ttl)
        expect(publish.params.tag).toBe(IRN.PROPOSE.tag)

        const proposeFrame = JSON.parse(decrypt({ symKey: client.pairing.symKey, encoded: publish.params.message }))
        expect(proposeFrame.method).toBe('wc_sessionPropose')
        expect(proposeFrame.params.proposer.publicKey).toBe(client.selfKeyPair.publicKey)
        expect(proposeFrame.params.proposer.metadata).toEqual(METADATA)
        expect(proposeFrame.params.requiredNamespaces).toEqual(REQUIRED_NAMESPACES)
        expect(proposeFrame.params.relays).toEqual([{ protocol: 'irn' }])

        /* THE WALLET: approve with a responder keypair Y, derive the session
           symKey (X-priv/Y-pub), and settle on the session topic. */
        const responder = generateKeyPair()
        const sessionSymKey = deriveSymKey(responder.privateKey, client.selfKeyPair.publicKey)
        const sessionTopic = hashKey(sessionSymKey)

        /* The propose response (on the PAIRING topic, tag 1101). */
        deliverFromWallet(relay, client.pairing.topic, encrypt({
            type: TYPE_0,
            message: JSON.stringify({
                id: proposeFrame.id,
                jsonrpc: '2.0',
                result: { relay: { protocol: 'irn' }, responderPublicKey: responder.publicKey },
            }),
            symKey: client.pairing.symKey,
        }))

        /* Give the client a tick to derive + subscribe the session topic. */
        await new Promise((resolve) => setTimeout(resolve, 10))
        expect(client.session).toBeTruthy()
        expect(client.session.topic).toBe(sessionTopic)
        expect(client.session.symKey).toBe(sessionKeyOf(responder, client))

        /* The settle (on the SESSION topic, tag 1102). */
        const settleParams = {
            relay: { protocol: 'irn' },
            controller: { publicKey: responder.publicKey, metadata: { name: 'Wallet' } },
            namespaces: { eip155: { accounts: ['eip155:1:0xabc'], methods: ['eth_sendTransaction'], events: [] } },
            expiry: 1700000000,
        }
        deliverFromWallet(relay, sessionTopic, encrypt({
            type: TYPE_0,
            message: JSON.stringify({ id: 'wallet-settle-1', jsonrpc: '2.0', method: 'wc_sessionSettle', params: settleParams }),
            symKey: sessionSymKey,
        }))

        const session = await connectPromise
        expect(session.topic).toBe(sessionTopic)
        expect(session.peer.metadata).toEqual({ name: 'Wallet' })
        expect(session.namespaces.eip155.accounts).toEqual(['eip155:1:0xabc'])
        expect(session.expiry).toBe(1700000000)

        /* The dApp ACKed the settle (result true, tag 1103). */
        const ack = lastRelayPublish(relay)
        expect(ack.params.topic).toBe(sessionTopic)
        expect(ack.params.tag).toBe(IRN.SETTLE_RESPONSE.tag)
        expect(JSON.parse(decrypt({ symKey: sessionSymKey, encoded: ack.params.message })))
            .toEqual({ id: 'wallet-settle-1', jsonrpc: '2.0', result: true })
    })

    it('rejects the connect when the wallet rejects the proposal (JSON-RPC error)', async () => {
        const { relay, client } = makeClient()

        const connectPromise = client.connect({ requiredNamespaces: REQUIRED_NAMESPACES })
        connectPromise.catch(() => {}) /* the rejection is asserted below */
        await flush()

        const publish = lastRelayPublish(relay)
        const proposeFrame = JSON.parse(decrypt({ symKey: client.pairing.symKey, encoded: publish.params.message }))
        deliverFromWallet(relay, client.pairing.topic, encrypt({
            type: TYPE_0,
            message: JSON.stringify({ id: proposeFrame.id, jsonrpc: '2.0', error: { code: 4001, message: 'User rejected' } }),
            symKey: client.pairing.symKey,
        }))

        await expect(connectPromise).rejects.toThrow('User rejected')
    })

    it('round-trips wc_sessionRequest (tag 1108 → response tag 1109)', async () => {
        const { relay, client } = makeClient()
        const session = await establishSession({ relay, client })

        const requestPromise = client.request({
            chainId: 'eip155:1',
            method: 'personal_sign',
            params: ['0xdeadbeef', '0xabc'],
        })

        const publish = lastRelayPublish(relay)
        expect(publish.params.topic).toBe(session.topic)
        expect(publish.params.tag).toBe(IRN.REQUEST.tag)

        const requestFrame = JSON.parse(decrypt({ symKey: session.symKey, encoded: publish.params.message }))
        expect(requestFrame.method).toBe('wc_sessionRequest')
        expect(requestFrame.params.chainId).toBe('eip155:1')
        expect(requestFrame.params.request.method).toBe('personal_sign')
        expect(requestFrame.params.request.params).toEqual(['0xdeadbeef', '0xabc'])

        deliverFromWallet(relay, session.topic, encrypt({
            type: TYPE_0,
            message: JSON.stringify({ id: requestFrame.id, jsonrpc: '2.0', result: '0xsignature' }),
            symKey: session.symKey,
        }))

        await expect(requestPromise).resolves.toBe('0xsignature')
    })

    it('pings the session (ttl 30, tag 1114) and resolves on true', async () => {
        const { relay, client } = makeClient()
        const session = await establishSession({ relay, client })

        const pingPromise = client.ping()

        const publish = lastRelayPublish(relay)
        expect(publish.params.tag).toBe(IRN.PING.tag)
        expect(publish.params.ttl).toBe(IRN.PING.ttl)

        const pingFrame = JSON.parse(decrypt({ symKey: session.symKey, encoded: publish.params.message }))
        expect(pingFrame.method).toBe('wc_sessionPing')

        deliverFromWallet(relay, session.topic, encrypt({
            type: TYPE_0,
            message: JSON.stringify({ id: pingFrame.id, jsonrpc: '2.0', result: true }),
            symKey: session.symKey,
        }))

        await expect(pingPromise).resolves.toBe(true)
    })

    it('a wallet-initiated wc_sessionDelete ends the session', async () => {
        const { relay, client } = makeClient()
        const session = await establishSession({ relay, client })

        deliverFromWallet(relay, session.topic, encrypt({
            type: TYPE_0,
            message: JSON.stringify({ id: 'wallet-delete-1', jsonrpc: '2.0', method: 'wc_sessionDelete', params: { code: 5900, message: 'bye' } }),
            symKey: session.symKey,
        }))

        await new Promise((resolve) => setTimeout(resolve, 10))

        expect(client.session).toBeNull()
        await expect(client.request({ chainId: 'eip155:1', method: 'personal_sign', params: [] }))
            .rejects.toThrow('no settled session')
    })

    it('requires a relay and requiredNamespaces', async () => {
        expect(() => new SignClient({})).toThrow('a relay is required')

        const { client } = makeClient()
        await expect(client.connect({})).rejects.toThrow('requiredNamespaces is required')
    })
})

/* Helpers -------------------------------------------------------------- */

/* The session symKey as the client derives it (X-priv/Y-pub). */
function sessionKeyOf(responder, client) {
    return deriveSymKey(client.selfKeyPair.privateKey, responder.publicKey)
}

/* Drive the full proposal → response → settle flow; resolves the session. */
async function establishSession({ relay, client }) {
    const connectPromise = client.connect({ requiredNamespaces: REQUIRED_NAMESPACES })
    await flush()

    const publish = lastRelayPublish(relay)
    const proposeFrame = JSON.parse(decrypt({ symKey: client.pairing.symKey, encoded: publish.params.message }))

    const responder = generateKeyPair()
    const sessionSymKey = deriveSymKey(responder.privateKey, client.selfKeyPair.publicKey)
    const sessionTopic = hashKey(sessionSymKey)

    deliverFromWallet(relay, client.pairing.topic, encrypt({
        type: TYPE_0,
        message: JSON.stringify({
            id: proposeFrame.id,
            jsonrpc: '2.0',
            result: { relay: { protocol: 'irn' }, responderPublicKey: responder.publicKey },
        }),
        symKey: client.pairing.symKey,
    }))

    await new Promise((resolve) => setTimeout(resolve, 10))

    deliverFromWallet(relay, sessionTopic, encrypt({
        type: TYPE_0,
        message: JSON.stringify({
            id: 'wallet-settle-1',
            jsonrpc: '2.0',
            method: 'wc_sessionSettle',
            params: {
                relay: { protocol: 'irn' },
                controller: { publicKey: responder.publicKey, metadata: { name: 'Wallet' } },
                namespaces: { eip155: { accounts: ['eip155:1:0xabc'], methods: ['eth_sendTransaction', 'personal_sign'], events: [] } },
                expiry: 1700000000,
            },
        }),
        symKey: sessionSymKey,
    }))

    const session = await connectPromise
    return { ...session, symKey: sessionSymKey, topic: sessionTopic }
}
