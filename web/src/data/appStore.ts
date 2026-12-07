// The app-wide store instance and its React hook. Mode is decided once from the env and URL:
// ?demo=1 → in-memory demo; otherwise Supabase when configured, else 'unconfigured' (login screen notice).

import { useStore } from 'zustand'
import { buildDemoSnapshot, DEMO_HOUSEHOLD } from './demo'
import { createMemoryRepo } from './memoryRepo'
import { createSupabaseRepo } from './repo'
import { browserStorage } from './storage'
import { createAppStore, type AppMode, type AppStore } from './store'
import { isConfigured } from './supabase'

function detectMode(): AppMode {
  const demo = typeof window !== 'undefined' && new URLSearchParams(window.location.search).get('demo') === '1'
  if (demo) return 'demo'
  return isConfigured ? 'supabase' : 'unconfigured'
}

export const appMode: AppMode = detectMode()

const repo =
  appMode === 'supabase'
    ? createSupabaseRepo()
    : createMemoryRepo({ household: DEMO_HOUSEHOLD, seed: buildDemoSnapshot(), latencyMs: 120 })

export const appStore = createAppStore({ repo, storage: browserStorage(), mode: appMode })

/** Selects from the app store. Selectors must return stable values (primitives or store references). */
export function useApp<T>(selector: (state: AppStore) => T): T {
  return useStore(appStore, selector)
}

/** Imperative access for event handlers: `actions().addTransactions(...)`. */
export function actions(): AppStore {
  return appStore.getState()
}
