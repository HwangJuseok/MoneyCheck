// Generates the PWA / home screen icons in public/ from one SVG design (blue rounded square, white ₩).
// Usage: node scripts/make-icons.mjs   (needs Playwright's Chromium: npx playwright install chromium)

import { writeFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright'

const PUBLIC_DIR = fileURLToPath(new URL('../public/', import.meta.url))

// 512×512 design units. The won sign is drawn with strokes (no font dependency).
const GLYPH = `
  <g fill="none" stroke="#FFFFFF" stroke-linecap="round" stroke-linejoin="round">
    <polyline points="136,150 196,362 256,190 316,362 376,150" stroke-width="44"/>
    <line x1="108" y1="236" x2="404" y2="236" stroke-width="30"/>
    <line x1="108" y1="296" x2="404" y2="296" stroke-width="30"/>
  </g>`

const BACKGROUND = `
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#2B8CFF"/>
      <stop offset="1" stop-color="#007AFF"/>
    </linearGradient>
  </defs>`

/** Rounded square with transparent corners (favicon, "any" purpose icons). */
const rounded = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512">${BACKGROUND}
  <rect width="512" height="512" rx="112" fill="url(#bg)"/>${GLYPH}
</svg>
`

/** Full-bleed square; the glyph is shrunk into the maskable safe zone (inner 80% circle). */
const fullBleed = (scale) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512">${BACKGROUND}
  <rect width="512" height="512" fill="url(#bg)"/>
  <g transform="translate(256 256) scale(${scale}) translate(-256 -256)">${GLYPH}</g>
</svg>
`

const OUTPUTS = [
  { file: 'icon-192.png', size: 192, svg: rounded },
  { file: 'icon-512.png', size: 512, svg: rounded },
  { file: 'maskable-512.png', size: 512, svg: fullBleed(0.76) },
  // iOS rounds the corners itself and shows transparency as black: full bleed, no corners.
  { file: 'apple-touch-icon.png', size: 180, svg: fullBleed(0.9) },
]

await writeFile(PUBLIC_DIR + 'favicon.svg', rounded)

const browser = await chromium.launch()
try {
  for (const { file, size, svg } of OUTPUTS) {
    const page = await browser.newPage({ viewport: { width: size, height: size }, deviceScaleFactor: 1 })
    const dataUrl = `data:image/svg+xml;base64,${Buffer.from(svg).toString('base64')}`
    await page.setContent(
      `<html><body style="margin:0;background:transparent"><img src="${dataUrl}" width="${size}" height="${size}" style="display:block"></body></html>`,
    )
    await page.waitForFunction(() => document.images[0]?.complete)
    await page.screenshot({ path: PUBLIC_DIR + file, omitBackground: true, clip: { x: 0, y: 0, width: size, height: size } })
    await page.close()
    console.log(`wrote public/${file}`)
  }
} finally {
  await browser.close()
}
