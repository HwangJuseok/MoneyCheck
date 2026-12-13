/// <reference types="node" />
import { readFileSync } from 'node:fs'
import { runInNewContext } from 'node:vm'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { APP_THEMES } from '../domain'
import { HEADER_COLORS } from './headerColors'
import { handmadeFontFiles, JUA_FONT } from './fontLoader'
import { createMemoryStorage } from './storage'
import { FONT_STYLES, isHandmadeFontStyle, LEGACY_FONT_KEYS, loadFontStyle, PREF_KEYS } from './prefs'
import { isDarkTheme, setStatusBarColor, statusBarStyleFor } from './statusBar'

describe('status bar style (home-screen app)', () => {
  it('uses dark text (default) on the light panels and white text over every dark panel', () => {
    expect(statusBarStyleFor('basic', false)).toBe('default')
    expect(statusBarStyleFor('sky', false)).toBe('default')
    expect(statusBarStyleFor(null, false)).toBe('default')
    expect(statusBarStyleFor('gold', false)).toBe('default')
    for (const key of ['cobalt', 'navy', 'green', 'pink']) expect(statusBarStyleFor(key, false)).toBe('black-translucent')
    for (const key of HEADER_COLORS) expect(statusBarStyleFor(key, true)).toBe('black-translucent')
  })

  it('treats Dark / BlackPink and System in a dark OS as dark', () => {
    expect(isDarkTheme('Dark', false)).toBe(true)
    expect(isDarkTheme('BlackPink', false)).toBe(true)
    expect(isDarkTheme('System', true)).toBe(true)
    expect(isDarkTheme('System', false)).toBe(false)
    expect(isDarkTheme('Light', true)).toBe(false)
    expect(isDarkTheme('Pink', true)).toBe(false)
  })
})

/** Runs the first inline <script> of index.html (the launch prefs script) against fake storage / DOM. */
function runLaunchScript(stored: Record<string, string>, systemDark: boolean) {
  const html = readFileSync(new URL('../../index.html', import.meta.url), 'utf8')
  const script = /<script>([\s\S]*?)<\/script>/.exec(html)?.[1]
  if (!script) throw new Error('launch script not found')
  const meta = { content: 'black-translucent', setAttribute: (_: string, v: string) => void (meta.content = v) }
  const attributes: Record<string, string> = {}
  const links: { rel: string; as: string; type: string; crossOrigin: string; href: string }[] = []
  const window = {
    localStorage: { getItem: (key: string) => stored[key] ?? null },
    matchMedia: (query: string) => ({ matches: query === '(prefers-color-scheme: dark)' && systemDark }),
  }
  const document = {
    querySelector: (selector: string) =>
      selector === 'meta[name="apple-mobile-web-app-status-bar-style"]' ? meta : null,
    documentElement: { setAttribute: (name: string, value: string) => void (attributes[name] = value) },
    createElement: () => ({ rel: '', as: '', type: '', crossOrigin: '', href: '' }),
    head: { appendChild: (link: (typeof links)[number]) => void links.push(link) },
  }
  runInNewContext(script, { window, document })
  return { style: meta.content, font: attributes['data-font'], links }
}

