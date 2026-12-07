/** Shared 24-color palette for payment sources and categories (contract §4). Order is fixed; the first 12 are the original palette. */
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
  '#C0392B',
  '#E17055',
  '#D4A017',
  '#6AB04C',
  '#00897B',
  '#81ECEC',
  '#74B9FF',
  '#1E3799',
  '#6C5CE7',
  '#E84393',
  '#8D6E63',
  '#2D3436',
] as const

/** Default color for a new item when `count` items already exist. */
export function nextPaletteColor(count: number): string {
  const n = PALETTE.length
  const index = ((Math.trunc(count) % n) + n) % n
  return PALETTE[index]
}
