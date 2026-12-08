// Claude model benchmark for AI receipt reading (dev only).
// Runs the SAME prompt / schema / extractWithClaude as api/ocr (loaded through Vite's SSR loader) on:
//   - the 6 synthetic fixtures of scripts/lib/ocr-fixtures.mjs (known answers), and
//   - real photos when web/bench/private/answers.json exists (git-ignored):
//       [{ "file": "a.jpg", "kind": "receipt" | "card_app" | "price_tag" | …, "today": "2026-12-07", "selectedDate": "2026-12-07",
//          "note": "optional",
//          "expected": [{ "amount": 12500, "date": "2026-12-05", "merchant": "…" | ["…", "…"], "type": "expense" | "income" }]
//          — or "expectedAny": [[…], []] (several accepted answers; [] = "not recorded at all" is also correct) }]
//     merchant may list several accepted spellings (best similarity ≥ 0.8 counts); type, when given, must match.
// Images are downscaled like the apps do (long side 1600 px, JPEG quality 0.82) in Chromium (Playwright).
//
// Usage (in web/):
//   node scripts/model-benchmark.mjs --dry-run            plan + estimated cost, no API call
//   node scripts/model-benchmark.mjs --yes                run for real (paid API calls)
//   node scripts/model-benchmark.mjs --prepare-only       render + downscale + validate the images, no API call
//   flags: --models a,b,c  --runs N (default 2)  --effort low|medium|high|xhigh|max  --concurrency N (default 3)
// API key: ANTHROPIC_API_KEY, else read from web/.env.local, then ../.env (only that one variable is taken;
// it is never printed). No database writes.
// Output: ../docs/model-benchmark.md and ../docs/model-benchmark.json. Real photos are reported as scores
// only (no file names, merchants or image content).

import { existsSync, readFileSync } from 'node:fs'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, extname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { parseEnv } from 'node:util'
import Anthropic from '@anthropic-ai/sdk'
import { createServer } from 'vite'
import { imageKindOf, scoreAgainst, signature, summarizeModel, toScorable } from './lib/bench-metrics.mjs'
import { IMAGES, renderImages } from './lib/ocr-fixtures.mjs'

const WEB = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const ROOT = resolve(WEB, '..')
const PRIVATE_DIR = join(WEB, 'bench', 'private')
const ANSWERS = join(PRIVATE_DIR, 'answers.json')
const RENDER_DIR = join(tmpdir(), 'moneycheck-model-benchmark')
const DOCS = join(ROOT, 'docs')
const DEFAULT_DATE = '2026-12-07'
const MAX_LONG_SIDE = 1600
const JPEG_QUALITY = 0.82
/** Rough per-call token guess for the "typical" estimate (one 1600 px image + prompt; medium effort). */
const TYPICAL = { input_tokens: 4000, output_tokens: 1500 }
/** Report kinds of the synthetic fixtures. */
const SYNTHETIC_KIND = {
  'receipt-cafe': 'receipt',
  'receipt-photo': 'receipt',
  'card-list-light': 'card_app',
  'card-list-dark': 'card_app',
  'card-list-1x': 'card_app',
  'bank-income': 'bank_app',
}

// ---------------------------------------------------------------------------------------------
// Args

const argv = process.argv.slice(2)
const flag = (name) => argv.includes(name)
const option = (name, fallback) => {
  const i = argv.indexOf(name)
  return i >= 0 && argv[i + 1] && !argv[i + 1].startsWith('--') ? argv[i + 1] : fallback
}
const DRY_RUN = flag('--dry-run')
const PREPARE_ONLY = flag('--prepare-only')
const YES = flag('--yes')
const MODELS = option('--models', 'claude-opus-5-5,claude-sonnet-5-5,claude-haiku-5-5')
  .split(',')
  .map((s) => s.trim())
  .filter(Boolean)
const RUNS = Math.max(1, Number.parseInt(option('--runs', '2'), 10) || 2)
const CONCURRENCY = Math.max(1, Number.parseInt(option('--concurrency', '3'), 10) || 3)

// ---------------------------------------------------------------------------------------------
// Helpers

