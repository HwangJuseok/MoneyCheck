/// <reference types="node" />
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { createFontLoader, WEB_FONTS, type FontEnvironment, type LoadableFace } from './fontLoader'
import { FONT_DESCRIPTIONS } from './fontPreview'
import {
  DOWNLOADABLE_FONT_STYLES,
  FONT_STYLE_LABELS,
  FONT_STYLES,
  fontStyleFromIOS,
  isDownloadableFontStyle,
  loadPrefs,
  parseFontStyle,
} from './prefs'
import type { KeyValueStorage } from './storage'

function memoryStorage(entries: Record<string, string> = {}): KeyValueStorage {
  const map = new Map(Object.entries(entries))
  return {
    getItem: (key) => map.get(key) ?? null,
    setItem: (key, value) => void map.set(key, value),
    removeItem: (key) => void map.delete(key),
  }
}

/**
 * Family name of a TTF / OTF file as Core Text reports it (kCTFontFamilyNameAttribute): the typographic family (name
 * ID 16) if there is one, else name ID 1 (Windows Unicode English records).
 */
function sfntFamilyName(buf: Buffer): string | undefined {
  const found = new Map<number, string>()
  const numTables = buf.readUInt16BE(4)
  for (let i = 0; i < numTables; i++) {
    const rec = 12 + i * 16
    if (buf.toString('latin1', rec, rec + 4) !== 'name') continue
    const table = buf.readUInt32BE(rec + 8)
    const count = buf.readUInt16BE(table + 2)
    const strings = table + buf.readUInt16BE(table + 4)
    for (let r = 0; r < count; r++) {
      const at = table + 6 + r * 12
      const [platform, encoding, language, nameId, length, offset] = [0, 2, 4, 6, 8, 10].map((o) => buf.readUInt16BE(at + o))
      if (platform !== 3 || encoding !== 1 || language !== 0x409 || (nameId !== 1 && nameId !== 16)) continue
      found.set(nameId, Buffer.from(buf.subarray(strings + offset, strings + offset + length)).swap16().toString('utf16le'))
    }
  }
  return found.get(16) ?? found.get(1)
}

interface MockFace extends LoadableFace {
  family: string
  source: string
  weight: string
}

function mockEnvironment(options: { fail?: (source: string) => boolean } = {}) {
  const created: MockFace[] = []
  const added: MockFace[] = []
  const declared: string[] = []
  let resolveAll: (() => void) | null = null
  const gate = new Promise<void>((resolve) => {
    resolveAll = resolve
  })
  const env: FontEnvironment = {
    createFace: (family, source, descriptors) => {
      const face: MockFace = {
        family,
        source,
        weight: descriptors.weight,
        load: async () => {
          await gate
          if (options.fail?.(source)) throw new Error('network')
          return face
        },
      }
      created.push(face)
      return face
    },
    addFace: (face) => void added.push(face as MockFace),
    loadDeclared: async (font) => {
      declared.push(font)
      await gate
      if (options.fail?.(font)) throw new Error('missing')
    },
  }
  return { env, created, added, declared, release: () => resolveAll?.() }
}

afterEach(() => {
  vi.restoreAllMocks()
})

