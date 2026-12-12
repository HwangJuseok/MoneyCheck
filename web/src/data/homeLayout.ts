// 첫 화면 구성 (home screen layout): which blocks of the main screen show, in which order, and which figures /
// calendar details are visible. Port of iOS MoneyCheck/Helpers/HomeLayout.swift with the same stored values
// (docs/design-comps/README.md "첫 화면 구성", "첫 화면 구성 2차"). Device-local prefs (data/prefs.ts), never synced.
// The 연간 합계 switch keeps the older showYearlyTotal pref, like iOS keeps UserSettings.showYearlyTotal.

// ---------------------------------------------------------------------------
// Blocks

/**
 * Blocks whose order can change. The top bar and the group capsules always stay in the color panel at the very
 * top. calendar = payment-source chips + calendar; dayList = the selected day's transactions.
 */
export const HOME_BLOCKS = ['summary', 'calendar', 'dayList'] as const
export type HomeBlock = (typeof HOME_BLOCKS)[number]

export const DEFAULT_BLOCK_ORDER: readonly HomeBlock[] = ['summary', 'calendar', 'dayList']

export const HOME_BLOCK_TITLES: Record<HomeBlock, string> = {
  summary: '요약',
  calendar: '달력',
  dayList: '선택한 날 목록',
}

export const HOME_BLOCK_DETAILS: Record<HomeBlock, string> = {
  summary: '수입·지출·합계와 남은 예산',
  calendar: '결제수단 칩과 함께 움직여요',
  dayList: '고른 날의 내역',
}

/** "summary,calendar,dayList" → order; null unless each of the three blocks appears exactly once. */
export function parseBlockOrder(raw: string | null | undefined): HomeBlock[] | null {
  if (raw == null) return null
  const blocks = raw
    .split(',')
    .map((part) => part.trim())
    .filter((part): part is HomeBlock => (HOME_BLOCKS as readonly string[]).includes(part))
  if (blocks.length !== HOME_BLOCKS.length || new Set(blocks).size !== HOME_BLOCKS.length) return null
  return blocks
}

export function encodeBlockOrder(order: readonly HomeBlock[]): string {
  return order.join(',')
}

export function sameOrder(a: readonly HomeBlock[], b: readonly HomeBlock[]): boolean {
  return a.length === b.length && a.every((block, i) => block === b[i])
}

/** Moves the block at `from` to index `to` (both clamped); returns a new array. */
export function moveBlock(order: readonly HomeBlock[], from: number, to: number): HomeBlock[] {
  const next = [...order]
  if (from < 0 || from >= next.length) return next
  const target = Math.min(Math.max(to, 0), next.length - 1)
  const [block] = next.splice(from, 1)
  next.splice(target, 0, block)
  return next
}

/** Whether the summary sits in the color panel (it is the first block). */
export function summaryInPanel(order: readonly HomeBlock[]): boolean {
  return order[0] === 'summary'
}

/**
 * Blocks drawn after the color panel: the summary is left out when it is inside the panel, the day list when it
 * lives elsewhere (the right panel of the desktop layout).
 */
export function blocksAfterPanel(order: readonly HomeBlock[], includesDayList: boolean): HomeBlock[] {
  const inPanel = summaryInPanel(order)
  return order.filter((block) => {
    if (block === 'summary' && inPanel) return false
    if (block === 'dayList' && !includesDayList) return false
    return true
  })
}

// ---------------------------------------------------------------------------
// Layout templates

/** Screen layout template; custom = an order dragged by hand that matches no template. */
export const HOME_LAYOUTS = ['summaryFirst', 'calendarFirst', 'weekly', 'custom'] as const
export type HomeLayout = (typeof HOME_LAYOUTS)[number]

export const DEFAULT_HOME_LAYOUT: HomeLayout = 'summaryFirst'
/** Cards of the settings page (직접 배치 is not a card). */
export const HOME_LAYOUT_TEMPLATES: readonly Exclude<HomeLayout, 'custom'>[] = ['summaryFirst', 'calendarFirst', 'weekly']

export const HOME_LAYOUT_LABELS: Record<HomeLayout, string> = {
  summaryFirst: '요약 먼저',
  calendarFirst: '달력 먼저',
  weekly: '주간 달력',
  custom: '직접 배치',
}

