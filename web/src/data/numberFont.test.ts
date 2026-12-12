/// <reference types="node" />
import { existsSync, readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { fromBackupJson, toBackupJson } from '../domain'
import { prefsFromBackupSettings, SETTINGS_PAGE_TITLES } from '../screens/settings/settingsUtil'
import {
  BUNDLED_NUMBER_FONTS,
  DEFAULT_NUMBER_FONT,
  NUMBER_FONT_LABELS,
  NUMBER_FONT_SAMPLE,
  NUMBER_FONTS,
  NUMERAL_FONT_CHARACTERS,
  numberFontFamily,
  numberFontFiles,
  numeralUnicodeRange,
  parseNumberFont,
} from './numberFont'
import { DEFAULT_PREFS, PREF_KEYS, loadPrefs, savePref } from './prefs'
import { createMemoryStorage } from './storage'

const root = new URL('../../', import.meta.url)
const read = (path: string) => readFileSync(new URL(path, root), 'utf8')

/** Code points in a TrueType cmap (formats 4 and 12), enough to check the bundled fonts. */
function cmapCodePoints(buffer: Buffer): Set<number> {
  const tables = buffer.readUInt16BE(4)
  let cmap = -1
  for (let i = 0; i < tables; i++) {
    if (buffer.toString('latin1', 12 + 16 * i, 16 + 16 * i) === 'cmap') cmap = buffer.readUInt32BE(12 + 16 * i + 8)
  }
  const points = new Set<number>()
  const subtables = buffer.readUInt16BE(cmap + 2)
  for (let i = 0; i < subtables; i++) {
    const at = cmap + buffer.readUInt32BE(cmap + 4 + 8 * i + 4)
    const format = buffer.readUInt16BE(at)
    if (format === 4) {
      const segments = buffer.readUInt16BE(at + 6) / 2
      for (let s = 0; s < segments; s++) {
        const end = buffer.readUInt16BE(at + 14 + 2 * s)
        const start = buffer.readUInt16BE(at + 16 + 2 * segments + 2 * s)
        if (start !== 0xffff) for (let c = start; c <= end; c++) points.add(c)
      }
    } else if (format === 12) {
      const groups = buffer.readUInt32BE(at + 12)
      for (let g = 0; g < groups; g++) {
        const start = buffer.readUInt32BE(at + 16 + 12 * g)
        const end = buffer.readUInt32BE(at + 20 + 12 * g)
        for (let c = start; c <= end; c++) points.add(c)
      }
    }
  }
  return points
}

const settings = {
  theme: 'System',
  notificationsEnabled: false,
  notificationTime: '2026-12-01T12:00:00Z',
  fontName: '시스템 폰트',
  calendarStartWeekday: 1,
  showYearlyTotal: true,
}

describe('number font pref (숫자 글꼴)', () => {
  it('lists the iOS choices with Korean names, 동글 first and by default', () => {
    expect(NUMBER_FONTS).toEqual(['dongle', 'kongal', 'malang', 'sseukssak', 'futura', 'followText'])
    expect(NUMBER_FONTS.map((f) => NUMBER_FONT_LABELS[f])).toEqual([
      '동글(기본)',
      '콩알',
      '말랑',
      '쓱싹',
      'Futura',
      '글자 스타일 따라가기',
    ])
    expect(DEFAULT_NUMBER_FONT).toBe('dongle')
    expect(DEFAULT_PREFS.numberFont).toBe('dongle')
    expect(NUMBER_FONT_SAMPLE).toBe('3,250,000원 · −93.5K · 12월 2일')
    expect(SETTINGS_PAGE_TITLES.numberFont).toBe('숫자 글꼴')
  })

  it('parses stored values; unknown or missing → 동글', () => {
    for (const f of NUMBER_FONTS) expect(parseNumberFont(f)).toBe(f)
    expect(parseNumberFont(null)).toBe('dongle')
    expect(parseNumberFont(undefined)).toBe('dongle')
    expect(parseNumberFont('')).toBe('dongle')
    expect(parseNumberFont('comic')).toBe('dongle')
    expect(parseNumberFont('Futura')).toBe('dongle')
  })

  it('is kept on this device under mc.numberFont', () => {
    expect(PREF_KEYS.numberFont).toBe('mc.numberFont')
    const storage = createMemoryStorage()
    expect(loadPrefs(storage).numberFont).toBe('dongle')
    savePref(storage, 'numberFont', 'sseukssak')
    expect(storage.getItem('mc.numberFont')).toBe('sseukssak')
    expect(loadPrefs(storage).numberFont).toBe('sseukssak')
    storage.setItem('mc.numberFont', 'newer-font')
    expect(loadPrefs(storage).numberFont).toBe('dongle')
  })

  it('travels in the backup settings bundle as an optional field (unknown → 동글, as on iOS)', () => {
    const empty = { transactions: [], categories: [], savingsAccounts: [], paymentSources: [], monthlyConfigs: [] }
    const back = fromBackupJson(toBackupJson({ ...empty, settings: { ...settings, numberFont: 'malang' } }))
    expect(back.settings?.numberFont).toBe('malang')
    expect(prefsFromBackupSettings(back.settings).numberFont).toBe('malang')

    // Older files have no numberFont: this device keeps its choice.
    const old = fromBackupJson(toBackupJson({ ...empty, settings }))
    expect(old.settings && 'numberFont' in old.settings).toBe(false)
    expect('numberFont' in prefsFromBackupSettings(old.settings)).toBe(false)

    const odd = fromBackupJson(
      JSON.stringify({ ...JSON.parse(toBackupJson({ ...empty, settings })), settings: { ...settings, numberFont: 'gothic' } }),
    )
    expect(prefsFromBackupSettings(odd.settings).numberFont).toBe('dongle')
    const wrongType = fromBackupJson(
      JSON.stringify({ ...JSON.parse(toBackupJson({ ...empty, settings })), settings: { ...settings, numberFont: 3 } }),
    )
    expect(wrongType.settings && 'numberFont' in wrongType.settings).toBe(false)
  })

  it('names the bundled files and families; Futura and 따라가기 fetch nothing', () => {
    expect(BUNDLED_NUMBER_FONTS.map(numberFontFamily)).toEqual([
      'MoneyCheck Dongle',
      'MoneyCheck Kongal',
      'MoneyCheck Malang',
      'MoneyCheck Sseukssak',
    ])
    expect(numberFontFiles('dongle')).toEqual([
      '/fonts/numerals/MoneyCheckDongle-Regular.woff',
      '/fonts/numerals/MoneyCheckDongle-Bold.woff',
    ])
    expect(numberFontFiles('futura')).toEqual([])
    expect(numberFontFiles('followText')).toEqual([])
    for (const font of BUNDLED_NUMBER_FONTS) {
      for (const file of numberFontFiles(font)) {
        expect(existsSync(new URL(`public${file}`, root)), file).toBe(true)
        expect(existsSync(new URL(`public${file.replace(/\.woff$/, '.ttf')}`, root)), file).toBe(true)
      }
    }
    expect(read('public/fonts/numerals/OFL.txt')).toContain('SIL Open Font License')
  })
})

describe('numeral font coverage (unicode-range)', () => {
  const expected = [
    ...'0123456789',
    ',', '.', ':', '+', '%', '/', ' ', 'K', 'M', '−', '-',
    '원', '년', '월', '일', '건', '만', '억',
  ]

  it('covers exactly digits, , . : + % / space K M, both minus signs and 원 년 월 일 건 만 억', () => {
    expect([...NUMERAL_FONT_CHARACTERS].sort()).toEqual([...expected].sort())
    expect(numeralUnicodeRange()).toBe(
      'U+0020, U+0025, U+002B-003A, U+004B, U+004D, U+2212, U+AC74, U+B144, U+B9CC, U+C5B5, U+C6D0, U+C6D4, U+C77C',
    )
  })

  it('matches the characters inside every bundled font file', () => {
    const want = new Set(expected.map((c) => c.codePointAt(0)))
    for (const font of BUNDLED_NUMBER_FONTS) {
      for (const file of numberFontFiles(font)) {
        const ttf = readFileSync(new URL(`public${file.replace(/\.woff$/, '.ttf')}`, root))
        expect([...cmapCodePoints(ttf)].sort((a, b) => a - b), file).toEqual([...want].sort((a, b) => (a ?? 0) - (b ?? 0)))
      }
    }
  })

  it('limits every @font-face in styles/numerals.css to that range, regular 400 and bold 700', () => {
    const css = read('src/styles/numerals.css')
    const faces = css.match(/@font-face\s*{[^}]*}/g) ?? []
    // 4 bundled fonts × 2 weights + Futura × 2
    expect(faces).toHaveLength(10)
    for (const face of faces) {
      expect(face).toContain(`unicode-range: ${numeralUnicodeRange()};`)
      expect(face).toMatch(/font-weight: (400|700);/)
    }
    for (const font of BUNDLED_NUMBER_FONTS) {
      const family = numberFontFamily(font)
      const own = faces.filter((f) => f.includes(`'${family}'`))
      expect(own.map((f) => /font-weight: (\d+)/.exec(f)?.[1])).toEqual(['400', '700'])
      for (const file of numberFontFiles(font)) expect(own.join('\n')).toContain(`url('${file}') format('woff')`)
    }
  })

  it('puts the chosen numeral family in front of every 글자 스타일 (styles/themes.css)', () => {
    const css = read('src/styles/themes.css')
    expect(css).toContain("--font-num: 'MoneyCheck Dongle';")
    expect(css).toContain('--font: var(--font-num), var(--font-text);')
    for (const font of ['kongal', 'malang', 'sseukssak'] as const) {
      expect(css).toContain(`[data-num='${font}'] {\n  --font-num: '${numberFontFamily(font)}';`)
    }
    expect(css).toContain("[data-num='futura'] {\n  --font-num: 'MoneyCheck Futura';")
    // 따라가기: a family nothing declares, so numerals fall through to the style's own stack.
    const follow = /\[data-num='followText'\] {\n {2}--font-num: '([^']+)';/.exec(css)?.[1]
    expect(follow).toBeTruthy()
    expect(read('src/styles/numerals.css')).not.toContain(`'${follow}'`)
  })
})