describe('font style prefs', () => {
  it('lists 주아 (the default) first, then the other free fonts, the system styles and the handmade fonts last', () => {
    expect(FONT_STYLES[0]).toBe('jua')
    expect(FONT_STYLES.slice(1, 10)).toEqual([
      'pretendard',
      'gaegu',
      'gowundodum',
      'dohyeon',
      'gamjaflower',
      'nanumpen',
      'himelody',
      'sunflower',
      'bagel',
    ])
    expect(FONT_STYLES.slice(10, 15)).toEqual(['system', 'serif', 'rounded', 'monospace', 'light'])
    expect(FONT_STYLES.slice(15)).toEqual(['dongle', 'ttunggle', 'malang', 'sseukssak', 'kongal'])
    // the labels are kept in the same order (they also name the iOS cases)
    expect(Object.keys(FONT_STYLE_LABELS)).toEqual([...FONT_STYLES])
    // iOS AppFontStyle declares its cases (allCases = the settings list) in the same order
    const swift = readFileSync(new URL('../../../MoneyCheck/Helpers/AppAppearance.swift', import.meta.url), 'utf8')
    const enumBody = swift.slice(swift.indexOf('public enum AppFontStyle'), swift.indexOf('public static let defaultStyle'))
    const iosOrder = [...enumBody.matchAll(/^\s+case \w+ = "([^"]+)"$/gm)].map((m) => m[1])
    expect(iosOrder).toEqual(FONT_STYLES.map((s) => FONT_STYLE_LABELS[s]))
    // 명조체 keeps its stored value 'serif' but is downloaded too (고운바탕); 주아 ships with the app
    expect(DOWNLOADABLE_FONT_STYLES).toEqual([
      'serif',
      'pretendard',
      'gaegu',
      'gowundodum',
      'dohyeon',
      'gamjaflower',
      'nanumpen',
      'himelody',
      'sunflower',
      'bagel',
    ])
    expect(DOWNLOADABLE_FONT_STYLES.every((s) => (FONT_STYLES as readonly string[]).includes(s))).toBe(true)
    expect(FONT_STYLE_LABELS).toMatchObject({ pretendard: 'Pretendard', jua: '주아', gaegu: '개구', gowundodum: '고운돋움' })
    // six more free fonts (2026-12-13); the labels are the iOS AppFontStyle rawValues
    expect(FONT_STYLE_LABELS).toMatchObject({
      dohyeon: '도현',
      gamjaflower: '감자꽃',
      nanumpen: '펜 손글씨',
      himelody: '하이멜로디',
      sunflower: '해바라기',
      bagel: '베이글',
    })
  })

  it('parses stored values and falls back to the default 주아 for unknown ones', () => {
    expect(parseFontStyle('jua')).toBe('jua')
    expect(parseFontStyle('dongle')).toBe('dongle')
    expect(parseFontStyle('serif')).toBe('serif')
    expect(parseFontStyle('ttunggle')).toBe('ttunggle')
    expect(parseFontStyle('comic-sans')).toBe('jua')
    expect(parseFontStyle('')).toBe('jua')
    expect(parseFontStyle(null)).toBe('jua')
    expect(loadPrefs(memoryStorage()).fontStyle).toBe('jua')
    expect(loadPrefs(memoryStorage({ 'mc.font': 'dongle' })).fontStyle).toBe('dongle')
    expect(loadPrefs(memoryStorage({ 'mc.font': 'gowundodum' })).fontStyle).toBe('gowundodum')
    expect(loadPrefs(memoryStorage({ 'mc.font': 'some-future-font' })).fontStyle).toBe('jua')
    // the former key alone still works (merge, data/prefs.ts)
    expect(loadPrefs(memoryStorage({ 'mc.fontStyle': 'gowundodum' })).fontStyle).toBe('gowundodum')
  })

  it('maps iOS AppFontStyle rawValues, including the new ones', () => {
    expect(fontStyleFromIOS('주아')).toBe('jua')
    expect(fontStyleFromIOS('Pretendard')).toBe('pretendard')
    expect(fontStyleFromIOS('개구')).toBe('gaegu')
    expect(fontStyleFromIOS('고운돋움')).toBe('gowundodum')
    expect(fontStyleFromIOS('도현')).toBe('dohyeon')
    expect(fontStyleFromIOS('감자꽃')).toBe('gamjaflower')
    expect(fontStyleFromIOS('펜 손글씨')).toBe('nanumpen')
    expect(fontStyleFromIOS('나눔펜')).toBe('nanumpen') // former name, same day
    expect(fontStyleFromIOS('하이멜로디')).toBe('himelody')
    expect(fontStyleFromIOS('해바라기')).toBe('sunflower')
    expect(fontStyleFromIOS('베이글')).toBe('bagel')
    expect(fontStyleFromIOS('동글')).toBe('dongle')
    expect(fontStyleFromIOS('뚱글')).toBe('ttunggle')
    expect(fontStyleFromIOS('콩알')).toBe('kongal')
    expect(fontStyleFromIOS('없는 글꼴')).toBeNull()
  })

  it('knows which styles are downloadable', () => {
    expect(isDownloadableFontStyle('jua')).toBe(false)
    expect(isDownloadableFontStyle('dongle')).toBe(false)
    expect(isDownloadableFontStyle('serif')).toBe(true)
    expect(isDownloadableFontStyle('system')).toBe(false)
    expect(isDownloadableFontStyle('rounded')).toBe(false)
    expect(isDownloadableFontStyle('nope')).toBe(false)
  })

  it('points every downloadable style at same-origin /fonts/ files', () => {
    for (const style of DOWNLOADABLE_FONT_STYLES) {
      const spec = WEB_FONTS[style]
      expect(spec.family.startsWith('MC ')).toBe(true)
      expect(spec.faces.length).toBeGreaterThan(0)
      for (const face of spec.faces) expect(face.url).toMatch(/^\/fonts\/[a-z]+\/[A-Za-z-]+\.(woff2|ttf|otf)$/)
    }
  })

  it('serves every downloadable style as WOFF2 sized from the real files, next to its OFL text', () => {
    for (const style of DOWNLOADABLE_FONT_STYLES) {
      const spec = WEB_FONTS[style]
      const dir = new URL(`../../public${spec.faces[0].url.replace(/[^/]+$/, '')}`, import.meta.url)
      let total = 0
      for (const face of spec.faces) {
        expect(face.format, face.url).toBe('woff2')
        expect(face.url, face.url).toMatch(/\.woff2$/)
        const file = new URL(face.url.split('/').pop()!, dir)
        expect(readFileSync(file).toString('latin1', 0, 4), face.url).toBe('wOF2')
        total += statSync(file).size
      }
      expect(spec.sizeLabel, style).toBe(`${(total / 1_000_000).toFixed(1)}MB`)
      expect(existsSync(new URL('OFL.txt', dir)), `${style} OFL.txt`).toBe(true)
    }
  })

  it('matches the iOS download specs (FontDownloadManager.swift): same folders, files, family names and real sizes', () => {
    const swift = readFileSync(new URL('../../../MoneyCheck/Services/FontDownloadManager.swift', import.meta.url), 'utf8')
    const specs = [...swift.matchAll(/directory: "([a-z]+)",\s*fileNames: \[([^\]]+)\],\s*familyName: "([^"]+)", summary: "([^"]+)", sizeLabel: "([^"]+)"/g)]
    expect(specs).toHaveLength(DOWNLOADABLE_FONT_STYLES.length)
    for (const [, directory, names, familyName, summary, sizeLabel] of specs) {
      const files = [...names.matchAll(/"([^"]+)"/g)].map((m) => m[1])
      const dir = new URL(`../../public/fonts/${directory}/`, import.meta.url)
      const total = files.reduce((sum, name) => sum + statSync(new URL(name, dir)).size, 0)
      expect(sizeLabel, directory).toBe(`${(total / 1_000_000).toFixed(1)}MB`)
      // one row description on both platforms (FONT_DESCRIPTIONS = DownloadableFontSpec.summary)
      const style = DOWNLOADABLE_FONT_STYLES.find((s) => WEB_FONTS[s].faces[0].url.startsWith(`/fonts/${directory}/`))
      expect(style, directory).toBeDefined()
      expect(FONT_DESCRIPTIONS[style!], directory).toBe(summary)
      for (const name of files) {
        const file = new URL(name, dir)
        // the iOS file limit (FontDownloadManager.maximumFileBytes), TrueType / OpenType only (CTFontManager)
        expect(statSync(file).size, name).toBeLessThan(20_000_000)
        expect(name, name).toMatch(/\.(ttf|otf)$/)
        // FontDownloadManager.validatedFamily compares the file's family with familyName
        expect(sfntFamilyName(readFileSync(file)), name).toBe(familyName)
      }
      // nothing else is left in the folder (old file names stay unused once a font is replaced)
      const referenced = new Set([...files, ...WEB_FONTS[style!].faces.map((f) => f.url.split('/').pop()!), 'OFL.txt'])
      expect(readdirSync(dir).filter((name) => !referenced.has(name)), directory).toEqual([])
    }
  })

  it('serves the fonts it modifies under "MoneyCheck <Name>" (OFL: a modified version is renamed)', () => {
    // tools/free-fonts/build.py: digits set to one width (도현·감자꽃·나눔펜·하이멜로디·베이글·개구) and/or the iOS subset
    for (const style of ['dohyeon', 'gamjaflower', 'nanumpen', 'himelody', 'bagel', 'gaegu'] as const) {
      const url = WEB_FONTS[style].faces[0].url
      expect(url, style).toMatch(/\/MoneyCheck[A-Za-z]+-Regular\.woff2$/)
    }
    // Nanum Pen declares the Reserved Font Names "Nanum, …": the modified font and its CSS family must not carry them
    expect(WEB_FONTS.nanumpen.family).toBe('MC Pen Script')
    expect(WEB_FONTS.nanumpen.faces[0].url.split('/').pop()).not.toMatch(/nanum/i)
    const css = readFileSync(new URL('../styles/themes.css', import.meta.url), 'utf8')
    expect(css).toContain("[data-font='nanumpen'] {\n  --font-text: 'MC Pen Script', var(--font-download-fallback);")
  })

  it('downloads 고운바탕 (Regular + Bold) for 명조체, and ships its files with the OFL text', () => {
    const spec = WEB_FONTS.serif
    expect(spec.family).toBe('MC Gowun Batang')
    expect(spec.faces.map((f) => [f.url, f.weight])).toEqual([
      ['/fonts/gowunbatang/GowunBatang-Regular.woff2', '400'],
      ['/fonts/gowunbatang/GowunBatang-Bold.woff2', '700'],
    ])
    const dir = new URL('../../public/fonts/gowunbatang/', import.meta.url)
    let total = 0
    for (const face of spec.faces) {
      const file = new URL(face.url.split('/').pop()!, dir)
      expect(readFileSync(file).toString('latin1', 0, 4)).toBe('wOF2')
      total += statSync(file).size
    }
    // the row's "처음 고를 때 …를 내려받아요" size
    expect(spec.sizeLabel).toBe(`${(total / 1_000_000).toFixed(1)}MB`)
    // iOS downloads its smaller subset TTFs, "MoneyCheck Gowun Batang", from the same folder (FontDownloadManager,
    // tools/free-fonts/build.py)
    for (const name of ['MoneyCheckGowunBatang-Regular-ios.ttf', 'MoneyCheckGowunBatang-Bold-ios.ttf', 'OFL.txt']) {
      expect(existsSync(new URL(name, dir)), name).toBe(true)
    }
    // the page stack names 고운바탕 first, the device serifs (AppleMyungjo on macOS) while it downloads
    const css = readFileSync(new URL('../styles/themes.css', import.meta.url), 'utf8')
    expect(css).toContain("[data-font='serif'] {\n  --font-text: 'MC Gowun Batang', var(--font-serif-fallback);")
    expect(css).toMatch(/--font-serif-fallback: Georgia, [^;]*'AppleMyungjo'[^;]*serif;/)
  })
})

