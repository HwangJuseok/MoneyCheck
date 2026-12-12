// Visual check: starts Vite, opens the demo (?demo=1) in Chromium at phone / tablet / desktop sizes for
// every theme and writes PNGs. Usage: npm run shots   (SHOTS_DIR overrides the output folder)
// SHOTS_SET=w4 runs only the W4 screens (form, calculator, list, graph, search).
// Main screen: every theme in THEMES, plus System with the OS in dark mode (main-<size>-System-dark).

import { mkdir } from 'node:fs/promises'
import { join } from 'node:path'
import { createServer } from 'vite'
import { chromium } from 'playwright'

const OUT_DIR = process.env.SHOTS_DIR ?? 'C:\\Users\\SAMBBONG\\AppData\\Local\\Temp\\claude\\s\\322539974360\\scratchpad\\shots'
const PORT = 5199
const SET = process.env.SHOTS_SET ?? 'all'

const VIEWPORTS = [
  { name: 'phone', width: 390, height: 844, mobile: true },
  { name: 'tablet', width: 820, height: 1180, mobile: true },
  { name: 'desktop', width: 1440, height: 900, mobile: false },
]
const THEMES = ['System', 'Light', 'Dark', 'Pink', 'BlackPink']
// Extra main-screen runs: the System theme with the OS in dark mode (file suffix "System-dark").
const SCHEME_VARIANTS = [{ theme: 'System', colorScheme: 'dark', suffix: 'System-dark' }]

await mkdir(OUT_DIR, { recursive: true })
const server = await createServer({ server: { port: PORT, strictPort: true }, logLevel: 'warn' })
await server.listen()
const base = `http://localhost:${PORT}`
const browser = await chromium.launch()
const written = []

async function open(viewport, theme, path = '/?demo=1', colorScheme = 'light') {
  const context = await browser.newContext({
    viewport: { width: viewport.width, height: viewport.height },
    deviceScaleFactor: viewport.mobile ? 2 : 1,
    isMobile: viewport.mobile,
    hasTouch: viewport.mobile,
    colorScheme,
    locale: 'ko-KR',
    timezoneId: 'Asia/Seoul',
  })
  await context.addInitScript((t) => {
    localStorage.setItem('mc.theme', t)
  }, theme)
  const page = await context.newPage()
  page.on('pageerror', (err) => console.error(`[pageerror] ${err.message}`))
  page.on('console', (msg) => {
    if (msg.type() === 'error') console.error(`[console] ${msg.text()}`)
  })
  await page.goto(base + path)
  return { context, page }
}

async function shot(page, name) {
  const file = join(OUT_DIR, `${name}.png`)
  await page.screenshot({ path: file })
  written.push(file)
}

async function openMain(viewport, theme = 'System') {
  const opened = await open(viewport, theme)
  await opened.page.waitForSelector('section[aria-label="달력"]')
  await opened.page.waitForTimeout(700)
  return opened
}

/**
 * Selects a day that has demo entries (the demo puts current-month rows on days 1–7, clamped to today),
 * so the edit-form shots do not depend on what today is. Same rule as shots-store.mjs.
 */
async function selectDayWithData(page) {
  const today = new Date()
  const day = Math.min(2, today.getDate())
  const cell = page
    .locator('section[aria-label="달력"]')
    .getByRole('button', { name: new RegExp(`${String(today.getMonth() + 1).padStart(2, '0')}월 ${String(day).padStart(2, '0')}일`) })
  if (await cell.count()) {
    await cell.first().click()
    await page.waitForTimeout(300)
  }
}

