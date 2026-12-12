import { describe, expect, it } from 'vitest'
import { makeDate } from '../domain'
import {
  applyHomeVisibility,
  chooseHomeLayout,
  chooseHomePreset,
  reorderHomeBlocks,
  resetHomeLayout,
} from '../screens/settings/homeLayoutSettings'
import {
  ALL_VISIBLE,
  basePreset,
  blocksAfterPanel,
  DEFAULT_BLOCK_ORDER,
  differenceCount,
  encodeBlockOrder,
  HOME_BLOCKS,
  homeLayoutSummary,
  isWeeklyLayout,
  matchingLayout,
  matchingPreset,
  moveBlock,
  normalizeVisibility,
  parseBlockOrder,
  parseHomeLayout,
  parseHomePreset,
  presetWithParticle,
  PRESET_VISIBILITY,
  resolveBlockOrder,
  shiftWeek,
  summaryCount,
  summaryInPanel,
  templateOrder,
  visibleFigures,
  weekAnchorDate,
  weekDates,
  weekRangeTitle,
  type HomeBlock,
  type HomeVisibility,
} from './homeLayout'
import { createMemoryRepo } from './memoryRepo'
import { DEFAULT_PREFS, HIDDEN_KEYS_STORAGE_KEY, homeVisibility, loadPrefs, PREF_KEYS, resolveHomeOrder, savePref } from './prefs'
import { createMemoryStorage } from './storage'
import { createAppStore } from './store'

const ALL_ORDERS: HomeBlock[][] = [
  ['summary', 'calendar', 'dayList'],
  ['summary', 'dayList', 'calendar'],
  ['calendar', 'summary', 'dayList'],
  ['calendar', 'dayList', 'summary'],
  ['dayList', 'summary', 'calendar'],
  ['dayList', 'calendar', 'summary'],
]

describe('block order', () => {
  it('parses an order with each block exactly once (iOS HomeBlock.parseOrder)', () => {
    expect(parseBlockOrder('summary,calendar,dayList')).toEqual(['summary', 'calendar', 'dayList'])
    expect(parseBlockOrder(' calendar , dayList,summary ')).toEqual(['calendar', 'dayList', 'summary'])
    expect(parseBlockOrder(null)).toBeNull()
    expect(parseBlockOrder(undefined)).toBeNull()
    expect(parseBlockOrder('')).toBeNull()
    expect(parseBlockOrder('summary,calendar')).toBeNull()
    expect(parseBlockOrder('summary,summary,calendar')).toBeNull()
    expect(parseBlockOrder('summary,calendar,dayList,summary')).toBeNull()
    expect(parseBlockOrder('summary,calendar,list')).toBeNull()
  })

  it('encodes as comma separated raw values, round trip for all six orders', () => {
    expect(encodeBlockOrder(DEFAULT_BLOCK_ORDER)).toBe('summary,calendar,dayList')
    for (const order of ALL_ORDERS) expect(parseBlockOrder(encodeBlockOrder(order))).toEqual(order)
    expect(HOME_BLOCKS).toEqual(['summary', 'calendar', 'dayList'])
  })

  it('moves a block (clamped), leaving the input alone', () => {
    const order: HomeBlock[] = ['summary', 'calendar', 'dayList']
    expect(moveBlock(order, 0, 1)).toEqual(['calendar', 'summary', 'dayList'])
    expect(moveBlock(order, 2, 0)).toEqual(['dayList', 'summary', 'calendar'])
    expect(moveBlock(order, 0, 9)).toEqual(['calendar', 'dayList', 'summary'])
    expect(moveBlock(order, 1, -3)).toEqual(['calendar', 'summary', 'dayList'])
    expect(moveBlock(order, 5, 0)).toEqual(order)
    expect(order).toEqual(['summary', 'calendar', 'dayList'])
  })

  it('puts the summary in the panel only when it is first; the rest follow in order', () => {
    for (const order of ALL_ORDERS) {
      const after = blocksAfterPanel(order, true)
      if (order[0] === 'summary') {
        expect(summaryInPanel(order)).toBe(true)
        expect(after).toEqual(order.slice(1))
      } else {
        expect(summaryInPanel(order)).toBe(false)
        expect(after).toEqual(order)
      }
      // Desktop: the day list lives in the right panel.
      expect(blocksAfterPanel(order, false)).toEqual(after.filter((b) => b !== 'dayList'))
    }
  })
})

