/// <reference types="node" />
// 글꼴 (one setting for letters and numbers, docs/font-merge-plan.md): merge of the former 글자 스타일 + 숫자 글꼴,
// storage, backup restore, the handmade font files and the CSS that uses them.
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { fromBackupJson, toBackupJson } from '../domain'
import { prefsFromBackupSettings, SETTINGS_PAGE_TITLES } from '../screens/settings/settingsUtil'
import { ALL_HANDMADE_FONT_FILES, handmadeFontFamily, handmadeFontFiles, JUA_FONT } from './fontLoader'
import { NUMERAL_UNITS, numberRuns } from './numberRuns'
import {
  DEFAULT_FONT_STYLE,
  DEFAULT_PREFS,
  fontDisplayName,
  fontSizeScale,
  fontStyleFromBackup,
  FONT_SIZE_SCALE,
  FONT_STYLES,
  HANDMADE_FONT_STYLES,
  LEGACY_FONT_KEYS,
  loadPrefs,
  mergeFontPrefs,
  PREF_KEYS,
  savePref,
} from './prefs'
import { createMemoryStorage } from './storage'

const root = new URL('../../', import.meta.url)
const read = (path: string) => readFileSync(new URL(path, root), 'utf8')

/**
 * Handmade WOFF2 files not built / copied into public/fonts/handmade yet (tools/numeral-fonts/out). Empty this as
 * they arrive: the test below fails both when a listed file exists and when an unlisted one is missing.
 */
const PENDING_HANDMADE_FILES: readonly string[] = []

function storageWith(entries: Record<string, string>) {
  const storage = createMemoryStorage()
  for (const [key, value] of Object.entries(entries)) storage.setItem(key, value)
  return storage
}

describe('글꼴 choices', () => {
  it('lists 주아 (the default) first, then the other free fonts, the system styles and the handmade fonts last', () => {
    expect(HANDMADE_FONT_STYLES).toEqual(['dongle', 'ttunggle', 'malang', 'sseukssak', 'kongal'])
    expect(FONT_STYLES.map(fontDisplayName)).toEqual([
      '주아(기본)',
      'Pretendard',
      '개구',
      '고운돋움',
      '도현',
      '감자꽃',
      '펜 손글씨',
      '하이멜로디',
      '해바라기',
      '베이글',
      '시스템 폰트',
      '명조체',
      '둥근 고딕',
      '고정폭 폰트',
      '얇은 캡션',
      '동글',
      '뚱글',
      '말랑',
      '쓱싹',
      '콩알',
    ])
    expect(DEFAULT_FONT_STYLE).toBe('jua')
    expect(DEFAULT_PREFS.fontStyle).toBe('jua')
    expect(DEFAULT_PREFS).not.toHaveProperty('numberFont')
    expect(SETTINGS_PAGE_TITLES.font).toBe('글꼴')
    expect(SETTINGS_PAGE_TITLES).not.toHaveProperty('numberFont')
  })
})

describe('merge(글자 스타일, 숫자 글꼴) → 글꼴', () => {
  // [former 글자 스타일, former 숫자 글꼴, 글꼴]
  const table: [string | null, string | null, string][] = [
    // 1. a handmade style wins
    ['ttunggle', 'futura', 'ttunggle'],
    ['dongle', null, 'dongle'],
    // 2. any other style except 시스템 폰트 is kept, whatever the numerals were
    ['serif', 'dongle', 'serif'],
    ['monospace', 'kongal', 'monospace'],
    ['light', 'futura', 'light'],
    ['jua', 'followText', 'jua'],
    ['gowundodum', null, 'gowundodum'],
    // 3. 시스템 폰트: the numeral font decides
    ['system', 'dongle', 'dongle'], // an explicit 동글 stays 동글
    ['system', 'kongal', 'kongal'],
    ['system', 'malang', 'malang'],
    ['system', 'sseukssak', 'sseukssak'],
    ['system', 'futura', 'system'],
    ['system', 'followText', 'system'],
    ['system', null, 'jua'],
    ['system', 'comic', 'jua'],
    // missing / unknown style counts as 시스템 폰트
    [null, null, 'jua'], // new install → the default 주아
    [null, 'dongle', 'dongle'],
    [null, 'futura', 'system'],
    [null, 'sseukssak', 'sseukssak'],
    ['comic', 'followText', 'system'],
    ['comic', null, 'jua'],
  ]

  it.each(table)('%s + %s → %s', (style, num, expected) => {
    expect(mergeFontPrefs(style, num)).toBe(expected)
  })
})

