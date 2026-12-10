// Screenshots for the design overhaul (docs/EDITORIAL_REDESIGN_PLAN.md T0-a): every screen set × theme look ×
// viewport, so "before" and "after" can be compared file by file.
//
// Usage (PowerShell, in web/):
//   $env:SHOTS_DIR='C:/temp/redesign'; $env:SHOTS_LABEL='before'; node scripts/shots-redesign.mjs
// Environment:
//   SHOTS_DIR          required. Output root (keep it outside the repository).
//   SHOTS_LABEL        subfolder, e.g. before / after (default: latest).
//   SHOTS_SET          comma list of sets (default: all): landing, auth, main, overlays, form, browse, ocr, settings, legal
//   SHOTS_THEMES       comma list of looks (default: all 6): system-light, system-dark, light, dark, pink, blackpink
//   SHOTS_VIEWPORTS    comma list (default: all): mobile (390×844 @2x), desktop (1440×900 @1x), small (360×640 @2x, main only)
//   SHOTS_CONCURRENCY  parallel browser contexts (default 4)
//   SHOTS_NOW          fixed clock for the page, ISO time (default 2026-12-11T12:00:00+09:00; "real" = do not fix)
//   SHOTS_PORT         Vite port (default 5231; the unconfigured server uses SHOTS_PORT + 1)
// Files: <SHOTS_DIR>/<label>/<set>/<look>-<viewport>-<name>.png
//
// The app never signs in: sign-in buttons are never clicked and every request that does not go to the local dev
// server is aborted (Supabase, Google/Apple, the OCR data CDN), and Data Saver is emulated so the demo never starts
// the background OCR data download; with the fixed clock and reduced motion this keeps the pictures the same run to run.
// The "server not configured" landing is taken from a second Vite server whose envDir is an empty folder.
// Auth screens (age check, suspension, 가계부 연결, splash error) and some dialogs come from the dev-only
// /style-preview.html (src/dev/StylePreview.tsx). A failed shot is logged and counted; the run goes on.

import { mkdir, mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createServer } from 'vite'
import { chromium } from 'playwright'

const OUT_ROOT = process.env.SHOTS_DIR
if (!OUT_ROOT) {
  console.error(
    'SHOTS_DIR is required: the folder for the screenshots (outside the repository).\n' +
      "  PowerShell: $env:SHOTS_DIR='C:/temp/redesign'; $env:SHOTS_LABEL='before'; node scripts/shots-redesign.mjs\n" +
      '  bash:       SHOTS_DIR=C:/temp/redesign SHOTS_LABEL=before node scripts/shots-redesign.mjs',
  )
  process.exit(1)
}

const LABEL = process.env.SHOTS_LABEL || 'latest'
const PORT = Number(process.env.SHOTS_PORT ?? 5231)
const CONCURRENCY = Math.max(1, Number(process.env.SHOTS_CONCURRENCY ?? 4))
const NOW = process.env.SHOTS_NOW === 'real' ? null : new Date(process.env.SHOTS_NOW ?? '2026-12-11T12:00:00+09:00')
if (NOW && Number.isNaN(NOW.getTime())) {
  console.error(`SHOTS_NOW is not a valid time: ${process.env.SHOTS_NOW}`)
  process.exit(1)
}

const LOOKS = [
  { name: 'system-light', theme: 'System', scheme: 'light' },
  { name: 'system-dark', theme: 'System', scheme: 'dark' },
  { name: 'light', theme: 'Light', scheme: 'light' },
  { name: 'dark', theme: 'Dark', scheme: 'light' },
  { name: 'pink', theme: 'Pink', scheme: 'light' },
  { name: 'blackpink', theme: 'BlackPink', scheme: 'light' },
]

const VIEWPORTS = {
  mobile: { name: 'mobile', width: 390, height: 844, scale: 2, mobile: true },
  desktop: { name: 'desktop', width: 1440, height: 900, scale: 1, mobile: false },
  small: { name: 'small', width: 360, height: 640, scale: 2, mobile: true },
}