describe('layout templates', () => {
  it('reads unknown values as 요약 먼저', () => {
    expect(parseHomeLayout('calendarFirst')).toBe('calendarFirst')
    expect(parseHomeLayout('weekly')).toBe('weekly')
    expect(parseHomeLayout('custom')).toBe('custom')
    expect(parseHomeLayout('listFirst')).toBe('summaryFirst')
    expect(parseHomeLayout(null)).toBe('summaryFirst')
  })

  it('has the iOS template orders', () => {
    expect(templateOrder('summaryFirst')).toEqual(['summary', 'calendar', 'dayList'])
    expect(templateOrder('weekly')).toEqual(['summary', 'calendar', 'dayList'])
    expect(templateOrder('calendarFirst')).toEqual(['calendar', 'summary', 'dayList'])
    expect(templateOrder('custom')).toBeNull()
    expect(isWeeklyLayout('weekly')).toBe(true)
    expect(isWeeklyLayout('summaryFirst')).toBe(false)
  })

  it('matches a dragged order: same layout, another template (never 주간), else 직접 배치', () => {
    const summaryFirst: HomeBlock[] = ['summary', 'calendar', 'dayList']
    const calendarFirst: HomeBlock[] = ['calendar', 'summary', 'dayList']
    expect(matchingLayout(summaryFirst, 'weekly')).toBe('weekly')
    expect(matchingLayout(summaryFirst, 'custom')).toBe('summaryFirst')
    expect(matchingLayout(summaryFirst, 'calendarFirst')).toBe('summaryFirst')
    expect(matchingLayout(calendarFirst, 'weekly')).toBe('calendarFirst')
    expect(matchingLayout(calendarFirst, 'summaryFirst')).toBe('calendarFirst')
    expect(matchingLayout(['dayList', 'calendar', 'summary'], 'summaryFirst')).toBe('custom')
    expect(matchingLayout(['summary', 'dayList', 'calendar'], 'weekly')).toBe('custom')
  })

  it('uses the template order, or the stored order for 직접 배치', () => {
    const stored: HomeBlock[] = ['dayList', 'summary', 'calendar']
    expect(resolveBlockOrder('calendarFirst', stored)).toEqual(['calendar', 'summary', 'dayList'])
    expect(resolveBlockOrder('custom', stored)).toEqual(stored)
    expect(resolveBlockOrder('custom', null)).toEqual(['summary', 'calendar', 'dayList'])
  })
})

