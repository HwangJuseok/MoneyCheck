// Builds the service worker: src/sw/sw.ts → dist/sw.js, with the precache manifest written into it.
//
// Hand-written instead of vite-plugin-pwa / Workbox: the worker is ~100 lines, has no dependencies, and this
// avoids a large build dependency whose Vite 8 (Rolldown) support would have to be tracked.
//
// Precached: index.html, every file the build puts in assets/ (all JS/CSS chunks, lazy ones too), and the
// public files index.html and the web manifest point at (icons, launch screen images, the default font), except
// the iPhone launch images (<link rel="apple-touch-startup-image">): iOS fetches those itself when the app is
// added to the home screen, never through the worker, and they are 26 files / 1.3 MB.
import { createHash } from 'node:crypto'
import { existsSync, readFileSync, statSync } from 'node:fs'
import path from 'node:path'
import type { Plugin, ResolvedConfig } from 'vite'

export const SW_FILE_NAME = 'sw.js'
const SW_SOURCE = 'src/sw/sw.ts'
/** Identifier in sw.ts replaced with the manifest JSON. */
export const MANIFEST_PLACEHOLDER = '__MC_SW_MANIFEST__'

interface PrecacheEntry {
  url: string
  revision: string | null
}

/** Content hash used as the revision of files without a hash in their name (first 16 hex digits of SHA-256). */
export function revisionOf(content: string | Uint8Array): string {
  return createHash('sha256').update(content).digest('hex').slice(0, 16)
}

/**
 * Root-relative file paths (`/x/y.ext`) that index.html refers to in attributes, CSS url() or script strings,
 * leaving out the iPhone launch images and the HTML's own source entry (/src/…).
 */
export function referencedPaths(html: string): string[] {
  const withoutStartupImages = html.replace(/<link\b[^>]*\brel=["']apple-touch-startup-image["'][^>]*>/gi, '')
  const found = new Set<string>()
  for (const match of withoutStartupImages.matchAll(/["'(](\/[A-Za-z0-9._~\-/@]+\.[A-Za-z0-9]+)(?=["')])/g)) {
    const url = match[1]
    if (url.startsWith('//') || url.startsWith('/src/') || url.startsWith('/assets/')) continue
    found.add(url)
  }
  return [...found].sort()
}

/** Icon paths listed in a web app manifest. */
export function manifestIconPaths(manifestJson: string): string[] {
  try {
    const manifest = JSON.parse(manifestJson) as { icons?: { src?: unknown }[] }
    return (manifest.icons ?? [])
      .map((icon) => icon.src)
      .filter((src): src is string => typeof src === 'string' && src.startsWith('/') && !src.startsWith('//'))
  } catch {
    return []
  }
}

/** The manifest written into sw.js; `version` is derived from every entry, so any change gives a new sw.js. */
export function buildManifest(entries: PrecacheEntry[]): { version: string; entries: PrecacheEntry[] } {
  const sorted = [...entries].sort((a, b) => a.url.localeCompare(b.url))
  return { version: revisionOf(JSON.stringify(sorted)), entries: sorted }
}

export function serviceWorkerPlugin(): Plugin {
  let config: ResolvedConfig
  return {
    name: 'moneycheck:service-worker',
    apply: 'build',
    enforce: 'post',
    configResolved(resolved) {
      config = resolved
    },
    buildStart() {
      if (config.build.ssr) return
      this.emitFile({ type: 'chunk', id: path.resolve(config.root, SW_SOURCE), fileName: SW_FILE_NAME })
    },
    generateBundle: {
      order: 'post',
      handler(_options, bundle) {
        const sw = bundle[SW_FILE_NAME]
        if (!sw || sw.type !== 'chunk') return this.error(`${SW_FILE_NAME} was not built`)
        // sw.js is a classic script: it must not import other chunks.
        if (sw.imports.length > 0 || sw.dynamicImports.length > 0) {
          return this.error(`${SW_FILE_NAME} must be self-contained, but imports ${sw.imports.join(', ')}`)
        }
        const html = bundle['index.html']
        if (!html || html.type !== 'asset') return this.error('index.html is missing from the bundle')
        const htmlSource = typeof html.source === 'string' ? html.source : Buffer.from(html.source).toString('utf8')

        const entries: PrecacheEntry[] = [{ url: '/index.html', revision: revisionOf(htmlSource) }]
        for (const fileName of Object.keys(bundle)) {
          if (fileName.startsWith('assets/') && !fileName.endsWith('.map')) entries.push({ url: `/${fileName}`, revision: null })
        }

        const publicDir = config.publicDir
        const readPublic = (url: string): Buffer | null => {
          const file = path.join(publicDir, url)
          if (!file.startsWith(publicDir + path.sep) || !existsSync(file) || !statSync(file).isFile()) return null
          return readFileSync(file)
        }
        const publicPaths = new Set(referencedPaths(htmlSource))
        for (const url of [...publicPaths]) {
          if (url.endsWith('.webmanifest')) {
            const manifestFile = readPublic(url)
            if (manifestFile) manifestIconPaths(manifestFile.toString('utf8')).forEach((icon) => publicPaths.add(icon))
          }
        }
        for (const url of [...publicPaths].sort()) {
          const content = readPublic(url)
          if (!content) {
            this.warn(`index.html refers to ${url}, which is not in public/: not precached`)
            continue
          }
          entries.push({ url, revision: revisionOf(content) })
        }

        const manifest = buildManifest(entries)
        const parts = sw.code.split(MANIFEST_PLACEHOLDER)
        if (parts.length !== 2) return this.error(`${SW_FILE_NAME}: expected one ${MANIFEST_PLACEHOLDER}, found ${parts.length - 1}`)
        sw.code = parts.join(JSON.stringify(manifest))
      },
    },
  }
}
