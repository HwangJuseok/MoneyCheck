// Font loading for the 글꼴 setting.
//
// Handmade fonts (동글, 뚱글, 말랑, 쓱싹, 콩알; made for this app, SIL OFL 1.1, public/fonts/handmade/OFL.txt) are
// declared with @font-face in styles/handmadeFonts.css (WOFF2, no unicode-range: they cover all 11,172 Hangul
// syllables, ASCII and the app's symbols). 주아 (Jua, the default 글꼴, SIL OFL 1.1) is declared the same way in
// styles/juaFont.css. The browser fetches a face when text uses it; index.html preloads the saved one before the
// first paint. Picking one in settings first waits for document.fonts.load, so the screen does not switch to the
// fallback and then swap.
//
// Downloadable free fonts (명조체 = 고운바탕, Pretendard, 개구, 고운돋움, 도현, 감자꽃, 나눔펜, 하이멜로디, 해바라기,
// 베이글) live on our own origin under
// /fonts/<family>/ (each with its OFL text) and are fetched only when a user picks one, or on app start when the saved
// style is one of them. Loaded faces are added to document.fonts under an "MC …" family name (styles/themes.css lists
// that name first, with a system stack as fallback, so text renders in the fallback until the font is ready and then
// swaps). 명조체 falls back to the device serif stack (AppleMyungjo on macOS), the others to --font-download-fallback.
//
// Nothing is fetched for the system styles. The browser HTTP cache keeps the files (vercel.json sets
// Cache-Control for /fonts/), and the service worker (src/sw/sw.ts) keeps every font fetched once in its own cache
// (cache-first); only the default 주아 file is precached.

import { useSyncExternalStore } from 'react'
import {
  HANDMADE_FONT_STYLES,
  isDownloadableFontStyle,
  isHandmadeFontStyle,
  type DownloadableFontStyle,
  type HandmadeFontStyle,
} from './prefs'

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
  /** Approximate download size, shown on the 글꼴 row before the first download. */
  sizeLabel: string
}

