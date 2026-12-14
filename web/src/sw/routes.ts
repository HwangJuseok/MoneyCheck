// What the service worker (./sw.ts) does with each request. Pure: shared by the worker build and the unit tests
// (routes.test.ts). The precache list is written into sw.js at build time (vite-plugins/serviceWorker.ts).

/** One file of the app shell. `revision` is a content hash for files without a hash in the name, else null. */
export interface PrecacheEntry {
  url: string
  revision: string | null
}

/** Injected into sw.js by the build. `version` changes whenever any entry changes (new deploy → new sw.js). */
export interface SwManifest {
  version: string
  entries: PrecacheEntry[]
}

/** The app shell every navigation gets (vercel.json rewrites SPA routes to it too). */
export const SHELL_URL = '/index.html'
/** One cache per build: `mc-precache-<version>`; older ones are removed when a new worker activates. */
export const PRECACHE_PREFIX = 'mc-precache-'
/** Font files under /fonts/ (versioned by file name), kept across builds. */
export const FONT_CACHE = 'mc-fonts-v1'

/** Message the page sends to a waiting worker to activate it now (src/sw/register.ts). */
export const SKIP_WAITING_MESSAGE = 'mc-sw-skip-waiting'

/**
 * Query parameters of sign-in / e-mail link callbacks (Supabase PKCE `?code=`, errors, token links). Such
 * navigations go to the network untouched.
 */
const AUTH_PARAMS = ['code', 'error', 'error_description', 'access_token', 'refresh_token', 'token_hash']

/** Cache key of an entry: unhashed files carry their revision, so a changed file never matches an old copy. */
export function cacheKeyFor(entry: PrecacheEntry): string {
  return entry.revision ? `${entry.url}?__mcrev=${entry.revision}` : entry.url
}

/** pathname → cache key of every precached file. */
export function precacheKeys(entries: readonly PrecacheEntry[]): Map<string, string> {
  return new Map(entries.map((entry) => [entry.url, cacheKeyFor(entry)]))
}

export type Route =
  /** A precached file (cache first). */
  | { kind: 'precache'; key: string }
  /** A page of the app (navigation): the precached index.html. */
  | { kind: 'shell'; key: string }
  /** A font file: cache first, stored on first download. */
  | { kind: 'font' }
  /** Not handled by the worker (API, other origins, auth callbacks, anything else). */
  | { kind: 'network' }

export interface RequestInfo {
  url: string
  method: string
  /** Request.mode ('navigate' for page loads). */
  mode: string
}

const NETWORK: Route = { kind: 'network' }

/** Decides how the worker answers a request. `origin` is the app's origin, `keys` from precacheKeys(). */
export function routeFor(request: RequestInfo, origin: string, keys: ReadonlyMap<string, string>): Route {
  if (request.method !== 'GET') return NETWORK
  let url: URL
  try {
    url = new URL(request.url)
  } catch {
    return NETWORK
  }
  // Supabase, CDNs (OCR data), anything not ours.
  if (url.origin !== origin) return NETWORK
  const path = url.pathname
  if (path === '/api' || path.startsWith('/api/')) return NETWORK

  if (request.mode === 'navigate') {
    if (AUTH_PARAMS.some((name) => url.searchParams.has(name))) return NETWORK
    const file = !url.search ? keys.get(path) : undefined
    if (file) return { kind: 'precache', key: file }
    // A file that is not a page (/og-image.png, /sw.js, …) opened directly.
    const last = path.slice(path.lastIndexOf('/') + 1)
    if (last.includes('.') && path !== SHELL_URL) return NETWORK
    const shell = keys.get(SHELL_URL)
    return shell ? { kind: 'shell', key: shell } : NETWORK
  }

  if (!url.search) {
    const key = keys.get(path)
    if (key) return { kind: 'precache', key }
  }
  if (path.startsWith('/fonts/') && !url.search) return { kind: 'font' }
  return NETWORK
}
