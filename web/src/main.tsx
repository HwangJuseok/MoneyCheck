import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.tsx'
import { LegalPageLazy } from './legal/LegalPageLazy'
import { legalRouteFor } from './legal/route'

// /privacy and /terms are plain documents: render them without starting the app (no auth / sync).
const legal = legalRouteFor(window.location.pathname)

createRoot(document.getElementById('root')!).render(<StrictMode>{legal ? <LegalPageLazy route={legal} /> : <App />}</StrictMode>)
