import { useEffect } from 'react'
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
import { AgeGateScreen } from './screens/AgeGateScreen'
import { AgeSuspendedScreen } from './screens/AgeSuspendedScreen'
import { ChildIntroNotice } from './screens/ChildIntroNotice'
import { LoginScreen } from './screens/LoginScreen'
import { MainScreen } from './screens/MainScreen'
import { Onboarding } from './screens/Onboarding'
import { Splash } from './screens/Splash'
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

function App() {
  useThemeEffect()
  useEffect(() => startApp(), [])
  const phase = usePhase()
  // Home-screen app: keep the launch screen (index.html) up until the first screen is ready, then fade it out.
  const startupFailed = useStartupFailed()
  useLaunchSplash(phase !== 'splash' || startupFailed)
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
      {phase === 'splash' && <Splash />}
      {phase === 'login' && <LoginScreen />}
      {phase === 'ageGate' && <AgeGateScreen />}
      {phase === 'ageSuspended' && <AgeSuspendedScreen />}
      {phase === 'onboarding' && <Onboarding />}
      {phase === 'main' && (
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
