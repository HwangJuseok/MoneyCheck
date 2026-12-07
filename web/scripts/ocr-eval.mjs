// OCR accuracy / timing / cache evaluation (dev only).
// 1. Renders synthetic Korean receipts and card-app screenshots with Playwright (known answers).
// 2. Starts Vite and runs the real pipeline (src/ocr) in Chromium via /ocr-eval.html.
// 3. Measures first run (empty profile: download + init) vs cached runs (same profile, new page and a
//    relaunched browser) and lists network requests made on the cached loads.
// Usage: node scripts/ocr-eval.mjs [--matrix] [--model best|bestInt] [--only name]
// Output: OCR_EVAL_DIR (default: scratchpad/ocr-eval) → *.png / *.jpg, results.json

import { mkdir, readFile, rm, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { createServer } from 'vite'
import { chromium } from 'playwright'

const OUT = process.env.OCR_EVAL_DIR ?? 'C:\\Users\\SAMBBONG\\AppData\\Local\\Temp\\claude\\s\\322539974360\\scratchpad\\ocr-eval'
const PROFILE = join(OUT, 'profile')
const PORT = 5198
const DEFAULT_DATE = '2026-12-07'
const args = process.argv.slice(2)
const MATRIX = args.includes('--matrix')
const MODEL = args.includes('--model') ? args[args.indexOf('--model') + 1] : 'best'
const ONLY = args.includes('--only') ? args[args.indexOf('--only') + 1] : null
const KEEP_PROFILE = args.includes('--keep-profile')

// ---------------------------------------------------------------------------------------------
// Synthetic images

const FONT = `'Malgun Gothic', 'Apple SD Gothic Neo', 'Noto Sans KR', sans-serif`

function phoneShell(body, { dark = false } = {}) {
  const bg = dark ? '#121214' : '#ffffff'
  const fg = dark ? '#f2f2f2' : '#191f28'
  const sub = dark ? '#8b8b92' : '#8b95a1'
  return `<!doctype html><html><head><meta charset="utf-8"><style>
  *{box-sizing:border-box;margin:0;padding:0}
  body{width:390px;height:844px;background:${bg};color:${fg};font-family:${FONT};overflow:hidden}
  .status{height:47px;display:flex;justify-content:space-between;align-items:center;padding:0 28px;font-weight:600;font-size:16px}
  .title{font-size:24px;font-weight:700;padding:16px 20px 8px}
  .summary{display:flex;justify-content:space-between;padding:8px 20px 16px;font-size:15px;color:${sub}}
  .summary b{color:${fg};font-size:18px}
  .head{font-size:14px;color:${sub};padding:18px 20px 6px;font-weight:600}
  .row{display:flex;align-items:center;padding:12px 20px;gap:14px}
  .icon{width:40px;height:40px;border-radius:50%;flex:none}
  .main{flex:1;min-width:0}
  .name{font-size:17px;font-weight:600}
  .meta{font-size:13px;color:${sub};margin-top:4px}
  .amt{font-size:17px;font-weight:700;text-align:right;white-space:nowrap}
  .amt .bal{display:block;font-size:13px;font-weight:400;color:${sub};margin-top:4px}
  .plus{color:#3182f6}
  .tab{position:absolute;bottom:0;left:0;right:0;height:83px;border-top:1px solid ${dark ? '#2a2a2e' : '#eee'};display:flex;justify-content:space-around;padding-top:10px;font-size:11px;color:${sub}}
  </style></head><body>
  <div class="status"><span>9:41</span><span>LTE 87%</span></div>
  ${body}
  <div class="tab"><span>홈</span><span>혜택</span><span>내역</span><span>전체</span></div>
  </body></html>`
}

const row = (name, meta, amount, color = '#ffb35c', bal = '') =>
  `<div class="row"><div class="icon" style="background:${color}"></div><div class="main"><div class="name">${name}</div><div class="meta">${meta}</div></div><div class="amt${amount.startsWith('+') ? ' plus' : ''}">${amount}${bal ? `<span class="bal">${bal}</span>` : ''}</div></div>`

const CARD_LIST_BODY = `
  <div class="title">카드 이용내역</div>
  <div class="summary"><span>12월 이용금액</span><b>324,500원</b></div>
  <div class="head">12월 5일 금요일</div>
  ${row('스타벅스 강남R점', '14:23 · 신한카드', '-5,600원', '#00704a')}
  ${row('GS25 역삼점', '09:10 · 신한카드', '-3,200원', '#5ac8fa')}
  <div class="head">12월 4일 목요일</div>
  ${row('카카오T 택시', '21:05 · 현대카드', '-12,300원', '#ffcd00')}
  ${row('올리브영 강남본점', '18:40 · 현대카드', '-27,800원', '#9be15d')}`

const DARK_LIST_BODY = `
  <div class="title">결제 내역</div>
  <div class="head">2026.12.03</div>
  ${row('이디야커피 선릉점', '일시불 | 승인', '4,500원', '#1d3c8f')}
  ${row('쿠팡', '일시불 | 승인', '38,900원', '#e52528')}
  <div class="head">2026.12.02</div>
  ${row('배달의민족', '일시불 | 승인', '21,000원', '#2ac1bc')}`

const BANK_BODY = `
  <div class="title">입출금 내역</div>
  <div class="head">12.06 (토)</div>
  ${row('급여 (주)머니체크', '입금', '+3,200,000원', '#3182f6', '잔액 4,512,300원')}
  <div class="head">12.05 (금)</div>
  ${row('홍길동', '입금', '+50,000원', '#3182f6', '잔액 1,312,300원')}
  ${row('관리비 자동이체', '출금', '-185,000원', '#f04452', '잔액 1,262,300원')}`

function receiptHtml(lines, { width = 380, photo = false } = {}) {
  const body = lines
    .map((l) => {
      if (l === '---') return '<div class="sep"></div>'
      if (Array.isArray(l)) return `<div class="cols">${l.map((c) => `<span>${c}</span>`).join('')}</div>`
      return `<div class="center">${l}</div>`
    })
    .join('')
  return `<!doctype html><html><head><meta charset="utf-8"><style>
  *{box-sizing:border-box;margin:0;padding:0}
  body{background:${photo ? 'linear-gradient(135deg,#6b5a48,#3e342a)' : '#fff'};width:${photo ? 560 : width + 40}px;height:${photo ? '900px' : 'auto'};padding:${photo ? '50px 60px' : '20px'};font-family:${FONT}}
  .paper{width:${width}px;background:#fffdf8;padding:22px 20px;font-size:15px;line-height:1.55;color:#222;
    ${photo ? 'transform:rotate(-2.5deg);filter:blur(0.7px) contrast(0.92);box-shadow:0 6px 18px rgba(0,0,0,.45);' : ''}}
  .center{text-align:center}
  .cols{display:flex;justify-content:space-between}
  .cols span:nth-child(2){flex:1;text-align:center}
  .sep{border-top:1px dashed #666;margin:6px 0}
  .shade{position:fixed;inset:0;background:linear-gradient(100deg,rgba(0,0,0,0) 40%,rgba(0,0,0,.28));pointer-events:none}
  </style></head><body><div class="paper">${body}</div>${photo ? '<div class="shade"></div>' : ''}</body></html>`
}

const CAFE_RECEIPT = [
  '[매장용]',
  '<b style="font-size:19px">스타벅스 강남역점</b>',
  '사업자번호 201-81-21515',
  '서울 강남구 강남대로 390',
  '2026.12.05 14:23:11',
  '---',
  ['상품명', '수량', '금액'],
  ['아메리카노 T', '2', '9,000'],
  ['카페라떼 T', '1', '3,500'],
  '---',
  ['<b>합계</b>', '', '<b>12,500원</b>'],
  ['부가세', '', '1,136'],
  ['카드승인', '', '12,500'],
  '---',
  '승인번호 30012345',
]

const MART_RECEIPT = [
  '[고객용]',
  '<b style="font-size:19px">이마트 성수점</b>',
  '사업자 206-86-50913 대표 강희석',
  '서울 성동구 뚝섬로 377',
  '2026-12-05 18:42 POS:0012',
  '---',
  ['상품명', '수량', '금액'],
  ['서울우유 1L', '1', '2,980'],
  ['신라면 5입', '2', '8,960'],
  ['계란 30구', '1', '7,990'],
  '---',
  ['<b>합계</b>', '', '<b>19,930</b>'],
  ['부가세', '', '1,812'],
  ['받을금액', '', '19,930'],
  ['카드승인', '', '19,930'],
  '---',
  '신한카드 5412-****-****-1234',
  '승인번호 30012399',
]

const IMAGES = [
  {
    name: 'receipt-cafe',
    file: 'receipt-cafe.png',
    html: receiptHtml(CAFE_RECEIPT),
    viewport: { width: 420, height: 640 },
    dpr: 3,
    fullPage: true,
    expected: [{ amount: 12500, date: '2026-12-05', merchant: '스타벅스 강남역점' }],
  },
  {
    name: 'card-list-light',
    file: 'card-list-light.png',
    html: phoneShell(CARD_LIST_BODY),
    viewport: { width: 390, height: 844 },
    dpr: 3,
    expected: [
      { amount: 5600, date: '2026-12-05', merchant: '스타벅스 강남R점' },
      { amount: 3200, date: '2026-12-05', merchant: 'GS25 역삼점' },
      { amount: 12300, date: '2026-12-04', merchant: '카카오T 택시' },
      { amount: 27800, date: '2026-12-04', merchant: '올리브영 강남본점' },
    ],
  },
  {
    name: 'card-list-dark',
    file: 'card-list-dark.png',
    html: phoneShell(DARK_LIST_BODY, { dark: true }),
    viewport: { width: 390, height: 844 },
    dpr: 3,
    expected: [
      { amount: 4500, date: '2026-12-03', merchant: '이디야커피 선릉점' },
      { amount: 38900, date: '2026-12-03', merchant: '쿠팡' },
      { amount: 21000, date: '2026-12-02', merchant: '배달의민족' },
    ],
  },
  {
    name: 'bank-income',
    file: 'bank-income.png',
    html: phoneShell(BANK_BODY),
    viewport: { width: 390, height: 844 },
    dpr: 3,
    expected: [
      { amount: 3200000, date: '2026-12-06', merchant: '급여 (주)머니체크', type: '수입' },
      { amount: 50000, date: '2026-12-05', merchant: '홍길동', type: '수입' },
      { amount: 185000, date: '2026-12-05', merchant: '관리비 자동이체', type: '지출' },
    ],
  },
  {
    name: 'receipt-photo',
    file: 'receipt-photo.jpg',
    html: receiptHtml(MART_RECEIPT, { photo: true }),
    viewport: { width: 560, height: 900 },
    dpr: 2.5,
    jpeg: 70,
    expected: [{ amount: 19930, date: '2026-12-05', merchant: '이마트 성수점' }],
  },
  {
    name: 'card-list-1x',
    file: 'card-list-1x.png',
    html: phoneShell(CARD_LIST_BODY),
    viewport: { width: 390, height: 844 },
    dpr: 1,
    expected: [
      { amount: 5600, date: '2026-12-05', merchant: '스타벅스 강남R점' },
      { amount: 3200, date: '2026-12-05', merchant: 'GS25 역삼점' },
      { amount: 12300, date: '2026-12-04', merchant: '카카오T 택시' },
      { amount: 27800, date: '2026-12-04', merchant: '올리브영 강남본점' },
    ],
  },
]

async function renderImages(browser) {
  for (const img of IMAGES) {
    const ctx = await browser.newContext({ viewport: img.viewport, deviceScaleFactor: img.dpr })
    const page = await ctx.newPage()
    await page.setContent(img.html)
    await page.evaluate(() => document.fonts.ready)
    const opts = { path: join(OUT, img.file), fullPage: !!img.fullPage }
    if (img.jpeg) Object.assign(opts, { type: 'jpeg', quality: img.jpeg })
    await page.screenshot(opts)
    await ctx.close()
  }
}

// ---------------------------------------------------------------------------------------------
// Scoring

const compact = (s) => (s ?? '').replace(/\s+/g, '').toLowerCase()
function similarity(a, b) {
  a = compact(a)
  b = compact(b)
  if (!a && !b) return 1
  const dp = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array(b.length).fill(0)])
  for (let j = 1; j <= b.length; j++) dp[0][j] = j
  for (let i = 1; i <= a.length; i++)
    for (let j = 1; j <= b.length; j++)
      dp[i][j] = Math.min(dp[i - 1][j] + 1, dp[i][j - 1] + 1, dp[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1))
  return 1 - dp[a.length][b.length] / Math.max(a.length, b.length)
}