describe('글꼴 storage (mc.font)', () => {
  it('saves only mc.font and keeps the former keys untouched', () => {
    expect(PREF_KEYS.fontStyle).toBe('mc.font')
    expect(LEGACY_FONT_KEYS).toEqual({ fontStyle: 'mc.fontStyle', numberFont: 'mc.numberFont' })
    const storage = storageWith({ 'mc.fontStyle': 'system', 'mc.numberFont': 'dongle' })
    expect(loadPrefs(storage).fontStyle).toBe('dongle')
    savePref(storage, 'fontStyle', 'jua')
    expect(storage.getItem('mc.font')).toBe('jua')
    expect(storage.getItem('mc.fontStyle')).toBe('system')
    expect(storage.getItem('mc.numberFont')).toBe('dongle')
    expect(loadPrefs(storage).fontStyle).toBe('jua')
  })

  it('migrates existing users from the former keys while mc.font is missing', () => {
    // nothing saved (new install) → the default 주아; an explicit 동글 (either key) stays 동글
    expect(loadPrefs(createMemoryStorage()).fontStyle).toBe('jua')
    expect(loadPrefs(storageWith({ 'mc.numberFont': 'dongle' })).fontStyle).toBe('dongle')
    expect(loadPrefs(storageWith({ 'mc.fontStyle': 'dongle' })).fontStyle).toBe('dongle')
    expect(loadPrefs(storageWith({ 'mc.font': 'dongle' })).fontStyle).toBe('dongle')
    expect(loadPrefs(storageWith({ 'mc.fontStyle': 'nope', 'mc.numberFont': 'nope' })).fontStyle).toBe('jua')
    expect(loadPrefs(storageWith({ 'mc.fontStyle': 'system', 'mc.numberFont': 'futura' })).fontStyle).toBe('system')
    expect(loadPrefs(storageWith({ 'mc.fontStyle': 'system', 'mc.numberFont': 'followText' })).fontStyle).toBe('system')
    expect(loadPrefs(storageWith({ 'mc.fontStyle': 'serif', 'mc.numberFont': 'kongal' })).fontStyle).toBe('serif')
    expect(loadPrefs(storageWith({ 'mc.fontStyle': 'system', 'mc.numberFont': 'malang' })).fontStyle).toBe('malang')
    // a saved mc.font wins; an unknown one (newer client) becomes the default 주아
    expect(loadPrefs(storageWith({ 'mc.font': 'system', 'mc.numberFont': 'malang' })).fontStyle).toBe('system')
    expect(loadPrefs(storageWith({ 'mc.font': 'newer-font', 'mc.fontStyle': 'serif' })).fontStyle).toBe('jua')
  })
})

describe('글꼴 from a backup (iOS fontName + numberFont)', () => {
  const empty = { transactions: [], categories: [], savingsAccounts: [], paymentSources: [], monthlyConfigs: [] }
  const settings = {
    theme: 'System',
    notificationsEnabled: false,
    notificationTime: '2026-12-01T12:00:00Z',
    fontName: '시스템 폰트',
    calendarStartWeekday: 1,
    showYearlyTotal: true,
  }
  const restored = (extra: Record<string, unknown>) =>
    prefsFromBackupSettings(fromBackupJson(toBackupJson({ ...empty, settings: { ...settings, ...extra } })).settings)

  it('restores older files by merging the former 글자 스타일 name and 숫자 글꼴', () => {
    expect(restored({ numberFont: 'dongle' }).fontStyle).toBe('dongle')
    expect(restored({ numberFont: 'malang' }).fontStyle).toBe('malang')
    expect(restored({ numberFont: 'futura' }).fontStyle).toBe('system')
    expect(restored({ fontName: '명조체', numberFont: 'kongal' }).fontStyle).toBe('serif')
    expect(restored({ fontName: '주아' }).fontStyle).toBe('jua')
    // the oldest files have no numberFont: 시스템 폰트 → the default 주아
    expect(restored({}).fontStyle).toBe('jua')
    expect(restored({ fontName: '없는 글꼴' }).fontStyle).toBe('jua')
  })

  it('restores newer files (fontName = the new 글꼴 name, numberFont kept for older clients)', () => {
    expect(restored({ fontName: '동글', numberFont: 'dongle' }).fontStyle).toBe('dongle')
    expect(restored({ fontName: '뚱글', numberFont: 'ttunggle' }).fontStyle).toBe('ttunggle')
    expect(restored({ fontName: '콩알', numberFont: 'kongal' }).fontStyle).toBe('kongal')
    expect(restored({ fontName: '시스템 폰트', numberFont: 'followText' }).fontStyle).toBe('system')
    expect(restored({ fontName: '고운돋움', numberFont: 'followText' }).fontStyle).toBe('gowundodum')
    expect(fontStyleFromBackup('쓱싹', 'followText')).toBe('sseukssak')
    expect(restored({ fontName: '말랑' })).not.toHaveProperty('numberFont')
  })
})

