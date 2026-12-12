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
import { DEFAULT_NUMBER_FONT, parseNumberFont, type NumberFont } from './numberFont'
import { readJson, writeJson, type KeyValueStorage } from './storage'

export const FONT_STYLES = ['system', 'serif', 'rounded', 'monospace', 'light', 'pretendard', 'jua', 'gaegu', 'gowundodum'] as const
export type FontStyle = (typeof FONT_STYLES)[number]

/**
 * Styles whose font files are downloaded from our own /fonts/ the first time they are used
 * (data/fontLoader.ts). Nothing is fetched for the other styles. Older clients that do not know these
 * values read them as 'system' (parseFontStyle).
 */
export const DOWNLOADABLE_FONT_STYLES = ['pretendard', 'jua', 'gaegu', 'gowundodum'] as const satisfies readonly FontStyle[]
export type DownloadableFontStyle = (typeof DOWNLOADABLE_FONT_STYLES)[number]

export function isDownloadableFontStyle(style: string): style is DownloadableFontStyle {
  return (DOWNLOADABLE_FONT_STYLES as readonly string[]).includes(style)
}

/** Korean labels (iOS AppFontStyle rawValues), in the same order as FONT_STYLES. */
export const FONT_STYLE_LABELS: Record<FontStyle, string> = {
  system: '시스템 폰트',
  serif: '명조체',
  rounded: '둥근 고딕',
  monospace: '고정폭 폰트',
  light: '얇은 캡션',
  pretendard: 'Pretendard',
  jua: '주아',
  gaegu: '개구',
  gowundodum: '고운돋움',
}

/** Stored value → font style. Unknown / missing values (e.g. a style from a newer client) become 'system'. */
export function parseFontStyle(value: string | null | undefined): FontStyle {
  return (FONT_STYLES as readonly string[]).includes(value ?? '') ? (value as FontStyle) : 'system'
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
  /** 숫자 글꼴 (data/numberFont.ts), device-local like iOS. */
  numberFont: NumberFont
  lastPaymentSourceID: string | null
}

export const DEFAULT_PREFS: Prefs = {
  theme: 'System',
  fontStyle: 'system',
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
  numberFont: DEFAULT_NUMBER_FONT,
  lastPaymentSourceID: null,
}

export const PREF_KEYS = {
  theme: 'mc.theme',
  fontStyle: 'mc.fontStyle',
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
  numberFont: 'mc.numberFont',
  lastPaymentSourceID: 'mc.lastPaymentSourceID',
} as const satisfies Record<keyof Prefs, string>

export const HIDDEN_KEYS_STORAGE_KEY = 'mc.hiddenPaymentSourceKeys'
/** Selected group tab: "all" or a lowercase group uuid (docs/GROUPS_PLAN.md §1). */
export const SELECTED_GROUP_KEY_STORAGE_KEY = 'mc.selectedGroupKey'

/** iOS AppFontStyle rawValue (from a backup file) → web font style. */
export function fontStyleFromIOS(rawValue: string): FontStyle {
  const entry = (Object.entries(FONT_STYLE_LABELS) as [FontStyle, string][]).find(([, label]) => label === rawValue)
  return entry ? entry[0] : 'system'
}

export function loadPrefs(storage: KeyValueStorage): Prefs {
  const theme = storage.getItem(PREF_KEYS.theme)
  const font = storage.getItem(PREF_KEYS.fontStyle)
  const weekday = storage.getItem(PREF_KEYS.calendarStartWeekday)
  const yearly = storage.getItem(PREF_KEYS.showYearlyTotal)
  const last = storage.getItem(PREF_KEYS.lastPaymentSourceID)
  const header = storage.getItem(PREF_KEYS.headerColor)
  const numberFont = storage.getItem(PREF_KEYS.numberFont)
  // Switches are on unless stored as 'false' (all on by default, like iOS @AppStorage).
  const flag = (key: keyof typeof PREF_KEYS) => storage.getItem(PREF_KEYS[key]) !== 'false'
  return {
    theme: (APP_THEMES as readonly string[]).includes(theme ?? '') ? (theme as AppTheme) : DEFAULT_PREFS.theme,
    fontStyle: parseFontStyle(font),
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
    numberFont: parseNumberFont(numberFont),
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
