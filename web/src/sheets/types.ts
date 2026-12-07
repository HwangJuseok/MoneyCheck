import type { ComponentType } from 'react'
import type { Sheet } from '../data/store'

export type SheetKind = Sheet['kind']
export type SheetOf<K extends SheetKind> = Extract<Sheet, { kind: K }>

export interface SheetProps<K extends SheetKind> {
  sheet: SheetOf<K>
  /** Closes the sheet (same as actions().closeSheet()). */
  close: () => void
}

export interface SheetView<K extends SheetKind> {
  /** Title shown in the sheet header (and used as the dialog's accessible name). */
  title: (sheet: SheetOf<K>, state: { hasTransaction: boolean }) => string
  Component: ComponentType<SheetProps<K>>
}

export type SheetViews = { [K in SheetKind]: SheetView<K> }