/** Picks a subset from a comma list in the environment; unknown names stop the run. */
function pick(envName, all) {
  const raw = process.env[envName]
  if (!raw || raw === 'all') return all
  const names = raw.split(',').map((s) => s.trim()).filter(Boolean)
  const unknown = names.filter((n) => !all.includes(n))
  if (unknown.length) {
    console.error(`${envName}: unknown ${unknown.join(', ')} (choose from ${all.join(', ')})`)
    process.exit(1)
  }
  return all.filter((n) => names.includes(n))
}

const SET_NAMES = ['landing', 'auth', 'main', 'overlays', 'form', 'browse', 'ocr', 'settings', 'legal']
const sets = pick('SHOTS_SET', SET_NAMES)
const looks = pick('SHOTS_THEMES', LOOKS.map((l) => l.name)).map((n) => LOOKS.find((l) => l.name === n))
const viewports = pick('SHOTS_VIEWPORTS', Object.keys(VIEWPORTS)).map((n) => VIEWPORTS[n])

// ---------------------------------------------------------------------------
// Servers + browser

const servers = []
async function startVite(port, extra = {}) {
  const server = await createServer({ server: { port, strictPort: true }, logLevel: 'warn', ...extra })
  await server.listen()
  servers.push(server)
  return `http://localhost:${port}`
}

const tempDirs = []
const base = await startVite(PORT)
let unconfiguredBase = null
if (sets.includes('landing')) {
  // Empty envDir → no VITE_SUPABASE_* → "서버 설정이 필요해요". Own cacheDir so the two servers never share a deps cache.
  const emptyEnv = await mkdtemp(join(tmpdir(), 'mc-shots-env-'))
  const cacheDir = await mkdtemp(join(tmpdir(), 'mc-shots-vite-'))
  tempDirs.push(emptyEnv, cacheDir)
  unconfiguredBase = await startVite(PORT + 1, { envDir: emptyEnv, cacheDir })
}

const browser = await chromium.launch()

const counts = Object.fromEntries(SET_NAMES.map((s) => [s, 0]))
const failures = []
const pageErrors = []
let blockedRequests = 0

const isLocal = (url) => {
  try {
    const u = new URL(url)
    return u.hostname === 'localhost' || u.hostname === '127.0.0.1' || u.protocol === 'data:' || u.protocol === 'blob:'
  } catch {
    return true
  }
}

async function newContext(look, viewport) {
  const context = await browser.newContext({
    viewport: { width: viewport.width, height: viewport.height },
    deviceScaleFactor: viewport.scale,
    isMobile: viewport.mobile,
    hasTouch: viewport.mobile,
    colorScheme: look.scheme,
    reducedMotion: 'reduce',
    locale: 'ko-KR',
    timezoneId: 'Asia/Seoul',
  })
  // Every document load starts from default prefs with only the theme set (mc.theme, src/data/prefs.ts).
  await context.addInitScript((theme) => {
    try {
      localStorage.clear()
      localStorage.setItem('mc.theme', theme)
    } catch {
      // storage unavailable: the app falls back to the default theme
    }
  }, look.theme)
  // Data Saver on → the demo never starts the background OCR data download (src/ocr/preload.ts), so the
  // "downloading" dot on the OCR button never appears in some shots and not in others.
  await context.addInitScript(() => {
    try {
      Object.defineProperty(navigator, 'connection', { configurable: true, value: { saveData: true, effectiveType: '4g' } })
    } catch {
      // keep the browser's own value
    }
  })
  if (NOW) await context.clock.setFixedTime(NOW)
  await context.route(
    (url) => !isLocal(url.href),
    (route) => {
      blockedRequests += 1
      return route.abort()
    },
  )
  return context
}

// ---------------------------------------------------------------------------
// Helpers used inside the sets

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

async function openDemo(page, path = '/?demo=1') {
  await page.goto(base + path)
  await page.waitForSelector('section[aria-label="달력"]')
  // The demo snapshot arrives a moment after the calendar first renders.
  await page.getByRole('tablist', { name: '그룹' }).getByRole('tab', { name: '생활비' }).waitFor()
  await wait(page, 700) // recurring generation + fade-in
}

async function openPreview(page, screen) {
  await page.goto(`${base}/style-preview.html?screen=${screen}`)
  await page.waitForFunction((name) => document.documentElement.dataset.previewReady === name, screen)
  await wait(page, 500)
}

const isDesktop = (viewport) => viewport.width >= 1024

