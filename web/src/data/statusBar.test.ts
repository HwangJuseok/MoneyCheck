/// <reference types="node" />
import { readFileSync } from 'node:fs'
import { runInNewContext } from 'node:vm'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { APP_THEMES } from '../domain'
import { HEADER_COLORS } from './headerColors'
import { NUMBER_FONTS, numberFontFiles } from './numberFont'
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
  return { style: meta.content, num: attributes['data-num'], links }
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

  it('sets data-num early and preloads only the selected numeral font', () => {
    for (const font of NUMBER_FONTS) {
      const run = runLaunchScript({ 'mc.numberFont': font }, false)
      expect(run.num).toBe(font)
      expect(run.links.map((l) => l.href)).toEqual(numberFontFiles(font))
      for (const link of run.links) {
        expect(link).toMatchObject({ rel: 'preload', as: 'font', type: 'font/woff', crossOrigin: 'anonymous' })
      }
    }
    const fresh = runLaunchScript({}, false)
    expect(fresh.num).toBe('dongle')
    expect(fresh.links.map((l) => l.href)).toEqual(numberFontFiles('dongle'))
    expect(runLaunchScript({ 'mc.numberFont': 'comic' }, false).num).toBe('dongle')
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
