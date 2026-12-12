// Writes of the 첫 화면 구성 page (iOS HomeLayoutPrefs choose / reorder / store + HomeLayoutSettingsView apply).
// Device-local prefs only (data/prefs.ts), never synced. Tested in homeLayout.test.ts.

import { actions } from '../../data/appStore'
import {
  ALL_VISIBLE,
  matchingLayout,
  normalizeVisibility,
  PRESET_VISIBILITY,
  templateOrder,
  type HomeBlock,
  type HomeLayout,
  type HomePreset,
  type HomeVisibility,
} from '../../data/homeLayout'
import { homeVisibilityPrefs, type Prefs } from '../../data/prefs'
import type { AppStore } from '../../data/store'

type HomeStore = Pick<AppStore, 'setPref' | 'showAllSources'>

/**
 * Stores the eight switches (normalized: 지출 comes back on when every figure is off). Turning the
 * payment-source chips off clears the hidden filter, so a filter nobody can see never changes the numbers.
 */
export function applyHomeVisibility(visibility: HomeVisibility, store: HomeStore = actions()): void {
  const normalized = normalizeVisibility(visibility)
  const prefs = homeVisibilityPrefs(normalized)
  for (const key of Object.keys(prefs) as (keyof typeof prefs)[]) {
    store.setPref(key, prefs[key] as Prefs[typeof key])
  }
  if (!normalized.sourceChips) store.showAllSources()
}

/** Preset button: its switches, remembered as the base of the "직접 구성" note. */
export function chooseHomePreset(preset: HomePreset, store: HomeStore = actions()): void {
  applyHomeVisibility(PRESET_VISIBILITY[preset], store)
  store.setPref('homeLastPreset', preset)
}

/** Layout card: the layout and its block order together (직접 배치 is not a card). */
export function chooseHomeLayout(layout: HomeLayout, store: HomeStore = actions()): void {
  const order = templateOrder(layout)
  if (!order) return
  store.setPref('homeLayout', layout)
  store.setPref('homeBlockOrder', order)
}

/** Order changed by hand: a template with that order, else 직접 배치. */
export function reorderHomeBlocks(order: readonly HomeBlock[], current: HomeLayout, store: HomeStore = actions()): void {
  store.setPref('homeBlockOrder', [...order])
  store.setPref('homeLayout', matchingLayout(order, current))
}

/** 처음 상태로 되돌리기: 요약 먼저 + 자세히. */
export function resetHomeLayout(store: HomeStore = actions()): void {
  chooseHomeLayout('summaryFirst', store)
  applyHomeVisibility(ALL_VISIBLE, store)
  store.setPref('homeLastPreset', null)
}
