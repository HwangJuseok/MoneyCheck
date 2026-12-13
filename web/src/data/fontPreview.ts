// 글꼴 previews: every row of the font list shows the font's own name drawn in that font, so each one can be seen
// before it is picked (iOS FontStylePreview).
//
// System styles use fonts already on the device, so their rows just set data-font (styles/themes.css). So do 주아
// and the five handmade fonts: their rows draw the name with the full font (styles/juaFont.css, 0.4 MB, and
// styles/handmadeFonts.css, ~70–100 KB WOFF2 each), which the browser fetches only when the 글꼴 page shows those
// rows (주아, the default, is usually loaded already). The downloadable styles (명조체 = 고운바탕, Pretendard, 개구,
// 고운돋움 and the six added 2026-12-13) fetch their full files only on first pick (data/fontLoader.ts), so each
// ships a tiny subset holding only the glyphs of its own row name (~1.5 KB WOFF2, public/fonts/preview, built by
// tools/preview-fonts/build_previews.py). styles/fontPreviews.css declares them; a
// browser fetches one only when a preview element uses it. The full "MC …" family comes first in the preview
// stack, so once a style is downloaded its row is drawn with the real font.
//
// The subsets are renamed "MC Preview …" (Pretendard and Nanum Pen declare Reserved Font Names under the OFL, so a
// modified version may not keep them — Nanum Pen's becomes "MC Preview Pen Script"; the others are renamed for
// consistency).

import { WEB_FONTS } from './fontLoader'
import { FONT_STYLE_LABELS, isDownloadableFontStyle, type DownloadableFontStyle, type FontStyle } from './prefs'

/** Second line of a downloadable style's row (iOS DownloadableFontSpec.summary). */
export const FONT_DESCRIPTIONS: Record<DownloadableFontStyle, string> = {
  serif: '부드러운 바탕',
  pretendard: '깔끔한 고딕',
  gaegu: '귀여운 손글씨',
  gowundodum: '부드러운 돋움',
  dohyeon: '굵고 반듯한 제목체',
  gamjaflower: '동글동글 손글씨',
  nanumpen: '펜으로 쓴 손글씨',
  himelody: '발랄한 손글씨',
  sunflower: '단정한 고딕',
  bagel: '통통한 제목체',
}

export interface PreviewFontSpec {
  /** Family declared in styles/fontPreviews.css. */
  family: string
  /** WOFF2 subset under public/. */
  url: string
}

export const PREVIEW_FONTS: Record<DownloadableFontStyle, PreviewFontSpec> = {
  serif: { family: 'MC Preview Gowun Batang', url: '/fonts/preview/MCPreview-GowunBatang.woff2' },
  pretendard: { family: 'MC Preview Clean Gothic', url: '/fonts/preview/MCPreview-CleanGothic.woff2' },
  gaegu: { family: 'MC Preview Gaegu', url: '/fonts/preview/MCPreview-Gaegu.woff2' },
  gowundodum: { family: 'MC Preview Gowun Dodum', url: '/fonts/preview/MCPreview-GowunDodum.woff2' },
  dohyeon: { family: 'MC Preview Do Hyeon', url: '/fonts/preview/MCPreview-DoHyeon.woff2' },
  gamjaflower: { family: 'MC Preview Gamja Flower', url: '/fonts/preview/MCPreview-GamjaFlower.woff2' },
  // Nanum Pen declares the Reserved Font Names "Nanum, …": the subset (a modified version) must not carry them.
  nanumpen: { family: 'MC Preview Pen Script', url: '/fonts/preview/MCPreview-PenScript-v2.woff2' },
  himelody: { family: 'MC Preview Hi Melody', url: '/fonts/preview/MCPreview-HiMelody.woff2' },
  sunflower: { family: 'MC Preview Sunflower', url: '/fonts/preview/MCPreview-Sunflower.woff2' },
  bagel: { family: 'MC Preview Bagel Fat One', url: '/fonts/preview/MCPreview-BagelFatOne.woff2' },
}

/** Every character a style's preview subset must cover: its row name. */
export function previewText(style: FontStyle): string {
  return FONT_STYLE_LABELS[style]
}

/**
 * Stack a downloadable style shows while its file downloads (styles/themes.css): the device serif stack for 명조체,
 * the gothic --font-download-fallback for the others.
 */
export function downloadFallbackStack(style: DownloadableFontStyle): string {
  return style === 'serif' ? 'var(--font-serif-fallback)' : 'var(--font-download-fallback)'
}

/**
 * CSS font-family for a style's preview name, or undefined for system, handmade and 주아 rows, whose elements use
 * var(--font) under data-font. Downloadable styles: the full font if it is loaded, else the preview subset, else the same
 * system stack the style falls back to while downloading.
 */
export function fontPreviewFamily(style: FontStyle): string | undefined {
  if (!isDownloadableFontStyle(style)) return undefined
  return `'${WEB_FONTS[style].family}', '${PREVIEW_FONTS[style].family}', ${downloadFallbackStack(style)}`
}
