import { useEffect } from 'react'
import { ageGate } from '../data/ageGate'
import { actions, appMode, appStore } from '../data/appStore'
import { hasOpenChildrenParam, stripOpenParam } from '../data/openChildrenParam'

/**
 * `/?open=children` (the iOS app sends guardians here): once the main screen is up, open
 * 설정 → 계정 및 가족 공유 → 자녀 계정 and remove the parameter. Child accounts only lose the parameter.
 */
export function useOpenChildrenParam(ready: boolean): void {
  useEffect(() => {
    if (!ready || appMode !== 'supabase' || typeof window === 'undefined') return
    if (!hasOpenChildrenParam(window.location.search)) return
    if (!appStore.getState().session) return
    window.history.replaceState(window.history.state, '', stripOpenParam(window.location.href))
    if (ageGate.store.getState().status === 'child') return
    actions().openSheet({ kind: 'settings', page: 'children' })
  }, [ready])
}