describe('visibility and presets', () => {
  const off: HomeVisibility = {
    income: false,
    expense: false,
    monthlyTotal: false,
    yearlyTotal: false,
    budgetBar: false,
    sourceChips: false,
    dayAmounts: false,
    spendCircles: false,
  }

  it('turns 지출 on when every summary figure is off', () => {
    expect(normalizeVisibility(off)).toEqual({ ...off, expense: true })
    const onlyYearly = { ...off, yearlyTotal: true }
    expect(normalizeVisibility(onlyYearly)).toBe(onlyYearly)
    expect(summaryCount(ALL_VISIBLE)).toBe(4)
    expect(visibleFigures({ ...ALL_VISIBLE, income: false })).toEqual(['expense', 'monthlyTotal', 'yearlyTotal'])
  })

  it('has the design comp presets', () => {
    expect(PRESET_VISIBILITY.simple).toEqual({ ...off, expense: true, budgetBar: true, dayAmounts: true })
    expect(PRESET_VISIBILITY.normal).toEqual({ ...ALL_VISIBLE, yearlyTotal: false })
    expect(PRESET_VISIBILITY.detailed).toEqual(ALL_VISIBLE)
  })

  it('computes the preset from the switches, null for 직접 구성', () => {
    expect(matchingPreset(ALL_VISIBLE)).toBe('detailed')
    expect(matchingPreset({ ...ALL_VISIBLE, yearlyTotal: false })).toBe('normal')
    expect(matchingPreset(PRESET_VISIBILITY.simple)).toBe('simple')
    expect(matchingPreset({ ...ALL_VISIBLE, sourceChips: false })).toBeNull()
  })

  it('counts differences and picks the base preset (last chosen, else fewest, ties 자세히 → 보통 → 간단)', () => {
    const normalNoChips = { ...PRESET_VISIBILITY.normal, sourceChips: false }
    expect(differenceCount(normalNoChips, PRESET_VISIBILITY.normal)).toBe(1)
    expect(basePreset(normalNoChips, null)).toBe('normal')
    expect(basePreset(normalNoChips, 'simple')).toBe('simple')
    // Two away from 자세히, one from 보통 → 보통.
    const tie = { ...ALL_VISIBLE, yearlyTotal: false, sourceChips: false }
    expect(differenceCount(tie, ALL_VISIBLE)).toBe(2)
    expect(differenceCount(tie, PRESET_VISIBILITY.normal)).toBe(1)
    expect(basePreset(tie, null)).toBe('normal')
    const evenTie = { ...ALL_VISIBLE, spendCircles: false }
    expect(differenceCount(evenTie, ALL_VISIBLE)).toBe(1)
    expect(differenceCount(evenTie, PRESET_VISIBILITY.normal)).toBe(2)
    expect(basePreset(evenTie, null)).toBe('detailed')
    const between = { ...PRESET_VISIBILITY.normal, yearlyTotal: true, spendCircles: false } // 1 from 자세히, 2 from 보통
    expect(basePreset(between, null)).toBe('detailed')
  })

  it('reads stored presets and writes the hub value', () => {
    expect(parseHomePreset('normal')).toBe('normal')
    expect(parseHomePreset('')).toBeNull()
    expect(parseHomePreset('fancy')).toBeNull()
    expect(homeLayoutSummary('summaryFirst', ALL_VISIBLE)).toBe('요약 먼저, 자세히')
    expect(homeLayoutSummary('calendarFirst', PRESET_VISIBILITY.normal)).toBe('달력 먼저, 보통')
    expect(homeLayoutSummary('custom', { ...ALL_VISIBLE, income: false })).toBe('직접 배치, 직접 구성')
    expect(presetWithParticle('normal')).toBe('보통으로')
    expect(presetWithParticle('simple')).toBe('간단으로')
    expect(presetWithParticle('detailed')).toBe('자세히로')
  })
})

describe('weekly calendar', () => {
  const today = makeDate(2026, 12, 12)

  it('anchors on the selected day in the shown month, else today, else the 1st', () => {
    expect(weekAnchorDate(makeDate(2026, 12, 1), makeDate(2026, 12, 20), today)).toEqual(makeDate(2026, 12, 20))
    expect(weekAnchorDate(makeDate(2026, 12, 1), makeDate(2026, 11, 3), today)).toEqual(today)
    expect(weekAnchorDate(makeDate(2027, 2, 1), makeDate(2026, 11, 3), today)).toEqual(makeDate(2027, 2, 1))
  })

  it('builds the week from the start weekday and titles its range', () => {
    // 2026-12-02 is a Wednesday.
    const sunday = weekDates(makeDate(2026, 12, 2), 1)
    expect(sunday[0]).toEqual(makeDate(2026, 11, 29))
    expect(sunday[6]).toEqual(makeDate(2026, 12, 5))
    expect(weekRangeTitle(sunday)).toBe('11월 29일 – 12월 5일')
    const monday = weekDates(makeDate(2026, 12, 6), 2) // a Sunday → the week from Monday 11-30
    expect(monday[0]).toEqual(makeDate(2026, 11, 30))
    expect(monday[6]).toEqual(makeDate(2026, 12, 6))
    expect(weekDates(makeDate(2026, 11, 29), 1)[0]).toEqual(makeDate(2026, 11, 29))
    expect(weekRangeTitle([])).toBe('')
  })

  it('moves a week across months', () => {
    expect(shiftWeek(makeDate(2026, 12, 29), 1)).toEqual(makeDate(2027, 1, 5))
    expect(shiftWeek(makeDate(2026, 12, 3), -1)).toEqual(makeDate(2026, 11, 26))
  })
})

