import type { AppTheme, BuiltInCategory, CategoryDef, TransactionType } from './types'
import { isBuiltInCategory } from './types'

/** SwiftUI system colors (light appearance) used by iOS CategoryType / TransactionType. */
export const SYSTEM_COLORS = {
  orange: '#FF9500',
  blue: '#007AFF',
  red: '#FF3B30',
  purple: '#AF52DE',
  green: '#34C759',
  teal: '#30B0C7',
  indigo: '#5856D6',
  emerald: '#10B981', // Color(red: 16/255, green: 185/255, blue: 129/255)
  pink: '#FF2D55',
  gray: '#8E8E93',
} as const

/** iOS Theme colors that the pink branches depend on (AppAppearance.swift). */
export const PINK_THEME = {
  accent: '#FF6B8B', // (1.0, 0.42, 0.545)
  secondaryAccent: '#FFB7C5', // (1.0, 0.718, 0.773)
  secondaryText: '#8A7B8C', // (0.541, 0.482, 0.549)
} as const

const BLACK_PINK_ACCENT = '#FF1778' // (1.0, 0.09, 0.47)

/** Theme.accentColor */
export function themeAccentColor(theme: AppTheme): string {
  if (theme === 'Pink') return PINK_THEME.accent
  if (theme === 'BlackPink') return BLACK_PINK_ACCENT
  return SYSTEM_COLORS.blue
}

/** '#RRGGBB' + opacity → 'rgba(r, g, b, a)' (SwiftUI Color.opacity). */
export function withOpacity(hex: string, opacity: number): string {
  const clean = hex.replace('#', '')
  const r = parseInt(clean.slice(0, 2), 16)
  const g = parseInt(clean.slice(2, 4), 16)
  const b = parseInt(clean.slice(4, 6), 16)
  return `rgba(${r}, ${g}, ${b}, ${opacity})`
}

interface BuiltInMeta {
  iconName: string
  color: string
  pinkColor: string
}

const BUILT_IN_META: Record<BuiltInCategory, BuiltInMeta> = {
  식비: { iconName: 'fork.knife', color: SYSTEM_COLORS.orange, pinkColor: PINK_THEME.accent },
  '교통/차량': { iconName: 'car.fill', color: SYSTEM_COLORS.blue, pinkColor: PINK_THEME.secondaryAccent },
  의료비: {
    iconName: 'heart.text.square.fill',
    color: SYSTEM_COLORS.red,
    pinkColor: withOpacity(PINK_THEME.accent, 0.82),
  },
  문화생활: {
    iconName: 'popcorn.fill',
    color: SYSTEM_COLORS.purple,
    pinkColor: withOpacity(PINK_THEME.accent, 0.82),
  },
  '마트/생필품': {
    iconName: 'cart.fill',
    color: SYSTEM_COLORS.green,
    pinkColor: withOpacity(PINK_THEME.accent, 0.62),
  },
  교육: { iconName: 'book.closed.fill', color: SYSTEM_COLORS.teal, pinkColor: PINK_THEME.secondaryAccent },
  구독비: {
    iconName: 'creditcard.and.123',
    color: SYSTEM_COLORS.indigo,
    pinkColor: withOpacity(PINK_THEME.accent, 0.62),
  },
  월급: { iconName: 'wonsign.circle.fill', color: SYSTEM_COLORS.emerald, pinkColor: PINK_THEME.secondaryAccent },
  보너스: { iconName: 'gift.fill', color: SYSTEM_COLORS.pink, pinkColor: PINK_THEME.accent },
  기타: { iconName: 'ellipsis.circle.fill', color: SYSTEM_COLORS.gray, pinkColor: PINK_THEME.secondaryText },
}

/** Built-in categories shown for income transactions (in order). */
export const INCOME_BUILT_INS: readonly BuiltInCategory[] = ['월급', '보너스', '기타']
/** Built-in categories shown for expense / fixed-expense transactions (in order). */
export const EXPENSE_BUILT_INS: readonly BuiltInCategory[] = [
  '식비',
  '교통/차량',
  '의료비',
  '문화생활',
  '마트/생필품',
  '교육',
  '구독비',
  '기타',
]

export interface ResolvedCategory {
  /** Category key as stored on transactions ('식비' or 'custom:<uuid>'). Fallbacks resolve to '기타'. */
  key: string
  name: string
  /** SF Symbol name (map to an icon on the web side). */
  iconName: string
  /** CSS color string. */
  color: string
  isBuiltIn: boolean
}

