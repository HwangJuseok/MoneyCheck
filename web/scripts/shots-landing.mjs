// Figures for the landing page (docs/EDITORIAL_REDESIGN_PLAN.md §3-2): five screenshots of the demo (?demo=1),
// light theme only, saved into src/assets/landing/ (imported by src/screens/landing/landingContent.ts).
//
// Usage (PowerShell, in web/):   node scripts/shots-landing.mjs
// Environment:
//   SHOTS_PORT       Vite port (default 5261)
//   SHOTS_NOW        fixed clock for the page, ISO time (default 2026-12-11T12:00:00+09:00)
//   LANDING_RAW_DIR  optional folder (outside the repository) for the original PNGs, to compare sizes / quality
//   WEBP_QUALITY     0..1 (default 0.82), used only over the 600KB budget
//
// Format: PNG while the five PNGs together stay within 600KB (plan §3-2); over that they are written as WebP
// instead, encoded by the same Chromium (canvas.toDataURL('image/webp')), so no image library is needed. When the
// format changes, change the imports in landingContent.ts (the build fails on the missing files until then).
// Like shots-redesign.mjs, nothing signs in, every request that does not go to the local dev server is aborted,
// and Data Saver is emulated so the demo never downloads the on-device OCR data.
// After re-shooting, update the width / height in landingContent.ts if a size changed (landingContent.test.ts checks).

import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { createServer } from 'vite'
import { chromium } from 'playwright'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..')
const OUT_DIR = join(ROOT, 'src', 'assets', 'landing')
const RAW_DIR = process.env.LANDING_RAW_DIR || null
const PORT = Number(process.env.SHOTS_PORT ?? 5261)
const NOW = new Date(process.env.SHOTS_NOW ?? '2026-12-11T12:00:00+09:00')
const QUALITY = Number(process.env.WEBP_QUALITY ?? 0.82)
const PNG_BUDGET = 600 * 1024

const MOBILE = { width: 390, height: 844, scale: 2, mobile: true }
const DESKTOP = { width: 1440, height: 900, scale: 1, mobile: false }

// Own deps cache, so a dev server or another screenshot run at the same time never shares node_modules/.vite.
const cacheDir = await mkdtemp(join(tmpdir(), 'mc-landing-vite-'))
const server = await createServer({ root: ROOT, cacheDir, server: { port: PORT, strictPort: true }, logLevel: 'warn' })
await server.listen()
const base = `http://localhost:${PORT}`
const browser = await chromium.launch()
const errors = []

const isLocal = (url) => {
  try {
    const u = new URL(url)
    return u.hostname === 'localhost' || u.hostname === '127.0.0.1' || u.protocol === 'data:' || u.protocol === 'blob:'
  } catch {
    return true
  }
}

async function newPage(viewport) {
  const context = await browser.newContext({
    viewport: { width: viewport.width, height: viewport.height },
    deviceScaleFactor: viewport.scale,
    isMobile: viewport.mobile,
    hasTouch: viewport.mobile,
    colorScheme: 'light',
    reducedMotion: 'reduce',
    locale: 'ko-KR',
    timezoneId: 'Asia/Seoul',
  })
  await context.addInitScript(() => {
    try {
      localStorage.clear()
      localStorage.setItem('mc.theme', 'System')
    } catch {
      // storage unavailable: default theme
    }
    try {
      Object.defineProperty(navigator, 'connection', { configurable: true, value: { saveData: true, effectiveType: '4g' } })
    } catch {
      // keep the browser's own value
    }
  })
  await context.clock.setFixedTime(NOW)
  await context.route(
    (url) => !isLocal(url.href),
    (route) => route.abort(),
  )
  const page = await context.newPage()
  page.on('pageerror', (err) => errors.push(err.message.split('\n')[0]))
  return { context, page }
}

const wait = (page, ms) => page.waitForTimeout(ms)

/** Runs a store action in the page (the dev server shares one module instance with the app). */
async function store(page, fn, arg) {
  return page.evaluate(
    async ([source, value]) => {
      const mod = await import('/src/data/appStore.ts')
      return new Function('mod', 'value', `return (${source})(mod, value)`)(mod, value)
    },
    [fn.toString(), arg ?? null],
  )
}

async function openDemo(page) {
  await page.goto(base + '/?demo=1')
  await page.waitForSelector('section[aria-label="달력"]')
  await page.getByRole('tablist', { name: '그룹' }).getByRole('tab', { name: '생활비' }).waitFor()
  await wait(page, 800)
}

async function selectDay(page, day) {
  await store(
    page,
    (mod, d) => {
      const s = mod.appStore.getState()
      const c = s.currentDate
      s.selectDay(new Date(c.getFullYear(), c.getMonth(), d))
    },
    day,
  )
  await wait(page, 300)
}

