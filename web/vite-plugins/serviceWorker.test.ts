import { describe, expect, it } from 'vitest'
import { buildManifest, manifestIconPaths, referencedPaths, revisionOf } from './serviceWorker'

describe('referencedPaths', () => {
  const html = `
    <link rel="icon" type="image/svg+xml" href="/favicon.svg" />
    <link rel="apple-touch-icon" sizes="180x180" href="/apple-touch-icon.png" />
    <link rel="manifest" href="/manifest.webmanifest" />
    <script>
      if (font === 'jua') files = ['/fonts/jua/MoneyCheckJua-Regular-v3.woff2']
      return '/fonts/handmade/MoneyCheck' + handmade[font] + '-' + weight + '.woff2'
      new Image().src = '/logo.svg'
      new Image().src = dark ? "/splash/wordmark-dark.png" : '/splash/wordmark-light.png'
    </script>
    <link rel="apple-touch-startup-image" media="screen and (device-width: 320px)" href="/splash/splash-320x568@2x-light.png" />
    <style> .ls-logo { background: url('/logo.svg') center; } .x { background: url(/splash/other.png) } </style>
    <meta property="og:image" content="https://mnck.vercel.app/og-image.png" />
    <script type="module" crossorigin src="/assets/index-abc.js"></script>
    <script type="module" src="/src/main.tsx"></script>
  `

  it('finds icons, manifest, launch screen images and the default font', () => {
    expect(referencedPaths(html)).toEqual([
      '/apple-touch-icon.png',
      '/favicon.svg',
      '/fonts/jua/MoneyCheckJua-Regular-v3.woff2',
      '/logo.svg',
      '/manifest.webmanifest',
      '/splash/other.png',
      '/splash/wordmark-dark.png',
      '/splash/wordmark-light.png',
    ])
  })

  it('leaves out iPhone launch images, build chunks, source files, absolute URLs and partial paths', () => {
    const paths = referencedPaths(html)
    expect(paths.some((p) => p.includes('splash-320x568'))).toBe(false)
    expect(paths.some((p) => p.startsWith('/assets/') || p.startsWith('/src/'))).toBe(false)
    expect(paths).not.toContain('/og-image.png')
    expect(paths.some((p) => p.startsWith('/fonts/handmade'))).toBe(false)
  })
})

describe('manifestIconPaths', () => {
  it('lists root-relative icon paths', () => {
    const json = JSON.stringify({ icons: [{ src: '/icon-192.png' }, { src: '/maskable-512.png' }, { src: 'https://x/y.png' }, {}] })
    expect(manifestIconPaths(json)).toEqual(['/icon-192.png', '/maskable-512.png'])
    expect(manifestIconPaths('not json')).toEqual([])
  })
})

describe('buildManifest', () => {
  it('sorts entries and changes the version when any file changes', () => {
    const a = buildManifest([
      { url: '/index.html', revision: revisionOf('<html>1') },
      { url: '/assets/a-1.js', revision: null },
    ])
    expect(a.entries.map((e) => e.url)).toEqual(['/assets/a-1.js', '/index.html'])
    const same = buildManifest([
      { url: '/assets/a-1.js', revision: null },
      { url: '/index.html', revision: revisionOf('<html>1') },
    ])
    expect(same.version).toBe(a.version)
    const changed = buildManifest([
      { url: '/index.html', revision: revisionOf('<html>2') },
      { url: '/assets/a-1.js', revision: null },
    ])
    expect(changed.version).not.toBe(a.version)
  })

  it('uses a SHA-256 prefix the worker can check', () => {
    expect(revisionOf('abc')).toBe('ba7816bf8f01cfea')
  })
})