function findApiKey() {
  if (process.env.ANTHROPIC_API_KEY?.trim()) return process.env.ANTHROPIC_API_KEY.trim()
  for (const file of [join(WEB, '.env.local'), join(ROOT, '.env')]) {
    if (!existsSync(file)) continue
    try {
      const value = parseEnv(readFileSync(file, 'utf8')).ANTHROPIC_API_KEY?.trim()
      if (value) return value
    } catch {
      // unreadable env file: ignore (never print its content)
    }
  }
  return null
}

/** Error description safe to print: class name, HTTP status and our own code only. */
function describeError(error) {
  return {
    name: error?.constructor?.name ?? typeof error,
    status: typeof error?.status === 'number' ? error.status : null,
    code: typeof error?.code === 'string' ? error.code : null,
  }
}

async function pool(items, size, worker) {
  let next = 0
  const runners = Array.from({ length: Math.min(size, items.length) }, async () => {
    while (next < items.length) {
      const i = next++
      await worker(items[i], i)
    }
  })
  await Promise.all(runners)
}

const fmt = (v, digits = 0) => (v === null || v === undefined || Number.isNaN(v) ? '-' : Number(v).toFixed(digits))
const pct = (v) => (v === null || v === undefined ? '-' : `${(v * 100).toFixed(1)}%`)
const won = (v) => (v === null || v === undefined ? '-' : `₩${Number(v).toFixed(2)}`)

/** Default categories the web app sends (cloudCategories([]) in src/ocr/cloud.ts). */
function defaultCategories(domain) {
  const expense = domain.availableCategories('지출', []).map((c) => ({ key: c.key, name: c.name, kind: '지출' }))
  const income = domain.availableCategories('수입', []).map((c) => ({ key: c.key, name: c.name, kind: '수입' }))
  return [...expense, ...income]
}

function readAnswers() {
  if (!existsSync(ANSWERS)) return []
  let list
  try {
    list = JSON.parse(readFileSync(ANSWERS, 'utf8'))
  } catch {
    console.warn('경고: bench/private/answers.json 을 읽지 못해 실제 사진은 건너뜁니다.')
    return []
  }
  if (!Array.isArray(list)) return []
  const out = []
  list.forEach((entry, i) => {
    const id = `real-${i + 1}`
    const alternatives = Array.isArray(entry?.expectedAny) ? entry.expectedAny : Array.isArray(entry?.expected) ? [entry.expected] : null
    if (!entry || typeof entry.file !== 'string' || !alternatives || alternatives.length === 0 || !alternatives.every(Array.isArray)) {
      console.warn(`경고: ${id} 항목 형식이 올바르지 않아 건너뜁니다.`)
      return
    }
    const path = join(PRIVATE_DIR, entry.file)
    if (!existsSync(path)) {
      console.warn(`경고: ${id} 사진 파일이 없어 건너뜁니다.`)
      return
    }
    out.push({
      id,
      real: true,
      path,
      heic: ['.heic', '.heif'].includes(extname(entry.file).toLowerCase()),
      alternatives,
      kind: imageKindOf(alternatives[0], entry.kind),
      today: entry.today ?? DEFAULT_DATE,
      selectedDate: entry.selectedDate ?? entry.today ?? DEFAULT_DATE,
    })
  })
  return out
}

/** Downscale to the production size in Chromium; returns null when the browser cannot decode it (e.g. HEIC). */
async function downscale(page, buffer, mime) {
  const dataUrl = `data:${mime};base64,${buffer.toString('base64')}`
  return page.evaluate(
    async ([src, maxLongSide, quality]) => {
      const img = new Image()
      img.src = src
      try {
        await img.decode()
      } catch {
        return null
      }
      const scale = Math.min(1, maxLongSide / Math.max(img.naturalWidth, img.naturalHeight))
      const width = Math.max(1, Math.round(img.naturalWidth * scale))
      const height = Math.max(1, Math.round(img.naturalHeight * scale))
      const canvas = document.createElement('canvas')
      canvas.width = width
      canvas.height = height
      const ctx = canvas.getContext('2d')
      ctx.fillStyle = '#fff'
      ctx.fillRect(0, 0, width, height)
      ctx.drawImage(img, 0, 0, width, height)
      const url = canvas.toDataURL('image/jpeg', quality)
      return { data: url.slice(url.indexOf(',') + 1), width, height }
    },
    [dataUrl, MAX_LONG_SIDE, JPEG_QUALITY],
  )
}

