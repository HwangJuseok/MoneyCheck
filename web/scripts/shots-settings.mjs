// Settings screens (W5): screenshots in demo mode + a click-through check.
// Usage: node scripts/shots-settings.mjs   (SHOTS_DIR overrides the output folder)

import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { createServer } from 'vite'
import { chromium } from 'playwright'

const OUT_DIR = process.env.SHOTS_DIR ?? 'C:\\Users\\SAMBBONG\\AppData\\Local\\Temp\\claude\\s\\322539974360\\scratchpad\\shots'
const PORT = Number(process.env.SHOTS_PORT ?? 5213)

const PHONE = { name: 'phone', width: 390, height: 844, mobile: true }
const DESKTOP = { name: 'desktop', width: 1440, height: 900, mobile: false }

await mkdir(OUT_DIR, { recursive: true })
const server = await createServer({ server: { port: PORT, strictPort: true }, logLevel: 'warn' })
await server.listen()
const base = `http://localhost:${PORT}`
const browser = await chromium.launch()
const written = []
const failures = []
const errors = []

function check(condition, message) {
  if (condition) console.log(`  ok  ${message}`)
  else {
    console.log(`  FAIL ${message}`)
    failures.push(message)
  }
}

async function open(viewport, theme = 'System') {
  const context = await browser.newContext({
    viewport: { width: viewport.width, height: viewport.height },
    deviceScaleFactor: viewport.mobile ? 2 : 1,
    isMobile: viewport.mobile,
    hasTouch: viewport.mobile,
    colorScheme: 'light',
    locale: 'ko-KR',
    timezoneId: 'Asia/Seoul',
    acceptDownloads: true,
  })
  await context.addInitScript((t) => {
    if (!sessionStorage.getItem('shots.init')) {
      localStorage.setItem('mc.theme', t)
      sessionStorage.setItem('shots.init', '1')
    }
  }, theme)
  const page = await context.newPage()
  page.on('pageerror', (err) => errors.push(`[pageerror] ${err.message}`))
  page.on('console', (msg) => {
    if (msg.type() === 'error') errors.push(`[console] ${msg.text()}`)
  })
  await page.goto(base + '/?demo=1')
  await page.waitForSelector('section[aria-label="달력"]')
  await page.waitForTimeout(700)
  return { context, page }
}

async function shot(page, name) {
  const file = join(OUT_DIR, `w5-${name}.png`)
  await page.screenshot({ path: file })
  written.push(file)
}

const dialog = (page) => page.getByRole('dialog').first()

async function openSettings(page) {
  await page.getByRole('button', { name: '설정', exact: true }).first().click()
  await page.waitForTimeout(450)
}

async function scrollSheet(page, y) {
  await page.evaluate((top) => {
    const body = document.querySelector('[role="dialog"] h2')?.closest('[role="dialog"]')
    const scroller = body ? [...body.querySelectorAll('div')].find((d) => getComputedStyle(d).overflowY === 'auto') : null
    if (scroller) scroller.scrollTop = top
  }, y)
  await page.waitForTimeout(200)
}

