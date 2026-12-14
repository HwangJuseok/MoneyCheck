import { useEffect, useState } from 'react'
import { startApp } from './data/bootstrap'
import { useAgeGate } from './data/ageGate'
import { useApp } from './data/appStore'
import { Toasts } from './components/Toasts'
import { useAccountDeleteReturn } from './hooks/useAccountDeleteReturn'
import { useBillingReturnParam } from './hooks/useBillingReturnParam'
import { useLaunchSplash, useStartupFailed } from './hooks/useLaunchSplash'
import { useOpenChildrenParam } from './hooks/useOpenChildrenParam'
import { useThemeEffect } from './hooks/useThemeEffect'
import { preloadOcr } from './ocr/preload'
import { ChildIntroNotice } from './screens/ChildIntroNotice'
import { ageGateScreenView, ageSuspendedScreenView, loginScreenView, onboardingScreenView } from './screens/lazyScreens'
import { MainScreen } from './screens/MainScreen'
import { Splash } from './screens/Splash'
import { LazyBoundary } from './sheets/LazyBoundary'
import type { LazyView } from './sheets/lazyView'
import { SheetHost } from './sheets/SheetHost'
import { prefetchSheetsWhenIdle } from './sheets/views'

type Phase = 'splash' | 'login' | 'ageGate' | 'ageSuspended' | 'onboarding' | 'main'

/**
 * Age check (data/ageGate.ts) of the signed-in user: ask the question, show the 7-day suspension, hold the
 * launch screen, or go on.
 */
function useAgeGateStep(): 'ask' | 'suspended' | 'wait' | 'go' {
  return useAgeGate((s) =>
    s.phase === 'ask'
      ? 'ask'
      : s.phase === 'suspended'
        ? 'suspended'
        : s.phase === 'idle' || (s.phase === 'checking' && s.blocking)
          ? 'wait'
          : 'go',
  )
}

function usePhase(): Phase {
  const gate = useAgeGateStep()
  return useApp((s): Phase => {
    if (s.mode === 'unconfigured') return 'login'
    if (s.mode === 'demo') return s.household ? 'main' : 'splash'
    if (s.auth === 'unknown') return 'splash'
    if (s.auth === 'signedOut') return 'login'
    if (gate === 'ask') return 'ageGate'
    if (gate === 'suspended') return 'ageSuspended'
    if (gate === 'wait') return 'splash'
    if (s.household) return 'main'
    return s.householdChecked ? 'onboarding' : 'splash'
  })
}

/** Screens in their own chunk (screens/lazyScreens.ts); the splash and the main screen are in the entry chunk. */
const LAZY_SCREENS: Partial<Record<Phase, LazyView<object>>> = {
  login: loginScreenView,
  ageGate: ageGateScreenView,
  ageSuspended: ageSuspendedScreenView,
  onboarding: onboardingScreenView,
}

/**
 * The screen actually on display. A phase whose screen is in its own chunk starts loading it when the phase
 * comes up (never before: a signed-in user does not download the login screen); until the chunk is in, the
 * splash that was up stays up (or, when nothing was, the page background), so no extra spinner flashes.
 * A chunk that failed to load counts as in: the screen then retries the load itself and shows the error
 * message or reloads the page (sheets/loadChunk.ts).
 */
function useShownPhase(phase: Phase): Phase | null {
  const view = LAZY_SCREENS[phase]
  const [settled, setSettled] = useState<ReadonlySet<LazyView<object>>>(() => new Set())
  const ready = !view || view.isLoaded() || settled.has(view)
  useEffect(() => {
    if (!view || view.isLoaded() || settled.has(view)) return
    void view.preload().then(() => setSettled((prev) => new Set(prev).add(view)))
  }, [view, settled])

  // Whether the splash was the last phase before this one (state from the previous render, React's pattern).
  const [prevPhase, setPrevPhase] = useState(phase)
  const [afterSplash, setAfterSplash] = useState(false)
  if (phase !== prevPhase) {
    setPrevPhase(phase)
    setAfterSplash(prevPhase === 'splash')
  }

  if (ready) return phase
  return afterSplash ? 'splash' : null
}

function App() {
  useThemeEffect()
  useEffect(() => startApp(), [])
  const phase = usePhase()
  const shown = useShownPhase(phase)
  // Home-screen app: keep the launch screen (index.html) up until the first screen is ready, then fade it out.
  const startupFailed = useStartupFailed()
  useLaunchSplash((shown !== null && shown !== 'splash') || startupFailed)
  // On the age check, the suspension or the 가계부 setup (signed in, not at the main screen yet): the others of
  // these screens and the login screen may come next, so load them too and the switch has no blank moment.
  useEffect(() => {
    if (shown === 'ageGate' || shown === 'ageSuspended' || shown === 'onboarding') {
      for (const view of Object.values(LAZY_SCREENS)) void view.preload()
    }
  }, [shown])
  // Signed in (or demo) → fetch the OCR recognition data in the background once (src/ocr/preload.ts).
  useEffect(() => {
    if (phase === 'main') preloadOcr()
  }, [phase])
  // Main screen up → load the sheet chunks (form, graph, list, settings, search) while idle, so a tap opens at once.
  useEffect(() => {
    if (phase === 'main') return prefetchSheetsWhenIdle()
  }, [phase])
  // Back from Apple re-authentication for account deletion → reopen the deletion confirm.
  useAccountDeleteReturn(phase === 'main')
  // /?open=children from the iOS app → 설정 → 자녀 계정.
  useOpenChildrenParam(phase === 'main')
  // /?billing=success|fail back from the checkout → 설정 → 요금제 안내 + toast (flag off: only strips it).
  useBillingReturnParam(phase === 'main')

  return (
    <>
      {shown === 'splash' && <Splash />}
      {shown === 'login' && (
        <LazyBoundary>
          <loginScreenView.Component />
        </LazyBoundary>
      )}
      {shown === 'ageGate' && (
        <LazyBoundary>
          <ageGateScreenView.Component />
        </LazyBoundary>
      )}
      {shown === 'ageSuspended' && (
        <LazyBoundary>
          <ageSuspendedScreenView.Component />
        </LazyBoundary>
      )}
      {shown === 'onboarding' && (
        <LazyBoundary>
          <onboardingScreenView.Component />
        </LazyBoundary>
      )}
      {shown === 'main' && (
        <>
          <MainScreen />
          <SheetHost />
          <ChildIntroNotice />
        </>
      )}
      <Toasts />
    </>
  )
}

export default App
