// Device-local preferences (contract §3: theme, font, calendar start weekday, yearly total, header color,
// payment-source filter, selected group tab and last used payment source are never synced).

import { ALL_GROUP_KEY, APP_THEMES, type AppTheme } from '../domain'
import { DEFAULT_HEADER_COLOR, parseHeaderColor, type HeaderColor } from './headerColors'
import { readJson, writeJson, type KeyValueStorage } from './storage'

export const FONT_STYLES = ['system', 'serif', 'rounded', 'monospace', 'light'] as const
export type FontStyle = (typeof FONT_STYLES)[number]

/** Korean labels (iOS AppFontStyle rawValues), in the same order as FONT_STYLES. */
export const FONT_STYLE_LABELS: Record<FontStyle, string> = {
  system: '시스템 폰트',
  serif: '명조체',
  rounded: '둥근 고딕',
  monospace: '고정폭 폰트',
  light: '얇은 캡션',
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
  showYearlyTotal: boolean
  /** 상단 색상: month summary panel colors, independent of the theme (data/headerColors.ts). */
  headerColor: HeaderColor
  lastPaymentSourceID: string | null
}

export const DEFAULT_PREFS: Prefs = {
  theme: 'System',
  fontStyle: 'system',
  calendarStartWeekday: 1,
  showYearlyTotal: true,
  headerColor: DEFAULT_HEADER_COLOR,
  lastPaymentSourceID: null,
}

export const PREF_KEYS = {
  theme: 'mc.theme',
  fontStyle: 'mc.fontStyle',
  calendarStartWeekday: 'mc.calendarStartWeekday',
  showYearlyTotal: 'mc.showYearlyTotal',
  headerColor: 'mc.headerColor',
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
  return {
    theme: (APP_THEMES as readonly string[]).includes(theme ?? '') ? (theme as AppTheme) : DEFAULT_PREFS.theme,
    fontStyle: (FONT_STYLES as readonly string[]).includes(font ?? '') ? (font as FontStyle) : DEFAULT_PREFS.fontStyle,
    calendarStartWeekday: weekday === '2' ? 2 : 1,
    showYearlyTotal: yearly == null ? DEFAULT_PREFS.showYearlyTotal : yearly === 'true',
    headerColor: parseHeaderColor(header),
    lastPaymentSourceID: last ? last.toLowerCase() : null,
  }
}

export function savePref<K extends keyof Prefs>(storage: KeyValueStorage, key: K, value: Prefs[K]): void {
  try {
    if (value == null) storage.removeItem(PREF_KEYS[key])
    else storage.setItem(PREF_KEYS[key], String(value))
  } catch {
    // best effort
  }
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
