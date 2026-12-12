// 숫자 글꼴 (device-local pref, same keys / values as iOS NumberFontChoice).
//
// The four MoneyCheck numeral fonts (Dongle, Kongal, Malang, Sseukssak) were made for this app (SIL OFL 1.1,
// public/fonts/numerals/OFL.txt). Each is ~8 KB as WOFF and is bundled for everyone: styles/numerals.css
// declares them with a unicode-range of exactly the code points they cover, so every other character falls
// through to the 글자 스타일 font. styles/themes.css puts the chosen family (--font-num, selected by <html data-num>)
// in front of the style only in --font-amount, which number elements use (amounts, day numbers, date headers,
// counts; iOS mcNumberFont / MCMoneyText / MCNumberedText). Ordinary text (--font) never uses it, so 만 in
// "안내 문구만" stays in the text face. Mixed text goes through numberRuns / components/NumberedText.tsx.
// index.html preloads only the selected font's files.

export const NUMBER_FONTS = ['dongle', 'kongal', 'malang', 'sseukssak', 'futura', 'followText'] as const
export type NumberFont = (typeof NUMBER_FONTS)[number]

export const DEFAULT_NUMBER_FONT: NumberFont = 'dongle'

/** Names on the settings rows (iOS NumberFontChoice.displayName). */
export const NUMBER_FONT_LABELS: Record<NumberFont, string> = {
  dongle: '동글(기본)',
  kongal: '콩알',
  malang: '말랑',
  sseukssak: '쓱싹',
  futura: 'Futura',
  followText: '글자 스타일 따라가기',
}

/** Sample line drawn in each font on the 숫자 글꼴 page (U+2212 minus, as on iOS). */
export const NUMBER_FONT_SAMPLE = '3,250,000원 · −93.5K · 12월 2일'

export function isNumberFont(value: unknown): value is NumberFont {
  return typeof value === 'string' && (NUMBER_FONTS as readonly string[]).includes(value)
}

/** Stored value → choice. Unknown / missing values (e.g. from a newer client) become the default (동글). */
export function parseNumberFont(value: string | null | undefined): NumberFont {
  return isNumberFont(value) ? value : DEFAULT_NUMBER_FONT
}

/** The bundled numeral fonts (Futura is a system font; 따라가기 uses none). */
export const BUNDLED_NUMBER_FONTS = ['dongle', 'kongal', 'malang', 'sseukssak'] as const satisfies readonly NumberFont[]
export type BundledNumberFont = (typeof BUNDLED_NUMBER_FONTS)[number]

export function isBundledNumberFont(value: string): value is BundledNumberFont {
  return (BUNDLED_NUMBER_FONTS as readonly string[]).includes(value)
}

const FILE_STEMS: Record<BundledNumberFont, string> = {
  dongle: 'MoneyCheckDongle',
  kongal: 'MoneyCheckKongal',
  malang: 'MoneyCheckMalang',
  sseukssak: 'MoneyCheckSseukssak',
}

/** CSS family name of a bundled numeral font ("MoneyCheck Dongle", …), as in styles/numerals.css. */
export function numberFontFamily(font: BundledNumberFont): string {
  return `MoneyCheck ${FILE_STEMS[font].slice('MoneyCheck'.length)}`
}

/** WOFF files (regular, bold) of a bundled numeral font; [] for Futura / 따라가기. Preloaded by index.html. */
export function numberFontFiles(font: NumberFont): string[] {
  if (!isBundledNumberFont(font)) return []
  return ['Regular', 'Bold'].map((weight) => `/fonts/numerals/${FILE_STEMS[font]}-${weight}.woff`)
}

/**
 * Every character the numeral fonts have: digits, , . : + % / space K M, minus (U+2212) and hyphen-minus,
 * and the Hangul units 원 년 월 일 건 만 억 (iOS NumberFontChoice.coveredHangul). styles/numerals.css limits
 * each @font-face to exactly these (numberFont.test.ts checks both lists).
 */
export const NUMERAL_FONT_CHARACTERS = '0123456789,.:+%/ KM−-원년월일건만억'

/** NUMERAL_FONT_CHARACTERS as a CSS unicode-range value (sorted, consecutive code points merged). */
export function numeralUnicodeRange(): string {
  const points = [...new Set([...NUMERAL_FONT_CHARACTERS].map((c) => c.codePointAt(0) ?? 0))].sort((a, b) => a - b)
  const ranges: string[] = []
  const hex = (n: number) => n.toString(16).toUpperCase().padStart(4, '0')
  for (let i = 0; i < points.length; i++) {
    let j = i
    while (j + 1 < points.length && points[j + 1] === points[j] + 1) j++
    ranges.push(j === i ? `U+${hex(points[i])}` : `U+${hex(points[i])}-${hex(points[j])}`)
    i = j
  }
  return ranges.join(', ')
}

/** Hangul units drawn in the numeral font when they directly follow a number (iOS NumberFontChoice.coveredHangul). */
export const NUMERAL_UNITS = '원년월일건만억'

/** A piece of mixed text: a number run (numeral font) or other text (글자 스타일). */
export interface NumberRun {
  text: string
  isNumber: boolean
}

/**
 * Splits mixed text into number runs and the rest (iOS MCNumberedText.runs with includeUnits): a number run is
 * ASCII digits and , . % + - / : (and U+2212 minus), plus any of 원 년 월 일 건 만 억 right after it. So
 * "2026년 12월 12일 토요일" → "2026년" " " "12월" " " "12일" " 토요일": the 일 of 토요일 stays text. With Futura or
 * 글자 스타일 따라가기 the units simply fall through to the text font (they are not in those fonts).
 */
export function numberRuns(text: string): NumberRun[] {
  const runs: NumberRun[] = []
  for (const character of text) {
    let isNumber = /[0-9,.%+\-/:\u2212]/.test(character)
    if (!isNumber && NUMERAL_UNITS.includes(character) && runs.at(-1)?.isNumber === true) isNumber = true
    const last = runs.at(-1)
    if (last && last.isNumber === isNumber) last.text += character
    else runs.push({ text: character, isNumber })
  }
  return runs
}
