// Screens that are not part of the first paint, each in its own chunk (sheets and the desktop right panel).
// The main screen stays in the entry chunk; login, onboarding and the age check are in screens/lazyScreens.ts.

import type { ComponentType } from 'react'
import { lazyView } from './lazyView'
import type { SheetProps } from './types'

const loadForm = () => import('../screens/TransactionForm')
const loadList = () => import('../screens/ListSheet')
const loadGraph = () => import('../screens/GraphSheet')
const loadSearch = () => import('../screens/SearchSheet')
const loadSettings = () => import('../screens/settings/SettingsSheet')

export const formSheetView = lazyView(loadForm, (m) => m.TransactionFormSheet)
export const listSheetView = lazyView(loadList, (m): ComponentType<SheetProps<'list'>> => m.ListSheet)
export const graphSheetView = lazyView(loadGraph, (m): ComponentType<SheetProps<'graph'>> => m.GraphSheet)
export const searchSheetView = lazyView(loadSearch, (m): ComponentType<SheetProps<'search'>> => m.SearchSheet)
export const settingsSheetView = lazyView(loadSettings, (m) => m.SettingsSheet)

/** Desktop right panel tabs (월 목록, 그래프): the same modules as the list and graph sheets. */
export const listContentView = lazyView(loadList, (m) => m.ListContent)
export const graphContentView = lazyView(loadGraph, (m) => m.GraphContent)

/** Most used first: prefetched one after another once the main screen is idle (OCR and legal pages are not). */
const PREFETCH = [formSheetView, graphSheetView, listSheetView, settingsSheetView, searchSheetView]

/** After the main screen has painted and the browser is idle, loads the sheet chunks. Returns a cancel function. */
export function prefetchSheetsWhenIdle(): () => void {
  let cancelled = false
  const run = async () => {
    for (const view of PREFETCH) {
      if (cancelled) return
      await view.preload()
    }
  }
  if (typeof window.requestIdleCallback === 'function') {
    const handle = window.requestIdleCallback(() => void run(), { timeout: 3000 })
    return () => {
      cancelled = true
      window.cancelIdleCallback(handle)
    }
  }
  // Safari (home-screen app) has no requestIdleCallback: wait a moment after the first paint instead.
  const timer = window.setTimeout(() => void run(), 1500)
  return () => {
    cancelled = true
    window.clearTimeout(timer)
  }
}