/** Selects day `day` of the current month (fixed clock: December 2026; demo data on days 1–7). */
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

async function openFirstRowOfDay(page) {
  await selectDay(page, 2)
  await page.locator('section[aria-label="선택한 날짜의 내역"] li button').first().click()
  await page.getByRole('dialog', { name: '내역 편집' }).waitFor()
  await wait(page, 450)
}

/** Scrolls the top-most dialog's scroll container to the bottom. Returns false when there is nothing to scroll. */
async function scrollDialogToBottom(page) {
  const scrolled = await page.evaluate(() => {
    const dialogs = [...document.querySelectorAll('[role="dialog"], [role="alertdialog"]')]
    const dialog = dialogs[dialogs.length - 1]
    if (!dialog) return false
    const scroller = [dialog, ...dialog.querySelectorAll('*')].find((el) => {
      const style = getComputedStyle(el)
      return /(auto|scroll)/.test(style.overflowY) && el.scrollHeight > el.clientHeight + 4
    })
    if (!scroller) return false
    scroller.scrollTop = scroller.scrollHeight
    return true
  })
  if (scrolled) await wait(page, 250)
  return scrolled
}

// ---------------------------------------------------------------------------
// Sets. Each receives a job { page, context, look, viewport, shot, step } and takes its shots in order.
// step(name, fn) isolates one scenario: a failure is recorded and the next scenario still runs.

