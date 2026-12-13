/// <reference types="node" />
import { existsSync, readFileSync, statSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { WEB_FONTS } from './fontLoader'
import { fontPreviewFamily, PREVIEW_FONTS, previewText } from './fontPreview'
import { SETTINGS_PAGE_TITLES } from '../screens/settings/settingsUtil'
import { DOWNLOADABLE_FONT_STYLES, FONT_STYLE_LABELS, FONT_STYLES } from './prefs'

const web = new URL('../../', import.meta.url)
const repo = new URL('../../../', import.meta.url)
const readWeb = (path: string) => readFileSync(new URL(path, web), 'utf8')
const readRepo = (path: string) => readFileSync(new URL(path, repo), 'utf8')

/** Code points in an sfnt (TTF / OTF) cmap, formats 4 and 12. */
function cmapCodePoints(buffer: Buffer): Set<number> {
  const tables = buffer.readUInt16BE(4)
  let cmap = -1
  for (let i = 0; i < tables; i++) {
    if (buffer.toString('latin1', 12 + 16 * i, 16 + 16 * i) === 'cmap') cmap = buffer.readUInt32BE(12 + 16 * i + 8)
  }
  const points = new Set<number>()
  const subtables = buffer.readUInt16BE(cmap + 2)
  for (let i = 0; i < subtables; i++) {
    const at = cmap + buffer.readUInt32BE(cmap + 4 + 8 * i + 4)
    const format = buffer.readUInt16BE(at)
    if (format === 4) {
      const segments = buffer.readUInt16BE(at + 6) / 2
      for (let s = 0; s < segments; s++) {
        const end = buffer.readUInt16BE(at + 14 + 2 * s)
        const start = buffer.readUInt16BE(at + 16 + 2 * segments + 2 * s)
        if (start !== 0xffff) for (let c = start; c <= end; c++) points.add(c)
      }
    } else if (format === 12) {
      const groups = buffer.readUInt32BE(at + 12)
      for (let g = 0; g < groups; g++) {
        const start = buffer.readUInt32BE(at + 16 + 12 * g)
        const end = buffer.readUInt32BE(at + 20 + 12 * g)
        for (let c = start; c <= end; c++) points.add(c)
      }
    }
  }
  return points
}

/** iOS copy of each subset (MoneyCheck/Fonts, registered by FontStylePreview.registerAll). */
const IOS_FILES: Record<(typeof DOWNLOADABLE_FONT_STYLES)[number], string> = {
  serif: 'MoneyCheck/Fonts/MCPreview-GowunBatang.ttf',
  pretendard: 'MoneyCheck/Fonts/MCPreview-CleanGothic.otf',
  gaegu: 'MoneyCheck/Fonts/MCPreview-Gaegu.ttf',
  gowundodum: 'MoneyCheck/Fonts/MCPreview-GowunDodum.ttf',
  dohyeon: 'MoneyCheck/Fonts/MCPreview-DoHyeon.ttf',
  gamjaflower: 'MoneyCheck/Fonts/MCPreview-GamjaFlower.ttf',
  nanumpen: 'MoneyCheck/Fonts/MCPreview-PenScript.ttf',
  himelody: 'MoneyCheck/Fonts/MCPreview-HiMelody.ttf',
  sunflower: 'MoneyCheck/Fonts/MCPreview-Sunflower.ttf',
  bagel: 'MoneyCheck/Fonts/MCPreview-BagelFatOne.ttf',
}

describe('글꼴 previews (data/fontPreview.ts)', () => {
  it('previews each style by its own name', () => {
    expect(previewText('jua')).toBe('주아')
    for (const style of FONT_STYLES) expect(previewText(style)).toBe(FONT_STYLE_LABELS[style])
  })

  it('keeps the row names in step with the generator and iOS', () => {
    const generator = readRepo('tools/preview-fonts/build_previews.py')
    const ios = readRepo('MoneyCheck/Helpers/FontStylePreview.swift')
    for (const style of DOWNLOADABLE_FONT_STYLES) {
      // the generator subsets each font for its own row name
      expect(generator).toContain(`"${FONT_STYLE_LABELS[style]}"`)
      expect(ios).toContain(`"${PREVIEW_FONTS[style].family}"`)
    }
  })

  it('maps only the downloadable styles to their full font, then the preview subset, then the fallback stack', () => {
    for (const style of FONT_STYLES) {
      if (!(DOWNLOADABLE_FONT_STYLES as readonly string[]).includes(style)) expect(fontPreviewFamily(style)).toBeUndefined()
    }
    // 주아 ships with the app (styles/juaFont.css): its row uses data-font, no preview subset
    expect(fontPreviewFamily('jua')).toBeUndefined()
    expect(PREVIEW_FONTS).not.toHaveProperty('jua')
    expect(fontPreviewFamily('gaegu')).toBe("'MC Gaegu', 'MC Preview Gaegu', var(--font-download-fallback)")
    // 명조체 falls back to the device serif stack, not the gothic one
    expect(fontPreviewFamily('serif')).toBe("'MC Gowun Batang', 'MC Preview Gowun Batang', var(--font-serif-fallback)")
    for (const style of DOWNLOADABLE_FONT_STYLES) {
      const family = fontPreviewFamily(style)
      expect(family?.startsWith(`'${WEB_FONTS[style].family}', '${PREVIEW_FONTS[style].family}'`)).toBe(true)
      // renamed (OFL Reserved Font Name) and distinct from the full family
      expect(PREVIEW_FONTS[style].family).toMatch(/^MC Preview /)
      expect(PREVIEW_FONTS[style].family).not.toBe(WEB_FONTS[style].family)
    }
    // Nanum Pen reserves "Nanum" (OFL RFN): its modified subset must not carry it
    expect(PREVIEW_FONTS.nanumpen.family).not.toMatch(/nanum/i)
    expect(PREVIEW_FONTS.nanumpen.url).not.toMatch(/nanum/i)
  })

  it('declares every preview subset in styles/fontPreviews.css, loaded from index.css', () => {
    const css = readWeb('src/styles/fontPreviews.css')
    const faces = css.split('@font-face').slice(1)
    expect(faces).toHaveLength(DOWNLOADABLE_FONT_STYLES.length)
    for (const style of DOWNLOADABLE_FONT_STYLES) {
      const { family, url } = PREVIEW_FONTS[style]
      const face = faces.find((f) => f.includes(`font-family: '${family}';`))
      expect(face, family).toBeTruthy()
      expect(face).toContain(`src: url('${url}') format('woff2');`)
      expect(face).toContain('font-display: swap;')
    }
    expect(readWeb('src/index.css')).toContain("@import './styles/fontPreviews.css';")
    // The page-wide style stacks never name a preview family (only the settings rows do).
    expect(readWeb('src/styles/themes.css')).not.toContain('MC Preview')
  })

  it('ships small subsets that cover the row name (web WOFF2, iOS TTF / OTF)', () => {
    for (const style of DOWNLOADABLE_FONT_STYLES) {
      const webFile = new URL(`public${PREVIEW_FONTS[style].url}`, web)
      expect(existsSync(webFile), webFile.pathname).toBe(true)
      const woff2 = readFileSync(webFile)
      expect(woff2.toString('latin1', 0, 4)).toBe('wOF2')
      expect(statSync(webFile).size).toBeLessThan(4_000)

      const iosFile = new URL(IOS_FILES[style], repo)
      const sfnt = readFileSync(iosFile)
      expect(statSync(iosFile).size).toBeLessThan(6_000)
      const points = cmapCodePoints(sfnt)
      for (const char of previewText(style).replace(/\s/g, '')) {
        expect(points.has(char.codePointAt(0)!), `${style} ${char}`).toBe(true)
      }
    }
    expect(existsSync(new URL('public/fonts/preview/OFL.txt', web))).toBe(true)
    expect(existsSync(new URL('MoneyCheck/Fonts/MCPreview-OFL.txt', repo))).toBe(true)
  })

  it('calls the page 글꼴 (formerly 글자 스타일) and has no separate preview block above the rows', () => {
    expect(SETTINGS_PAGE_TITLES.font).toBe('글꼴')
    expect(SETTINGS_PAGE_TITLES).not.toHaveProperty('numberFont')
    const page = readWeb('src/screens/settings/SettingsGeneralPages.tsx')
    expect(page).toContain('<SettingsPageHeader title="글꼴"')
    expect(page).not.toContain('꼬박꼬박')
    expect(readWeb('src/screens/settings/Settings.module.css')).not.toContain('.previewSentence')
    expect(readWeb('src/screens/settings/SettingsHub.tsx')).toContain('title="글꼴"')
    expect(readWeb('src/screens/settings/SettingsHub.tsx')).not.toContain('숫자 글꼴')
  })
})
