/* B3 — the Fulcrum request timeout (the 45-minute hang).
 * apps/web/src/lib/bch/provider.js — FulcrumCluster._dispatch races every
 * client request against a deadline; a server that never replies must
 * reject (not hang allSettled forever), drop its poisoned socket
 * (subscriptions retained), and let request()'s retry/reconnect sweep run.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { FulcrumCluster } from '@/lib/bch/provider'

const fakeClient = ({ connect = () => Promise.resolve(), disconnect = () => Promise.resolve(true), request }) => ({
    connect,
    disconnect: vi.fn(disconnect),
    request: vi.fn(request),
})

const hungClient = () => fakeClient({ request: () => new Promise(() => {}) })

describe('FulcrumCluster request timeout', () => {
    beforeEach(() => { vi.useFakeTimers() })
    afterEach(() => { vi.useRealTimers() })

    const clusterWith = (clients, quorum = 2) => {
        const cluster = new FulcrumCluster('chipnet')
        cluster.clients = clients
        cluster.quorum = Math.min(quorum, clients.length)
        return cluster
    }

    it('rejects a hung server after the deadline instead of hanging forever', async () => {
        const hung = hungClient()
        const cluster = clusterWith([hung])

        const p = cluster._dispatch('blockchain.scripthash.get_history', [])
        /* Not settled before the deadline… */
        let settled = false
        p.then(() => { settled = true }, () => { settled = true })
        await vi.advanceTimersByTimeAsync(29999)
        expect(settled).toBe(false)

        await vi.advanceTimersByTimeAsync(2)
        const results = await p
        expect(results).toHaveLength(1)
        expect(results[0].status).toBe('rejected')
        expect(results[0].reason.message).toMatch(/timed out after 30000 ms/)
    })

    it('drops the poisoned socket on timeout (force, subscriptions retained)', async () => {
        const hung = hungClient()
        const cluster = clusterWith([hung])

        const p = cluster._dispatch('blockchain.transaction.broadcast', ['00'])
        await vi.advanceTimersByTimeAsync(30001)
        await p

        expect(hung.disconnect).toHaveBeenCalledWith(true, true)
    })

    it('a slow-but-alive server answering inside the deadline still wins the race', async () => {
        const slow = fakeClient({ request: () => new Promise((resolve) => setTimeout(() => resolve({ ok: 1 }), 5000)) })
        const cluster = clusterWith([slow])

        const p = cluster._dispatch('blockchain.address.get_balance', ['x'])
        await vi.advanceTimersByTimeAsync(5000)
        const results = await p
        expect(results[0].status).toBe('fulfilled')
        expect(results[0].value).toEqual({ ok: 1 })
        expect(slow.disconnect).not.toHaveBeenCalled()
    })

    it('request(): one hung + one live server (quorum 2) fails CLEANLY via the retry path', async () => {
        const hung = hungClient()
        const live = fakeClient({ request: () => Promise.resolve([1]) })
        const cluster = clusterWith([hung, live])

        const p = cluster.request('blockchain.scripthash.get_history', [])
        /* Attach the rejection handler BEFORE advancing the timers: the
           whole bounded chain completes DURING runAllTimersAsync, and a
           rejection landing handler-less mid-drain becomes an unhandled
           rejection that fails the run even with every test green (the
           exact CI failure, reproduced locally under --coverage). */
        const assertion = expect(p).rejects.toThrow(/no quorum for blockchain.scripthash.get_history/)
        /* Both dispatch rounds + the reconnect sweeps — the whole bounded
           chain runs well inside ~65s of fake time. */
        await vi.runAllTimersAsync()
        await assertion
        /* The live server was re-asked (the retry round); the hung one was
           force-disconnected on every timeout. */
        expect(live.request.mock.calls.length).toBeGreaterThanOrEqual(2)
        expect(hung.disconnect).toHaveBeenCalled()
    })

    it('request(): both live servers still reach the quorum unchanged', async () => {
        const a = fakeClient({ request: () => Promise.resolve({ tip: 9 }) })
        const b = fakeClient({ request: () => Promise.resolve({ tip: 9 }) })
        const cluster = clusterWith([a, b])

        await expect(cluster.request('blockchain.headers.subscribe')).resolves.toEqual({ tip: 9 })
        expect(a.disconnect).not.toHaveBeenCalled()
        expect(b.disconnect).not.toHaveBeenCalled()
    })
})