describe('createFontLoader', () => {
  it('fetches nothing for system styles', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch')
    const { env, created } = mockEnvironment()
    const getEnv = vi.fn(() => env)
    const loader = createFontLoader(getEnv)
    for (const style of ['system', 'rounded', 'monospace', 'light', 'unknown']) {
      await loader.load(style)
      expect(loader.status(style)).toBe('loaded')
    }
    expect(getEnv).not.toHaveBeenCalled()
    expect(created).toHaveLength(0)
    expect(fetchSpy).not.toHaveBeenCalled()
  })

  it('loads every face once, then adds them and reports loaded', async () => {
    const { env, created, added, release } = mockEnvironment()
    const loader = createFontLoader(() => env)
    const seen: string[] = []
    loader.subscribe(() => seen.push(loader.status('gaegu')))

    expect(loader.status('gaegu')).toBe('idle')
    const first = loader.load('gaegu')
    const second = loader.load('gaegu')
    expect(second).toBe(first)
    expect(loader.status('gaegu')).toBe('loading')
    await Promise.resolve()
    await Promise.resolve()
    expect(added).toHaveLength(0)

    release()
    await first
    expect(created.map((f) => [f.family, f.weight])).toEqual([
      ['MC Gaegu', '400'],
      ['MC Gaegu', '700'],
    ])
    expect(created[0].source).toBe("url(/fonts/gaegu/MoneyCheckGaegu-Regular.woff2) format('woff2')")
    expect(added).toHaveLength(2)
    expect(loader.status('gaegu')).toBe('loaded')
    expect(seen).toEqual(['loading', 'loaded'])

    await loader.load('gaegu')
    expect(created).toHaveLength(2)
  })

  it('reports an error, adds nothing, and retries on the next call', async () => {
    let failing = true
    const { env, created, added, release } = mockEnvironment({ fail: (source) => failing && source.includes('Bold') })
    release()
    const loader = createFontLoader(() => env)

    await expect(loader.load('pretendard')).rejects.toThrow('network')
    expect(loader.status('pretendard')).toBe('error')
    expect(added).toHaveLength(0)

    failing = false
    await loader.load('pretendard')
    expect(loader.status('pretendard')).toBe('loaded')
    expect(created).toHaveLength(4)
    expect(added.map((f) => f.weight)).toEqual(['400', '700'])
  })

  it('loads both weights of a handmade font through document.fonts (declared in CSS), adding no faces', async () => {
    const { env, created, added, declared, release } = mockEnvironment()
    const loader = createFontLoader(() => env)
    const pending = loader.load('ttunggle')
    expect(loader.status('ttunggle')).toBe('loading')
    release()
    await pending
    expect(declared).toEqual(["400 16px 'MoneyCheck Ttunggle'", "700 16px 'MoneyCheck Ttunggle'"])
    expect(created).toHaveLength(0)
    expect(added).toHaveLength(0)
    expect(loader.status('ttunggle')).toBe('loaded')
    await loader.load('ttunggle')
    expect(declared).toHaveLength(2)
  })

  it('loads the shipped 주아 (one face for every weight, declared in styles/juaFont.css) through document.fonts', async () => {
    const { env, created, added, declared, release } = mockEnvironment()
    const loader = createFontLoader(() => env)
    expect(loader.status('jua')).toBe('idle')
    const pending = loader.load('jua')
    release()
    await pending
    expect(declared).toEqual(["400 16px 'MC Jua'"])
    expect(created).toHaveLength(0)
    expect(added).toHaveLength(0)
    expect(loader.status('jua')).toBe('loaded')
    expect(WEB_FONTS).not.toHaveProperty('jua')
  })

  it('reports an error for a handmade font whose file is missing, so it is not applied', async () => {
    const { env, release } = mockEnvironment({ fail: (font) => font.startsWith('700') })
    release()
    const loader = createFontLoader(() => env)
    await expect(loader.load('kongal')).rejects.toThrow('missing')
    expect(loader.status('kongal')).toBe('error')
  })

  it('fails cleanly when the FontFace API is missing', async () => {
    const loader = createFontLoader(() => null)
    await expect(loader.load('jua')).rejects.toThrow()
    expect(loader.status('jua')).toBe('error')
  })

  it('keeps styles independent', async () => {
    const { env, release } = mockEnvironment()
    release()
    const loader = createFontLoader(() => env)
    await loader.load('jua')
    expect(loader.status('jua')).toBe('loaded')
    expect(loader.status('gowundodum')).toBe('idle')
  })
})