const MIME = { '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.png': 'image/png', '.webp': 'image/webp', '.heic': 'image/heic', '.heif': 'image/heif' }

async function prepareImages(synthetic, real) {
  const { chromium } = await import('playwright')
  await mkdir(RENDER_DIR, { recursive: true })
  const browser = await chromium.launch()
  try {
    await renderImages(browser, RENDER_DIR)
    const page = await browser.newPage()
    await page.setContent('<!doctype html><html><body></body></html>')
    const prepared = []
    for (const item of [...synthetic, ...real]) {
      const path = item.real ? item.path : join(RENDER_DIR, item.file)
      const mime = MIME[extname(path).toLowerCase()] ?? 'image/jpeg'
      const out = await downscale(page, await readFile(path), mime)
      if (!out) {
        console.warn(`경고: ${item.id} 사진을 브라우저에서 열 수 없어 건너뜁니다${item.heic ? ' (HEIC는 JPG로 바꿔 주세요)' : ''}.`)
        continue
      }
      prepared.push({ ...item, image: { mediaType: 'image/jpeg', data: out.data }, width: out.width, height: out.height })
    }
    return prepared
  } finally {
    await browser.close()
  }
}

// ---------------------------------------------------------------------------------------------
// Report

function markdown(report) {
  const lines = []
  const entries = Object.entries(report.summary)
  lines.push('# AI 영수증 인식 모델 비교 (실측)', '')
  lines.push(`- 실행: ${report.date}`)
  lines.push(`- 모델: ${report.models.join(', ')} · 반복 ${report.runs}회 · effort ${report.effort} · max_tokens ${report.maxTokens} · 환율 ${report.krwPerUsd}원/USD`)
  lines.push(`- 사진: 합성 ${report.images.synthetic}장 + 실제 ${report.images.real}장 (긴 변 ${MAX_LONG_SIDE}px JPEG ${JPEG_QUALITY}로 줄여서 전송, 앱과 같은 방식)`)
  lines.push('- 프롬프트·스키마·호출 코드는 서버(api/_lib/ocrCore.ts)와 같음. 카테고리는 웹 앱 기본 목록.')
  lines.push('- 채점: 금액으로 짝을 지음. 정답에 수입/지출이 있으면 맞아야 정답(금액 칸에 포함). 가맹점은 허용 표기 중 가장 비슷한 것이 0.8 이상이면 정답.')
  lines.push('- 정답이 여러 개 허용된 사진(expectedAny)은 가장 잘 맞는 정답으로 채점. 빈 정답 []은 아무것도 안 뽑았을 때만 정답.')
  lines.push('- 정확도 분모는 모든 호출의 정답 내역 수(실패한 호출은 전부 틀린 것으로 셈). "완전 일치(내역)" = 금액·유형·날짜·가맹점 모두 맞음, "사진 완전 일치" = 그 사진의 내역이 모두 맞고 과다 추출 없음.')
  if (report.skipped.length) lines.push(`- 건너뛴 모델: ${report.skipped.map((s) => `${s.model} (${s.reason})`).join(', ')}`)
  lines.push('')

  lines.push('## 요약', '')
  lines.push('| 모델 | 성공률 | 금액(+유형) | 날짜 | 가맹점(≥0.8) | 완전 일치(내역) | 사진 완전 일치 | 과다 추출 | 반복 일치 | 응답 p50 / 최대 |')
  lines.push('|---|---|---|---|---|---|---|---|---|---|')
  for (const [model, s] of entries) {
    lines.push(
      `| ${model} | ${pct(s.successRate)} (${s.success}/${s.calls}) | ${pct(s.amountAcc)} | ${pct(s.dateAcc)} | ${pct(s.merchantAcc)} | ${pct(s.exactAcc)} | ${s.imageExact}/${s.images} | ${s.extra} | ${s.agreement.agreed}/${s.agreement.compared} | ${fmt(s.latencyMs.p50 / 1000, 1)}s / ${fmt(s.latencyMs.max / 1000, 1)}s |`,
    )
  }
  lines.push('')

  lines.push('## 사진 종류별 정확도와 비용 (사진 1장 기준)', '')
  lines.push('| 모델 | 종류 | 호출 | 금액(+유형) | 날짜 | 가맹점 | 사진 완전 일치 | 과다 | 비용 평균 / 최대 |')
  lines.push('|---|---|---|---|---|---|---|---|---|')
  for (const [model, s] of entries) {
    for (const [kind, a] of Object.entries(s.accuracyByKind)) {
      const c = s.costKrw.byKind[kind]
      lines.push(
        `| ${model} | ${kind} | ${a.images} | ${pct(a.amountAcc)} | ${pct(a.dateAcc)} | ${pct(a.merchantAcc)} | ${a.imageExact}/${a.images} | ${a.extra} | ${won(c?.mean)} / ${won(c?.max)} |`,
      )
    }
  }
  lines.push('')

  lines.push('## 토큰과 총 비용', '')
  lines.push('| 모델 | 입력 토큰 평균 | 출력 토큰 평균 | 캐시 읽기 / 쓰기 평균 | 최대 출력 토큰 | 실제 응답 모델 | 총 비용 |')
  lines.push('|---|---|---|---|---|---|---|')
  for (const [model, s] of entries) {
    lines.push(
      `| ${model} | ${fmt(s.tokens.input)} | ${fmt(s.tokens.output)} | ${fmt(s.tokens.cacheRead)} / ${fmt(s.tokens.cacheWrite)} | ${fmt(s.maxOutputTokens)} | ${s.responseModels.join(', ') || '-'} | ${won(s.costKrw.total)} |`,
    )
  }
  lines.push('')

  lines.push('## 영수증 규칙', '')
  lines.push('품목별 정확도는 측정하지 않음(N/A): 스키마가 영수증 한 장을 내역 1건으로 합치기 때문. 대신 "영수증 = 내역 1건" 규칙을 지켰는지와 합계 금액이 맞았는지를 봄(종류 receipt만).', '')
  lines.push('| 모델 | 성공한 영수증 호출 | 내역 1건 규칙 지킴 | 합계 금액 일치 |')
  lines.push('|---|---|---|---|')
  for (const [model, s] of entries) {
    lines.push(`| ${model} | ${s.receiptRule.receipts} | ${s.receiptRule.oneTransaction} | ${s.receiptRule.totalMatch} |`)
  }
  lines.push('')

  const errorRows = entries.filter(([, s]) => Object.keys(s.errors).length)
  if (errorRows.length) {
    lines.push('## 실패', '')
    for (const [model, s] of errorRows) lines.push(`- ${model}: ${Object.entries(s.errors).map(([k, v]) => `${k} × ${v}`).join(', ')}`)
    lines.push('')
  }

  lines.push('## 사진별 결과', '', '실제 사진은 번호(real-N)와 점수만 적음(파일 이름·가맹점·내용 없음).', '')
  lines.push('| 모델 | 사진 | 종류 | 회차 | 결과 | 금액 | 날짜 | 가맹점 | 과다 | 완전 일치 | 비용 | 시간 |')
  lines.push('|---|---|---|---|---|---|---|---|---|---|---|---|')
  for (const c of report.calls) {
    const s = c.score
    lines.push(
      `| ${c.model} | ${c.imageId} | ${c.imageKind} | ${c.run} | ${c.ok ? '성공' : `실패 (${c.error?.code ?? c.error?.name})`} | ${s ? `${s.amount}/${c.expectedCount}` : '-'} | ${s ? `${s.date}/${c.expectedCount}` : '-'} | ${s ? `${s.merchant}/${c.expectedCount}` : '-'} | ${s ? s.extra : '-'} | ${s?.imageExact ? 'O' : 'X'} | ${won(c.costKrw)} | ${fmt(c.latencyMs / 1000, 1)}s |`,
    )
  }
  lines.push('')

  lines.push('## 추천', '', '_(메인 세션이 위 결과를 보고 채울 자리)_', '')
  return lines.join('\n')
}