const SCENES = [
  {
    name: 'calendar',
    viewport: MOBILE,
    async take(page) {
      await openDemo(page)
      await selectDay(page, 2)
    },
  },
  {
    // The demo reads receipts on the device and the OCR data download is blocked here, so this is the import
    // screen before choosing photos (plan §5-7: never captioned as an AI result).
    name: 'import',
    viewport: MOBILE,
    async take(page) {
      await openDemo(page)
      await page.click('button[aria-label^="영수증 OCR 가져오기"]')
      await page.waitForSelector('text=영수증 또는 카드 내역 사진을 최대 5장 선택해 주세요')
      await wait(page, 500)
    },
  },
  {
    name: 'family',
    viewport: MOBILE,
    async take(page) {
      await openDemo(page)
      await store(page, (mod) => mod.actions().openSheet({ kind: 'settings', page: 'account' }))
      await page.getByRole('dialog', { name: '설정' }).waitFor()
      await wait(page, 500)
    },
  },
  {
    // Top of the main screen only: budget bar, group tabs and payment-source chips (the calendar is figure 1).
    name: 'groups',
    viewport: MOBILE,
    clip: { x: 0, y: 0, width: 390, height: 312 },
    async take(page) {
      await openDemo(page)
      await page.getByRole('tablist', { name: '그룹' }).getByRole('tab', { name: '생활비' }).click()
      await wait(page, 400)
      await selectDay(page, 2)
    },
  },
  {
    name: 'desktop',
    viewport: DESKTOP,
    async take(page) {
      await openDemo(page)
      await selectDay(page, 2)
      await page.getByRole('tablist', { name: '패널 보기' }).getByRole('tab', { name: '그래프' }).click()
      await wait(page, 500)
    },
  },
]

/** PNG buffer → WebP buffer, encoded by Chromium's canvas. */
async function toWebp(page, png) {
  const dataUrl = await page.evaluate(
    async ([src, quality]) => {
      const img = new Image()
      img.src = src
      await img.decode()
      const canvas = document.createElement('canvas')
      canvas.width = img.naturalWidth
      canvas.height = img.naturalHeight
      canvas.getContext('2d').drawImage(img, 0, 0)
      return canvas.toDataURL('image/webp', quality)
    },
    [`data:image/png;base64,${png.toString('base64')}`, QUALITY],
  )
  if (!dataUrl.startsWith('data:image/webp')) throw new Error('This Chromium cannot encode WebP')
  return Buffer.from(dataUrl.slice(dataUrl.indexOf(',') + 1), 'base64')
}

const shots = []
try {
  for (const scene of SCENES) {
    const { context, page } = await newPage(scene.viewport)
    try {
      await scene.take(page)
      const png = await page.screenshot({ animations: 'disabled', caret: 'hide', clip: scene.clip })
      const webp = await toWebp(page, png)
      shots.push({ scene, png, webp })
      const { width, height } = scene.clip ?? scene.viewport
      console.log(
        `  ${scene.name}: ${width * scene.viewport.scale}×${height * scene.viewport.scale}, png ${Math.round(png.length / 1024)}KB, webp ${Math.round(webp.length / 1024)}KB`,
      )
    } finally {
      await context.close()
    }
  }
} finally {
  await browser.close()
  await server.close()
  await rm(cacheDir, { recursive: true, force: true }).catch(() => {})
}

const pngTotal = shots.reduce((sum, s) => sum + s.png.length, 0)
const webpTotal = shots.reduce((sum, s) => sum + s.webp.length, 0)
const ext = pngTotal > PNG_BUDGET ? 'webp' : 'png'
await mkdir(OUT_DIR, { recursive: true })
if (RAW_DIR) await mkdir(RAW_DIR, { recursive: true })
for (const { scene, png, webp } of shots) {
  await writeFile(join(OUT_DIR, `${scene.name}.${ext}`), ext === 'png' ? png : webp)
  await rm(join(OUT_DIR, `${scene.name}.${ext === 'png' ? 'webp' : 'png'}`), { force: true })
  if (RAW_DIR) await writeFile(join(RAW_DIR, `${scene.name}.png`), png)
}
console.log(`PNG total ${Math.round(pngTotal / 1024)}KB (budget 600KB), WebP total ${Math.round(webpTotal / 1024)}KB`)
console.log(`wrote ${shots.length} × .${ext} → ${OUT_DIR}`)
if (ext === 'webp') console.log('Over the PNG budget: make landingContent.ts import the .webp files.')
if (errors.length) console.log(`page errors:\n  ${[...new Set(errors)].join('\n  ')}`)