export const WEB_FONTS: Record<DownloadableFontStyle, WebFontSpec> = {
  // 명조체: 고운바탕 (Gowun Batang). iOS ships no Korean myeongjo, so the device serif stack alone drew Hangul in
  // gothic on iPhone. WOFF2 converted losslessly from the official TTFs (8.4 + 8.2 MB → 0.5 + 0.5 MB). iOS downloads
  // TTFs from the same folder (CTFontManager takes TTF / OTF only): "MoneyCheck Gowun Batang", a subset with the
  // KS X 1001 syllables, symbols and app characters and no hinting (1.6 + 1.5 MB, tools/free-fonts/build.py).
  serif: {
    family: 'MC Gowun Batang',
    faces: [
      { url: '/fonts/gowunbatang/GowunBatang-Regular.woff2', format: 'woff2', weight: '400' },
      { url: '/fonts/gowunbatang/GowunBatang-Bold.woff2', format: 'woff2', weight: '700' },
    ],
    sizeLabel: '1.0MB',
  },
  pretendard: {
    family: 'MC Pretendard',
    faces: [
      { url: '/fonts/pretendard/Pretendard-Regular.woff2', format: 'woff2', weight: '400' },
      { url: '/fonts/pretendard/Pretendard-Bold.woff2', format: 'woff2', weight: '700' },
    ],
    sizeLabel: '1.6MB',
  },
  // 개구: "MoneyCheck Gaegu" (tools/free-fonts/build.py), the official Regular / Bold with the digits 0-9 set to one
  // width per weight (494 / 495), everything else as in the original, full glyph set; iOS downloads its KS X 1001
  // subset TTFs from the same folder. 고운돋움: WOFF2 converted losslessly from the official TTF like 고운바탕
  // (7.2 → 0.4 MB); iOS downloads the smaller "MoneyCheck Gowun Dodum" subset TTF (FontDownloadManager).
  gaegu: {
    family: 'MC Gaegu',
    faces: [
      { url: '/fonts/gaegu/MoneyCheckGaegu-Regular.woff2', format: 'woff2', weight: '400' },
      { url: '/fonts/gaegu/MoneyCheckGaegu-Bold.woff2', format: 'woff2', weight: '700' },
    ],
    sizeLabel: '0.8MB',
  },
  gowundodum: {
    family: 'MC Gowun Dodum',
    faces: [{ url: '/fonts/gowundodum/GowunDodum-Regular.woff2', format: 'woff2', weight: '400' }],
    sizeLabel: '0.4MB',
  },
  // Six more free Korean fonts (2026-12-13), official TTFs from github.com/google/fonts (ofl/<name>, SIL OFL 1.1).
  // All cover the 2,350 KS X 1001 syllables and ASCII (감자꽃·하이멜로디·나눔펜 all 11,172). Single-weight fonts
  // serve every weight (100 900), like 주아, so the browser draws no synthetic bold; 해바라기 has Medium (used as
  // regular) and Bold. 도현, 감자꽃, 나눔펜, 하이멜로디 and 베이글 had proportional digits and no tnum, so they are
  // served as "MoneyCheck <Name>" (tools/free-fonts/build.py: digits 0-9 set to one width, everything else as in the
  // original, full glyph set; 나눔펜's is "MoneyCheck Pen Script" because "Nanum" is an OFL Reserved Font Name).
  // 해바라기 already has equal digits and is the original file. iOS gets the same fonts as TTF, 감자꽃·나눔펜·
  // 하이멜로디 as KS X 1001 subsets (12.6 / 3.2 / 12.6 MB → 1.2 / 1.3 / 1.2 MB).
  dohyeon: {
    family: 'MC Do Hyeon',
    faces: [{ url: '/fonts/dohyeon/MoneyCheckDoHyeon-Regular.woff2', format: 'woff2', weight: '100 900' }],
    sizeLabel: '0.2MB',
  },
  gamjaflower: {
    family: 'MC Gamja Flower',
    faces: [{ url: '/fonts/gamjaflower/MoneyCheckGamjaFlower-Regular.woff2', format: 'woff2', weight: '100 900' }],
    sizeLabel: '0.9MB',
  },
  nanumpen: {
    family: 'MC Pen Script',
    faces: [{ url: '/fonts/nanumpenscript/MoneyCheckPenScript-Regular.woff2', format: 'woff2', weight: '100 900' }],
    sizeLabel: '0.6MB',
  },
  himelody: {
    family: 'MC Hi Melody',
    faces: [{ url: '/fonts/himelody/MoneyCheckHiMelody-Regular.woff2', format: 'woff2', weight: '100 900' }],
    sizeLabel: '0.9MB',
  },
  sunflower: {
    family: 'MC Sunflower',
    faces: [
      { url: '/fonts/sunflower/Sunflower-Medium.woff2', format: 'woff2', weight: '400' },
      { url: '/fonts/sunflower/Sunflower-Bold.woff2', format: 'woff2', weight: '700' },
    ],
    sizeLabel: '0.3MB',
  },
  bagel: {
    family: 'MC Bagel Fat One',
    faces: [{ url: '/fonts/bagelfatone/MoneyCheckBagelFatOne-Regular.woff2', format: 'woff2', weight: '100 900' }],
    sizeLabel: '0.4MB',
  },
}

const HANDMADE_FILE_STEMS: Record<HandmadeFontStyle, string> = {
  dongle: 'MoneyCheckDongle',
  ttunggle: 'MoneyCheckTtunggle',
  malang: 'MoneyCheckMalang',
  sseukssak: 'MoneyCheckSseukssak',
  kongal: 'MoneyCheckKongal',
}

/** CSS family of a handmade font ("MoneyCheck Dongle", …), as declared in styles/handmadeFonts.css. */
export function handmadeFontFamily(style: HandmadeFontStyle): string {
  return `MoneyCheck ${HANDMADE_FILE_STEMS[style].slice('MoneyCheck'.length)}`
}

/** Weights of every handmade font: Regular 400 and Bold 700 (600 and up pick Bold). */
export const HANDMADE_WEIGHTS = [
  { name: 'Regular', weight: 400 },
  { name: 'Bold', weight: 700 },
] as const

/** WOFF2 files (Regular, Bold) of a handmade font under public/; index.html preloads the saved font's. */
export function handmadeFontFiles(style: HandmadeFontStyle): string[] {
  return HANDMADE_WEIGHTS.map(({ name }) => `/fonts/handmade/${HANDMADE_FILE_STEMS[style]}-${name}.woff2`)
}

/** Every handmade WOFF2 file the app references (styles/handmadeFonts.css, index.html). */
export const ALL_HANDMADE_FONT_FILES: readonly string[] = HANDMADE_FONT_STYLES.flatMap(handmadeFontFiles)

/**
 * 주아 (the default 글꼴): shipped like the handmade fonts, declared in styles/juaFont.css, preloaded by index.html.
 * The file is "MoneyCheck Jua", Jua with equal-width digits and added symbols (tools/jua-tabular/build.py); the file
 * name carries the build revision because /fonts/ is cached for 30 days.
 */
