// Lazy loader for the downloadable font styles (Pretendard, 주아, 개구, 고운돋움).
//
// The files live on our own origin under /fonts/<family>/ (web/public/fonts, each with its OFL text) and are
// fetched only when a user picks one of these styles, or on app start when the saved style is one of them.
// Nothing is fetched for the built-in styles. Loaded faces are added to document.fonts under an "MC …"
// family name (styles/themes.css lists that name first, with the system stack as fallback, so text renders
// in the fallback until the font is ready and then swaps). The browser HTTP cache keeps the files
// (vercel.json sets Cache-Control for /fonts/); there is no service worker, so nothing is precached.

import { useSyncExternalStore } from 'react'
import { isDownloadableFontStyle, type DownloadableFontStyle } from './prefs'

interface WebFontFace {
  url: string
  format: 'woff2' | 'truetype' | 'opentype'
  /** CSS font-weight descriptor: a single weight, or a range when one face should serve every weight. */
  weight: string
}

export interface WebFontSpec {
  /** Family name registered in document.fonts (also used in styles/themes.css). */
  family: string
  faces: readonly WebFontFace[]
  /** Approximate download size, shown on the 글자 스타일 row before the first download. */
  sizeLabel: string
}

export const WEB_FONTS: Record<DownloadableFontStyle, WebFontSpec> = {
  pretendard: {
    family: 'MC Pretendard',
    faces: [
      { url: '/fonts/pretendard/Pretendard-Regular.woff2', format: 'woff2', weight: '400' },
      { url: '/fonts/pretendard/Pretendard-Bold.woff2', format: 'woff2', weight: '700' },
    ],
    sizeLabel: '1.6MB',
  },
  jua: {
    family: 'MC Jua',
    // Jua has a single (already heavy) weight: let it serve every weight instead of a synthetic bold.
    faces: [{ url: '/fonts/jua/Jua-Regular.ttf', format: 'truetype', weight: '100 900' }],
    sizeLabel: '2.1MB',
  },
  gaegu: {
    family: 'MC Gaegu',
    faces: [
      { url: '/fonts/gaegu/Gaegu-Regular.ttf', format: 'truetype', weight: '400' },
      { url: '/fonts/gaegu/Gaegu-Bold.ttf', format: 'truetype', weight: '700' },
    ],
    sizeLabel: '6.1MB',
  },
  gowundodum: {
    family: 'MC Gowun Dodum',
    faces: [{ url: '/fonts/gowundodum/GowunDodum-Regular.ttf', format: 'truetype', weight: '400' }],
    sizeLabel: '7.2MB',
  },
}

export type FontLoadStatus = 'idle' | 'loading' | 'loaded' | 'error'

export interface LoadableFace {
  load(): Promise<unknown>
}

/** The parts of the FontFace API the loader uses (injected so tests can mock it). */
export interface FontEnvironment {
  createFace(family: string, source: string, descriptors: { weight: string; style: string }): LoadableFace
  addFace(face: LoadableFace): void
}

export interface FontLoader {
  /** Loads the style's font files once. Resolves at once for built-in styles (no fetch). Rejects on failure. */
  load(style: string): Promise<void>
  status(style: string): FontLoadStatus
  subscribe(listener: () => void): () => void
}

export function createFontLoader(getEnvironment: () => FontEnvironment | null): FontLoader {
  const statuses = new Map<DownloadableFontStyle, FontLoadStatus>()
  const pending = new Map<DownloadableFontStyle, Promise<void>>()
  const listeners = new Set<() => void>()

  const setStatus = (style: DownloadableFontStyle, status: FontLoadStatus) => {
    statuses.set(style, status)
    listeners.forEach((listener) => listener())
  }

  const load = (style: string): Promise<void> => {
    if (!isDownloadableFontStyle(style) || statuses.get(style) === 'loaded') return Promise.resolve()
    const existing = pending.get(style)
    if (existing) return existing

    const spec = WEB_FONTS[style]
    setStatus(style, 'loading')
    const promise = Promise.resolve()
      .then(async () => {
        const env = getEnvironment()
        if (!env) throw new Error('FontFace API is not available')
        const faces = spec.faces.map((face) =>
          env.createFace(spec.family, `url(${face.url}) format('${face.format}')`, { weight: face.weight, style: 'normal' }),
        )
        await Promise.all(faces.map((face) => face.load()))
        // Add only after every face loaded, so a style is never half applied.
        faces.forEach((face) => env.addFace(face))
        setStatus(style, 'loaded')
      })
      .catch((error: unknown) => {
        setStatus(style, 'error')
        throw error
      })
      .finally(() => {
        pending.delete(style)
      })
    pending.set(style, promise)
    return promise
  }

  return {
    load,
    status: (style) => (isDownloadableFontStyle(style) ? (statuses.get(style) ?? 'idle') : 'loaded'),
    subscribe: (listener) => {
      listeners.add(listener)
      return () => {
        listeners.delete(listener)
      }
    },
  }
}

function browserFontEnvironment(): FontEnvironment | null {
  if (typeof FontFace === 'undefined' || typeof document === 'undefined' || !document.fonts) return null
  return {
    createFace: (family, source, descriptors) => new FontFace(family, source, descriptors),
    addFace: (face) => {
      document.fonts.add(face as FontFace)
    },
  }
}

export const fontLoader = createFontLoader(browserFontEnvironment)

/** Load status of a style (built-in styles are always 'loaded'). */
export function useFontLoadStatus(style: string): FontLoadStatus {
  const snapshot = () => fontLoader.status(style)
  // Same getter for the server snapshot, so the rows also render in renderToStaticMarkup tests.
  return useSyncExternalStore(fontLoader.subscribe, snapshot, snapshot)
}
