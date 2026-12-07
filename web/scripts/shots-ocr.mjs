// Visual check of the OCR import sheet (W7): phone + desktop, empty / processing / results / edit dialog.
// Uses the demo (?demo=1) and the synthetic images written by scripts/ocr-eval.mjs.
// Usage: node scripts/shots-ocr.mjs   (SHOTS_DIR / OCR_EVAL_DIR override the folders)

import { mkdir, rm } from 'node:fs/promises'
import { join } from 'node:path'
import { createServer } from 'vite'
import { chromium } from 'playwright'

const SCRATCH = 'C:\\Users\\SAMBBONG\\AppData\\Local\\Temp\\claude\\s\\322539974360\\scratchpad'
const OUT_DIR = process.env.SHOTS_DIR ?? join(SCRATCH, 'shots')
const IMAGES = process.env.OCR_EVAL_DIR ?? join(SCRATCH, 'ocr-eval')
const PROFILE = join(SCRATCH, 'shots-ocr-profile')
const PORT = 5197

const VIEWPORTS = [
  { name: 'phone', width: 390, height: 844, mobile: true },
  { name: 'desktop', width: 1440, height: 900, mobile: false },
]

await mkdir(OUT_DIR, { recursive: true })
await rm(PROFILE, { recursive: true, force: true })
const server = await createServer({ server: { port: PORT, strictPort: true }, logLevel: 'warn' })
await server.listen()
const base = `http://localhost:${PORT}`
const written = []

async function shot(page, name) {
  const file = join(OUT_DIR, `w7-${name}.png`)
  await page.screenshot({ path: file })
  written.push(file)
}

for (const [index, vp] of VIEWPORTS.entries()) {
  const context = await chromium.launchPersistentContext(PROFILE, {
    headless: true,
    viewport: { width: vp.width, height: vp.height },
    deviceScaleFactor: vp.mobile ? 2 : 1,
    isMobile: vp.mobile,
    hasTouch: vp.mobile,
    colorScheme: 'light',
    locale: 'ko-KR',
    timezoneId: 'Asia/Seoul',
  })
  const page = context.pages()[0] ?? (await context.newPage())
  page.on('pageerror', (err) => console.error(`[pageerror] ${err.message}`))
  page.on('console', (msg) => {
    if (msg.type() === 'error') console.error(`[console] ${msg.text().slice(0, 200)}`)
  })
  await page.goto(`${base}/?demo=1`)
  await page.waitForSelector('section[aria-label="달력"]')

  if (index === 0) {
    // First visit: the background download starts once the browser is idle → badge on the OCR button.
    await page.waitForSelector('button[aria-label*="인식 데이터 내려받는 중"]', { timeout: 20000 }).catch(() => null)
    await shot(page, `${vp.name}-fab-downloading`)
  }

  await page.click('button[aria-label^="영수증 OCR 가져오기"]')
  await page.waitForSelector('text=영수증 또는 카드 내역 사진을 최대 5장 선택해 주세요')
  await page.waitForTimeout(400)
  await shot(page, `${vp.name}-empty`)

  await page.setInputFiles('input[type="file"]', [join(IMAGES, 'card-list-light.png'), join(IMAGES, 'receipt-cafe.png')])
  await page.waitForSelector('[role="status"]')
  await page.waitForTimeout(index === 0 ? 300 : 1500)
  await shot(page, `${vp.name}-processing`)

  await page.waitForSelector('text=인식된 내역', { timeout: 300000 })
  await page.waitForTimeout(300)
  await shot(page, `${vp.name}-results`)

  await page.locator('button', { hasText: '수정' }).first().click()
  await page.waitForSelector('text=내역 수정')
  await page.waitForTimeout(300)
  await shot(page, `${vp.name}-edit`)
  await page.keyboard.press('Escape')

  if (index === 0) {
    // Save flow: uncheck one, add the rest, expect the toast.
    await page.locator('[role="checkbox"]').first().click()
    await page.locator('button', { hasText: '개 내역 선택하여 추가하기' }).click()
    await page.waitForSelector('text=건을 추가했어요', { timeout: 10000 })
    await page.waitForTimeout(300)
    await shot(page, `${vp.name}-saved-toast`)
  }
  await context.close()
}

// First-time download state: fresh profile, throttled network (~2 MB/s).
{
  const profile = `${PROFILE}-slow`
  await rm(profile, { recursive: true, force: true })
  const context = await chromium.launchPersistentContext(profile, {
    headless: true,
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 2,
    isMobile: true,
    hasTouch: true,
    locale: 'ko-KR',
    timezoneId: 'Asia/Seoul',
  })
  const page = context.pages()[0] ?? (await context.newPage())
  const cdp = await context.newCDPSession(page)
  await cdp.send('Network.enable')
  await cdp.send('Network.emulateNetworkConditions', { offline: false, latency: 40, downloadThroughput: 2_000_000, uploadThroughput: 500_000 })
  await page.goto(`${base}/?demo=1`)
  await page.waitForSelector('section[aria-label="달력"]')
  await page.waitForSelector('button[aria-label*="인식 데이터 내려받는 중"]', { timeout: 20000 })
  await page.waitForTimeout(1500)
  await shot(page, 'phone-fab-downloading-data')
  await page.click('button[aria-label^="영수증 OCR 가져오기"]')
  await page.setInputFiles('input[type="file"]', [join(IMAGES, 'bank-income.png')])
  await page.waitForSelector('text=인식 데이터 내려받는 중', { timeout: 20000 })
  await page.waitForTimeout(1500)
  await shot(page, 'phone-downloading')
  await page.waitForSelector('text=인식된 내역', { timeout: 300000 })
  await page.waitForTimeout(300)
  await shot(page, 'phone-results-bank')
  await context.close()
}

await server.close()
console.log(written.join('\n'))