describe('prefs (device storage, iOS key names with the mc. prefix)', () => {
  it('defaults to 요약 먼저 with every switch on', () => {
    const prefs = loadPrefs(createMemoryStorage())
    expect(prefs.homeLayout).toBe('summaryFirst')
    expect(prefs.homeBlockOrder).toEqual(['summary', 'calendar', 'dayList'])
    expect(homeVisibility(prefs)).toEqual(ALL_VISIBLE)
    expect(prefs.homeLastPreset).toBeNull()
    expect(DEFAULT_PREFS.homeShowIncome).toBe(true)
  })

  it('uses the iOS @AppStorage names', () => {
    expect(PREF_KEYS.homeLayout).toBe('mc.homeLayout')
    expect(PREF_KEYS.homeBlockOrder).toBe('mc.homeBlockOrder')
    expect(PREF_KEYS.homeShowIncome).toBe('mc.homeShowIncome')
    expect(PREF_KEYS.homeShowExpense).toBe('mc.homeShowExpense')
    expect(PREF_KEYS.homeShowMonthlyTotal).toBe('mc.homeShowMonthlyTotal')
    expect(PREF_KEYS.homeShowBudgetBar).toBe('mc.homeShowBudgetBar')
    expect(PREF_KEYS.homeShowSourceChips).toBe('mc.homeShowSourceChips')
    expect(PREF_KEYS.homeShowDayAmounts).toBe('mc.homeShowDayAmounts')
    expect(PREF_KEYS.homeShowSpendCircles).toBe('mc.homeShowSpendCircles')
    expect(PREF_KEYS.homeLastPreset).toBe('mc.homeLastPreset')
    // 연간 합계 keeps the older key.
    expect(PREF_KEYS.showYearlyTotal).toBe('mc.showYearlyTotal')
  })

  it('keeps an older "연간 합계 표시" off: the yearly switch starts off (보통)', () => {
    const storage = createMemoryStorage()
    storage.setItem('mc.showYearlyTotal', 'false')
    const prefs = loadPrefs(storage)
    expect(homeVisibility(prefs).yearlyTotal).toBe(false)
    expect(matchingPreset(homeVisibility(prefs))).toBe('normal')
  })

  it('reads stored values, falling back on broken ones', () => {
    const storage = createMemoryStorage()
    storage.setItem('mc.homeLayout', 'custom')
    storage.setItem('mc.homeBlockOrder', 'dayList,calendar,summary')
    storage.setItem('mc.homeShowIncome', 'false')
    storage.setItem('mc.homeShowSpendCircles', 'false')
    storage.setItem('mc.homeLastPreset', 'simple')
    const prefs = loadPrefs(storage)
    expect(resolveHomeOrder(prefs)).toEqual(['dayList', 'calendar', 'summary'])
    expect(prefs.homeShowIncome).toBe(false)
    expect(prefs.homeShowExpense).toBe(true)
    expect(prefs.homeShowSpendCircles).toBe(false)
    expect(prefs.homeLastPreset).toBe('simple')

    storage.setItem('mc.homeBlockOrder', 'summary,summary,dayList')
    storage.setItem('mc.homeLayout', 'grid')
    const broken = loadPrefs(storage)
    expect(broken.homeLayout).toBe('summaryFirst')
    expect(broken.homeBlockOrder).toEqual(['summary', 'calendar', 'dayList'])
  })

  it('normalizes all-off summary figures from storage (지출 on)', () => {
    const storage = createMemoryStorage()
    for (const key of ['mc.homeShowIncome', 'mc.homeShowExpense', 'mc.homeShowMonthlyTotal', 'mc.showYearlyTotal']) {
      storage.setItem(key, 'false')
    }
    expect(homeVisibility(loadPrefs(storage))).toMatchObject({ income: false, expense: true, monthlyTotal: false, yearlyTotal: false })
  })

  it('writes the order as text and removes the last preset when cleared', () => {
    const storage = createMemoryStorage()
    savePref(storage, 'homeBlockOrder', ['calendar', 'dayList', 'summary'])
    expect(storage.getItem('mc.homeBlockOrder')).toBe('calendar,dayList,summary')
    savePref(storage, 'homeLastPreset', 'normal')
    expect(storage.getItem('mc.homeLastPreset')).toBe('normal')
    savePref(storage, 'homeLastPreset', null)
    expect(storage.getItem('mc.homeLastPreset')).toBeNull()
    savePref(storage, 'homeShowBudgetBar', false)
    expect(storage.getItem('mc.homeShowBudgetBar')).toBe('false')
  })
})