function scoreImage(expected, results) {
  const pool = [...results]
  const rows = expected.map((e) => {
    const i = pool.findIndex((r) => r.amount === e.amount)
    const r = i >= 0 ? pool.splice(i, 1)[0] : null
    return {
      expected: e,
      got: r ? { amount: r.amount, date: r.date, merchant: r.merchant, type: r.type, category: r.category } : null,
      amountOk: !!r,
      dateOk: !!r && r.date === e.date,
      merchantSim: r ? +similarity(e.merchant, r.merchant).toFixed(2) : 0,
      typeOk: !e.type || (!!r && r.type === e.type),
    }
  })
  return {
    rows,
    extra: pool.map((r) => ({ amount: r.amount, date: r.date, merchant: r.merchant })),
    amount: rows.filter((r) => r.amountOk).length,
    date: rows.filter((r) => r.dateOk).length,
    merchant: rows.filter((r) => r.merchantSim >= 0.8).length,
    total: expected.length,
  }
}

// ---------------------------------------------------------------------------------------------
// Runner

async function openEval(context, base, log) {
  const page = await context.newPage()
  page.on('pageerror', (e) => console.error('[pageerror]', e.message))
  page.on('console', (m) => {
    if (m.type() === 'error' || m.type() === 'warning') console.error(`[console.${m.type()}]`, m.text().slice(0, 300))
  })
  await page.goto(`${base}/ocr-eval.html`)
  await page.waitForFunction(() => document.body.dataset.ready === '1')
  await page.evaluate((m) => window.ocrEval.configure({ model: m }), MODEL)
  log?.('eval page ready')
  return page
}

