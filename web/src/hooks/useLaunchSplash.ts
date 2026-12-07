import { useEffect } from 'react'
import { useApp } from '../data/appStore'

/** Minimum time the launch screen stays up on a cold start, counted from navigation start (ms). */
export const LAUNCH_MIN_MS = 600
/** Fade-out length; must match the transition on #launch-splash in index.html. */
export const LAUNCH_FADE_MS = 250

/** True when the app was opened from the home screen (iOS "홈 화면에 추가" or an installed PWA). */
export function isStandalone(): boolean {
  if (typeof window === 'undefined') return false
  const nav = window.navigator as Navigator & { standalone?: boolean }
  return (typeof window.matchMedia === 'function' && window.matchMedia('(display-mode: standalone)').matches) || nav.standalone === true
}

/**
 * The first 가계부 lookup failed and there is no cached one to show: the splash phase turns into the
 * error / offline retry screen (src/screens/Splash.tsx), so the launch screen must get out of the way.
 */
export function useStartupFailed(): boolean {
  return useApp((s) => s.auth === 'signedIn' && !s.householdChecked && (s.status === 'error' || s.status === 'offline'))
}

function dismiss(el: HTMLElement): void {
  if (el.classList.contains('is-leaving')) return
  el.classList.add('is-leaving')
  window.setTimeout(() => {
    el.remove()
    document.documentElement.removeAttribute('data-launch')
  }, LAUNCH_FADE_MS)
}

/**
 * Drives the static launch screen in index.html (#launch-splash). In the home-screen app it is painted before
 * React starts and looks exactly like the iOS launch image; once `ready` is true and LAUNCH_MIN_MS have passed
 * since navigation start it fades out and is removed, so it shows at most once per page load. In a normal
 * browser it is never shown and is removed right away.
 */
export function useLaunchSplash(ready: boolean): void {
  useEffect(() => {
    const el = document.getElementById('launch-splash')
    if (!el) return
    if (!document.documentElement.hasAttribute('data-launch')) {
      el.remove()
      return
    }
    if (!ready) return
    const timer = window.setTimeout(() => dismiss(el), Math.max(0, LAUNCH_MIN_MS - performance.now()))
    return () => window.clearTimeout(timer)
  }, [ready])
}
