/*
 * apps/web/public/sw.js — the nito.cash service worker.
 *
 * MISSION (the PWA install + offline display, owner feature 2026-12-17):
 *   1. Satisfy the install-to-homescreen criteria (the manifest is live at
 *      /manifest.json; iOS gets its icon + splash screens via index.html).
 *   2. Serve the app shell OFFLINE so an installed launch with no network
 *      can still boot and display the persisted last-known balances (the
 *      `offline` store module) beneath the OfflineBanner.
 *
 * THE OWNER'S CONTRACTS (confirmed 2026-12-17):
 *   - "Cached code only ever loads when you're actually offline" — the
 *     document/navigation request is NETWORK-FIRST: every online launch
 *     fetches fresh index.html, so stale wallet code can never serve while
 *     online. The cached copy answers ONLY when the network fetch itself
 *     fails.
 *   - NO API/DATA CACHING — balances come from the persisted store
 *     snapshot, never from this cache. Chain, prover, scanner and ticker
 *     traffic is not intercepted at all.
 *
 * Strategy table:
 *   - navigations (the HTML document)  → network-first, cache fallback
 *   - /assets/* (Vite content-hashed) → cache-first (immutable names)
 *   - other same-origin statics (icons/, splash/, js/, manifest, favicon)
 *                                     → stale-while-revalidate
 *   - everything else (cross-origin, POST, ...) → passthrough
 *
 * NOTE: WebSockets (the Fulcrum cluster, Nostr) never reach this handler —
 * the fetch event does not fire for WebSocket upgrades.
 */

/* Cache identity. Bump the version to invalidate every prior shell cache
   (the activate handler below deletes caches that do not match). */
const SHELL_CACHE = 'nito-shell-v1'

/* Install: no precache list (a hand-rolled worker cannot know the hashed
   asset names at author time — the runtime fetch handler below fills the
   cache on the first online visit). skipWaiting: a newly deployed worker
   takes over promptly; nothing is precached, so there is no window where a
   half-updated cache could serve. */
self.addEventListener('install', (event) => {
    self.skipWaiting()
    event.waitUntil(caches.open(SHELL_CACHE))
})

/* Activate: drop every cache from a previous version, then claim the open
   clients so the offline shell serves immediately after the first install. */
self.addEventListener('activate', (event) => {
    event.waitUntil((async () => {
        const names = await caches.keys()
        await Promise.all(names.filter((name) => name !== SHELL_CACHE).map((name) => caches.delete(name)))
        await self.clients.claim()
    })())
})

/* Fetch: the strategy table above. */
self.addEventListener('fetch', (event) => {
    const req = event.request

    /* Only same-origin GETs are cacheable shell traffic; POSTs and
       cross-origin calls pass through untouched. */
    if (req.method !== 'GET') return

    const url = new URL(req.url)
    if (url.origin !== self.location.origin) return

    /* The app document (SPA route changes are same-document via the hash
       router, so a navigate request is the initial load): network-first so
       ONLINE launches always run the latest deployed code; the cached copy
       answers only when the network fails (offline). */
    if (req.mode === 'navigate') {
        event.respondWith((async () => {
            try {
                const fresh = await fetch(req)

                /* Cache the good response for the next offline launch
                   (cloned BEFORE return — a response body reads once). */
                if (fresh && fresh.ok) {
                    const cache = await caches.open(SHELL_CACHE)
                    cache.put(req, fresh.clone())
                }

                return fresh
            } catch (_err) {
                /* Offline: the last cached document, else an honest 503. */
                const cached = await caches.match(req)
                if (cached) return cached

                return new Response('Nito.cash is offline and no cached app shell exists yet — launch once while online first.', {
                    status: 503,
                    statusText: 'Offline',
                    headers: { 'Content-Type': 'text/plain; charset=utf-8' },
                })
            }
        })())
        return
    }

    /* Immutable build assets (Vite content-hashed filenames): cache-first.
       A deploy changes the names, so a cached asset can never be stale. */
    if (url.pathname.includes('/assets/')) {
        event.respondWith((async () => {
            const cached = await caches.match(req)
            if (cached) return cached

            const fresh = await fetch(req)
            if (fresh && fresh.ok) {
                const cache = await caches.open(SHELL_CACHE)
                cache.put(req, fresh.clone())
            }
            return fresh
        })())
        return
    }

    /* Every other same-origin static (public/: icons, splash screens,
       manifest, favicon, the QR-scanner worker): stale-while-revalidate —
       serve the cached copy immediately, refresh it in the background so
       a redeploy's changed statics converge. */
    event.respondWith((async () => {
        const cached = await caches.match(req)

        /* The background refresh: swallowed when it fails (offline) — the
           cached copy above is the answer then. */
        const refresh = fetch(req)
            .then((fresh) => {
                if (fresh && fresh.ok) {
                    caches.open(SHELL_CACHE).then((cache) => cache.put(req, fresh.clone()))
                }
                return fresh
            })
            .catch(() => undefined)

        return cached || (await refresh) || new Response('', { status: 504, statusText: 'Offline' })
    })())
})
