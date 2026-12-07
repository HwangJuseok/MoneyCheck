// Background download of the OCR recognition data after sign-in (or in demo mode), so the first OCR
// later starts without waiting. Runs once per page load, when the browser is idle, and not on
// Data Saver / 2G connections. It only downloads + stores the data (IndexedDB); the Tesseract worker
// itself (100+ MB of memory) is started when the OCR sheet opens.
// Signed-in (Supabase) mode reads photos with the server AI (./cloud) and skips this; the data then
// downloads lazily only if the AI path fails and the sheet falls back to on-device OCR.

import { appMode } from '../data/appStore'
import { setOcrStatus } from './status'

interface NetworkInformationLike {
  saveData?: boolean
  effectiveType?: string
}

let started = false

function constrainedNetwork(): boolean {
  const connection = (navigator as Navigator & { connection?: NetworkInformationLike }).connection
  if (!connection) return false
  return connection.saveData === true || connection.effectiveType === 'slow-2g' || connection.effectiveType === '2g'
}

function whenIdle(task: () => void): void {
  if (typeof window.requestIdleCallback === 'function') window.requestIdleCallback(task, { timeout: 8000 })
  else setTimeout(task, 3000)
}

/** Starts the one-time background download. Safe to call many times. */
export function preloadOcr(): void {
  if (started || typeof window === 'undefined' || appMode === 'supabase') return
  started = true
  whenIdle(() => {
    void (async () => {
      try {
        // Separate chunk: keeps the engine out of the main bundle.
        const { ensureModelData, isModelCached } = await import('./engine')
        if (await isModelCached()) {
          setOcrStatus({ phase: 'ready', progress: 1, error: null })
          return
        }
        if (constrainedNetwork() || navigator.onLine === false) return
        await ensureModelData()
      } catch {
        // Status already says 'error'; the OCR sheet retries on open.
      }
    })()
  })
}
