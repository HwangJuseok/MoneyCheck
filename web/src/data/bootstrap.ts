// Wires the store to auth, realtime and focus refresh. Called once from <App/>.

import { appMode, appStore } from './appStore'
import { onSessionChange } from './auth'
import { aiConsent } from './consent'
import { DEMO_HOUSEHOLD } from './demo'
import { startFocusRefresh, startRealtime } from './realtime'

export function startApp(): () => void {
  const cleanups: (() => void)[] = []

  if (appMode === 'demo') {
    void appStore.getState().enterDemo(DEMO_HOUSEHOLD)
    cleanups.push(startFocusRefresh(appStore))
  } else if (appMode === 'supabase') {
    cleanups.push(
      onSessionChange((session) => {
        const state = appStore.getState()
        const userChanged = (state.session?.user.id ?? null) !== (session?.user.id ?? null)
        state.setSession(session)
        // AI receipt-reading consent of this user (cached for OCR / settings; cleared on sign-out).
        aiConsent.setUser(session?.user.id ?? null)
        if (!session) {
          state.reset()
          return
        }
        if (userChanged || !appStore.getState().householdChecked) void appStore.getState().loadHousehold()
      }),
    )

    let realtimeHousehold: string | null = null
    let stopRealtime: (() => void) | null = null
    const syncRealtime = () => {
      const id = appStore.getState().household?.id ?? null
      if (id === realtimeHousehold) return
      stopRealtime?.()
      stopRealtime = id ? startRealtime(appStore, id) : null
      realtimeHousehold = id
    }
    syncRealtime()
    cleanups.push(appStore.subscribe(syncRealtime))
    cleanups.push(() => stopRealtime?.())
    cleanups.push(startFocusRefresh(appStore))
  }

  return () => cleanups.forEach((fn) => fn())
}
