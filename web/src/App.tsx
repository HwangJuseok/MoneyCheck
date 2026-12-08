import { useEffect } from 'react'
import { startApp } from './data/bootstrap'
import { useApp } from './data/appStore'
import { Toasts } from './components/Toasts'
import { useAccountDeleteReturn } from './hooks/useAccountDeleteReturn'
import { useLaunchSplash, useStartupFailed } from './hooks/useLaunchSplash'
import { useThemeEffect } from './hooks/useThemeEffect'
import { preloadOcr } from './ocr/preload'
import { LoginScreen } from './screens/LoginScreen'
import { MainScreen } from './screens/MainScreen'
import { Onboarding } from './screens/Onboarding'
import { Splash } from './screens/Splash'
import { SheetHost } from './sheets/SheetHost'

type Phase = 'splash' | 'login' | 'onboarding' | 'main'

function usePhase(): Phase {
  return useApp((s): Phase => {
    if (s.mode === 'unconfigured') return 'login'
    if (s.mode === 'demo') return s.household ? 'main' : 'splash'
    if (s.auth === 'unknown') return 'splash'
    if (s.auth === 'signedOut') return 'login'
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
  // Back from Apple re-authentication for account deletion → reopen the deletion confirm.
  useAccountDeleteReturn(phase === 'main')

  return (
    <>
      {phase === 'splash' && <Splash />}
      {phase === 'login' && <LoginScreen />}
      {phase === 'onboarding' && <Onboarding />}
      {phase === 'main' && (
        <>
          <MainScreen />
          <SheetHost />
        </>
      )}
      <Toasts />
    </>
  )
}

export default App