function trackRequests(context) {
  const list = []
  const handler = async (req) => {
    const url = req.url()
    if (url.startsWith('data:') || url.startsWith('blob:') || url.includes('localhost')) return
    const res = await req.response().catch(() => null)
    let sizes = null
    try {
      sizes = await req.sizes()
    } catch {
      /* ignore */
    }
    list.push({ url, status: res?.status() ?? null, responseBodySize: sizes?.responseBodySize ?? null, fromServiceWorker: res?.fromServiceWorker() ?? false })
  }
  context.on('requestfinished', handler)
  context.on('requestfailed', (req) => list.push({ url: req.url(), failed: req.failure()?.errorText }))
  return { list, stop: () => context.off('requestfinished', handler) }
}

async function cdpBytes(page) {
  // Network bytes actually transferred (encodedDataLength) for this page and its workers.
  const session = await page.context().newCDPSession(page)
  const entries = []
  const attach = async (s) => {
    s.on('Network.responseReceived', (e) => entries.push({ id: e.requestId, url: e.response.url, fromDiskCache: e.response.fromDiskCache, status: e.response.status }))
    s.on('Network.loadingFinished', (e) => {
      const entry = entries.find((x) => x.id === e.requestId)
      if (entry) entry.encodedDataLength = e.encodedDataLength
    })
    await s.send('Network.enable')
  }
  await attach(session)
  return { entries, session }
}