const SETS = {
  async landing({ page, step, shot }) {
    const configured = async (name, choose) => {
      await step(`configured-${name}`, async () => {
        await page.goto(base + '/')
        await page.waitForSelector('#age-question')
        await wait(page, 400)
        if (choose) {
          await page.getByRole('radio', { name: choose }).click()
          await wait(page, 250)
        }
        await shot(`configured-${name}`)
        await shot(`configured-${name}-full`, { fullPage: true })
      })
    }
    await configured('default', null)
    await configured('adult', /만 14세 이상이에요/)
    await configured('child', /만 14세 미만이에요/)
    await step('unconfigured', async () => {
      await page.goto(unconfiguredBase + '/')
      await page.waitForSelector('[role="note"]')
      await wait(page, 400)
      await shot('unconfigured')
      await shot('unconfigured-full', { fullPage: true })
    })
  },

  async auth({ page, step, shot }) {
    const screens = [
      'login-deleted',
      'login-deleted-expired',
      'age-gate',
      'age-gate-child',
      'age-suspended',
      'age-suspended-code',
      'onboarding',
      'onboarding-child',
      'splash-error',
      'splash-offline',
    ]
    for (const screen of screens) {
      await step(screen, async () => {
        await openPreview(page, screen)
        await shot(screen)
        await shot(`${screen}-full`, { fullPage: true, onlyIfTaller: true })
      })
    }
    await step('age-gate-no-code', async () => {
      await openPreview(page, 'age-gate-child')
      await page.getByRole('button', { name: '코드가 없어요' }).click()
      await page.getByRole('alertdialog').waitFor()
      await wait(page, 350)
      await shot('age-gate-no-code')
    })
  },

  async main({ page, viewport, step, shot }) {
    await step('main', async () => {
      await openDemo(page)
      await shot('main')
    })
    await step('main-day', async () => {
      await selectDay(page, 2)
      await shot('main-day')
    })
    if (isDesktop(viewport)) {
      const tabs = page.getByRole('tablist', { name: '패널 보기' })
      await step('main-panel-month', async () => {
        await tabs.getByRole('tab', { name: '월 목록' }).click()
        await wait(page, 400)
        await shot('main-panel-month')
      })
      await step('main-panel-graph', async () => {
        await tabs.getByRole('tab', { name: '그래프' }).click()
        await wait(page, 400)
        await shot('main-panel-graph')
      })
      await step('main-panel-day', async () => {
        await tabs.getByRole('tab', { name: '선택한 날' }).click()
        await wait(page, 300)
      })
    }
    await step('main-group', async () => {
      await page.getByRole('tablist', { name: '그룹' }).getByRole('tab', { name: '생활비' }).click()
      await wait(page, 400)
      await shot('main-group')
    })
    await step('main-chip-hidden', async () => {
      await page.getByRole('tablist', { name: '그룹' }).getByRole('tab', { name: '전체' }).click()
      await wait(page, 300)
      await page.getByRole('button', { name: /^신용카드/ }).first().click()
      await wait(page, 300)
      await shot('main-chip-hidden')
    })
  },

  async overlays({ page, step, shot }) {
    await step('toast', async () => {
      await openDemo(page)
      await store(page, (mod) => {
        mod.actions().showToast('3건을 추가했어요.', 'info')
        mod.actions().showToast('저장하지 못했어요. 네트워크를 확인해 주세요.', 'error')
      })
      await wait(page, 350)
      await shot('toast')
    })
    await step('banner-offline', async () => {
      await openDemo(page)
      await store(page, (mod) => mod.appStore.setState({ status: 'offline' }))
      await wait(page, 250)
      await shot('banner-offline')
    })
    await step('banner-error', async () => {
      await store(page, (mod) => mod.appStore.setState({ status: 'error', error: 'Failed to fetch' }))
      await wait(page, 250)
      await shot('banner-error')
    })
    await step('confirm-delete', async () => {
      await openDemo(page)
      await openFirstRowOfDay(page)
      // Phone sheet: "삭제" in the sheet's title bar; desktop modal: "내역 삭제" at the end of the form.
      await page.getByRole('dialog', { name: '내역 편집' }).getByRole('button', { name: /^(내역 )?삭제$/ }).click()
      await page.getByRole('alertdialog').waitFor()
      await wait(page, 350)
      await shot('confirm-delete')
    })
    for (const screen of ['confirm', 'confirm-primary', 'toast']) {
      await step(`preview-${screen}`, async () => {
        await openPreview(page, screen)
        await shot(`preview-${screen}`)
      })
    }
  },

  async form({ page, step, shot }) {
    const form = page.getByRole('dialog', { name: '내역 추가' })
    await step('add', async () => {
      await openDemo(page)
      await page.getByRole('button', { name: '내역 추가' }).click()
      await form.waitFor()
      await wait(page, 450)
      await shot('add')
      await shot('add-bottom', { scroll: true })
    })
    await step('calculator', async () => {
      await openDemo(page)
      await page.getByRole('button', { name: '내역 추가' }).click()
      await form.waitFor()
      await form.getByRole('button', { name: /^금액 .*계산기 열기$/ }).click()
      await wait(page, 350)
      await page.keyboard.type('12000+3500')
      await wait(page, 150)
      await shot('calculator')
    })
    await step('multi-date', async () => {
      await page.keyboard.press('Enter')
      await wait(page, 300)
      await form.getByRole('switch', { name: '여러 날짜 한 번에 추가' }).click()
      await form.getByRole('button', { name: /^\d+월 3일/ }).click()
      await form.getByRole('button', { name: /^\d+월 4일/ }).click()
      await wait(page, 200)
      await shot('multi-date')
      await form.getByRole('button', { name: '저장하기' }).scrollIntoViewIfNeeded()
      await wait(page, 200)
      await shot('multi-date-bottom')
    })
    await step('filled', async () => {
      await openDemo(page)
      await page.getByRole('button', { name: '내역 추가' }).click()
      await form.waitFor()
      await form.getByRole('button', { name: '직접 입력', exact: true }).click()
      await form.getByLabel('금액 직접 입력').fill('12000')
      await form.getByRole('button', { name: '식비', exact: true }).click()
      await form.getByLabel('메모').fill('점심 식사')
      await form.getByRole('button', { name: '직접 입력 닫기' }).click()
      await wait(page, 350)
      await shot('filled')
    })
    await step('edit', async () => {
      await openDemo(page)
      await openFirstRowOfDay(page)
      await shot('edit')
      await shot('edit-bottom', { scroll: true })
    })
  },

  async browse({ page, viewport, step, shot }) {
    const desktop = isDesktop(viewport)
    const panelTab = (name) => page.getByRole('tablist', { name: '패널 보기' }).getByRole('tab', { name })
    await step('list', async () => {
      await openDemo(page)
      if (desktop) await panelTab('월 목록').click()
      else {
        await page.getByRole('button', { name: '목록' }).click()
        await page.getByRole('dialog', { name: '목록' }).waitFor()
      }
      await wait(page, 450)
      await shot('list')
    })
    await step('graph-monthly', async () => {
      await openDemo(page)
      if (desktop) await panelTab('그래프').click()
      else {
        await page.getByRole('button', { name: '그래프' }).click()
        await page.getByRole('dialog', { name: '그래프' }).waitFor()
      }
      await wait(page, 450)
      await shot('graph-monthly')
    })
    await step('graph-weekly', async () => {
      await page.getByLabel('기간 설정').selectOption('주간')
      await wait(page, 300)
      await shot('graph-weekly')
    })
    await step('graph-yearly', async () => {
      await page.getByLabel('기간 설정').selectOption('년간')
      await wait(page, 300)
      await shot('graph-yearly')
    })
    await step('graph-income', async () => {
      await page.getByLabel('기간 설정').selectOption('월간')
      await page.getByRole('radiogroup', { name: '수입 지출 선택' }).getByRole('radio').last().click()
      await wait(page, 300)
      await shot('graph-income')
    })
    const search = page.getByRole('dialog', { name: '필터 및 검색' })
    await step('search', async () => {
      await openDemo(page)
      await page.getByRole('button', { name: '검색' }).click()
      await search.waitFor()
      await wait(page, 400)
      await shot('search')
    })
    await step('search-results', async () => {
      await search.getByRole('button', { name: '식비' }).click()
      await search.getByRole('button', { name: '조건으로 검색하기' }).click()
      await wait(page, 600)
      await shot('search-results')
    })
  },

  async ocr({ page, step, shot }) {
    await step('import-empty', async () => {
      await openDemo(page)
      await page.click('button[aria-label^="영수증 OCR 가져오기"]')
      await page.waitForSelector('text=영수증 또는 카드 내역 사진을 최대 5장 선택해 주세요')
      await wait(page, 400)
      await shot('import-empty')
    })
    await step('ai-consent', async () => {
      await openPreview(page, 'ai-consent')
      await shot('ai-consent')
    })
  },

  async settings({ page, step, shot }) {
    const openPage = async (settingsPage) => {
      await store(page, (mod, p) => mod.actions().openSheet(p ? { kind: 'settings', page: p } : { kind: 'settings' }), settingsPage)
      await page.getByRole('dialog', { name: '설정' }).waitFor()
      await wait(page, 450)
    }
    await step('hub', async () => {
      await openDemo(page)
      await openPage(null)
      await shot('hub')
      await shot('hub-bottom', { scroll: true })
    })
    const plans = await page.evaluate(async () => (await import('/src/data/payments.ts')).paymentsEnabled())
    const pages = ['theme', 'font', 'calendar', 'categories', 'groups', 'paymentSources', 'recurring', 'savings', 'account']
    if (plans) pages.push('plan')
    for (const settingsPage of pages) {
      await step(settingsPage, async () => {
        await openPage(settingsPage)
        await shot(settingsPage)
        await shot(`${settingsPage}-bottom`, { scroll: true })
      })
    }
    const editor = async (name, settingsPage, button) => {
      await step(name, async () => {
        await openPage(settingsPage)
        await page.getByRole('button', { name: button }).first().click()
        await wait(page, 400)
        await shot(name)
      })
    }
    await editor('categories-editor', 'categories', '카페 편집')
    await editor('groups-editor', 'groups', /^생활비, .*편집$/)
    await editor('paymentSources-editor', 'paymentSources', /^신용카드, .*편집$/)
    await editor('savings-editor', 'savings', /청년 적금.*편집$/)
  },

  async legal({ page, step, shot }) {
    const pages = [
      ['privacy', '/privacy'],
      ['terms', '/terms'],
      ['support', '/support'],
      ['guardian-confirm', '/guardian-confirm'],
      ['guardian-confirm-token', '/guardian-confirm?token=x'],
    ]
    for (const [name, path] of pages) {
      await step(name, async () => {
        await page.goto(base + path)
        await page.waitForSelector('h1')
        await wait(page, 500)
        await shot(name)
        await shot(`${name}-full`, { fullPage: true })
      })
    }
  },
}