describe('index.html launch script', () => {
  it('picks the same status bar style as statusBarStyleFor for every theme × header color × OS appearance', () => {
    for (const theme of [...APP_THEMES, 'Unknown', undefined]) {
      for (const header of [...HEADER_COLORS, 'gold', undefined]) {
        for (const systemDark of [false, true]) {
          const stored: Record<string, string> = {}
          if (theme) stored['mc.theme'] = theme
          if (header) stored['mc.headerColor'] = header
          const appTheme = (APP_THEMES as readonly string[]).includes(theme ?? '') ? (theme as (typeof APP_THEMES)[number]) : 'System'
          expect(runLaunchScript(stored, systemDark).style, `${theme} ${header} ${systemDark}`).toBe(
            statusBarStyleFor(header, isDarkTheme(appTheme, systemDark)),
          )
        }
      }
    }
  })

  it('sets data-font early and preloads only the saved 주아 (one WOFF2) or handmade font (Regular + Bold WOFF2)', () => {
    const preloads = (font: string) =>
      font === 'jua' ? [JUA_FONT.file] : isHandmadeFontStyle(font) ? handmadeFontFiles(font) : []
    for (const font of FONT_STYLES) {
      const run = runLaunchScript({ 'mc.font': font }, false)
      expect(run.font).toBe(font)
      expect(run.links.map((l) => l.href)).toEqual(preloads(font))
      for (const link of run.links) {
        expect(link).toMatchObject({ rel: 'preload', as: 'font', type: 'font/woff2', crossOrigin: 'anonymous' })
      }
    }
    // nothing saved (new install) → the default 주아; an explicit 동글 stays 동글
    const fresh = runLaunchScript({}, false)
    expect(fresh.font).toBe('jua')
    expect(fresh.links.map((l) => l.href)).toEqual(['/fonts/jua/MoneyCheckJua-Regular-v3.woff2'])
    expect(runLaunchScript({ 'mc.font': 'comic' }, false).font).toBe('jua')
    expect(runLaunchScript({ 'mc.font': 'dongle' }, false).links.map((l) => l.href)).toEqual(handmadeFontFiles('dongle'))
    expect(runLaunchScript({ 'mc.numberFont': 'dongle' }, false).font).toBe('dongle')
  })

  it('merges the former 글자 스타일 + 숫자 글꼴 exactly like loadFontStyle when mc.font is missing', () => {
    const oldStyles = ['system', 'serif', 'rounded', 'monospace', 'light', 'pretendard', 'jua', 'gaegu', 'gowundodum', 'comic', undefined]
    const oldNumbers = ['dongle', 'kongal', 'malang', 'sseukssak', 'futura', 'followText', 'comic', undefined]
    for (const style of oldStyles) {
      for (const num of oldNumbers) {
        const stored: Record<string, string> = {}
        if (style) stored[LEGACY_FONT_KEYS.fontStyle] = style
        if (num) stored[LEGACY_FONT_KEYS.numberFont] = num
        const storage = createMemoryStorage()
        for (const [key, value] of Object.entries(stored)) storage.setItem(key, value)
        expect(runLaunchScript(stored, false).font, `${style} + ${num}`).toBe(loadFontStyle(storage))
      }
    }
    // mc.font wins over the former keys
    expect(runLaunchScript({ [PREF_KEYS.fontStyle]: 'jua', 'mc.fontStyle': 'serif', 'mc.numberFont': 'kongal' }, false).font).toBe('jua')
    expect(runLaunchScript({ 'mc.numberFont': 'malang' }, false).links.map((l) => l.href)).toEqual(handmadeFontFiles('malang'))
  })

  it('starts on 주아 when storage is not available', () => {
    const html = readFileSync(new URL('../../index.html', import.meta.url), 'utf8')
    const script = /<script>([\s\S]*?)<\/script>/.exec(html)?.[1] ?? ''
    const attributes: Record<string, string> = {}
    const window = {
      get localStorage(): Storage {
        throw new Error('blocked')
      },
    }
    const document = { documentElement: { setAttribute: (name: string, value: string) => void (attributes[name] = value) } }
    runInNewContext(script, { window, document })
    expect(attributes['data-font']).toBe('jua')
  })
})

describe('setStatusBarColor', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('sets the canvas override and theme-color, and falls back to the ground when cleared', () => {
    const style = new Map<string, string>()
    const meta = { content: '', setAttribute: (_: string, v: string) => void (meta.content = v) }
    const root = {
      style: {
        setProperty: (k: string, v: string) => void style.set(k, v),
        removeProperty: (k: string) => void style.delete(k),
        getPropertyValue: (k: string) => style.get(k) ?? '',
      },
    }
    vi.stubGlobal('document', {
      documentElement: root,
      querySelector: (selector: string) => (selector === 'meta[name="theme-color"]' ? meta : null),
    })
    vi.stubGlobal('getComputedStyle', () => ({ getPropertyValue: (k: string) => (k === '--bg' ? ' #F1F2F4' : '') }))

    setStatusBarColor('#1360E2')
    expect(style.get('--status-bar-bg')).toBe('#1360E2')
    expect(meta.content).toBe('#1360E2')

    setStatusBarColor(null)
    expect(style.has('--status-bar-bg')).toBe(false)
    expect(meta.content).toBe('#F1F2F4')
  })
})
