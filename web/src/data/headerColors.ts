// 상단 색상 (header color): colors of the month summary panel above the calendar, chosen apart from the theme
// (design comp D, docs/design-comps/panels.js). Every preset has a light and a dark variant; the variant follows
// the current color scheme (Dark / BlackPink / System in dark appearance). iOS uses the same keys and hex values.

export const HEADER_COLORS = ['basic', 'sky', 'cobalt', 'navy', 'green', 'pink'] as const
export type HeaderColor = (typeof HEADER_COLORS)[number]

export const DEFAULT_HEADER_COLOR: HeaderColor = 'basic'

/** Korean names, in the same order as HEADER_COLORS. */
export const HEADER_COLOR_LABELS: Record<HeaderColor, string> = {
  basic: '기본',
  sky: '하늘',
  cobalt: '코발트',
  navy: '남색',
  green: '초록',
  pink: '분홍',
}

/**
 * bg panel, fg numbers and titles, sec labels, btn icon button ground, cap group capsule track, track / fill
 * budget bar, warn over budget. Text contrast (fg, sec on bg; fg on cap; bg on fg for the selected group) is
 * >=4.5:1 in every variant. cap is btn except on the strong light panels, where a white wash would wash out
 * the white labels, so it is a dark wash instead (comp panels.js).
 */
export interface HeaderPalette {
  bg: string
  fg: string
  sec: string
  btn: string
  cap: string
  track: string
  fill: string
  warn: string
}

export const HEADER_PALETTES: Record<HeaderColor, { light: HeaderPalette; dark: HeaderPalette }> = {
  basic: {
    light: { bg: '#FFFFFF', fg: '#1E2229', sec: '#5D6472', btn: '#F1F2F4', cap: '#F1F2F4', track: '#E6E8EC', fill: '#1E2229', warn: '#D63A43' },
    dark: { bg: '#282C33', fg: '#ECEEF2', sec: '#A4ABB7', btn: '#353A42', cap: '#353A42', track: '#3A3F48', fill: '#C9CED8', warn: '#FF6B70' },
  },
  sky: {
    light: { bg: '#DCEAFE', fg: '#0F2347', sec: '#3E4F6E', btn: 'rgba(255,255,255,.7)', cap: 'rgba(255,255,255,.7)', track: '#BFD3F2', fill: '#0F2347', warn: '#C0263A' },
    dark: { bg: '#22344F', fg: '#E7EFFD', sec: '#AFC1DF', btn: 'rgba(255,255,255,.10)', cap: 'rgba(255,255,255,.10)', track: 'rgba(255,255,255,.16)', fill: '#E7EFFD', warn: '#FFD25E' },
  },
  cobalt: {
    light: { bg: '#1360E2', fg: '#FFFFFF', sec: '#E8EFFD', btn: 'rgba(255,255,255,.14)', cap: 'rgba(0,0,0,.16)', track: 'rgba(255,255,255,.26)', fill: '#FFFFFF', warn: '#FFD25E' },
    dark: { bg: '#0F3C93', fg: '#FFFFFF', sec: '#D6E2FA', btn: 'rgba(255,255,255,.12)', cap: 'rgba(255,255,255,.12)', track: 'rgba(255,255,255,.2)', fill: '#FFFFFF', warn: '#FFD25E' },
  },
  navy: {
    light: { bg: '#1F2D52', fg: '#FFFFFF', sec: '#C9D3EA', btn: 'rgba(255,255,255,.12)', cap: 'rgba(0,0,0,.16)', track: 'rgba(255,255,255,.2)', fill: '#FFFFFF', warn: '#FFD25E' },
    dark: { bg: '#141C33', fg: '#FFFFFF', sec: '#B4C0DC', btn: 'rgba(255,255,255,.10)', cap: 'rgba(255,255,255,.10)', track: 'rgba(255,255,255,.18)', fill: '#FFFFFF', warn: '#FFD25E' },
  },
  green: {
    light: { bg: '#1F6B50', fg: '#FFFFFF', sec: '#D5EDE3', btn: 'rgba(255,255,255,.14)', cap: 'rgba(0,0,0,.16)', track: 'rgba(255,255,255,.24)', fill: '#FFFFFF', warn: '#FFD25E' },
    dark: { bg: '#154634', fg: '#FFFFFF', sec: '#BFDCCF', btn: 'rgba(255,255,255,.10)', cap: 'rgba(255,255,255,.10)', track: 'rgba(255,255,255,.18)', fill: '#FFFFFF', warn: '#FFD25E' },
  },
  pink: {
    light: { bg: '#B83A67', fg: '#FFFFFF', sec: '#FFEBF2', btn: 'rgba(255,255,255,.14)', cap: 'rgba(0,0,0,.16)', track: 'rgba(255,255,255,.26)', fill: '#FFFFFF', warn: '#FFD25E' },
    dark: { bg: '#6E2440', fg: '#FFFFFF', sec: '#F5C9D8', btn: 'rgba(255,255,255,.10)', cap: 'rgba(255,255,255,.10)', track: 'rgba(255,255,255,.2)', fill: '#FFFFFF', warn: '#FFD25E' },
  },
}

/** Stored value → preset; anything unknown (or missing) is 'basic'. */
export function parseHeaderColor(value: unknown): HeaderColor {
  return typeof value === 'string' && (HEADER_COLORS as readonly string[]).includes(value)
    ? (value as HeaderColor)
    : DEFAULT_HEADER_COLOR
}

export function isHeaderColor(value: unknown): value is HeaderColor {
  return typeof value === 'string' && (HEADER_COLORS as readonly string[]).includes(value)
}

export function headerPalette(key: HeaderColor, dark: boolean): HeaderPalette {
  const preset = HEADER_PALETTES[key] ?? HEADER_PALETTES[DEFAULT_HEADER_COLOR]
  return dark ? preset.dark : preset.light
}

/** --p-* custom properties for an element (style attribute). */
export function headerPanelVars(key: HeaderColor, dark: boolean): Record<`--p-${keyof HeaderPalette}`, string> {
  const p = headerPalette(key, dark)
  return {
    '--p-bg': p.bg,
    '--p-fg': p.fg,
    '--p-sec': p.sec,
    '--p-btn': p.btn,
    '--p-cap': p.cap,
    '--p-track': p.track,
    '--p-fill': p.fill,
    '--p-warn': p.warn,
  }
}