/** Viewports a set is taken at. */
function viewportsFor(set) {
  return viewports.filter((v) => v.name !== 'small' || set === 'main')
}

// ---------------------------------------------------------------------------
// Jobs

async function runJob(set, look, viewport) {
  const dir = join(OUT_ROOT, LABEL, set)
  await mkdir(dir, { recursive: true })
  const context = await newContext(look, viewport)
  const page = await context.newPage()
  const tag = `${set}/${look.name}-${viewport.name}`
  page.on('pageerror', (err) => pageErrors.push(`${tag}: ${err.message.split('\n')[0]}`))
  page.on('console', (msg) => {
    if (msg.type() !== 'error') return
    const text = msg.text()
    if (/Failed to load resource|net::ERR_FAILED|ERR_BLOCKED/.test(text)) return // aborted external requests
    pageErrors.push(`${tag}: [console] ${text.split('\n')[0].slice(0, 200)}`)
  })

  const shot = async (name, { fullPage = false, scroll = false, onlyIfTaller = false } = {}) => {
    if (scroll && !(await scrollDialogToBottom(page))) return // nothing below the first screen
    if (onlyIfTaller) {
      const height = await page.evaluate(() => document.documentElement.scrollHeight)
      if (height <= viewport.height + 1) return
    }
    const file = join(dir, `${look.name}-${viewport.name}-${name}.png`)
    await page.screenshot({ path: file, fullPage, animations: 'disabled', caret: 'hide' })
    counts[set] += 1
  }
  const step = async (name, fn) => {
    try {
      await fn()
    } catch (error) {
      const message = String(error?.message ?? error).split('\n')[0]
      failures.push(`${tag}-${name}: ${message}`)
      console.log(`  FAIL ${tag}-${name}: ${message}`)
    }
  }

  try {
    await SETS[set]({ page, context, look, viewport, shot, step })
  } catch (error) {
    failures.push(`${tag}: ${String(error?.message ?? error).split('\n')[0]}`)
  } finally {
    await context.close()
  }
  console.log(`  done ${tag}`)
}