describe('settings writes (homeLayoutSettings.ts)', () => {
  function setup() {
    const storage = createMemoryStorage()
    storage.setItem(HIDDEN_KEYS_STORAGE_KEY, '["unassigned"]')
    const repo = createMemoryRepo()
    const store = createAppStore({ repo, storage, mode: 'demo', today: () => makeDate(2026, 12, 12), isOnline: () => true })
    return { storage, store, state: () => store.getState() }
  }

  it('chooses a template with its order', () => {
    const { storage, store, state } = setup()
    chooseHomeLayout('calendarFirst', state())
    expect(state().prefs.homeLayout).toBe('calendarFirst')
    expect(storage.getItem('mc.homeLayout')).toBe('calendarFirst')
    expect(storage.getItem('mc.homeBlockOrder')).toBe('calendar,summary,dayList')
    chooseHomeLayout('custom', state()) // not a card: ignored
    expect(store.getState().prefs.homeLayout).toBe('calendarFirst')
  })

  it('reorders: a template when one matches, else 직접 배치', () => {
    const { storage, state } = setup()
    chooseHomeLayout('weekly', state())
    reorderHomeBlocks(['dayList', 'summary', 'calendar'], state().prefs.homeLayout, state())
    expect(state().prefs.homeLayout).toBe('custom')
    expect(resolveHomeOrder(state().prefs)).toEqual(['dayList', 'summary', 'calendar'])
    expect(storage.getItem('mc.homeBlockOrder')).toBe('dayList,summary,calendar')
    reorderHomeBlocks(['calendar', 'summary', 'dayList'], state().prefs.homeLayout, state())
    expect(state().prefs.homeLayout).toBe('calendarFirst')
  })

  it('stores switches (normalized) and clears the hidden filter when the chips go off', () => {
    const { storage, state } = setup()
    expect(state().hiddenPaymentSourceKeys).toEqual(['unassigned'])
    applyHomeVisibility({ ...ALL_VISIBLE, yearlyTotal: false }, state())
    expect(state().hiddenPaymentSourceKeys).toEqual(['unassigned'])
    expect(storage.getItem('mc.showYearlyTotal')).toBe('false')
    applyHomeVisibility({ ...ALL_VISIBLE, sourceChips: false }, state())
    expect(state().hiddenPaymentSourceKeys).toEqual([])
    expect(storage.getItem('mc.homeShowSourceChips')).toBe('false')
    applyHomeVisibility({ ...ALL_VISIBLE, income: false, expense: false, monthlyTotal: false, yearlyTotal: false }, state())
    expect(homeVisibility(state().prefs)).toMatchObject({ income: false, expense: true, monthlyTotal: false, yearlyTotal: false })
    expect(storage.getItem('mc.homeShowExpense')).toBe('true')
  })

  it('applies a preset and remembers it; resets to 요약 먼저 + 자세히', () => {
    const { storage, state } = setup()
    chooseHomePreset('simple', state())
    expect(matchingPreset(homeVisibility(state().prefs))).toBe('simple')
    expect(storage.getItem('mc.homeLastPreset')).toBe('simple')
    reorderHomeBlocks(['dayList', 'calendar', 'summary'], state().prefs.homeLayout, state())
    resetHomeLayout(state())
    expect(state().prefs.homeLayout).toBe('summaryFirst')
    expect(resolveHomeOrder(state().prefs)).toEqual(['summary', 'calendar', 'dayList'])
    expect(homeVisibility(state().prefs)).toEqual(ALL_VISIBLE)
    expect(storage.getItem('mc.homeLastPreset')).toBeNull()
  })
})
