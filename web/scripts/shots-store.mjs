// App Store screenshot DRAFTS from the web demo (?demo=1). These are mockups for planning the layout and
// captions only — the final App Store screenshots must come from the iOS app (docs/store-screenshots.md).
//
// Usage:  SHOTS_DIR=<output folder> npm run shots:store
//   SHOTS_DIR   required. JPEG files (no alpha channel) are written here.
//   SHOTS_PORT  optional Vite port (default 5221).
//
// Screens (same order as docs/store-screenshots.md): 01 달력 메인, 02 내역 추가, 03 영수증 인식, 04 그래프,
// 05 그룹 예산, 06 가족 공유. Sizes: iPhone 6.9" 440×956 @3x = 1320×2868, iPad 13" 1032×1376 @2x = 2064×2752.
// Also writes ios-inputs/: a backup JSON made from the same demo data (import it in the iOS app:
// 설정 → 수동 백업/복원 → 데이터 복원) and the synthetic receipt images used for the receipt screen.
//
// The demo data is adjusted in the page only (demo.ts is not changed): neutral group names, member names
// and memos, so no child-targeted wording, real names or brand names appear in the app data. The synthetic
// receipt images (scripts/lib/ocr-fixtures.mjs) still show store brand names — see docs/store-screenshots.md.

import { mkdir, mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createServer } from 'vite'
import { chromium } from 'playwright'
import { IMAGES, renderImages } from './lib/ocr-fixtures.mjs'

const OUT_DIR = process.env.SHOTS_DIR
if (!OUT_DIR) {
  console.error('SHOTS_DIR is required: set it to the folder for the screenshots, e.g. SHOTS_DIR=C:/temp/store-shots npm run shots:store')
  process.exit(1)
}
const PORT = Number(process.env.SHOTS_PORT ?? 5221)
const INPUT_DIR = join(OUT_DIR, 'ios-inputs')

const DEVICES = [
  { name: 'iphone-6.9', width: 440, height: 956, scale: 3, expect: [1320, 2868] },
  { name: 'ipad-13', width: 1032, height: 1376, scale: 2, expect: [2064, 2752] },
]
const OCR_IMAGES = ['receipt-cafe', 'card-list-light']

/** Rename data that reads like real people, children or brands (page state only). */
const GROUP_NAMES = { 주석: '생활비', 예주: '개인' }
const MEMOS = { 학원비: '온라인 강의', 용돈: '중고 거래', '이마트 장보기': '장보기', 코스트코: '대형마트 장보기', 넷플릭스: '영상 구독' }
const MEMBER_NAMES = { 'demo-dad': { displayName: '가족', email: 'family@example.com' } }

/** Width × height of a JPEG (first SOF marker). */
function jpegSize(buf) {
  let i = 2
  while (i + 9 < buf.length) {
    if (buf[i] !== 0xff) {
      i += 1
      continue
    }
    const marker = buf[i + 1]
    const length = buf.readUInt16BE(i + 2)
    if (marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc) {
      return [buf.readUInt16BE(i + 7), buf.readUInt16BE(i + 5)]
    }
    i += 2 + length
  }
  return null
}

await mkdir(INPUT_DIR, { recursive: true })
const profileDir = await mkdtemp(join(tmpdir(), 'mc-shots-store-'))
const server = await createServer({ server: { port: PORT, strictPort: true }, logLevel: 'warn' })
await server.listen()
const base = `http://localhost:${PORT}`
const written = []
const failures = []

