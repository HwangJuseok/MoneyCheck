// Device-local preferences (contract §3: theme, font, calendar start weekday, yearly total, header color,
// 첫 화면 구성, payment-source filter, selected group tab and last used payment source are never synced).

import { ALL_GROUP_KEY, APP_THEMES, type AppTheme } from '../domain'
import { DEFAULT_HEADER_COLOR, parseHeaderColor, type HeaderColor } from './headerColors'
import {
  DEFAULT_BLOCK_ORDER,
  DEFAULT_HOME_LAYOUT,
  normalizeVisibility,
  parseBlockOrder,
  parseHomeLayout,
  parseHomePreset,
  resolveBlockOrder,
  type HomeBlock,
  type HomeLayout,
  type HomePreset,
  type HomeVisibility,
} from './homeLayout'
import { readJson, writeJson, type KeyValueStorage } from './storage'

/**
 * 글꼴: one choice for letters AND numbers (docs/font-merge-plan.md). List order (settings rows, iOS AppFontStyle
 * allCases): 주아 (the free Jua font, shipped with the app, the default) first, then the other free fonts (downloaded on
 * first pick), the system styles, and the five handmade MoneyCheck fonts last. 명조체 (serif) sits with the system
 * styles but is downloaded too (고운바탕, as no Korean myeongjo ships with iOS); its stored value stays 'serif'.
 * Only the display order changed (2026-12-13): stored values and the backup format are the same.
 */
export const HANDMADE_FONT_STYLES = ['dongle', 'ttunggle', 'malang', 'sseukssak', 'kongal'] as const
export type HandmadeFontStyle = (typeof HANDMADE_FONT_STYLES)[number]

export const FONT_STYLES = [
  'jua',
  'pretendard',
  'gaegu',
  'gowundodum',
  'dohyeon',
  'gamjaflower',
  'nanumpen',
  'himelody',
  'sunflower',
  'bagel',
  'system',
  'serif',
  'rounded',
  'monospace',
  'light',
  ...HANDMADE_FONT_STYLES,
] as const
export type FontStyle = (typeof FONT_STYLES)[number]

export const DEFAULT_FONT_STYLE: FontStyle = 'jua'

/**
 * Size compensation per 글꼴 (styles/themes.css --font-scale, iOS AppFontStyle.sizeScale): every text size is
 * multiplied by it while that 글꼴 is on. The handwriting fonts 개구, 감자꽃, 펜 손글씨 and 하이멜로디 draw their
 * letters small inside the em box (Hangul ink height about 0.79–0.87 of 주아's at the same size, digits 0.68–0.80),
 * so 11–13px text read tiny; these factors bring them to about 주아's size (capped at 1.3, where the wider
 * lines still fit). Every other 글꼴 is within 10% of 주아 and stays at 1 (not listed).
 */
export const FONT_SIZE_SCALE: Readonly<Partial<Record<FontStyle, number>>> = {
  gaegu: 1.2,
  gamjaflower: 1.25,
  nanumpen: 1.3,
  himelody: 1.25,
}

export function fontSizeScale(style: FontStyle): number {
  return FONT_SIZE_SCALE[style] ?? 1
}

export function isHandmadeFontStyle(style: string | null | undefined): style is HandmadeFontStyle {
  return (HANDMADE_FONT_STYLES as readonly string[]).includes(style ?? '')
}

export function isFontStyle(value: string | null | undefined): value is FontStyle {
  return (FONT_STYLES as readonly string[]).includes(value ?? '')
}

/**
 * Styles whose font files are downloaded from our own /fonts/ the first time they are used
 * (data/fontLoader.ts): 명조체 (Gowun Batang), Pretendard, 개구, 고운돋움, 도현, 감자꽃, 나눔펜, 하이멜로디, 해바라기
 * and 베이글 (all free Google Fonts under the SIL OFL 1.1). Nothing is fetched for the system styles.
 * The handmade fonts (styles/handmadeFonts.css) and 주아 (styles/juaFont.css) are declared statically instead
 * (fetched by the browser when used, the saved one preloaded by index.html).
 */
export const DOWNLOADABLE_FONT_STYLES = [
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
] as const satisfies readonly FontStyle[]
export type DownloadableFontStyle = (typeof DOWNLOADABLE_FONT_STYLES)[number]

export function isDownloadableFontStyle(style: string): style is DownloadableFontStyle {
  return (DOWNLOADABLE_FONT_STYLES as readonly string[]).includes(style)
}

/**
 * Korean labels (iOS AppFontStyle rawValues, also the fontName of an iOS backup), in the same order as FONT_STYLES.
 * The settings screens show the default with "(기본)" (fontDisplayName).
 */
