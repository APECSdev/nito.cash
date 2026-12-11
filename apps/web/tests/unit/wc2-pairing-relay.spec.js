// apps/web/tests/unit/wc2-pairing-relay.spec.js
//
// The WalletConnect v2 pairing URI + relay client (src/lib/wc2/{pairing,relay}.js)
// — pinned against @walletconnect/utils@2.26.1 formatUri/formatRelayRpcUrl and
// the relay RPC spec (walletconnect-specs docs/specs/servers/relay/relay-server-rpc.md).
// The relay is transport-injectable (MockWebSocket — the nostr-relay.spec.js
// pattern) so the JSON-RPC contract is tested without a network.

import { describe, expect, it, vi } from 'vitest'

import { hashKey, generateRandomBytes32 } from '@/lib/wc2/crypto'
import { createPairing, formatUri, parseUri } from '@/lib/wc2/pairing'
import { DEFAULT_TTL, TAG_PAIRING, WcRelay, relayRpcUrl } from '@/lib/wc2/relay'

class MockWebSocket {
    static instances = []
    constructor(url) {
        this.url = url
        this.sent = []
        this.onopen = null
        this.onmessage = null
        this.onclose = null
        this.onerror = null
        MockWebSocket.instances.push(this)
    }
    send(data) { this.sent.push(JSON.parse(data)) }
    close() { this.onclose?.() }
    open() { this.onopen?.() }
    receive(frame) { this.onmessage?.({ data: JSON.stringify(frame) }) }
    lastSent() { return this.sent[this.sent.length - 1] }
}

describe('lib/wc2/pairing — the EIP-1328 URI (pinned to utils 2.26.1 formatUri)', () => {
    it('createPairing: topic = sha256(symKey); URI carries symKey + relay-protocol + methods', () => {
        const pairing = createPairing({ methods: ['wc_sessionPropose'], expiryTimestamp: 1705667684 })

        expect(pairing.topic).toBe(hashKey(pairing.symKey))
        expect(pairing.symKey).toMatch(/^[0-9a-f]{64}$/)
        expect(pairing.uri.startsWith('wc:')).toBe(true)
        expect(pairing.uri).toContain(`@2?`)
        expect(pairing.uri).toContain(`symKey=${pairing.symKey}`)
        expect(pairing.uri).toContain('relay-protocol=irn')
        expect(pairing.uri).toContain('methods=wc_sessionPropose')
        expect(pairing.uri).toContain('expiryTimestamp=1705667684')
    })

    it('formatUri sorts query keys alphabetically and drops undefined params (the SDK algorithm)', () => {
        const uri = formatUri({
            protocol: 'wc',
            topic: '7f6e504bfad60b485450578e05678ed3e8e8c4751d3c6160be17160d63ec90f9',
            version: 2,
            symKey: '587d5484ce2a2a6ee3ba1962fdd7e8588e06200c46823bd18fbd67def96ad303',
            methods: ['wc_sessionPropose'],
            relay: { protocol: 'irn' },
        })

        /* Sorted: methods < relay-protocol < symKey. */
        expect(uri).toBe('wc:7f6e504bfad60b485450578e05678ed3e8e8c4751d3c6160be17160d63ec90f9@2?methods=wc_sessionPropose&relay-protocol=irn&symKey=587d5484ce2a2a6ee3ba1962fdd7e8588e06200c46823bd18fbd67def96ad303')
    })

    it('parseUri inverts formatUri (round-trip)', () => {
        const pairing = createPairing({ methods: ['wc_sessionPropose'], expiryTimestamp: 1705667684 })
        const parsed = parseUri(pairing.uri)

        expect(parsed.protocol).toBe('wc')
        expect(parsed.version).toBe(2)
        expect(parsed.topic).toBe(pairing.topic)
        expect(parsed.symKey).toBe(pairing.symKey)
        expect(parsed.relay.protocol).toBe('irn')
        expect(parsed.methods).toEqual(['wc_sessionPropose'])
        expect(parsed.expiryTimestamp).toBe(1705667684)
    })

    it('rejects a non-wc URI', () => {
        expect(() => parseUri('ethereum:0xabc')).toThrow('invalid protocol')
    })
})