async function main() {
  await mkdir(OUT, { recursive: true })
  if (!KEEP_PROFILE) await rm(PROFILE, { recursive: true, force: true })

  const renderer = await chromium.launch()
  await renderImages(renderer)
  await renderer.close()

  const server = await createServer({ server: { port: PORT, strictPort: true }, logLevel: 'warn' })
  await server.listen()
  const base = `http://localhost:${PORT}`
  const images = []
  for (const img of IMAGES) {
    if (ONLY && img.name !== ONLY) continue
    const buf = await readFile(join(OUT, img.file))
    images.push({ ...img, dataUrl: `data:image/${img.jpeg ? 'jpeg' : 'png'};base64,${buf.toString('base64')}` })
  }

  const report = { model: MODEL, date: new Date().toISOString(), runs: {} }
  const log = (...a) => console.log(new Date().toISOString().slice(11, 19), ...a)

  // ---- Run 1: empty profile → download + init
  let context = await chromium.launchPersistentContext(PROFILE, { headless: true })
  let tracker = trackRequests(context)
  let page = await openEval(context, base, log)
  report.modelLabel = await page.evaluate(() => window.ocrEval.configure({}))
  const firstPrepare = await page.evaluate(() => window.ocrEval.prepare())
  log('first prepare', firstPrepare)
  if (args.includes('--words')) {
    const opts = args.includes('--opts') ? JSON.parse(args[args.indexOf('--opts') + 1]) : {}
    for (const img of images) {
      const out = await page.evaluate(([d, day, o]) => window.ocrEval.run(d, day, o, true), [img.dataUrl, DEFAULT_DATE, opts])
      console.log(['== ' + img.name, ...out.words, ...out.lines.map((l) => `  > ${l.text} [${l.c}]`)].join('\n'))
    }
    await context.close()
    await server.close()
    return
  }
  const firstRuns = []
  for (const img of images) {
    const out = await page.evaluate(([d, day]) => window.ocrEval.run(d, day), [img.dataUrl, DEFAULT_DATE])
    const score = scoreImage(img.expected, out.results)
    firstRuns.push({ name: img.name, ...out, score })
    log(img.name, `${Math.round(out.totalMs)}ms`, `amount ${score.amount}/${score.total} date ${score.date}/${score.total} merchant ${score.merchant}/${score.total}`, `extra ${score.extra.length}`, out.chosen, out.passes.map((p) => `${p.kind}:${Math.round(p.confidence * 100)}`).join(' '))
  }
  report.runs.first = { prepare: firstPrepare, requests: tracker.list.map((r) => ({ url: r.url, status: r.status, bytes: r.responseBodySize })), images: firstRuns }
  tracker.stop()

  // ---- Matrix (same worker; tuning only)
  if (MATRIX) {
    const variants = []
    if (args.includes('--scales')) {
      // Text size tuning (PSM 11, grayscale)
      for (const prepare of [
        { minShortSide: 1100, maxLongSide: 1800, maxUpscale: 3 },
        { minShortSide: 1100, maxLongSide: 2200, maxUpscale: 3 },
        { minShortSide: 1100, maxLongSide: 3000, maxUpscale: 3 },
        { minShortSide: 1600, maxLongSide: 3600, maxUpscale: 3 },
        { minShortSide: 800, maxLongSide: 3000, maxUpscale: 2 },
      ])
        variants.push({ psm: '11', passes: 'gray', prepare })
    } else {
      for (const psm of ['3', '4', '6', '11']) for (const passes of ['gray', 'binary']) variants.push({ psm, passes })
      variants.push({ psm: '11', passes: 'binary', binarize: 'otsu' })
      variants.push({ psm: '11', passes: 'both' })
      variants.push({ psm: '11', passes: 'auto', lowConfidence: 0.9 })
    }
    report.matrix = []
    for (const v of variants) {
      const agg = { ...v, amount: 0, date: 0, merchant: 0, total: 0, extra: 0, ms: 0, perImage: {} }
      for (const img of images) {
        const out = await page.evaluate(([d, day, o]) => window.ocrEval.run(d, day, o), [img.dataUrl, DEFAULT_DATE, v])
        const s = scoreImage(img.expected, out.results)
        agg.amount += s.amount
        agg.date += s.date
        agg.merchant += s.merchant
        agg.total += s.total
        agg.extra += s.extra.length
        agg.ms += out.totalMs
        agg.perImage[img.name] = `${s.amount}/${s.date}/${s.merchant} of ${s.total} (+${s.extra.length}) conf ${Math.round(out.confidence * 100)}`
      }
      agg.ms = Math.round(agg.ms)
      report.matrix.push(agg)
      log('matrix', JSON.stringify(v), `amount ${agg.amount}/${agg.total} date ${agg.date} merchant ${agg.merchant} extra ${agg.extra} ${agg.ms}ms`)
    }
  }
  await page.close()

  // ---- Run 2: new page, same browser profile (reload)
  tracker = trackRequests(context)
  page = await context.newPage()
  const cdp = await cdpBytes(page)
  await page.goto(`${base}/ocr-eval.html`)
  await page.waitForFunction(() => document.body.dataset.ready === '1')
  await page.evaluate((m) => window.ocrEval.configure({ model: m }), MODEL)
  const secondPrepare = await page.evaluate(() => window.ocrEval.prepare())
  const second = await page.evaluate(([d, day]) => window.ocrEval.run(d, day), [images[0].dataUrl, DEFAULT_DATE])
  log('second prepare', secondPrepare, 'run', Math.round(second.totalMs))
  report.runs.reload = {
    prepare: secondPrepare,
    firstImageMs: second.totalMs,
    requests: tracker.list.map((r) => ({ url: r.url, status: r.status, bytes: r.responseBodySize })),
    cdpPageRequests: cdp.entries.filter((e) => !e.url.includes('localhost')),
  }
  tracker.stop()
  await context.close()

  // ---- Run 3: relaunch browser with the same profile (next visit), then go OFFLINE before starting OCR:
  // data must come from IndexedDB and worker/core scripts from the HTTP cache.
  context = await chromium.launchPersistentContext(PROFILE, { headless: true })
  tracker = trackRequests(context)
  page = await openEval(context, base)
  await page.evaluate(() => window.ocrEval.importTesseract())
  await context.setOffline(true)
  const thirdPrepare = await page.evaluate(() => window.ocrEval.prepare())
  const third = await page.evaluate(([d, day]) => window.ocrEval.run(d, day), [images[0].dataUrl, DEFAULT_DATE])
  log('relaunch (offline) prepare', thirdPrepare, 'run', Math.round(third.totalMs), 'results', third.results.length)
  report.runs.relaunch = {
    offline: true,
    prepare: thirdPrepare,
    firstImageMs: third.totalMs,
    requests: tracker.list.map((r) => ({ url: r.url, status: r.status, bytes: r.responseBodySize })),
  }
  tracker.stop()
  await context.close()
  await server.close()

  const file = join(OUT, MATRIX ? `results-matrix-${MODEL}.json` : `results-${MODEL}.json`)
  await writeFile(file, JSON.stringify(report, null, 2))
  log('wrote', file)
  for (const k of ['first', 'reload', 'relaunch']) {
    const reqs = report.runs[k].requests
    log(`${k}: ${reqs.length} external requests`, reqs.map((r) => `${r.url.split('/').slice(-2).join('/')} ${r.status} ${r.bytes}`).join(' | '))
  }
}

main().catch((e) => {
  console.error(e)
  process.exit(1)
})