export const FONT_STYLE_LABELS: Record<FontStyle, string> = {
  jua: '주아',
  pretendard: 'Pretendard',
  gaegu: '개구',
  gowundodum: '고운돋움',
  dohyeon: '도현',
  gamjaflower: '감자꽃',
  // Not "나눔펜": the file is a modified Nanum Pen Script and "Nanum" is an OFL Reserved Font Name.
  nanumpen: '펜 손글씨',
  himelody: '하이멜로디',
  sunflower: '해바라기',
  bagel: '베이글',
  system: '시스템 폰트',
  serif: '명조체',
  rounded: '둥근 고딕',
  monospace: '고정폭 폰트',
  light: '얇은 캡션',
  dongle: '동글',
  ttunggle: '뚱글',
  malang: '말랑',
  sseukssak: '쓱싹',
  kongal: '콩알',
}

/** Name on the settings rows: the label, with "(기본)" for the default (주아(기본)). */
export function fontDisplayName(style: FontStyle): string {
  return style === DEFAULT_FONT_STYLE ? `${FONT_STYLE_LABELS[style]}(기본)` : FONT_STYLE_LABELS[style]
}

/** Stored value → font style. Unknown / missing values (e.g. a style from a newer client) become the default 주아. */
export function parseFontStyle(value: string | null | undefined): FontStyle {
  return isFontStyle(value) ? value : DEFAULT_FONT_STYLE
}

/**
 * The former two settings (글자 스타일 + 숫자 글꼴) → the one 글꼴 (docs/font-merge-plan.md "merge"; iOS does the same):
 * 1. a handmade style → that style
 * 2. any other known style except 시스템 폰트 → that style
 * 3. 시스템 폰트 (or missing / unknown): a handmade numeral font (동글·콩알·말랑·쓱싹) → that font; Futura or
 *    글꼴 따라가기 → 시스템 폰트; missing / unknown → the default 주아.
 * An explicitly stored 'dongle' (either key) stays 동글; a new install gets 주아. index.html repeats this.
 */
export function mergeFontPrefs(fontStyle: string | null | undefined, numberFont: string | null | undefined): FontStyle {
  if (isFontStyle(fontStyle) && fontStyle !== 'system') return fontStyle
  if (isHandmadeFontStyle(numberFont)) return numberFont
  if (numberFont === 'futura' || numberFont === 'followText') return 'system'
  return DEFAULT_FONT_STYLE
}

/** Keys of the two former settings: read (never written or removed) while mc.font is missing. */
export const LEGACY_FONT_KEYS = { fontStyle: 'mc.fontStyle', numberFont: 'mc.numberFont' } as const

/** Saved 글꼴: mc.font, or the merge of the two former keys when it was never saved. */
export function loadFontStyle(storage: KeyValueStorage): FontStyle {
  const saved = storage.getItem(PREF_KEYS.fontStyle)
  if (saved != null) return parseFontStyle(saved)
  return mergeFontPrefs(storage.getItem(LEGACY_FONT_KEYS.fontStyle), storage.getItem(LEGACY_FONT_KEYS.numberFont))
}

export const THEME_LABELS: Record<AppTheme, string> = {
  System: '시스템',
  Light: '라이트',
  Dark: '다크',
  Pink: '핑크',
  BlackPink: '블랙핑크',
}

export interface Prefs {
  theme: AppTheme
  /** 글꼴 (letters and numbers), stored under mc.font. */
  fontStyle: FontStyle
  /** 1 = Sunday, 2 = Monday */
  calendarStartWeekday: 1 | 2
  /** 연간 합계: also the 연간 합계 switch of 첫 화면 구성 (the older key is kept, as on iOS). */
  showYearlyTotal: boolean
  /** 첫 화면 구성 (data/homeLayout.ts), stored under the iOS @AppStorage names with the mc. prefix. */
  homeLayout: HomeLayout
  /** Order dragged by hand; the screen uses it only for 직접 배치 (resolveHomeOrder). */
  homeBlockOrder: HomeBlock[]
  homeShowIncome: boolean
  homeShowExpense: boolean
  homeShowMonthlyTotal: boolean
  homeShowBudgetBar: boolean
  homeShowSourceChips: boolean
  homeShowDayAmounts: boolean
  homeShowSpendCircles: boolean
  /** Preset tapped last (base of the "직접 구성" note); null = none. */
  homeLastPreset: HomePreset | null
  /** 상단 색상: month summary panel colors, independent of the theme (data/headerColors.ts). */
  headerColor: HeaderColor
  lastPaymentSourceID: string | null
}