export const HOME_LAYOUT_CAPTIONS: Record<HomeLayout, string> = {
  summaryFirst: '처음 설정',
  calendarFirst: '달력이 위로',
  weekly: '내역을 크게',
  custom: '직접 바꾼 순서',
}

/** Stored value → layout; unknown / missing values are 요약 먼저. */
export function parseHomeLayout(value: string | null | undefined): HomeLayout {
  return (HOME_LAYOUTS as readonly string[]).includes(value ?? '') ? (value as HomeLayout) : DEFAULT_HOME_LAYOUT
}

/** Block order of a template; null for custom. */
export function templateOrder(layout: HomeLayout): HomeBlock[] | null {
  switch (layout) {
    case 'summaryFirst':
    case 'weekly':
      return ['summary', 'calendar', 'dayList']
    case 'calendarFirst':
      return ['calendar', 'summary', 'dayList']
    case 'custom':
      return null
  }
}

/** Whether the calendar folds to the week of the selected day (expandable with "한 달 보기"). */
export function isWeeklyLayout(layout: HomeLayout): boolean {
  return layout === 'weekly'
}

/**
 * Layout for an order dragged by hand: the current layout when its order is the same, else another template
 * with that order (never 주간 달력, which shares its order with 요약 먼저), else 직접 배치.
 */
export function matchingLayout(order: readonly HomeBlock[], current: HomeLayout): HomeLayout {
  const own = templateOrder(current)
  if (own && sameOrder(own, order)) return current
  const match = (['summaryFirst', 'calendarFirst'] as const).find((layout) => sameOrder(templateOrder(layout)!, order))
  return match ?? 'custom'
}

/** Order used on screen: the template's, or the stored one for 직접 배치 (the default when it is broken). */
export function resolveBlockOrder(layout: HomeLayout, storedOrder: readonly HomeBlock[] | null): HomeBlock[] {
  return templateOrder(layout) ?? (storedOrder ? [...storedOrder] : [...DEFAULT_BLOCK_ORDER])
}

// ---------------------------------------------------------------------------
// Visibility and presets

/** The eight switches of the 첫 화면 구성 page. */
export interface HomeVisibility {
  income: boolean
  expense: boolean
  monthlyTotal: boolean
  yearlyTotal: boolean
  budgetBar: boolean
  sourceChips: boolean
  dayAmounts: boolean
  spendCircles: boolean
}

export const VISIBILITY_KEYS = [
  'income',
  'expense',
  'monthlyTotal',
  'yearlyTotal',
  'budgetBar',
  'sourceChips',
  'dayAmounts',
  'spendCircles',
] as const satisfies readonly (keyof HomeVisibility)[]

/** Summary figures, always in this order on screen. */
export const SUMMARY_FIGURES = ['income', 'expense', 'monthlyTotal', 'yearlyTotal'] as const satisfies readonly (keyof HomeVisibility)[]
export type SummaryFigure = (typeof SUMMARY_FIGURES)[number]

export const SUMMARY_FIGURE_LABELS: Record<SummaryFigure, string> = {
  income: '수입',
  expense: '지출',
  monthlyTotal: '월간 합계',
  yearlyTotal: '연간 합계',
}

export const ALL_VISIBLE: HomeVisibility = {
  income: true,
  expense: true,
  monthlyTotal: true,
  yearlyTotal: true,
  budgetBar: true,
  sourceChips: true,
  dayAmounts: true,
  spendCircles: true,
}

/** Visible-item presets; not stored, computed from the switches. */
export const HOME_PRESETS = ['simple', 'normal', 'detailed'] as const
export type HomePreset = (typeof HOME_PRESETS)[number]

export const HOME_PRESET_LABELS: Record<HomePreset, string> = {
  simple: '간단',
  normal: '보통',
  detailed: '자세히',
}

export const PRESET_VISIBILITY: Record<HomePreset, HomeVisibility> = {
  simple: {
    income: false,
    expense: true,
    monthlyTotal: false,
    yearlyTotal: false,
    budgetBar: true,
    sourceChips: false,
    dayAmounts: true,
    spendCircles: false,
  },
  normal: {
    income: true,
    expense: true,
    monthlyTotal: true,
    yearlyTotal: false,
    budgetBar: true,
    sourceChips: true,
    dayAmounts: true,
    spendCircles: true,
  },
  detailed: ALL_VISIBLE,
}