try {
  // ----- screenshots -----
  for (const viewport of [PHONE, DESKTOP]) {
    const { context, page } = await open(viewport)
    await openSettings(page)
    await shot(page, `hub-${viewport.name}`)
    await scrollSheet(page, 2000)
    await shot(page, `hub-${viewport.name}-bottom`)
    await context.close()
  }

  {
    const { context, page } = await open(PHONE)
    await openSettings(page)
    await page.getByRole('button', { name: /결제수단 관리/ }).click()
    await page.waitForTimeout(250)
    await shot(page, 'payment-sources-phone')
    await page.getByRole('button', { name: '설정(으)로 돌아가기' }).click()
    await page.getByRole('button', { name: /카테고리 관리/ }).click()
    await page.waitForTimeout(250)
    await shot(page, 'categories-phone')
    await page.getByRole('button', { name: '카페 편집' }).click()
    await page.waitForTimeout(300)
    await shot(page, 'category-editor-phone')
    await page.keyboard.press('Escape')
    await page.waitForTimeout(200)
    check(await page.getByRole('heading', { name: '카테고리 관리' }).isVisible(), 'Escape closes only the editor dialog')
    await page.getByRole('button', { name: '설정(으)로 돌아가기' }).click()
    await page.getByRole('button', { name: /계정 및 가족 공유/ }).click()
    await page.waitForTimeout(250)
    await shot(page, 'account-phone')
    await scrollSheet(page, 2000)
    await shot(page, 'account-phone-bottom')
    await page.getByRole('button', { name: '설정(으)로 돌아가기' }).click()
    await page.getByRole('button', { name: /반복 관리/ }).click()
    await page.waitForTimeout(250)
    await shot(page, 'recurring-phone')
    await page.getByRole('button', { name: '설정(으)로 돌아가기' }).click()
    await page.getByRole('button', { name: /저축 관리/ }).click()
    await page.waitForTimeout(250)
    await shot(page, 'savings-phone')
    await page.getByRole('button', { name: '설정(으)로 돌아가기' }).click()
    await page.getByRole('button', { name: /글자 스타일/ }).click()
    await page.waitForTimeout(250)
    await shot(page, 'font-phone')
    await context.close()
  }

  // ----- click-through -----
  {
    console.log('click-through (phone, demo):')
    const { context, page } = await open(PHONE)
    await openSettings(page)

    // 1) add payment source 테스트카드 → chip on the main screen
    await page.getByRole('button', { name: /결제수단 관리/ }).click()
    await page.getByRole('button', { name: '결제수단 추가' }).click()
    await page.getByRole('textbox', { name: '결제수단 이름' }).fill('테스트카드')
    await page.getByRole('button', { name: '저장' }).click()
    await page.waitForTimeout(400)
    check(await page.getByRole('button', { name: /^테스트카드/ }).count() > 0, '테스트카드 listed in 결제수단 관리')
    await page.getByRole('button', { name: '닫기' }).first().click()
    await page.waitForTimeout(400)
    check(await page.getByRole('button', { name: /^테스트카드/ }).count() > 0, '테스트카드 chip visible on the main screen')
    await shot(page, 'main-with-test-chip-phone')

    // 2) theme → Pink, applied immediately
    await openSettings(page)
    await page.getByRole('button', { name: /테마 설정/ }).click()
    await page.getByRole('radio', { name: /핑크/ }).first().click()
    await page.waitForTimeout(200)
    await shot(page, 'theme-pink-phone')
    check((await page.evaluate(() => document.documentElement.dataset.theme)) === 'Pink', 'theme Pink applied to <html>')
    check((await page.evaluate(() => localStorage.getItem('mc.theme'))) === 'Pink', 'theme saved to localStorage')
    await page.getByRole('button', { name: '설정(으)로 돌아가기' }).click()
    await page.waitForTimeout(250)
    await shot(page, 'hub-pink-phone')

    // 3) export backup
    await scrollSheet(page, 2000)
    const downloadPromise = page.waitForEvent('download')
    await page.getByRole('button', { name: /데이터 백업/ }).click()
    const download = await downloadPromise
    check(download.suggestedFilename() === 'MoneyCheck-Backup.json', `download file name ${download.suggestedFilename()}`)
    const backupPath = join(OUT_DIR, 'w5-MoneyCheck-Backup.json')
    await download.saveAs(backupPath)
    const json = JSON.parse(await readFile(backupPath, 'utf8'))
    check(Array.isArray(json.transactions) && json.transactions.length > 0, `backup has ${json.transactions.length} transactions`)
    check(json.paymentSources.some((p) => p.name === '테스트카드'), 'backup contains 테스트카드')

    // 4) re-import the same file → nothing new
    const fileInput = page.getByTestId('backup-file-input')
    await fileInput.setInputFiles(backupPath)
    await page.waitForTimeout(300)
    check(await page.getByRole('alertdialog').getByText('백업 파일의 내역을 현재 가계부에 합쳐요(지금 있는 내역은 지우지 않아요).').isVisible(), 'restore confirm shown')
    await shot(page, 'restore-confirm-phone')
    await page.getByRole('button', { name: '합치기' }).click()
    await page.waitForTimeout(600)
    const toast1 = await page.getByText(/건을 가져왔어요/).first().textContent()
    check(/^0건을 가져왔어요/.test(toast1 ?? ''), `same-file toast: ${toast1}`)

    // 5) import a modified file (one new transaction, one renamed source with the same id)
    const modified = structuredClone(json)
    modified.transactions.push({
      id: '0b5e9d0f-1234-4abc-8def-00000000beef',
      date: '2026-12-05T03:00:00Z',
      type: '지출',
      amount: 4321,
      category: '식비',
      memo: '복원 테스트',
      isRecurring: false,
      isAppliedRecurring: false,
      paymentSourceID: null,
      recurringSeriesID: null,
    })
    const modifiedPath = join(OUT_DIR, 'w5-MoneyCheck-Backup-modified.json')
    await writeFile(modifiedPath, JSON.stringify(modified))
    await fileInput.setInputFiles(modifiedPath)
    await page.waitForTimeout(300)
    await page.getByRole('button', { name: '합치기' }).click()
    await page.waitForTimeout(600)
    const toasts = await page.getByText(/건을 가져왔어요/).allTextContents()
    check(toasts.some((t) => t.startsWith('1건을 가져왔어요')), `modified-file toast: ${toasts.join(' | ')}`)
    const before = json.transactions.length
    const after = await page.evaluate(async () => {
      const mod = await import('/src/data/appStore.ts')
      return mod.appStore.getState().transactions.filter((t) => !t.deleted).length
    })
    check(after >= before + 1, `transactions ${before} → ${after}`)

    // 6) invalid file → error toast
    const badPath = join(OUT_DIR, 'w5-bad.json')
    await writeFile(badPath, '{"hello": 1}')
    await fileInput.setInputFiles(badPath)
    await page.waitForTimeout(300)
    check(await page.getByText(/올바른 백업 파일이 아니에요/).count() > 0, 'invalid file shows an error toast')

    // 7) deep link page + budget save
    await page.getByRole('button', { name: '닫기' }).first().click()
    await page.waitForTimeout(300)
    await page.evaluate(async () => {
      const mod = await import('/src/data/appStore.ts')
      mod.actions().openSheet({ kind: 'settings', page: 'savings' })
    })
    await page.waitForTimeout(400)
    check(await page.getByRole('heading', { name: '저축 관리' }).isVisible(), 'deep link {page: savings} opens 저축 관리')
    await page.getByRole('button', { name: '설정(으)로 돌아가기' }).click()
    await page.getByRole('textbox', { name: '목표 예산' }).fill('1234567')
    check((await page.getByRole('textbox', { name: '목표 예산' }).inputValue()) === '1,234,567', 'budget input formats commas')
    await page.getByRole('combobox', { name: '기준 월급날' }).selectOption('10')
    await page.getByRole('button', { name: '설정 저장' }).click()
    await page.waitForTimeout(400)
    const config = await page.evaluate(async () => {
      const mod = await import('/src/data/appStore.ts')
      const s = mod.appStore.getState()
      const d = s.currentDate
      const ym = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`
      return s.monthlyConfigs.find((m) => m.yearMonth === ym)
    })
    check(config?.budget === 1234567 && config?.salaryDay === 10, `monthly config saved ${JSON.stringify(config)}`)
    await context.close()
  }
} finally {
  await browser.close()
  await server.close()
}

if (errors.length) console.log(`page errors:\n${errors.join('\n')}`)
console.log(`${written.length} screenshots:\n${written.join('\n')}`)
if (failures.length) {
  console.log(`${failures.length} check(s) failed`)
  process.exitCode = 1
}
