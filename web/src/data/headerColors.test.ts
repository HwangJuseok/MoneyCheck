import { describe, expect, it } from 'vitest'
import { fromBackupJson, toBackupJson } from '../domain'
import { prefsFromBackupSettings } from '../screens/settings/settingsUtil'
import {
  DEFAULT_HEADER_COLOR,
  HEADER_COLOR_LABELS,
  HEADER_COLORS,
  HEADER_PALETTES,
  headerPalette,
  headerPanelVars,
  parseHeaderColor,
} from './headerColors'
import { contrastRatio } from '../domain/palette'
import { DEFAULT_PREFS, PREF_KEYS, loadPrefs, savePref } from './prefs'
import { createMemoryStorage } from './storage'

const settings = {
  theme: 'System',
  notificationsEnabled: false,
  notificationTime: '2026-12-01T12:00:00Z',
  fontName: '시스템 폰트',
  calendarStartWeekday: 1,
  showYearlyTotal: true,
}

describe('header color pref', () => {
  it('has six presets with names, basic first and by default', () => {
    expect(HEADER_COLORS).toEqual(['basic', 'sky', 'cobalt', 'navy', 'green', 'pink'])
    expect(HEADER_COLORS.map((c) => HEADER_COLOR_LABELS[c])).toEqual(['기본', '하늘', '코발트', '남색', '초록', '분홍'])
    expect(DEFAULT_HEADER_COLOR).toBe('basic')
    expect(DEFAULT_PREFS.headerColor).toBe('basic')
    expect(PREF_KEYS.headerColor).toBe('mc.headerColor')
  })

  it('parses stored values, unknown or missing → basic', () => {
    expect(parseHeaderColor('cobalt')).toBe('cobalt')
    expect(parseHeaderColor('pink')).toBe('pink')
    expect(parseHeaderColor('Cobalt')).toBe('basic')
    expect(parseHeaderColor('red')).toBe('basic')
    expect(parseHeaderColor('')).toBe('basic')
    expect(parseHeaderColor(null)).toBe('basic')
    expect(parseHeaderColor(undefined)).toBe('basic')
    expect(parseHeaderColor(3)).toBe('basic')
  })

  it('loads and saves through device storage', () => {
    const storage = createMemoryStorage()
    expect(loadPrefs(storage).headerColor).toBe('basic')
    savePref(storage, 'headerColor', 'navy')
    expect(storage.getItem('mc.headerColor')).toBe('navy')
    expect(loadPrefs(storage).headerColor).toBe('navy')
    storage.setItem('mc.headerColor', 'rainbow')
    expect(loadPrefs(storage).headerColor).toBe('basic')
  })

  it('keeps the comp values and picks the variant by color scheme', () => {
    expect(headerPalette('basic', false)).toMatchObject({ bg: '#FFFFFF', fg: '#1E2229', fill: '#1E2229', warn: '#D63A43' })
    expect(headerPalette('basic', true)).toMatchObject({ bg: '#282C33', fg: '#ECEEF2', fill: '#C9CED8', warn: '#FF6B70' })
    expect(headerPalette('cobalt', false).bg).toBe('#1360E2')
    expect(headerPalette('cobalt', true).bg).toBe('#0F3C93')
    expect(headerPalette('pink', false).warn).toBe('#FFD25E')
    for (const key of HEADER_COLORS) {
      expect(Object.keys(HEADER_PALETTES[key].light).sort()).toEqual(['bg', 'btn', 'cap', 'fg', 'fill', 'sec', 'track', 'warn'])
      expect(Object.keys(HEADER_PALETTES[key].dark).sort()).toEqual(['bg', 'btn', 'cap', 'fg', 'fill', 'sec', 'track', 'warn'])
    }
    expect(headerPanelVars('green', false)).toMatchObject({ '--p-bg': '#1F6B50', '--p-fg': '#FFFFFF', '--p-sec': '#D5EDE3' })
    // Group capsule track (comp panels.js cap): a dark wash on the strong light panels, the button ground elsewhere.
    expect(headerPalette('cobalt', false).cap).toBe('rgba(0,0,0,.16)')
    expect(headerPalette('cobalt', true).cap).toBe(headerPalette('cobalt', true).btn)
    expect(headerPalette('basic', false).cap).toBe('#F1F2F4')
    expect(headerPanelVars('pink', false)['--p-cap']).toBe('rgba(0,0,0,.16)')
  })

  it('keeps the group capsule readable (AA) on every preset', () => {
    // rgba(r,g,b,a) or #RRGGBB laid over an opaque #RRGGBB ground → #RRGGBB.
    const over = (color: string, ground: string): string => {
      const hex = (h: string) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16))
      const m = /^rgba\((\d+),(\d+),(\d+),([\d.]+)\)$/.exec(color.replace(/\s/g, ''))
      if (!m) return color
      const a = Number(m[4])
      const g = hex(ground)
      return `#${[1, 2, 3].map((i, k) => Math.round(Number(m[i]) * a + g[k] * (1 - a)).toString(16).padStart(2, '0')).join('')}`
    }
    for (const key of HEADER_COLORS) {
      for (const p of [HEADER_PALETTES[key].light, HEADER_PALETTES[key].dark]) {
        const track = over(p.cap, p.bg)
        expect(contrastRatio(p.fg, track), `${key} ${p.bg} names on the track`).toBeGreaterThanOrEqual(4.5)
        expect(contrastRatio(p.bg, p.fg), `${key} ${p.bg} selected name`).toBeGreaterThanOrEqual(4.5)
      }
    }
  })

  it('travels in the backup settings bundle as an optional field', () => {
    const empty = { transactions: [], categories: [], savingsAccounts: [], paymentSources: [], monthlyConfigs: [] }
    const back = fromBackupJson(toBackupJson({ ...empty, settings: { ...settings, headerColor: 'green' } }))
    expect(back.settings?.headerColor).toBe('green')
    expect(prefsFromBackupSettings(back.settings).headerColor).toBe('green')

    // Older files (iOS, web) have no headerColor: nothing changes on this device.
    const old = fromBackupJson(toBackupJson({ ...empty, settings }))
    expect(old.settings && 'headerColor' in old.settings).toBe(false)
    expect('headerColor' in prefsFromBackupSettings(old.settings)).toBe(false)

    // Unknown or malformed values are ignored on restore.
    const odd = fromBackupJson(JSON.stringify({ ...JSON.parse(toBackupJson({ ...empty, settings })), settings: { ...settings, headerColor: 'gold' } }))
    expect(odd.settings?.headerColor).toBe('gold')
    expect('headerColor' in prefsFromBackupSettings(odd.settings)).toBe(false)
    const wrongType = fromBackupJson(JSON.stringify({ ...JSON.parse(toBackupJson({ ...empty, settings })), settings: { ...settings, headerColor: 7 } }))
    expect(wrongType.settings).not.toBeNull()
    expect(wrongType.settings && 'headerColor' in wrongType.settings).toBe(false)
  })
})
