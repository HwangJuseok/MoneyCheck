// OCR readiness for the UI (Fabs badge, OCR sheet). Separate tiny store so the app store stays untouched.

import { useStore } from 'zustand'
import { createStore } from 'zustand/vanilla'

export type OcrPhase =
  /** Nothing checked / downloaded yet. */
  | 'idle'
  /** Recognition data is downloading (`progress` 0…1). */
  | 'downloading'
  /** Data is stored on this device. */
  | 'ready'
  | 'error'

export interface OcrStatus {
  phase: OcrPhase
  progress: number
  error: string | null
}

export const ocrStatus = createStore<OcrStatus>(() => ({ phase: 'idle', progress: 0, error: null }))

export function setOcrStatus(patch: Partial<OcrStatus>): void {
  ocrStatus.setState(patch)
}

export function useOcrStatus<T>(selector: (s: OcrStatus) => T): T {
  return useStore(ocrStatus, selector)
}