async function launch(device) {
  // One persistent profile for both devices: the on-device OCR data is downloaded once and kept in IndexedDB.
  const context = await chromium.launchPersistentContext(profileDir, {
    headless: true,
    viewport: { width: device.width, height: device.height },
    deviceScaleFactor: device.scale,
    isMobile: true,
    hasTouch: true,
    colorScheme: 'light',
    locale: 'ko-KR',
    timezoneId: 'Asia/Seoul',
    acceptDownloads: true,
  })
  // Start every page load from default prefs (selected group tab etc.); the OCR data cache is in IndexedDB.
  await context.addInitScript(() => {
    localStorage.clear()
    localStorage.setItem('mc.theme', 'System')
  })
  const page = context.pages()[0] ?? (await context.newPage())
  page.on('pageerror', (err) => console.error(`[pageerror] ${err.message}`))
  page.on('console', (msg) => {
    if (msg.type() === 'error') console.error(`[console] ${msg.text().slice(0, 200)}`)
  })
  return { context, page }
}

/** Fresh demo (reload resets the in-memory data), neutral names, demo badge hidden. */
async function openDemo(page) {
  await page.goto(`${base}/?demo=1`)
  await page.waitForSelector('section[aria-label="달력"]')
  await page.evaluate(
    async ({ groupNames, memos, members }) => {
      const mod = await import('/src/data/appStore.ts')
      // The demo snapshot arrives a moment after the calendar first renders.
      for (let i = 0; i < 100 && mod.appStore.getState().paymentGroups.length === 0; i++) await new Promise((r) => setTimeout(r, 50))
      if (mod.appStore.getState().paymentGroups.length === 0) throw new Error('demo data did not load')
      const act = mod.actions()
      // Re-check a few times: a late demo load could bring the original names back.
      for (let round = 0; round < 6; round++) {
        const state = mod.appStore.getState()
        const groups = state.paymentGroups.filter((g) => groupNames[g.name])
        const txs = state.transactions.filter((t) => !t.deleted && memos[t.memo])
        const people = (state.household?.members ?? []).filter((m) => members[m.userId] && m.displayName !== members[m.userId].displayName)
        if (round > 1 && groups.length === 0 && txs.length === 0 && people.length === 0) return
        for (const g of groups) await act.updatePaymentGroup(g.id, { name: groupNames[g.name] })
        for (const t of txs) await act.updateTransaction(t.id, { memo: memos[t.memo] })
        const household = mod.appStore.getState().household
        if (household && people.length) {
          mod.appStore.setState({
            household: { ...household, members: household.members.map((m) => (members[m.userId] ? { ...m, ...members[m.userId] } : m)) },
          })
        }
        await new Promise((r) => setTimeout(r, 250))
      }
      throw new Error('demo names could not be replaced')
    },
    { groupNames: GROUP_NAMES, memos: MEMOS, members: MEMBER_NAMES },
  )
  await page.addStyleTag({ content: '[title^="Supabase 없이"]{display:none!important}' })
  await page.waitForTimeout(700) // recurring generation + fade-in
}

async function shot(page, device, index, slug) {
  const file = join(OUT_DIR, `${device.name}-${String(index).padStart(2, '0')}-${slug}.jpg`)
  await page.screenshot({ path: file, type: 'jpeg', quality: 92 })
  const size = jpegSize(await readFile(file))
  const ok = size && size[0] === device.expect[0] && size[1] === device.expect[1]
  if (!ok) failures.push(`${file}: ${size ? size.join('×') : 'unknown size'} (expected ${device.expect.join('×')})`)
  written.push(`${file}  ${size ? size.join('×') : '?'}`)
}

const isPanelLayout = async (page) => (await page.getByRole('tab', { name: '그래프' }).count()) > 0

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