describe('lib/wc2/relay — the wss JSON-RPC client (relay-server-rpc.md)', () => {
    const makeRelay = (opts = {}) => {
        const relay = new WcRelay({
            WebSocketImpl: MockWebSocket,
            projectId: 'test-project-id',
            ua: 'test-ua',
            authKeyPair: undefined,
            ...opts,
        })
        relay.connect()
        relay.socket.open()
        return relay
    }

    it('connects with auth + ua + projectId query params (formatRelayRpcUrl parity)', () => {
        const relay = new WcRelay({ WebSocketImpl: MockWebSocket, projectId: 'pid', ua: 'nito/1.0' })
        relay.connect()

        const url = new URL(MockWebSocket.instances[MockWebSocket.instances.length - 1].url)
        expect(url.origin).toBe('wss://relay.walletconnect.com')
        expect(url.searchParams.get('projectId')).toBe('pid')
        expect(url.searchParams.get('ua')).toBe('nito/1.0')

        /* The auth param is a 3-segment DID-JWT. */
        const auth = url.searchParams.get('auth')
        expect(auth.split('.')).toHaveLength(3)
    })

    it('relayRpcUrl preserves an existing query and appends the params', () => {
        const url = relayRpcUrl({ baseUrl: 'wss://relay.example?existing=1', auth: 'a.b.c', projectId: 'pid' })
        const parsed = new URL(url)
        expect(parsed.searchParams.get('existing')).toBe('1')
        expect(parsed.searchParams.get('auth')).toBe('a.b.c')
        expect(parsed.searchParams.get('projectId')).toBe('pid')
    })

    it('irn_publish sends {topic, message, ttl, tag} and resolves on result', async () => {
        const relay = makeRelay()

        const promise = relay.publish('topic-1', 'sealed-message', { ttl: 300, tag: 1100 })
        const sent = relay.socket.lastSent()

        expect(sent.method).toBe('irn_publish')
        expect(sent.jsonrpc).toBe('2.0')
        expect(sent.params).toEqual({ topic: 'topic-1', message: 'sealed-message', ttl: 300, tag: 1100 })
        expect(`${sent.id}`).toMatch(/^\d{19}$/)

        relay.socket.receive({ id: sent.id, jsonrpc: '2.0', result: true })
        await expect(promise).resolves.toBe(true)
    })

    it('uses the default ttl/tag when none are given', async () => {
        const relay = makeRelay()

        relay.publish('topic-1', 'msg').catch(() => {})
        const sent = relay.socket.lastSent()
        expect(sent.params.ttl).toBe(DEFAULT_TTL)
        expect(sent.params.tag).toBe(TAG_PAIRING)
    })

    it('rejects the pending request on an RPC error frame', async () => {
        const relay = makeRelay()

        const promise = relay.publish('topic-1', 'msg')
        const sent = relay.socket.lastSent()
        relay.socket.receive({ id: sent.id, jsonrpc: '2.0', error: { message: 'not authorized' } })

        await expect(promise).rejects.toThrow('not authorized')
    })

    it('irn_subscribe → subscription id; irn_subscription pushes route by topic; unsubscribe sends irn_unsubscribe', async () => {
        const onMessage = vi.fn()
        const listener = vi.fn()
        const relay = makeRelay({ onMessage })

        const subPromise = relay.subscribe('topic-1', listener)
        const sent = relay.socket.lastSent()
        expect(sent.method).toBe('irn_subscribe')
        expect(sent.params).toEqual({ topic: 'topic-1' })

        relay.socket.receive({ id: sent.id, jsonrpc: '2.0', result: 'sub-id-1' })
        const subscriptionId = await subPromise
        expect(subscriptionId).toBe('sub-id-1')

        /* A server push on the subscribed topic reaches the listener and is
           acknowledged per the JSON-RPC contract. */
        relay.socket.receive({
            id: 'push-1',
            jsonrpc: '2.0',
            method: 'irn_subscription',
            params: { id: 'sub-id-1', data: { topic: 'topic-1', message: 'envelope-1' } },
        })

        expect(listener).toHaveBeenCalledWith('envelope-1', 'topic-1')
        expect(onMessage).toHaveBeenCalledWith('topic-1', 'envelope-1')
        expect(relay.socket.lastSent()).toEqual({ jsonrpc: '2.0', id: 'push-1', result: true })

        /* Unsubscribe → irn_unsubscribe with the server subscription id. */
        const unsubPromise = relay.unsubscribe('topic-1', listener)
        const unsubSent = relay.socket.lastSent()
        expect(unsubSent.method).toBe('irn_unsubscribe')
        expect(unsubSent.params).toEqual({ id: 'sub-id-1' })
        relay.socket.receive({ id: unsubSent.id, jsonrpc: '2.0', result: true })
        await expect(unsubPromise).resolves.toBe(true)
    })

    it('a push on an UNSUBSCRIBED topic reaches no listener (and is still acked)', () => {
        const relay = makeRelay()
        const listener = vi.fn()

        /* No subscribe for topic-2. */
        relay.subscriptions.set('topic-1', { id: 'sub-1', listeners: new Set([listener]) })

        relay.socket.receive({
            id: 'push-2',
            jsonrpc: '2.0',
            method: 'irn_subscription',
            params: { id: 'sub-x', data: { topic: 'topic-2', message: 'envelope-2' } },
        })

        expect(listener).not.toHaveBeenCalled()
        expect(relay.socket.lastSent()).toEqual({ jsonrpc: '2.0', id: 'push-2', result: true })
    })

    it('close() rejects pending requests and reports the close', async () => {
        const onClose = vi.fn()
        const relay = makeRelay({ onClose })

        const promise = relay.publish('topic-1', 'msg')
        relay.close()

        await expect(promise).rejects.toThrow('wc2 relay: closed')
        expect(onClose).toHaveBeenCalled()
    })

    it('requires a WebSocket implementation (no jsdom fallback)', () => {
        /* jsdom defines a global WebSocket — hide it so the guard fires. */
        vi.stubGlobal('WebSocket', undefined)
        try {
            expect(() => new WcRelay({ WebSocketImpl: null }).connect()).toThrow('no WebSocket implementation')
        } finally {
            vi.unstubAllGlobals()
        }
    })
})
