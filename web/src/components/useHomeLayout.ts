import { useMemo } from 'react'
import { useApp } from '../data/appStore'
import { isWeeklyLayout, type HomeBlock, type HomeLayout, type HomeVisibility } from '../data/homeLayout'
import { homeVisibility, resolveHomeOrder } from '../data/prefs'

export interface HomeLayoutState {
  layout: HomeLayout
  order: HomeBlock[]
  visibility: HomeVisibility
  weekly: boolean
}

/** Stored 첫 화면 구성 as used on screen (order resolved from the layout, switches normalized). */
export function useHomeLayout(): HomeLayoutState {
  const prefs = useApp((s) => s.prefs)
  return useMemo(
    () => ({
      layout: prefs.homeLayout,
      order: resolveHomeOrder(prefs),
      visibility: homeVisibility(prefs),
      weekly: isWeeklyLayout(prefs.homeLayout),
    }),
    [prefs],
  )
}