const CUSTOM_PREFIX = 'custom:'

/** Category key for a user-defined category. */
export function customKey(id: string): string {
  return CUSTOM_PREFIX + id.toLowerCase()
}

/** Extracts the uuid from 'custom:<uuid>', or null for a built-in / malformed key. */
export function parseCustomKey(key: string): string | null {
  if (!key.startsWith(CUSTOM_PREFIX)) return null
  const id = key.slice(CUSTOM_PREFIX.length).trim().toLowerCase()
  return id.length > 0 ? id : null
}

/** iOS CategoryType.color */
export function builtInCategoryColor(category: BuiltInCategory, theme: AppTheme = 'System'): string {
  const meta = BUILT_IN_META[category]
  return theme === 'Pink' ? meta.pinkColor : meta.color
}

export function resolveBuiltIn(category: BuiltInCategory, theme: AppTheme = 'System'): ResolvedCategory {
  return {
    key: category,
    name: category,
    iconName: BUILT_IN_META[category].iconName,
    color: builtInCategoryColor(category, theme),
    isBuiltIn: true,
  }
}

export function resolveCustom(def: CategoryDef, theme: AppTheme = 'System'): ResolvedCategory {
  return {
    key: customKey(def.id),
    name: def.name,
    iconName: def.iconName,
    color: def.colorHex ?? themeAccentColor(theme),
    isBuiltIn: false,
  }
}

/**
 * Resolves a stored category key. Unknown keys and custom keys whose definition is
 * missing or deleted resolve to '기타' (contract §2).
 */
export function resolveCategory(
  key: string,
  customDefs: readonly CategoryDef[],
  theme: AppTheme = 'System',
): ResolvedCategory {
  if (isBuiltInCategory(key)) return resolveBuiltIn(key, theme)
  const id = parseCustomKey(key)
  if (id) {
    const def = customDefs.find((d) => !d.deleted && d.id.toLowerCase() === id)
    if (def) return resolveCustom(def, theme)
  }
  return resolveBuiltIn('기타', theme)
}

/** Custom categories sorted by sortOrder, then name. Deleted ones are excluded. */
export function sortedCustomCategories(customDefs: readonly CategoryDef[]): CategoryDef[] {
  return customDefs
    .filter((d) => !d.deleted)
    .sort((a, b) => a.sortOrder - b.sortOrder || a.name.localeCompare(b.name, 'ko'))
}

/**
 * Categories selectable for a transaction type (contract §4): built-ins in fixed order,
 * then custom categories of the matching kind ('수입' for income, '지출' for expense and fixed expense).
 */
export function availableCategories(
  type: TransactionType,
  customDefs: readonly CategoryDef[],
  theme: AppTheme = 'System',
): ResolvedCategory[] {
  const isIncome = type === '수입'
  const builtIns = (isIncome ? INCOME_BUILT_INS : EXPENSE_BUILT_INS).map((c) => resolveBuiltIn(c, theme))
  const kind = isIncome ? '수입' : '지출'
  const customs = sortedCustomCategories(customDefs)
    .filter((d) => d.kind === kind)
    .map((d) => resolveCustom(d, theme))
  return [...builtIns, ...customs]
}

/** Ink colors for transaction types (light appearance; docs/design-redesign-plan.md 2-1). */
const TYPE_INK = {
  income: '#2B4FA0', // pen-blue
  expense: '#B93A2A', // red-ink
  fixed: '#8F5A0A', // ochre-ink
} as const

/**
 * iOS TransactionType.color. The web UI reads the theme-aware --income / --expense / --fixed variables
 * (styles/themes.css) instead; this is the plain value for non-CSS uses.
 */
export function transactionTypeColor(type: TransactionType, theme: AppTheme = 'System'): string {
  if (theme === 'Pink') {
    switch (type) {
      case '수입':
        return PINK_THEME.secondaryAccent
      case '지출':
        return PINK_THEME.accent
      case '고정 지출':
        return withOpacity(PINK_THEME.accent, 0.78)
    }
  }
  switch (type) {
    case '수입':
      return TYPE_INK.income
    case '지출':
      return TYPE_INK.expense
    case '고정 지출':
      return TYPE_INK.fixed
  }
}