async function captureDevice(device) {
  const { context, page } = await launch(device)
  try {
    // 01 달력 메인
    await openDemo(page)
    await selectDayWithData(page)
    await shot(page, device, 1, 'calendar')

    // 02 내역 추가
    await openDemo(page)
    await page.getByRole('button', { name: '내역 추가' }).click()
    const form = page.getByRole('dialog', { name: '내역 추가' })
    await form.waitFor()
    await form.getByRole('button', { name: '직접 입력', exact: true }).click()
    await form.getByLabel('금액 직접 입력').fill('12000')
    await form.getByRole('button', { name: '식비', exact: true }).click()
    await form.getByLabel('메모').fill('점심 식사')
    await form.getByRole('button', { name: '직접 입력 닫기' }).click()
    await page.waitForTimeout(400)
    await shot(page, device, 2, 'add-entry')

    // 03 영수증 인식 (on-device OCR in the demo; the first run downloads the recognition data)
    await openDemo(page)
    await page.click('button[aria-label^="영수증 OCR 가져오기"]')
    await page.waitForSelector('text=영수증 또는 카드 내역 사진을 최대 5장 선택해 주세요')
    const files = OCR_IMAGES.map((name) => join(INPUT_DIR, IMAGES.find((img) => img.name === name).file))
    await page.setInputFiles('input[type="file"]', files)
    try {
      await page.waitForSelector('text=인식된 내역', { timeout: 300_000 })
      await page.waitForTimeout(400)
      await shot(page, device, 3, 'receipt')
    } catch (error) {
      failures.push(`${device.name} receipt: recognition did not finish (${error.message.split('\n')[0]})`)
    }

    // 04 그래프 (sheet on iPhone, right panel tab on iPad)
    await openDemo(page)
    if (await isPanelLayout(page)) await page.getByRole('tab', { name: '그래프' }).click()
    else {
      await page.getByRole('button', { name: '그래프' }).click()
      await page.getByRole('dialog', { name: '그래프' }).waitFor()
    }
    await page.waitForTimeout(500)
    await shot(page, device, 4, 'graph')

    // 05 그룹 예산 (group tab selected → the group's budget bar)
    await openDemo(page)
    await page.getByRole('tablist', { name: '그룹' }).getByRole('tab', { name: GROUP_NAMES.주석 }).click()
    await selectDayWithData(page)
    await page.waitForTimeout(400)
    await shot(page, device, 5, 'group-budget')

    // 06 가족 공유 (설정 → 계정 및 가족 공유)
    await openDemo(page)
    await page.addStyleTag({ content: 'p[role="note"]{display:none!important}' })
    await page.getByRole('button', { name: '설정', exact: true }).first().click()
    await page.waitForTimeout(450)
    await page.getByRole('button', { name: /계정 및 가족 공유/ }).click()
    await page.waitForTimeout(450)
    await shot(page, device, 6, 'family-sharing')
  } finally {
    await context.close()
  }
}

/** Backup JSON of the same demo data, for importing into the iOS app. */
async function exportBackup() {
  const { context, page } = await launch(DEVICES[0])
  try {
    await openDemo(page)
    await page.getByRole('button', { name: '설정', exact: true }).first().click()
    await page.waitForTimeout(450)
    const button = page.getByRole('button', { name: /데이터 백업/ })
    await button.scrollIntoViewIfNeeded()
    const downloadPromise = page.waitForEvent('download')
    await button.click()
    const download = await downloadPromise
    const file = join(INPUT_DIR, 'MoneyCheck-Demo-Backup.json')
    await download.saveAs(file)
    const json = JSON.parse(await readFile(file, 'utf8'))
    written.push(`${file}  (${json.transactions?.length ?? 0} transactions)`)
  } finally {
    await context.close()
  }
}

try {
  const browser = await chromium.launch()
  try {
    await renderImages(browser, INPUT_DIR, IMAGES.filter((img) => OCR_IMAGES.includes(img.name)))
  } finally {
    await browser.close()
  }
  for (const name of OCR_IMAGES) written.push(`${join(INPUT_DIR, IMAGES.find((img) => img.name === name).file)}  (receipt input)`)
  for (const device of DEVICES) await captureDevice(device)
  await exportBackup()
} finally {
  await server.close()
  await rm(profileDir, { recursive: true, force: true }).catch(() => {})
}

console.log(`${written.length} files:\n${written.join('\n')}`)
if (failures.length) {
  console.log(`${failures.length} problem(s):\n${failures.join('\n')}`)
  process.exitCode = 1
}
