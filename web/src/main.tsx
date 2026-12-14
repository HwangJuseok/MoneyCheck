import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.tsx'
import { GuardianConfirmLazy } from './legal/GuardianConfirmLazy'
import { LegalPageLazy } from './legal/LegalPageLazy'
import { isGuardianConfirmPath, legalRouteFor } from './legal/route'
import { registerServiceWorker } from './sw/register'

// /privacy, /terms and /guardian-confirm are plain pages: render them without starting the app (no auth / sync).
const legal = legalRouteFor(window.location.pathname)
const guardianConfirm = !legal && isGuardianConfirmPath(window.location.pathname)

createRoot(document.getElementById('root')!).render(
  <StrictMode>{legal ? <LegalPageLazy route={legal} /> : guardianConfirm ? <GuardianConfirmLazy /> : <App />}</StrictMode>,
)

// Offline start and fast relaunch from the cache (production only; src/sw/register.ts).
registerServiceWorker()
