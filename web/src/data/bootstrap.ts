// Wires the store to auth, realtime and focus refresh. Called once from <App/>.

import { signOutDeletedAccount } from './accountCleanup'
import { accountDeletedNotice, ageGate } from './ageGate'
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
    // One 가계부 lookup at a time (session events and the age check can both ask for it).
    let householdLoading: Promise<void> | null = null
    const loadHousehold = () => {
      if (householdLoading) return
      householdLoading = appStore
        .getState()
        .loadHousehold()
        .finally(() => {
          householdLoading = null
        })
    }

    cleanups.push(
      onSessionChange((session) => {
        const state = appStore.getState()
        const userChanged = (state.session?.user.id ?? null) !== (session?.user.id ?? null)
        state.setSession(session)
        // AI receipt-reading consent of this user (cached for OCR / settings; cleared on sign-out).
        aiConsent.setUser(session?.user.id ?? null)
        if (!session) {
          ageGate.setUser(null)
          state.reset()
          return
        }
        // Age check (만 14세) before the 가계부 loads; see data/ageGate.ts.
        void ageGate.start(session.user.id).then((next) => {
          if (appStore.getState().session?.user.id !== session.user.id) return
          if (next === 'deleted' || next === 'deletedExpired') {
            void signOutDeletedAccount(accountDeletedNotice(next === 'deletedExpired' ? 'expired' : 'blocked'))
            return
          }
          if (next !== 'continue') return
          if (userChanged || !appStore.getState().householdChecked) loadHousehold()
        })
      }),
    )

    // The age-check screen finished (14+ confirmed, or the child invite claimed), or a 7-day suspension was
    // lifted (14+ answer again, or the guardian invite code): load the 가계부 now.
    cleanups.push(
      ageGate.store.subscribe((next, prev) => {
        if (next.phase !== 'ready' || prev.phase === 'ready') return
        if (prev.phase !== 'ask' && prev.phase !== 'suspended') return
        const state = appStore.getState()
        if (state.session && next.userId === state.session.user.id.toLowerCase()) loadHousehold()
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
