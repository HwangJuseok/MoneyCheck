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
import { IMAGES, renderImages, scoreImage } from './lib/ocr-fixtures.mjs'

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
  await renderImages(renderer, OUT)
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
