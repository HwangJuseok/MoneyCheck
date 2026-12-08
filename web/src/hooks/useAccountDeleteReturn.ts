import { useEffect } from 'react'
import { actions, appMode, appStore } from '../data/appStore'
import {
  APPLE_OTHER_ACCOUNT_MESSAGE,
  browserSessionStorage,
  hasAccountDeleteParam,
  rememberAppleReturn,
  stripAccountDeleteParam,
  takePendingReturn,
} from '../data/accountDelete'

/**
 * Back from the Apple re-authentication of account deletion (`/?account-delete=1`): keeps the fresh Apple
 * refresh token in memory, removes the marker from the URL and reopens the deletion confirm in
 * 설정 → 계정 및 가족 공유. Runs once the main screen is up (session + 가계부 ready).
 */
export function useAccountDeleteReturn(ready: boolean): void {
  useEffect(() => {
    if (!ready || appMode !== 'supabase' || typeof window === 'undefined') return
    if (!hasAccountDeleteParam(window.location.search)) return
    const session = appStore.getState().session
    if (!session) return
    const pending = takePendingReturn(browserSessionStorage(), window.location.search, session.user.id, Date.now())
    window.history.replaceState(window.history.state, '', stripAccountDeleteParam(window.location.href))
    if (pending.otherAccount) {
      actions().showToast(APPLE_OTHER_ACCOUNT_MESSAGE, 'error')
      return
    }
    if (!pending.active) return
    rememberAppleReturn(session.provider_refresh_token)
    actions().openSheet({ kind: 'settings', page: 'account' })
  }, [ready])
}