describe('handmade font files (public/fonts/handmade)', () => {
  it('names one Regular + Bold WOFF2 per font', () => {
    expect(HANDMADE_FONT_STYLES.map(handmadeFontFamily)).toEqual([
      'MoneyCheck Dongle',
      'MoneyCheck Ttunggle',
      'MoneyCheck Malang',
      'MoneyCheck Sseukssak',
      'MoneyCheck Kongal',
    ])
    expect(handmadeFontFiles('dongle')).toEqual([
      '/fonts/handmade/MoneyCheckDongle-Regular.woff2',
      '/fonts/handmade/MoneyCheckDongle-Bold.woff2',
    ])
    expect(ALL_HANDMADE_FONT_FILES).toHaveLength(10)
  })

  it('has every expected file except the pending list (the missing ones are exactly PENDING_HANDMADE_FILES)', () => {
    const missing = ALL_HANDMADE_FONT_FILES.filter((file) => !existsSync(new URL(`public${file}`, root)))
    expect(missing, 'files missing from public/fonts/handmade (update PENDING_HANDMADE_FILES when files arrive)').toEqual(
      [...PENDING_HANDMADE_FILES],
    )
    for (const file of ALL_HANDMADE_FONT_FILES.filter((f) => !missing.includes(f))) {
      expect(readFileSync(new URL(`public${file}`, root)).toString('latin1', 0, 4), file).toBe('wOF2')
    }
    // nothing unexpected in the folder
    const extra = readdirSync(new URL('public/fonts/handmade/', root)).filter(
      (name) => name !== 'OFL.txt' && !ALL_HANDMADE_FONT_FILES.includes(`/fonts/handmade/${name}`),
    )
    expect(extra).toEqual([])
    expect(read('public/fonts/handmade/OFL.txt')).toContain('SIL Open Font License')
  })

  it('declares every file in styles/handmadeFonts.css (woff2, swap, no unicode-range), imported by index.css', () => {
    const css = read('src/styles/handmadeFonts.css')
    const faces = css.match(/@font-face\s*{[^}]*}/g) ?? []
    expect(faces).toHaveLength(10)
    for (const face of faces) {
      expect(face).not.toContain('unicode-range')
      expect(face).toContain('font-display: swap;')
    }
    for (const style of HANDMADE_FONT_STYLES) {
      const own = faces.filter((f) => f.includes(`font-family: '${handmadeFontFamily(style)}';`))
      expect(own.map((f) => /font-weight: (\d+)/.exec(f)?.[1])).toEqual(['400', '700'])
      const [regular, bold] = handmadeFontFiles(style)
      expect(own[0]).toContain(`src: url('${regular}') format('woff2');`)
      expect(own[1]).toContain(`src: url('${bold}') format('woff2');`)
    }
    const index = read('src/index.css')
    expect(index).toContain("@import './styles/handmadeFonts.css';")
    expect(index).not.toContain('numerals.css')
  })

  it('ships 주아 (the default) as one WOFF2 face for every weight in styles/juaFont.css, imported by index.css', () => {
    const css = read('src/styles/juaFont.css')
    const faces = css.match(/@font-face\s*{[^}]*}/g) ?? []
    expect(faces).toHaveLength(1)
    expect(faces[0]).toContain(`font-family: '${JUA_FONT.family}';`)
    expect(faces[0]).toContain(`src: url('${JUA_FONT.file}') format('woff2');`)
    // single weight: one face for every weight, so the browser draws no synthetic bold
    expect(faces[0]).toContain('font-weight: 100 900;')
    expect(faces[0]).toContain('font-display: swap;')
    expect(faces[0]).not.toContain('unicode-range')
    expect(read('src/index.css')).toContain("@import './styles/juaFont.css';")
    expect(read(`public${JUA_FONT.file}`).slice(0, 4)).toBe('wOF2')
    expect(read('public/fonts/jua/OFL.txt')).toContain('SIL Open Font License')
    // the tabular-digit build (tools/jua-tabular/build.py) under a new path; the original Jua files are gone
    expect(JUA_FONT.file).toBe('/fonts/jua/MoneyCheckJua-Regular-v3.woff2')
    expect(readdirSync(new URL('public/fonts/jua/', root)).sort()).toEqual(['MoneyCheckJua-Regular-v3.woff2', 'OFL.txt'])
    expect(read('src/styles/themes.css')).toContain(`[data-font='jua'] {\n  --font-text: '${JUA_FONT.family}', var(--font-download-fallback);\n}`)
    // no preview subset any more: the row draws with the real font
    expect(existsSync(new URL('public/fonts/preview/MCPreview-Jua.woff2', root))).toBe(false)
    expect(read('src/styles/fontPreviews.css')).not.toContain('Jua')
  })

  it('no longer references the numeral-only fonts (public/fonts/numerals stays for old tabs only)', () => {
    expect(read('index.html')).not.toContain('/fonts/numerals/')
    expect(read('src/styles/themes.css')).not.toContain('data-num')
    expect(existsSync(new URL('src/styles/numerals.css', root))).toBe(false)
    expect(existsSync(new URL('public/fonts/numerals/OFL.txt', root))).toBe(true)
  })
})

