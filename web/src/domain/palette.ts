/** Shared 12-color palette for payment sources and categories (contract §4). Order is fixed. */
export const PALETTE = [
  '#FF6B6B',
  '#FF9F43',
  '#FECA57',
  '#1DD1A1',
  '#10B981',
  '#48DBFB',
  '#2E86DE',
  '#5F27CD',
  '#A55EEA',
  '#FF6B8B',
  '#8395A7',
  '#576574',
] as const

/** Default color for a new item when `count` items already exist. */
export function nextPaletteColor(count: number): string {
  const n = PALETTE.length
  const index = ((Math.trunc(count) % n) + n) % n
  return PALETTE[index]
}