export const DEFAULT_PREFS: Prefs = {
  theme: 'System',
  fontStyle: DEFAULT_FONT_STYLE,
  calendarStartWeekday: 1,
  showYearlyTotal: true,
  homeLayout: DEFAULT_HOME_LAYOUT,
  homeBlockOrder: [...DEFAULT_BLOCK_ORDER],
  homeShowIncome: true,
  homeShowExpense: true,
  homeShowMonthlyTotal: true,
  homeShowBudgetBar: true,
  homeShowSourceChips: true,
  homeShowDayAmounts: true,
  homeShowSpendCircles: true,
  homeLastPreset: null,
  headerColor: DEFAULT_HEADER_COLOR,
  lastPaymentSourceID: null,
}

export const PREF_KEYS = {
  theme: 'mc.theme',
  /** 글꼴 (letters and numbers). The former mc.fontStyle / mc.numberFont are only read (LEGACY_FONT_KEYS). */
  fontStyle: 'mc.font',
  calendarStartWeekday: 'mc.calendarStartWeekday',
  showYearlyTotal: 'mc.showYearlyTotal',
  homeLayout: 'mc.homeLayout',
  homeBlockOrder: 'mc.homeBlockOrder',
  homeShowIncome: 'mc.homeShowIncome',
  homeShowExpense: 'mc.homeShowExpense',
  homeShowMonthlyTotal: 'mc.homeShowMonthlyTotal',
  homeShowBudgetBar: 'mc.homeShowBudgetBar',
  homeShowSourceChips: 'mc.homeShowSourceChips',
  homeShowDayAmounts: 'mc.homeShowDayAmounts',
  homeShowSpendCircles: 'mc.homeShowSpendCircles',
  homeLastPreset: 'mc.homeLastPreset',
  headerColor: 'mc.headerColor',
  lastPaymentSourceID: 'mc.lastPaymentSourceID',
} as const satisfies Record<keyof Prefs, string>

export const HIDDEN_KEYS_STORAGE_KEY = 'mc.hiddenPaymentSourceKeys'
/** Selected group tab: "all" or a lowercase group uuid (docs/GROUPS_PLAN.md §1). */
export const SELECTED_GROUP_KEY_STORAGE_KEY = 'mc.selectedGroupKey'

/** Former iOS rawValues still read from backups: 나눔펜 (2026-12-13, same day) → 펜 손글씨. */
const RENAMED_IOS_FONT_NAMES: Record<string, FontStyle> = { 나눔펜: 'nanumpen' }

/** iOS AppFontStyle rawValue (from a backup file) → web font style; null for an unknown name. */
export function fontStyleFromIOS(rawValue: string): FontStyle | null {
  if (rawValue in RENAMED_IOS_FONT_NAMES) return RENAMED_IOS_FONT_NAMES[rawValue]
  const entry = (Object.entries(FONT_STYLE_LABELS) as [FontStyle, string][]).find(([, label]) => label === rawValue)
  return entry ? entry[0] : null
}

/**
 * 글꼴 from an iOS backup: merge(fontName, numberFont). Older iOS files carry the former 글자 스타일 name and 숫자 글꼴
 * key; newer ones carry the new name ("동글" …) and, for older clients, the handmade key or followText.
 */
export function fontStyleFromBackup(fontName: string, numberFont: string | undefined): FontStyle {
  return mergeFontPrefs(fontStyleFromIOS(fontName), numberFont)
}

export function loadPrefs(storage: KeyValueStorage): Prefs {
  const theme = storage.getItem(PREF_KEYS.theme)
  const weekday = storage.getItem(PREF_KEYS.calendarStartWeekday)
  const yearly = storage.getItem(PREF_KEYS.showYearlyTotal)
  const last = storage.getItem(PREF_KEYS.lastPaymentSourceID)
  const header = storage.getItem(PREF_KEYS.headerColor)
  // Switches are on unless stored as 'false' (all on by default, like iOS @AppStorage).
  const flag = (key: keyof typeof PREF_KEYS) => storage.getItem(PREF_KEYS[key]) !== 'false'
  return {
    theme: (APP_THEMES as readonly string[]).includes(theme ?? '') ? (theme as AppTheme) : DEFAULT_PREFS.theme,
    fontStyle: loadFontStyle(storage),
    calendarStartWeekday: weekday === '2' ? 2 : 1,
    showYearlyTotal: yearly == null ? DEFAULT_PREFS.showYearlyTotal : yearly === 'true',
    homeLayout: parseHomeLayout(storage.getItem(PREF_KEYS.homeLayout)),
    homeBlockOrder: parseBlockOrder(storage.getItem(PREF_KEYS.homeBlockOrder)) ?? [...DEFAULT_BLOCK_ORDER],
    homeShowIncome: flag('homeShowIncome'),
    homeShowExpense: flag('homeShowExpense'),
    homeShowMonthlyTotal: flag('homeShowMonthlyTotal'),
    homeShowBudgetBar: flag('homeShowBudgetBar'),
    homeShowSourceChips: flag('homeShowSourceChips'),
    homeShowDayAmounts: flag('homeShowDayAmounts'),
    homeShowSpendCircles: flag('homeShowSpendCircles'),
    homeLastPreset: parseHomePreset(storage.getItem(PREF_KEYS.homeLastPreset)),
    headerColor: parseHeaderColor(header),
    lastPaymentSourceID: last ? last.toLowerCase() : null,
  }
}

