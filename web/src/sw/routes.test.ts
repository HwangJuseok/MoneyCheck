import { describe, expect, it } from 'vitest'
import { cacheKeyFor, precacheKeys, routeFor, type PrecacheEntry } from './routes'

const ORIGIN = 'https://mnck.vercel.app'
const entries: PrecacheEntry[] = [
  { url: '/index.html', revision: 'aaaa' },
  { url: '/assets/index-abc.js', revision: null },
  { url: '/assets/GraphSheet-def.js', revision: null },
  { url: '/manifest.webmanifest', revision: 'bbbb' },
  { url: '/fonts/jua/MoneyCheckJua-Regular-v3.woff2', revision: 'cccc' },
]
const keys = precacheKeys(entries)

const get = (path: string, mode = 'cors') => routeFor({ url: path.startsWith('http') ? path : ORIGIN + path, method: 'GET', mode }, ORIGIN, keys)
const nav = (path: string) => get(path, 'navigate')

describe('cacheKeyFor', () => {
  it('adds the revision to unhashed files only', () => {
    expect(cacheKeyFor({ url: '/index.html', revision: 'aaaa' })).toBe('/index.html?__mcrev=aaaa')
    expect(cacheKeyFor({ url: '/assets/x-1.js', revision: null })).toBe('/assets/x-1.js')
  })
})

describe('routeFor', () => {
  it('serves every app page (SPA routes, legal pages, demo) from the cached index.html', () => {
    for (const path of ['/', '/?demo=1', '/privacy', '/terms', '/support', '/guardian-confirm?token=x']) {
      expect(nav(path)).toEqual({ kind: 'shell', key: '/index.html?__mcrev=aaaa' })
    }
    expect(nav('/index.html')).toEqual({ kind: 'precache', key: '/index.html?__mcrev=aaaa' })
  })

  it('serves precached chunks, manifest and the default font from the cache', () => {
    expect(get('/assets/GraphSheet-def.js')).toEqual({ kind: 'precache', key: '/assets/GraphSheet-def.js' })
    expect(get('/manifest.webmanifest')).toEqual({ kind: 'precache', key: '/manifest.webmanifest?__mcrev=bbbb' })
    expect(get('/fonts/jua/MoneyCheckJua-Regular-v3.woff2')).toEqual({
      kind: 'precache',
      key: '/fonts/jua/MoneyCheckJua-Regular-v3.woff2?__mcrev=cccc',
    })
  })

  it('caches other font files on first use', () => {
    expect(get('/fonts/handmade/MoneyCheckDongle-Regular.woff2')).toEqual({ kind: 'font' })
    expect(get('/fonts/gaegu/Gaegu-Bold.woff2')).toEqual({ kind: 'font' })
  })

  it('never handles the API, other origins or non-GET requests', () => {
    expect(get('/api/ocr')).toEqual({ kind: 'network' })
    expect(get('/api')).toEqual({ kind: 'network' })
    expect(nav('/api/child-consent-confirm?token=x')).toEqual({ kind: 'network' })
    expect(get('https://abcd.supabase.co/rest/v1/transactions?select=*')).toEqual({ kind: 'network' })
    expect(get('https://abcd.supabase.co/auth/v1/token?grant_type=pkce')).toEqual({ kind: 'network' })
    expect(get('https://cdn.jsdelivr.net/gh/tesseract-ocr/tessdata_best@4.1.0/kor.traineddata')).toEqual({ kind: 'network' })
    expect(routeFor({ url: ORIGIN + '/assets/index-abc.js', method: 'POST', mode: 'cors' }, ORIGIN, keys)).toEqual({ kind: 'network' })
    expect(routeFor({ url: ORIGIN + '/', method: 'HEAD', mode: 'navigate' }, ORIGIN, keys)).toEqual({ kind: 'network' })
  })

  it('leaves sign-in callbacks to the network', () => {
    expect(nav('/?code=abc')).toEqual({ kind: 'network' })
    expect(nav('/settings?error=access_denied&error_description=x')).toEqual({ kind: 'network' })
    expect(nav('/?token_hash=t&type=signup')).toEqual({ kind: 'network' })
  })

  it('does not answer a file opened directly with the app page', () => {
    expect(nav('/og-image.png')).toEqual({ kind: 'network' })
    expect(nav('/sw.js')).toEqual({ kind: 'network' })
    expect(nav('/ocr-eval.html')).toEqual({ kind: 'network' })
  })

  it('leaves unknown files and query variants to the network', () => {
    expect(get('/assets/old-chunk-zzz.js')).toEqual({ kind: 'network' })
    expect(get('/assets/index-abc.js?v=2')).toEqual({ kind: 'network' })
    expect(get('/og-image.png')).toEqual({ kind: 'network' })
    expect(get('/sw.js')).toEqual({ kind: 'network' })
    expect(get('/fonts/gaegu/Gaegu-Bold.woff2?x=1')).toEqual({ kind: 'network' })
    expect(get('not a url')).toEqual({ kind: 'network' })
  })

  it('goes to the network for pages when no shell is cached', () => {
    expect(routeFor({ url: ORIGIN + '/', method: 'GET', mode: 'navigate' }, ORIGIN, new Map())).toEqual({ kind: 'network' })
  })
})