/** W4 screens: form, calculator, month list, graph, search. */
async function w4Shots() {
  const [phone, , desktop] = VIEWPORTS
  {
    const { context, page } = await openMain(phone)
    await page.getByRole('button', { name: '내역 추가' }).click()
    const dialog = page.getByRole('dialog', { name: '내역 추가' })
    await dialog.waitFor()
    await page.waitForTimeout(400)
    await shot(page, 'w4-form-phone')
    await dialog.getByRole('button', { name: /^금액 .*계산기 열기$/ }).click()
    await page.waitForTimeout(350)
    await page.keyboard.type('12000+3500')
    await page.waitForTimeout(150)
    await shot(page, 'w4-calculator-phone')
    await page.keyboard.press('Enter')
    await dialog.getByRole('switch', { name: '여러 날짜 한 번에 추가' }).click()
    await dialog.getByRole('button', { name: /^\d+월 3일/ }).click()
    await dialog.getByRole('button', { name: /^\d+월 4일/ }).click()
    await dialog.getByRole('button', { name: '저장하기' }).scrollIntoViewIfNeeded()
    await page.waitForTimeout(200)
    await shot(page, 'w4-form-multidate-phone')
    await context.close()
  }
  {
    const { context, page } = await openMain(phone)
    await selectDayWithData(page)
    const row = page.locator('section[aria-label="선택한 날짜의 내역"] li button').first()
    await row.waitFor({ timeout: 5000 })
    await row.click()
    await page.waitForTimeout(400)
    await shot(page, 'w4-form-edit-phone')
    await context.close()
  }
  {
    const { context, page } = await openMain(phone)
    await page.getByRole('button', { name: '목록' }).click()
    await page.getByRole('dialog', { name: '목록' }).waitFor()
    await page.waitForTimeout(400)
    await shot(page, 'w4-list-phone')
    await context.close()
  }
  {
    const { context, page } = await openMain(phone, 'Dark')
    await page.getByRole('button', { name: '목록' }).click()
    await page.waitForTimeout(400)
    await shot(page, 'w4-list-phone-Dark')
    await context.close()
  }
  {
    const { context, page } = await openMain(phone)
    await page.getByRole('button', { name: '그래프' }).click()
    await page.getByRole('dialog', { name: '그래프' }).waitFor()
    await page.waitForTimeout(400)
    await shot(page, 'w4-graph-phone')
    await page.getByLabel('기간 설정').selectOption('주간')
    await page.waitForTimeout(200)
    await shot(page, 'w4-graph-weekly-phone')
    await context.close()
  }
  {
    const { context, page } = await openMain(phone, 'Pink')
    await page.getByRole('button', { name: '그래프' }).click()
    await page.waitForTimeout(400)
    await shot(page, 'w4-graph-phone-Pink')
    await context.close()
  }
  {
    const { context, page } = await openMain(desktop)
    await page.getByRole('tab', { name: '그래프' }).click()
    await page.waitForTimeout(300)
    await shot(page, 'w4-graph-desktop')
    await page.getByRole('tab', { name: '월 목록' }).click()
    await page.waitForTimeout(300)
    await shot(page, 'w4-list-desktop')
    await context.close()
  }
  {
    const { context, page } = await openMain(phone)
    await page.getByRole('button', { name: '검색' }).click()
    const dialog = page.getByRole('dialog', { name: '필터 및 검색' })
    await dialog.waitFor()
    await page.waitForTimeout(300)
    await shot(page, 'w4-search-phone')
    await dialog.getByRole('button', { name: '식비' }).click()
    await dialog.getByRole('button', { name: '조건으로 검색하기' }).click()
    await page.waitForTimeout(600)
    await shot(page, 'w4-search-results-phone')
    await context.close()
  }
  {
    const { context, page } = await openMain(desktop)
    await page.getByRole('button', { name: '검색' }).click()
    const dialog = page.getByRole('dialog', { name: '필터 및 검색' })
    await dialog.getByRole('button', { name: '조건으로 검색하기' }).click()
    await page.waitForTimeout(600)
    await shot(page, 'w4-search-results-desktop')
    await context.close()
  }
}

try {
  if (SET === 'w4') {
    await w4Shots()
  } else {
  for (const viewport of VIEWPORTS) {
    for (const theme of THEMES) {
      const { context, page } = await open(viewport, theme)
      await page.waitForSelector('section[aria-label="달력"]')
      await page.waitForTimeout(700) // demo repo latency + recurring generation + fade-in
      await shot(page, `main-${viewport.name}-${theme}`)
      await context.close()
    }
    for (const variant of SCHEME_VARIANTS) {
      const { context, page } = await open(viewport, variant.theme, '/?demo=1', variant.colorScheme)
      await page.waitForSelector('section[aria-label="달력"]')
      await page.waitForTimeout(700)
      await shot(page, `main-${viewport.name}-${variant.suffix}`)
      await context.close()
    }
  }

  // Sheet (bottom sheet on phone, modal on desktop) with a transaction row tapped.
  for (const viewport of [VIEWPORTS[0], VIEWPORTS[2]]) {
    const { context, page } = await open(viewport, 'System')
    await page.waitForSelector('section[aria-label="달력"]')
    await page.waitForTimeout(700)
    await selectDayWithData(page)
    const row = page.locator('section[aria-label="선택한 날짜의 내역"] li button').first()
    if (await row.count()) await row.click()
    else await page.getByRole('button', { name: '내역 추가' }).click()
    await page.waitForTimeout(400)
    await shot(page, `sheet-${viewport.name}`)
    await context.close()
  }

  // Filter chips: hide 신용카드.
  {
    const { context, page } = await open(VIEWPORTS[0], 'Pink')
    await page.waitForSelector('section[aria-label="달력"]')
    await page.waitForTimeout(700)
    await page.getByRole('button', { name: /^신용카드/ }).click()
    await page.waitForTimeout(300)
    await shot(page, 'chips-hidden-dad-phone-Pink')
    await context.close()
  }

  // Login screen (no Supabase env → notice + demo link).
  for (const viewport of [VIEWPORTS[0], VIEWPORTS[2]]) {
    const { context, page } = await open(viewport, 'System', '/')
    await page.waitForTimeout(500)
    await shot(page, `login-${viewport.name}`)
    await context.close()
  }

  await w4Shots()
  }
} finally {
  await browser.close()
  await server.close()
}

console.log(`${written.length} screenshots:\n${written.join('\n')}`)
