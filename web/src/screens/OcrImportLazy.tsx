import { lazy, Suspense } from 'react'
import type { SheetProps } from '../sheets/types'

// The OCR screen (with its CSS), parser and engine load on first open, so they stay out of the main bundle.
const OcrImportSheet = lazy(() => import('./OcrImport').then((m) => ({ default: m.OcrImportSheet })))

/** Registry entry for { kind: 'ocr' }: the lazily loaded OCR import sheet. */
export function OcrImportLazy(props: SheetProps<'ocr'>) {
  return (
    <Suspense fallback={<div role="status" aria-label="불러오는 중" style={{ minHeight: 300 }} />}>
      <OcrImportSheet {...props} />
    </Suspense>
  )
}