/** Stored value → preset, or null (missing / unknown / ""). */
export function parseHomePreset(value: string | null | undefined): HomePreset | null {
  return (HOME_PRESETS as readonly string[]).includes(value ?? '') ? (value as HomePreset) : null
}

/** With every summary figure off (hand-edited storage, old backups) 지출 is turned on. */
export function normalizeVisibility(visibility: HomeVisibility): HomeVisibility {
  if (summaryCount(visibility) > 0) return visibility
  return { ...visibility, expense: true }
}

export function summaryCount(visibility: HomeVisibility): number {
  return SUMMARY_FIGURES.filter((key) => visibility[key]).length
}

/** Visible summary figures in screen order. */
export function visibleFigures(visibility: HomeVisibility): SummaryFigure[] {
  return SUMMARY_FIGURES.filter((key) => visibility[key])
}

export function sameVisibility(a: HomeVisibility, b: HomeVisibility): boolean {
  return VISIBILITY_KEYS.every((key) => a[key] === b[key])
}

/** The preset equal to these switches, or null (직접 구성). */
export function matchingPreset(visibility: HomeVisibility): HomePreset | null {
  return HOME_PRESETS.find((preset) => sameVisibility(PRESET_VISIBILITY[preset], visibility)) ?? null
}

/** Number of switches that differ. */
export function differenceCount(a: HomeVisibility, b: HomeVisibility): number {
  return VISIBILITY_KEYS.filter((key) => a[key] !== b[key]).length
}

/**
 * Base preset of the "직접 구성" note: the preset tapped last, else the one with the fewest differences
 * (ties: 자세히 → 보통 → 간단).
 */
export function basePreset(visibility: HomeVisibility, lastChosen: HomePreset | null): HomePreset {
  if (lastChosen) return lastChosen
  let best: HomePreset = 'detailed'
  let bestCount = Number.POSITIVE_INFINITY
  for (const preset of ['detailed', 'normal', 'simple'] as const) {
    const count = differenceCount(visibility, PRESET_VISIBILITY[preset])
    if (count < bestCount) {
      best = preset
      bestCount = count
    }
  }
  return best
}

/** Value of the settings hub row: "달력 먼저, 보통" / "직접 배치, 직접 구성". */
export function homeLayoutSummary(layout: HomeLayout, visibility: HomeVisibility): string {
  const preset = matchingPreset(visibility)
  return `${HOME_LAYOUT_LABELS[layout]}, ${preset ? HOME_PRESET_LABELS[preset] : '직접 구성'}`
}

/** "보통으로" / "간단으로" / "자세히로" (Korean particle after the preset name). */
export function presetWithParticle(preset: HomePreset): string {
  return `${HOME_PRESET_LABELS[preset]}${preset === 'detailed' ? '로' : '으로'}`
}

// ---------------------------------------------------------------------------
// Weekly calendar (주간 달력)

/**
 * Day of the shown week: the selected day when it is in the shown month, else today when the shown month is
 * this month, else the 1st of the shown month.
 */
export function weekAnchorDate(currentDate: Date, selectedDate: Date, today: Date): Date {
  const sameMonth = (a: Date, b: Date) => a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth()
  const day = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate())
  if (sameMonth(selectedDate, currentDate)) return day(selectedDate)
  if (sameMonth(today, currentDate)) return day(today)
  return new Date(currentDate.getFullYear(), currentDate.getMonth(), 1)
}

/** The seven days of the week holding `anchor` (startWeekday 1 = Sunday, 2 = Monday). */
export function weekDates(anchor: Date, startWeekday: 1 | 2): Date[] {
  const offset = (anchor.getDay() - (startWeekday - 1) + 7) % 7
  return Array.from({ length: 7 }, (_, i) => new Date(anchor.getFullYear(), anchor.getMonth(), anchor.getDate() - offset + i))
}

/** "11월 29일 – 12월 5일" */
export function weekRangeTitle(dates: readonly Date[]): string {
  const first = dates[0]
  const last = dates[dates.length - 1]
  if (!first || !last) return ''
  return `${first.getMonth() + 1}월 ${first.getDate()}일 – ${last.getMonth() + 1}월 ${last.getDate()}일`
}

/** `anchor` moved by `weeks` weeks. */
export function shiftWeek(anchor: Date, weeks: number): Date {
  return new Date(anchor.getFullYear(), anchor.getMonth(), anchor.getDate() + 7 * weeks)
}