describe('글꼴 stacks (styles/themes.css)', () => {
  const css = read('src/styles/themes.css')

  it('puts each handmade family in front of the fallback stack under its data-font', () => {
    for (const style of HANDMADE_FONT_STYLES) {
      expect(css).toContain(`[data-font='${style}'] {\n  --font-text: '${handmadeFontFamily(style)}', var(--font-download-fallback);\n}`)
    }
  })

  it('uses the 글꼴 itself for number elements (--font-amount), recomposed on [data-font] previews', () => {
    expect(css).toContain(':root,\n[data-font] {\n  --font-text: var(--font-base);')
    expect(css).toContain('--font: var(--font-text);')
    expect(css).toContain('--font-amount: var(--font-text);')
    expect(css).not.toContain('--font-num')
    expect(read('src/index.css')).toMatch(/body {[^}]*font-family: var\(--font\);/)
  })

  it('gives --font-amount and tabular digits to the number elements (iOS mcNumberFont / MCMoneyText places)', () => {
    const rule = (file: string, selector: string) => {
      const text = read(file)
      const at = text.indexOf(`\n${selector} {`)
      expect(at, `${file} ${selector}`).toBeGreaterThanOrEqual(0)
      return text.slice(at, text.indexOf('}', at))
    }
    const numberRules: [string, string][] = [
      ['src/components/Dashboard.module.css', '.figureAmount'], // 수입 / 지출 / 월간·연간 합계
      ['src/components/Dashboard.module.css', '.budgetNumber'], // "31,750원" in 남은 예산
      ['src/components/Calendar.module.css', '.day'], // day numbers
      ['src/components/Calendar.module.css', '.amounts'], // day amounts (+12.5K / -3K)
      ['src/components/TransactionRow.module.css', '.amount'], // list amounts
      ['src/components/TransactionRow.module.css', '.date'], // "9/17"
      ['src/components/DayList.module.css', '.count'], // "3건"
      ['src/components/TopBar.module.css', '.title'], // "12월", "2026년 12월"
      ['src/components/DonutChart.module.css', '.value'], // graph total
      ['src/screens/GraphSheet.module.css', '.percent'],
      ['src/screens/GraphSheet.module.css', '.amount'],
      ['src/screens/ListSheet.module.css', '.sectionNet'], // day net in the month list
      ['src/screens/settings/Settings.module.css', '.orderIndex'], // 첫 화면 구성 block numbers
      ['src/screens/settings/Settings.module.css', '.headerPreviewMonth'], // 상단 색상 preview
      ['src/screens/settings/Settings.module.css', '.headerPreviewNet'],
      ['src/components/NumberedText.module.css', '.num'], // number runs of mixed text
    ]
    for (const [file, selector] of numberRules) {
      const body = rule(file, selector)
      expect(body, `${file} ${selector}`).toContain('font-family: var(--font-amount);')
      expect(body, `${file} ${selector}`).toContain('font-variant-numeric: tabular-nums;')
    }
    // The 글꼴 preview rows use the text stack; the 숫자 글꼴 sample rows are gone.
    expect(rule('src/screens/settings/Settings.module.css', '.fontName')).toContain('font-family: var(--font);')
    expect(read('src/screens/settings/Settings.module.css')).not.toContain('.numberSample')
  })
})

