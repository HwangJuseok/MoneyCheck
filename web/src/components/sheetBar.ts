import { createContext, useContext } from 'react'

/**
 * Lets content inside a Sheet replace the title bar's close (X) button with its own buttons on the left
 * and right of the title (SheetTopBar). The bar is outside the sheet's scrolling body, so it stays put.
 */
export interface SheetBarSlots {
  leading: HTMLElement | null
  trailing: HTMLElement | null
  /** Content claims the bar (hides the X button and centers the title) while mounted. */
  claim: (on: boolean) => void
}

export const SheetBarContext = createContext<SheetBarSlots | null>(null)

/** True inside a Sheet's content (SheetTopBar can be used). */
export function useInSheet(): boolean {
  return useContext(SheetBarContext) != null
}
