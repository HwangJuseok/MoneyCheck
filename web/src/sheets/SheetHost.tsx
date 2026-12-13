import type { ComponentType } from 'react'
import { actions, useApp } from '../data/appStore'
import type { Sheet as SheetState } from '../data/store'
import { Sheet } from '../components/Sheet'
import { LazyBoundary } from './LazyBoundary'
import { SHEET_VIEWS } from './registry'
import type { SheetProps, SheetView } from './types'

const close = () => actions().closeSheet()

/** Sheet body while its chunk loads (normally prefetched already): empty, as tall as the OCR sheet's. */
const LOADING = <div role="status" aria-label="불러오는 중" style={{ minHeight: 300 }} />

/** Renders the sheet selected by the store's sheet router (`openSheet` / `closeSheet`). */
export function SheetHost() {
  const sheet = useApp((s) => s.sheet)
  const hasTransaction = useApp((s) => {
    const current = s.sheet
    return current?.kind === 'form' && !!current.txId && s.transactions.some((t) => t.id === current.txId && !t.deleted)
  })
  if (!sheet) return null

  const view = SHEET_VIEWS[sheet.kind] as unknown as SheetView<SheetState['kind']>
  const Component = view.Component as ComponentType<SheetProps<SheetState['kind']>>
  return (
    <Sheet key={JSON.stringify(sheet)} title={view.title(sheet, { hasTransaction })} onClose={close}>
      <LazyBoundary fallback={LOADING}>
        <Component sheet={sheet} close={close} />
      </LazyBoundary>
    </Sheet>
  )
}
