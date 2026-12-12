// apps/web/tests/unit/cauldron-router.spec.js
//
// The Router wss client's spec — the per-id pending map, the reply/error
// shapes, server-push notifications, timeouts and the close discipline,
// all over a MockWebSocket (the transport-injection seam). The pinned
// response shapes are the LIVE quote captured 2026-12-12 (the real
// 48-pool PUSD route) and the docs' tx.build/tx.broadcast wire.

import { describe, expect, it, vi } from 'vitest'

import { CauldronRouter, ROUTER_URL } from '@/lib/cauldron/router.js'

/* A minimal WebSocket mock (the transport seam). */
class MockWebSocket {
    constructor(url) {
        this.url = url
        this.readyState = 0
        this.sent = []
        MockWebSocket.instances.push(this)
    }

    open() {
        this.readyState = 1
        this.onopen()
    }

    send(data) {
        this.sent.push(data)
    }

    /* Test-side helpers: deliver a JSON-RPC frame. */
    reply(frame) {
        this.onmessage({ data: JSON.stringify(frame) })
    }

    close() {
        this.readyState = 3
        if (this.onclose) this.onclose()
    }
}
MockWebSocket.instances = []

const makeRouter = () => {
    MockWebSocket.instances = []
    return new CauldronRouter({ WebSocketImpl: MockWebSocket, requestTimeoutMs: 1000 })
}

/* The LIVE route.quote reply (captured from wss://router.riften.net/v1/route
 * 2026-12-12 — the real 48-pool PUSD route, trimmed to its fields). */
const LIVE_QUOTE = {
    kind: 'cauldron',
    input_amount: '547449763',
    input_is_bch: true,
    output_amount: '100000',
    output_is_bch: false,
    market_pre_price: '5396.230620978681726130963118784',
    market_post_price: '5520.743678121291417432928095491',
    use_fee_sats: '0',
    pools: 48,
    fill: { side: 'buy', requested: '100000', filled: '100000' },
}

describe('lib/cauldron/router — connect + request lifecycle', () => {
    it('connects to the documented endpoint and sends JSON-RPC frames', async () => {
        const router = makeRouter()
        const pending = router.routeQuote({ sell: 'bch', buy: '24'.repeat(32), amount: '100000', side: 'buy' })
        const socket = MockWebSocket.instances[0]

        expect(socket.url).toBe(ROUTER_URL)
        socket.open()
        /* the request registers its pending in a microtask after open */
        await vi.waitFor(() => expect(socket.sent).toHaveLength(1))
        socket.reply({ id: 1, result: LIVE_QUOTE })

        const quote = await pending
        expect(quote.pools).toBe(48)
        expect(JSON.parse(socket.sent[0])).toEqual({
            id: 1,
            method: 'route.quote',
            params: { sell: 'bch', buy: '24'.repeat(32), amount: '100000', side: 'buy' },
        })
    })

    it('multiplexes concurrent requests by id', async () => {
        const router = makeRouter()
        const first = router.routeQuote({ sell: 'bch', buy: '24'.repeat(32), amount: '1', side: 'buy' })
        const second = router.routeQuote({ sell: 'bch', buy: '25'.repeat(32), amount: '2', side: 'buy' })
        const socket = MockWebSocket.instances[0]
        socket.open()
        await vi.waitFor(() => expect(socket.sent).toHaveLength(2))

        /* replies arrive OUT OF ORDER — each resolves its own request */
        socket.reply({ id: 2, result: { pools: 7 } })
        socket.reply({ id: 1, result: { pools: 48 } })

        expect((await first).pools).toBe(48)
        expect((await second).pools).toBe(7)
    })

    it('rejects on the documented error shape ({code, message})', async () => {
        const router = makeRouter()
        const pending = router.routeQuote({ sell: 'bch', buy: 'zz', amount: '1', side: 'buy' })
        const socket = MockWebSocket.instances[0]
        socket.open()
        await vi.waitFor(() => expect(socket.sent).toHaveLength(1))
        socket.reply({ id: 1, error: { code: 'bad_request', message: 'asset must be "bch" or 32-byte hex token id' } })

        await expect(pending).rejects.toThrow(/bad_request: asset must be/)
    })

    it('times out an unanswered request', async () => {
        const router = makeRouter()
        const pending = router.routeQuote({ sell: 'bch', buy: '24'.repeat(32), amount: '1', side: 'buy' })
        const socket = MockWebSocket.instances[0]
        socket.open()
        await vi.waitFor(() => expect(socket.sent).toHaveLength(1))
        await expect(pending).rejects.toThrow(/timed out/)
    })

    it('routes server pushes (no id) to onNotification without touching pending requests', async () => {
        const router = makeRouter()
        const onNotification = vi.fn()
        router.onNotification = onNotification

        const pending = router.routeQuote({ sell: 'bch', buy: '24'.repeat(32), amount: '1', side: 'buy' })
        const socket = MockWebSocket.instances[0]
        socket.open()
        await vi.waitFor(() => expect(socket.sent).toHaveLength(1))
        socket.reply({ method: 'route.update', params: { pools: 47 } })
        socket.reply({ id: 1, result: LIVE_QUOTE })

        expect((await pending).pools).toBe(48)
        expect(onNotification).toHaveBeenCalledTimes(1)
        expect(onNotification.mock.calls[0][0].method).toBe('route.update')
    })

    it('fails every in-flight request when the socket dies', async () => {
        const router = makeRouter()
        const pending = router.routeQuote({ sell: 'bch', buy: '24'.repeat(32), amount: '1', side: 'buy' })
        const socket = MockWebSocket.instances[0]
        socket.open()
        await vi.waitFor(() => expect(socket.sent).toHaveLength(1))
        socket.close()
        await expect(pending).rejects.toThrow(/socket closed/)
    })

    it('rejects new work after close()', async () => {
        const router = makeRouter()
        router.close()
        await expect(router.request('route.quote', {})).rejects.toThrow(/closed/)
    })
})