export function savePref<K extends keyof Prefs>(storage: KeyValueStorage, key: K, value: Prefs[K]): void {
  try {
    if (value == null) storage.removeItem(PREF_KEYS[key])
    else storage.setItem(PREF_KEYS[key], Array.isArray(value) ? value.join(',') : String(value))
  } catch {
    // best effort
  }
}

// ---------------------------------------------------------------------------
// 첫 화면 구성 (data/homeLayout.ts)

type HomeVisibilityPrefs = Pick<
  Prefs,
  | 'showYearlyTotal'
  | 'homeShowIncome'
  | 'homeShowExpense'
  | 'homeShowMonthlyTotal'
  | 'homeShowBudgetBar'
  | 'homeShowSourceChips'
  | 'homeShowDayAmounts'
  | 'homeShowSpendCircles'
>

/** The eight switches as stored (before normalizing). */
export function rawHomeVisibility(prefs: HomeVisibilityPrefs): HomeVisibility {
  return {
    income: prefs.homeShowIncome,
    expense: prefs.homeShowExpense,
    monthlyTotal: prefs.homeShowMonthlyTotal,
    yearlyTotal: prefs.showYearlyTotal,
    budgetBar: prefs.homeShowBudgetBar,
    sourceChips: prefs.homeShowSourceChips,
    dayAmounts: prefs.homeShowDayAmounts,
    spendCircles: prefs.homeShowSpendCircles,
  }
}

/** Switches used on screen (지출 is turned on when every summary figure is off). */
export function homeVisibility(prefs: HomeVisibilityPrefs): HomeVisibility {
  return normalizeVisibility(rawHomeVisibility(prefs))
}

/** Prefs to store for a set of switches (normalized first). */
export function homeVisibilityPrefs(visibility: HomeVisibility): HomeVisibilityPrefs {
  const v = normalizeVisibility(visibility)
  return {
    showYearlyTotal: v.yearlyTotal,
    homeShowIncome: v.income,
    homeShowExpense: v.expense,
    homeShowMonthlyTotal: v.monthlyTotal,
    homeShowBudgetBar: v.budgetBar,
    homeShowSourceChips: v.sourceChips,
    homeShowDayAmounts: v.dayAmounts,
    homeShowSpendCircles: v.spendCircles,
  }
}

/** Block order on screen for the stored layout and order. */
export function resolveHomeOrder(prefs: Pick<Prefs, 'homeLayout' | 'homeBlockOrder'>): HomeBlock[] {
  return resolveBlockOrder(prefs.homeLayout, prefs.homeBlockOrder)
}

export function loadHiddenKeys(storage: KeyValueStorage): string[] {
  const value = readJson<unknown>(storage, HIDDEN_KEYS_STORAGE_KEY)
  return Array.isArray(value) ? value.filter((v): v is string => typeof v === 'string').map((v) => v.toLowerCase()) : []
}

export function saveHiddenKeys(storage: KeyValueStorage, keys: readonly string[]): void {
  writeJson(storage, HIDDEN_KEYS_STORAGE_KEY, [...keys])
}

/** Stored group tab ("all" when missing). Whether the group still exists is checked by the store / selectors. */
export function loadSelectedGroupKey(storage: KeyValueStorage): string {
  try {
    const value = storage.getItem(SELECTED_GROUP_KEY_STORAGE_KEY)?.trim().toLowerCase()
    return value ? value : ALL_GROUP_KEY
  } catch {
    return ALL_GROUP_KEY
  }
}

export function saveSelectedGroupKey(storage: KeyValueStorage, key: string): void {
  try {
    storage.setItem(SELECTED_GROUP_KEY_STORAGE_KEY, key.toLowerCase())
  } catch {
    // best effort
  }
}