describe('number runs (iOS MCNumberedText.runs, includeUnits)', () => {
  const numbers = (text: string) => numberRuns(text).filter((r) => r.isNumber).map((r) => r.text)

  it('takes the units right after a number, not the same syllables inside words', () => {
    expect(numbers('2026년 12월 12일 토요일')).toEqual(['2026년', '12월', '12일'])
    expect(numberRuns('2026년 12월 12일 토요일').at(-1)).toEqual({ text: ' 토요일', isNumber: false })
    expect(numbers('남은 예산 31,750원')).toEqual(['31,750원'])
    expect(numbers('예산보다 150,000원 더 썼어요')).toEqual(['150,000원'])
    expect(numbers('3건')).toEqual(['3건'])
    expect(numbers('12월 6일 – 12월 12일')).toEqual(['12월', '6일', '12월', '12일'])
    expect(numbers('9월 17일 (목)')).toEqual(['9월', '17일'])
    expect(numbers('1억 2천만')).toEqual(['1억', '2'])
    expect(numbers('+12,000원')).toEqual(['+12,000원'])
    expect(numbers('−93.5K')).toEqual(['−93.5'])
  })

  it('leaves prose without numbers alone and keeps every character', () => {
    for (const text of ['예산을 정하지 않은 달에는 안내 문구만 보여요', '커지는 원', '월간 합계', '일요일', '만원']) {
      expect(numberRuns(text)).toEqual([{ text, isNumber: false }])
    }
    expect(numberRuns('')).toEqual([])
    const text = '2026년 12월 12일 토요일 · 1억원 · 50% · 10:30'
    expect(numberRuns(text).map((r) => r.text).join('')).toBe(text)
    expect(NUMERAL_UNITS).toBe('원년월일건만억')
  })
})

describe('글꼴 size compensation (--font-scale, iOS AppFontStyle.sizeScale)', () => {
  const css = read('src/styles/themes.css')

  it('enlarges only the four handwriting fonts, by at most 1.3; every other 글꼴 stays at 1', () => {
    expect(FONT_SIZE_SCALE).toEqual({ gaegu: 1.2, gamjaflower: 1.25, nanumpen: 1.3, himelody: 1.25 })
    for (const style of FONT_STYLES) {
      const scale = fontSizeScale(style)
      expect(scale, style).toBeGreaterThanOrEqual(1)
      expect(scale, style).toBeLessThanOrEqual(1.3)
    }
    expect(fontSizeScale('jua')).toBe(1)
    expect(fontSizeScale('ttunggle')).toBe(1)
    expect(fontSizeScale('system')).toBe(1)
  })

  it('sets --font-scale in each [data-font] block of styles/themes.css exactly when the scale is not 1', () => {
    for (const style of FONT_STYLES) {
      const selector = style === 'system' ? null : `[data-font='${style}'] {`
      if (!selector) continue
      const at = css.indexOf(selector)
      expect(at, style).toBeGreaterThanOrEqual(0)
      const block = css.slice(at, css.indexOf('}', at))
      const match = block.match(/--font-scale: ([\d.]+);/)
      if (fontSizeScale(style) === 1) expect(match, style).toBeNull()
      else expect(Number(match?.[1]), style).toBe(fontSizeScale(style))
    }
  })

  it('multiplies every type token by --font-scale, recomputed on [data-font] previews', () => {
    const at = css.indexOf(':root,\n[data-font] {\n  --font-scale: 1;')
    expect(at).toBeGreaterThanOrEqual(0)
    const block = css.slice(at, css.indexOf('}', at))
    const tokens = [...block.matchAll(/--fs-[\w-]+: ([^;]+);/g)].map((m) => m[1])
    expect(tokens).toHaveLength(8)
    for (const value of tokens) expect(value).toMatch(/^calc\([\d.]+px \* var\(--font-scale\)\)$/)
  })

  it('writes no fixed px font-size in the component styles (tokens, em, or calc(… * var(--font-scale)))', () => {
    const files = (readdirSync(new URL('src/', root), { recursive: true }) as string[]).filter((f) => f.endsWith('.css'))
    expect(files.length).toBeGreaterThan(10)
    for (const file of files) {
      for (const [, value] of read(`src/${file}`).matchAll(/font-size: ([^;]+);/g)) {
        expect(value, `${file}: font-size: ${value}`).toMatch(/^(var\(--fs-[\w-]+\)|[\d.]+em|calc\(.+ \* var\(--font-scale\)\))$/)
      }
    }
  })

  it('matches iOS AppFontStyle.sizeScale', () => {
    const swift = readFileSync(new URL('../MoneyCheck/Helpers/AppAppearance.swift', root), 'utf8')
    const body = swift.slice(swift.indexOf('var sizeScale: CGFloat {'), swift.indexOf('default: return 1', swift.indexOf('var sizeScale')))
    const ios = Object.fromEntries([...body.matchAll(/case \.(\w+): return ([\d.]+)/g)].map((m) => [m[1], Number(m[2])]))
    expect(ios).toEqual({ gaegu: 1.2, gamjaFlower: 1.25, nanumPen: 1.3, hiMelody: 1.25 })
  })
})