export const JUA_FONT = {
  family: 'MC Jua',
  /** Single weight, declared for every weight (font-weight: 100 900) so no synthetic bold is drawn. */
  file: '/fonts/jua/MoneyCheckJua-Regular-v3.woff2',
} as const

export type FontLoadStatus = 'idle' | 'loading' | 'loaded' | 'error'

export interface LoadableFace {
  load(): Promise<unknown>
}

/** The parts of the FontFace API the loader uses (injected so tests can mock it). */
export interface FontEnvironment {
  createFace(family: string, source: string, descriptors: { weight: string; style: string }): LoadableFace
  addFace(face: LoadableFace): void
  /**
   * Loads a face declared in CSS (document.fonts.load(font, text)). Must reject when nothing usable loaded (a
   * missing file), so a handmade font is never applied without its file.
   */
  loadDeclared(font: string, text: string): Promise<void>
}

export interface FontLoader {
  /** Loads the style's font files once. Resolves at once for system styles (no fetch). Rejects on failure. */
  load(style: string): Promise<void>
  status(style: string): FontLoadStatus
  subscribe(listener: () => void): () => void
}

/** Styles the loader fetches: 주아, the handmade fonts and the downloadable free fonts. */
type LoadableStyle = 'jua' | HandmadeFontStyle | DownloadableFontStyle

function isLoadableStyle(style: string): style is LoadableStyle {
  return style === 'jua' || isHandmadeFontStyle(style) || isDownloadableFontStyle(style)
}

/** Sample text for document.fonts.load: a Hangul syllable and a digit (the faces have no unicode-range anyway; 주아 has both). */
const HANDMADE_PROBE_TEXT = '가1'

export function createFontLoader(getEnvironment: () => FontEnvironment | null): FontLoader {
  const statuses = new Map<LoadableStyle, FontLoadStatus>()
  const pending = new Map<LoadableStyle, Promise<void>>()
  const listeners = new Set<() => void>()

  const setStatus = (style: LoadableStyle, status: FontLoadStatus) => {
    statuses.set(style, status)
    listeners.forEach((listener) => listener())
  }

  const fetchFaces = async (style: LoadableStyle, env: FontEnvironment) => {
    if (style === 'jua') {
      await env.loadDeclared(`400 16px '${JUA_FONT.family}'`, HANDMADE_PROBE_TEXT)
      return
    }
    if (isHandmadeFontStyle(style)) {
      const family = handmadeFontFamily(style)
      await Promise.all(HANDMADE_WEIGHTS.map(({ weight }) => env.loadDeclared(`${weight} 16px '${family}'`, HANDMADE_PROBE_TEXT)))
      return
    }
    const spec = WEB_FONTS[style]
    const faces = spec.faces.map((face) =>
      env.createFace(spec.family, `url(${face.url}) format('${face.format}')`, { weight: face.weight, style: 'normal' }),
    )
    await Promise.all(faces.map((face) => face.load()))
    // Add only after every face loaded, so a style is never half applied.
    faces.forEach((face) => env.addFace(face))
  }

  const load = (style: string): Promise<void> => {
    if (!isLoadableStyle(style) || statuses.get(style) === 'loaded') return Promise.resolve()
    const existing = pending.get(style)
    if (existing) return existing

    setStatus(style, 'loading')
    const promise = Promise.resolve()
      .then(async () => {
        const env = getEnvironment()
        if (!env) throw new Error('FontFace API is not available')
        await fetchFaces(style, env)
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
    status: (style) => (isLoadableStyle(style) ? (statuses.get(style) ?? 'idle') : 'loaded'),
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
    loadDeclared: async (font, text) => {
      const faces = await document.fonts.load(font, text)
      // A 404 can surface as an empty list or an errored face instead of a rejection, depending on the browser.
      if (faces.length === 0 || faces.some((face) => face.status === 'error')) throw new Error(`font not loaded: ${font}`)
    },
  }
}

export const fontLoader = createFontLoader(browserFontEnvironment)

/** Load status of a style (system styles are always 'loaded'). */
export function useFontLoadStatus(style: string): FontLoadStatus {
  const snapshot = () => fontLoader.status(style)
  // Same getter for the server snapshot, so the rows also render in renderToStaticMarkup tests.
  return useSyncExternalStore(fontLoader.subscribe, snapshot, snapshot)
}