describe('lib/cauldron/router — the swap methods', () => {
    it('txBuild sends the documented wire (funding + addresses + min_output)', async () => {
        const router = makeRouter()
        const funding = [{ txid: 'aa'.repeat(32), vout: 0, value: '6000000', script_hex: '76a914' + 'ab'.repeat(20) + '88ac' }]
        const pending = router.txBuild({
            sell: 'bch',
            buy: '24'.repeat(32),
            amount: '35',
            side: 'buy',
            funding,
            receiveAddr: 'bitcoincash:qpm2qsznhks23z7629mms6s4cwef74vcwvy22gdx6a',
            changeAddr: 'bitcoincash:qpm2qsznhks23z7629mms6s4cwef74vcwvy22gdx6a',
            minOutput: '30',
        })
        const socket = MockWebSocket.instances[0]
        socket.open()
        await vi.waitFor(() => expect(socket.sent).toHaveLength(1))
        socket.reply({
            id: 1,
            result: { unsigned_tx_hex: '02000000', source_outputs: [], inputs_to_sign: [0], miner_fee_sats: '487', fee_sats: '0' },
        })

        const build = await pending
        expect(build.inputs_to_sign).toEqual([0])
        const sent = JSON.parse(socket.sent[0])
        expect(sent.method).toBe('tx.build')
        expect(sent.params.receive_addr).toBe('bitcoincash:qpm2qsznhks23z7629mms6s4cwef74vcwvy22gdx6a')
        expect(sent.params.min_output).toBe('30')
        expect(sent.params.funding).toEqual(funding)
    })

    it('txBroadcast relays the signed tx and resolves the txid', async () => {
        const router = makeRouter()
        const pending = router.txBroadcast('deadbeef')
        const socket = MockWebSocket.instances[0]
        socket.open()
        await vi.waitFor(() => expect(socket.sent).toHaveLength(1))
        socket.reply({ id: 1, result: { txid: '94a933a0fa55093a0965eb867f1b9cac2bb07488ced4825bc31f86c9371f76aa' } })

        expect((await pending).txid).toBe('94a933a0fa55093a0965eb867f1b9cac2bb07488ced4825bc31f86c9371f76aa')
        expect(JSON.parse(socket.sent[0])).toEqual({ id: 1, method: 'tx.broadcast', params: { tx: 'deadbeef' } })
    })

    it('omits min_output when not provided', async () => {
        const router = makeRouter()
        const pending = router.txBuild({
            sell: 'bch', buy: '24'.repeat(32), amount: '35', side: 'buy',
            funding: [], receiveAddr: 'bitcoincash:qpm2qsznhks23z7629mms6s4cwef74vcwvy22gdx6a',
            changeAddr: 'bitcoincash:qpm2qsznhks23z7629mms6s4cwef74vcwvy22gdx6a',
        })
        const socket = MockWebSocket.instances[0]
        socket.open()
        await vi.waitFor(() => expect(socket.sent).toHaveLength(1))
        socket.reply({ id: 1, result: { unsigned_tx_hex: '02000000' } })

        await pending
        expect(JSON.parse(socket.sent[0]).params.min_output).toBeUndefined()
    })
})
