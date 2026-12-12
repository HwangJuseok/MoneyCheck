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

/** Dark text for light fills (light-theme ink). */
export const INK_ON_COLOR = '#2A2520'
/** Light text for dark fills (light-theme paper-fresh). */
export const PAPER_ON_COLOR = '#FFFCF5'

/** sRGB channels 0–255 of '#rgb' / '#rrggbb' / '#rrggbbaa' (alpha ignored), or null. */
function parseHex(hex: string): [number, number, number] | null {
  const m = /^#?([0-9a-f]{3}|[0-9a-f]{6}|[0-9a-f]{8})$/i.exec(hex.trim())
  if (!m) return null
  let h = m[1]
  if (h.length === 3) h = h.replace(/./g, (c) => c + c)
  return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)]
}

/** WCAG 2 relative luminance (0 = black, 1 = white), or null for an unreadable color. */
export function relativeLuminance(hex: string): number | null {
  const rgb = parseHex(hex)
  if (!rgb) return null
  const [r, g, b] = rgb.map((v) => {
    const c = v / 255
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
  })
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}

/** WCAG contrast ratio between two hex colors (1–21), or null when either is unreadable. */
export function contrastRatio(a: string, b: string): number | null {
  const la = relativeLuminance(a)
  const lb = relativeLuminance(b)
  if (la == null || lb == null) return null
  const [hi, lo] = la > lb ? [la, lb] : [lb, la]
  return (hi + 0.05) / (lo + 0.05)
}

/**
 * Text color for a label on a user-data color fill (payment source, group, category): ink or paper,
 * whichever contrasts more with the fill. Theme-independent because the fill is. Unreadable input → paper.
 */
export function readableOn(hex: string): string {
  const onInk = contrastRatio(hex, INK_ON_COLOR)
  const onPaper = contrastRatio(hex, PAPER_ON_COLOR)
  if (onInk == null || onPaper == null) return PAPER_ON_COLOR
  return onInk > onPaper ? INK_ON_COLOR : PAPER_ON_COLOR
}