// ---------------------------------------------------------------------------------------------
// Main

async function main() {
  const server = await createServer({
    root: WEB,
    server: { middlewareMode: true, hmr: false, ws: false },
    appType: 'custom',
    logLevel: 'warn',
    optimizeDeps: { noDiscovery: true, include: [] },
  })
  try {
    const core = await server.ssrLoadModule('/api/_lib/ocrCore.ts')
    const pricing = await server.ssrLoadModule('/api/_lib/pricing.ts')
    const aiConfig = await server.ssrLoadModule('/api/_lib/aiConfig.ts')
    const domain = await server.ssrLoadModule('/src/domain/index.ts')

    // The SDK must be the same instance the server code uses (its instanceof checks drive the 400 retry / error mapping).
    if (core.mapError(new Anthropic.BadRequestError(400, undefined, 'x', new Headers())).status !== 400) {
      throw new Error('SDK instance mismatch between the benchmark and api/_lib/ocrCore.ts')
    }

    const config = aiConfig.loadAiConfig(process.env)
    const effort = aiConfig.parseEffort(option('--effort', config.effort))
    const categories = defaultCategories(domain)
    const unknown = MODELS.filter((m) => !pricing.MODEL_CATALOG[m])

    const synthetic = IMAGES.map((img) => ({
      ...img,
      id: img.name,
      real: false,
      alternatives: [img.expected],
      kind: SYNTHETIC_KIND[img.name] ?? imageKindOf(img.expected),
      today: DEFAULT_DATE,
      selectedDate: DEFAULT_DATE,
    }))
    const real = readAnswers()
    const imageCount = synthetic.length + real.length
    const callsPerModel = imageCount * RUNS
    const totalCalls = callsPerModel * MODELS.length

    console.log('== 모델 비교 계획')
    console.log(`모델: ${MODELS.join(', ')}${unknown.length ? ` (가격표에 없음: ${unknown.join(', ')} → 가장 비싼 가격으로 계산)` : ''}`)
    console.log(`사진: 합성 ${synthetic.length}장 + 실제 ${real.length}장${real.some((r) => r.heic) ? ' (HEIC는 열리지 않으면 건너뜀)' : ''}`)
    console.log(`반복: ${RUNS}회 · effort ${effort} · max_tokens ${config.maxTokens} · 동시 ${CONCURRENCY}개 · 카테고리 ${categories.length}개`)
    console.log(`호출 수: 모델당 ${callsPerModel}회, 전체 ${totalCalls}회`)
    let typicalTotal = 0
    let worstTotal = 0
    for (const model of MODELS) {
      const typical = pricing.toKrw(pricing.costUsd(model, TYPICAL), config.krwPerUsd) * callsPerModel
      const worst = pricing.worstCaseCostKrw(model, config.maxTokens, config.krwPerUsd) * callsPerModel
      typicalTotal += typical
      worstTotal += worst
      console.log(`  ${model}: 예상 약 ${won(typical)} (최악 ${won(worst)})`)
    }
    console.log(`예상 비용 합계: 약 ${won(typicalTotal)} (최악 ${won(worstTotal)}) · 환율 ${config.krwPerUsd}원/USD`)
    console.log(`  (예상 = 호출당 입력 ${TYPICAL.input_tokens} + 출력 ${TYPICAL.output_tokens} 토큰 가정, 최악 = 입력 8000 + 출력 ${config.maxTokens} 토큰)`)
    console.log(`API 키: ${findApiKey() ? '찾음' : '없음 (ANTHROPIC_API_KEY 또는 web/.env.local)'}`)

    if (DRY_RUN) {
      console.log('--dry-run: API를 호출하지 않고 끝냅니다.')
      return
    }
    if (PREPARE_ONLY) {
      for (const item of await prepareImages(synthetic, real)) {
        const v = core.validateOcrRequest({ images: [item.image], today: item.today, selectedDate: item.selectedDate, categories })
        console.log(`${item.id}: ${item.width}×${item.height} JPEG ${Math.round((item.image.data.length * 3) / 4 / 1024)}KB, 서버 검증 ${v.ok ? '통과' : `실패: ${v.message}`}`)
      }
      return
    }
    if (!YES) {
      console.log('실제로 실행하려면 --yes 를 붙이세요 (유료 API 호출).')
      process.exitCode = 1
      return
    }
    const apiKey = findApiKey()
    if (!apiKey) {
      console.error('ANTHROPIC_API_KEY 를 찾지 못했어요.')
      process.exitCode = 1
      return
    }

    const prepared = await prepareImages(synthetic, real)
    if (prepared.length === 0) throw new Error('no images to send')
    const client = new Anthropic({ apiKey, timeout: 120_000, maxRetries: 2 })

    const calls = []
    const runCall = async (model, item, run) => {
      const request = { images: [item.image], today: item.today, selectedDate: item.selectedDate, categories }
      const validation = core.validateOcrRequest(request)
      if (!validation.ok) throw new Error(`fixture ${item.id} rejected by validateOcrRequest`)
      const req = validation.value
      const started = performance.now()
      const record = {
        model,
        imageId: item.id,
        real: item.real,
        imageKind: item.kind,
        run,
        // Failed calls count the longest accepted answer as missed.
        expectedCount: Math.max(...item.alternatives.map((a) => a.length)),
      }
      try {
        const out = await core.extractWithClaude(client, req.images[0], req, { model, effort, fallbacks: config.fallbacks, maxTokens: config.maxTokens })
        const results = core.sanitizeExtraction(out.extraction, req).map(toScorable)
        const score = scoreAgainst(item.alternatives, results)
        Object.assign(record, {
          expectedCount: score.total,
          ok: true,
          responseModel: out.model,
          stopReason: out.stopReason,
          usage: out.usage,
          resultCount: results.length,
          signature: signature(results),
          score,
          imageKindReturned: out.extraction.imageKind,
        })
      } catch (error) {
        Object.assign(record, { ok: false, error: describeError(error), usage: error?.usage ?? null, responseModel: error?.model ?? null, resultCount: 0, signature: null, score: null })
      }
      record.latencyMs = Math.round(performance.now() - started)
      const u = record.usage
      record.usage = u
        ? { input: u.input_tokens ?? 0, output: u.output_tokens ?? 0, cacheRead: u.cache_read_input_tokens ?? 0, cacheWrite: u.cache_creation_input_tokens ?? 0 }
        : null
      record.costKrw = u ? pricing.toKrw(pricing.costUsd(record.responseModel ?? model, u), config.krwPerUsd) : null
      calls.push(record)
      console.log(
        `${model} ${item.id} #${run}: ${record.ok ? `금액 ${record.score.amount}/${record.expectedCount} 날짜 ${record.score.date} 가맹점 ${record.score.merchant} 과다 ${record.score.extra}${record.score.imageExact ? ' 완전일치' : ''}` : `실패 ${record.error.name} ${record.error.status ?? ''} ${record.error.code ?? ''}`} ${won(record.costKrw)} ${(record.latencyMs / 1000).toFixed(1)}s`,
      )
      return record
    }

    // First call per model alone: a 400 there (unsupported parameter for that model) skips the model.
    const skipped = []
    const active = []
    for (const model of MODELS) {
      const first = await runCall(model, prepared[0], 1)
      if (!first.ok && first.error.name === 'BadRequestError') {
        skipped.push({ model, reason: '첫 호출이 400 (지원하지 않는 파라미터일 수 있음)' })
        continue
      }
      active.push(model)
    }
    const tasks = []
    for (const model of active) {
      for (let run = 1; run <= RUNS; run++) {
        for (const [i, item] of prepared.entries()) if (!(run === 1 && i === 0)) tasks.push([model, item, run])
      }
    }
    await pool(tasks, CONCURRENCY, ([model, item, run]) => runCall(model, item, run))

    const summary = {}
    for (const model of MODELS) {
      if (skipped.some((s) => s.model === model)) continue
      summary[model] = summarizeModel(calls.filter((c) => c.model === model))
    }
    const report = {
      date: new Date().toISOString(),
      models: MODELS,
      runs: RUNS,
      effort,
      maxTokens: config.maxTokens,
      krwPerUsd: config.krwPerUsd,
      images: { synthetic: prepared.filter((p) => !p.real).length, real: prepared.filter((p) => p.real).length },
      skipped,
      summary,
      // Real photos: scores only (no merchant strings, file names or image content).
      calls: calls.map(({ signature: _sig, ...c }) => c),
    }
    await mkdir(DOCS, { recursive: true })
    await writeFile(join(DOCS, 'model-benchmark.json'), JSON.stringify(report, null, 2) + '\n')
    await writeFile(join(DOCS, 'model-benchmark.md'), markdown(report))
    console.log(`저장: ${join(DOCS, 'model-benchmark.md')}, model-benchmark.json`)
  } finally {
    await server.close()
  }
}

main().catch((error) => {
  console.error('실패:', describeError(error).name, error instanceof Error && !(error instanceof Anthropic.APIError) ? error.message : '')
  process.exit(1)
})