/** Loads each page type once so Vite finishes optimizing deps before the parallel runs (avoids mid-run reloads). */
async function warmUp() {
  const context = await newContext(LOOKS[0], VIEWPORTS.mobile)
  const page = await context.newPage()
  try {
    await openDemo(page)
    await page.goto(`${base}/style-preview.html?screen=age-gate`)
    await page.waitForFunction(() => document.documentElement.dataset.previewReady === 'age-gate')
    await page.goto(base + '/privacy')
    await page.waitForSelector('h1')
    if (unconfiguredBase) {
      await page.goto(unconfiguredBase + '/')
      await page.waitForSelector('[role="note"]')
    }
    await wait(page, 1000)
  } catch (error) {
    console.log(`warm-up: ${String(error?.message ?? error).split('\n')[0]}`)
  } finally {
    await context.close()
  }
}

const jobs = []
for (const set of sets) for (const look of looks) for (const viewport of viewportsFor(set)) jobs.push([set, look, viewport])

const started = Date.now()
console.log(`${jobs.length} jobs → ${join(OUT_ROOT, LABEL)} (clock ${NOW ? NOW.toISOString() : 'real'})`)
try {
  await warmUp()
  let next = 0
  await Promise.all(
    Array.from({ length: Math.min(CONCURRENCY, jobs.length) }, async () => {
      while (next < jobs.length) {
        const job = jobs[next++]
        await runJob(...job)
      }
    }),
  )
} finally {
  await browser.close()
  for (const server of servers) await server.close()
  for (const dir of tempDirs) await rm(dir, { recursive: true, force: true }).catch(() => {})
}

const total = Object.values(counts).reduce((a, b) => a + b, 0)
console.log(`\n${total} screenshots in ${Math.round((Date.now() - started) / 1000)}s → ${join(OUT_ROOT, LABEL)}`)
for (const set of sets) console.log(`  ${set.padEnd(9)} ${counts[set]}`)
console.log(`external requests blocked: ${blockedRequests}`)
if (pageErrors.length) {
  const unique = [...new Set(pageErrors)]
  console.log(`page errors (${unique.length} unique):\n  ${unique.slice(0, 40).join('\n  ')}`)
}
if (failures.length) {
  console.log(`${failures.length} failed shot(s):\n  ${failures.join('\n  ')}`)
  process.exitCode = 1
}
