// Service worker (built to /sw.js by vite-plugins/serviceWorker.ts, registered by ./register.ts).
//
// - Precache: index.html, every JS/CSS chunk of the build (lazy sheets too), manifest, icons, the launch screen
//   images and the default font. Pages and chunks come from the cache, so the home-screen app starts without
//   waiting for the network and opens offline.
// - /fonts/*: cache first, stored when first downloaded (file names carry the version).
// - Never handled: /api/*, other origins (Supabase, OCR data CDNs), sign-in callbacks, non-GET.
// - Updates: a new deploy changes sw.js (the precache list is inside it). The new worker installs in the
//   background and waits; the page activates it at a safe moment and reloads (./register.ts).
import {
  FONT_CACHE,
  PRECACHE_PREFIX,
  SKIP_WAITING_MESSAGE,
  cacheKeyFor,
  precacheKeys,
  routeFor,
  type PrecacheEntry,
  type SwManifest,
} from './routes'

declare const self: ServiceWorkerGlobalScope
/** Replaced with the JSON manifest by the build. */
declare const __MC_SW_MANIFEST__: SwManifest

const manifest: SwManifest = __MC_SW_MANIFEST__
const CACHE = PRECACHE_PREFIX + manifest.version
const keys = precacheKeys(manifest.entries)

async function sha256Hex(data: ArrayBuffer): Promise<string> {
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', data))
  return Array.from(digest, (byte) => byte.toString(16).padStart(2, '0')).join('')
}

/** Copy of `response` with `body` (drops the redirect flag and encoding headers that no longer apply). */
function storedResponse(response: Response, body: ArrayBuffer): Response {
  const headers = new Headers(response.headers)
  headers.delete('content-encoding')
  headers.delete('content-length')
  return new Response(body, { status: response.status, statusText: response.statusText, headers })
}

async function precacheEntry(cache: Cache, oldCaches: Cache[], entry: PrecacheEntry): Promise<void> {
  const key = cacheKeyFor(entry)
  if (await cache.match(key)) return
  // Unchanged since the last build: reuse the stored copy instead of downloading it again.
  for (const old of oldCaches) {
    const hit = await old.match(key)
    if (hit) return cache.put(key, hit)
  }
  // Hashed /assets/ files may come from the HTTP cache (immutable); unhashed ones are revalidated.
  const response = await fetch(entry.url, { cache: entry.revision ? 'no-cache' : 'default', credentials: 'same-origin' })
  if (!response.ok) throw new Error(`precache ${entry.url}: HTTP ${response.status}`)
  const body = await response.arrayBuffer()
  // The server may already have a newer deploy than this sw.js: do not store a file under the wrong revision.
  if (entry.revision && !(await sha256Hex(body)).startsWith(entry.revision)) {
    throw new Error(`precache ${entry.url}: content does not match this build`)
  }
  await cache.put(key, storedResponse(response, body))
}

self.addEventListener('install', (event) => {
  event.waitUntil(
    (async () => {
      const names = await caches.keys()
      const oldCaches = await Promise.all(
        names.filter((name) => name.startsWith(PRECACHE_PREFIX) && name !== CACHE).map((name) => caches.open(name)),
      )
      const cache = await caches.open(CACHE)
      await Promise.all(manifest.entries.map((entry) => precacheEntry(cache, oldCaches, entry)))
      // First install: nothing to replace, take over right away. Updates wait for the page (./register.ts).
      if (!self.registration.active) await self.skipWaiting()
    })(),
  )
})

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      const names = await caches.keys()
      await Promise.all(
        names.filter((name) => name.startsWith(PRECACHE_PREFIX) && name !== CACHE).map((name) => caches.delete(name)),
      )
      await self.clients.claim()
    })(),
  )
})

self.addEventListener('message', (event) => {
  if ((event.data as { type?: unknown } | null)?.type === SKIP_WAITING_MESSAGE) void self.skipWaiting()
})

async function fromPrecache(request: Request, key: string): Promise<Response> {
  const cache = await caches.open(CACHE)
  const hit = await cache.match(key)
  return hit ?? fetch(request)
}

async function font(event: FetchEvent): Promise<Response> {
  const { request } = event
  const cache = await caches.open(FONT_CACHE)
  const hit = await cache.match(request.url)
  if (hit) return hit
  const response = await fetch(request)
  if (response.status === 200 && response.type === 'basic') {
    event.waitUntil(cache.put(request.url, response.clone()).catch(() => undefined))
  }
  return response
}

self.addEventListener('fetch', (event) => {
  const { request } = event
  const route = routeFor(request, self.location.origin, keys)
  switch (route.kind) {
    case 'precache':
    case 'shell':
      event.respondWith(fromPrecache(request, route.key))
      return
    case 'font':
      event.respondWith(font(event))
      return
    case 'network':
      return
  }
})
