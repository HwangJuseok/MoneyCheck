// Tesseract.js engine: one shared, lazily created worker (kor+eng, LSTM only). tesseract.js itself is
// loaded with a dynamic import so it stays out of the main bundle. Recognition data is downloaded by
// this module (with byte progress) and kept in IndexedDB; the worker gets it as in-memory language data
// (cacheMethod 'none', so tesseract.js does not keep a second copy).

import type { Lang, Worker as TesseractWorker } from 'tesseract.js'
import { hasFile, pruneFiles, readFile, writeFile } from './dataCache'
import { pageToLines, type TessPage } from './lines'
import { cacheKey, DEFAULT_MODEL, MODELS, type ModelFile, type ModelId } from './model'
import { ocrStatus, setOcrStatus } from './status'
import type { OcrLine } from './types'

export interface EngineConfig {
  model: ModelId
  /** Passed as user_defined_dpi (screenshots carry no DPI). */
  dpi: string
}

const config: EngineConfig = { model: DEFAULT_MODEL, dpi: '300' }

/** Same CDN folder tesseract.js uses for its core (its package.json dependency, e.g. "^7.0.0" → v7.0.0). */
async function coreBase(): Promise<string> {
  const pkg = (await import('tesseract.js/package.json')).default as { dependencies: Record<string, string> }
  return `https://cdn.jsdelivr.net/npm/tesseract.js-core@v${pkg.dependencies['tesseract.js-core'].substring(1)}`
}

/** WebAssembly fixed-width SIMD support (same probe as wasm-feature-detect). */
function hasWasmSimd(): boolean {
  try {
    return WebAssembly.validate(new Uint8Array([0, 97, 115, 109, 1, 0, 0, 0, 1, 5, 1, 96, 0, 1, 123, 3, 2, 1, 0, 10, 10, 1, 8, 0, 65, 0, 253, 15, 253, 98, 11]))
  } catch {
    return false
  }
}

/**
 * Core build for the model. tesseract.js picks the relaxed-SIMD build on current Chrome, but that build
 * aborts on float models (missing DotProductSSE), so float models get the plain SIMD (or non-SIMD) build.
 */
async function corePathFor(floatModel: boolean): Promise<string | undefined> {
  if (!floatModel) return undefined
  return `${await coreBase()}/${hasWasmSimd() ? 'tesseract-core-simd-lstm.wasm.js' : 'tesseract-core-lstm.wasm.js'}`
}

/** Terminate the worker after this long without a job (it holds 100+ MB). */
const IDLE_TERMINATE_MS = 3 * 60_000

let dataPromise: Promise<void> | null = null
let workerPromise: Promise<TesseractWorker> | null = null
let idleTimer: ReturnType<typeof setTimeout> | null = null
/** Data kept in memory when IndexedDB is unavailable (private mode). */
const memoryData = new Map<string, ArrayBuffer>()

/** Eval / tests only: switch model or parameters (drops the current worker). */
export async function configureOcr(patch: Partial<EngineConfig>): Promise<void> {
  Object.assign(config, patch)
  dataPromise = null
  await releaseWorker()
}

export function currentModel() {
  return MODELS[config.model]
}

/** True when every data file of the current model is stored on this device. */
export async function isModelCached(): Promise<boolean> {
  const model = currentModel()
  try {
    for (const file of model.files) if (!(await hasFile(cacheKey(model, file)))) return false
    return true
  } catch {
    return model.files.every((f) => memoryData.has(cacheKey(model, f)))
  }
}

/** Downloads missing recognition data into IndexedDB. Safe to call repeatedly. */
export function ensureModelData(): Promise<void> {
  if (!dataPromise) {
    dataPromise = downloadMissing().catch((error: unknown) => {
      dataPromise = null
      setOcrStatus({ phase: 'error', error: error instanceof Error ? error.message : String(error) })
      throw error
    })
  }
  return dataPromise
}

async function downloadMissing(): Promise<void> {
  const model = currentModel()
  const keys = model.files.map((f) => cacheKey(model, f))
  const missing: ModelFile[] = []
  for (const file of model.files) {
    const key = cacheKey(model, file)
    const stored = memoryData.has(key) || (await hasFile(key).catch(() => false))
    if (!stored) missing.push(file)
  }
  if (missing.length > 0) {
    const total = missing.reduce((sum, f) => sum + f.bytes, 0)
    const received = new Map<string, number>()
    const report = () => {
      const sum = [...received.values()].reduce((a, b) => a + b, 0)
      setOcrStatus({ phase: 'downloading', progress: Math.min(0.99, sum / total), error: null })
    }
    report()
    await Promise.all(
      missing.map(async (file) => {
        const data = await download(file, (n) => {
          received.set(file.lang, n)
          report()
        })
        const key = cacheKey(model, file)
        try {
          await writeFile(key, data)
        } catch {
          memoryData.set(key, data)
        }
      }),
    )
  }
  setOcrStatus({ phase: 'ready', progress: 1, error: null })
  void pruneFiles(keys).catch(() => undefined)
}

async function download(file: ModelFile, onBytes: (n: number) => void): Promise<ArrayBuffer> {
  let lastError: unknown = null
  for (const url of file.urls) {
    try {
      // no-store: the copy lives in IndexedDB; keeping another one in the HTTP cache would double the space.
      const response = await fetch(url, { cache: 'no-store', mode: 'cors', credentials: 'omit' })
      if (!response.ok || !response.body) throw new Error(`HTTP ${response.status} for ${url}`)
      const reader = response.body.getReader()
      const chunks: Uint8Array[] = []
      let length = 0
      for (;;) {
        const { done, value } = await reader.read()
        if (done) break
        chunks.push(value)
        length += value.byteLength
        onBytes(length)
      }
      const out = new Uint8Array(length)
      let offset = 0
      for (const chunk of chunks) {
        out.set(chunk, offset)
        offset += chunk.byteLength
      }
      return out.buffer
    } catch (error) {
      lastError = error
    }
  }
  throw lastError instanceof Error ? lastError : new Error('download failed')
}

/**
 * In-memory language for createWorker. tesseract.js 7 posts `loadLanguage` (needs the bytes in `data`)
 * and then `initialize`, which builds the language string from `l.data` instead of `l.code` (bug in
 * worker-script/index.js). postMessage's structured clone reads the getter, so the first message gets
 * the bytes and every later one the language code.
 */
function inMemoryLang(code: string, bytes: Uint8Array): { code: string; data: unknown } {
  let sent = false
  return {
    code,
    get data() {
      if (sent) return code
      sent = true
      return bytes
    },
  }
}

async function loadModelData(): Promise<{ code: string; data: unknown }[]> {
  const model = currentModel()
  return Promise.all(
    model.files.map(async (file) => {
      const key = cacheKey(model, file)
      const data = memoryData.get(key) ?? (await readFile(key))
      if (!data) throw new Error(`recognition data missing: ${key}`)
      return inMemoryLang(file.lang, new Uint8Array(data))
    }),
  )
}

/** tesseract.js never settles createWorker() when initialize fails, so bound the wait. */
const INIT_TIMEOUT_MS = 120_000

function withTimeout<T>(promise: Promise<T>, ms: number, message: string): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(message)), ms)
    promise.then(
      (v) => {
        clearTimeout(timer)
        resolve(v)
      },
      (e: unknown) => {
        clearTimeout(timer)
        reject(e instanceof Error ? e : new Error(String(e)))
      },
    )
  })
}

type TesseractModule = typeof import('tesseract.js')

/** tesseract.js is CommonJS; depending on the bundler interop the API sits on `default` or the namespace. */
async function loadTesseract(): Promise<TesseractModule> {
  const mod = (await import('tesseract.js')) as TesseractModule & { default?: TesseractModule }
  return mod.default && typeof mod.default.createWorker === 'function' ? mod.default : mod
}

async function createOcrWorker(): Promise<TesseractWorker> {
  await ensureModelData()
  const [langs, tesseract, corePath] = await Promise.all([loadModelData(), loadTesseract(), corePathFor(currentModel().float)])
  const worker = await withTimeout(
    tesseract.createWorker(langs as Lang[], tesseract.OEM.LSTM_ONLY, {
      cacheMethod: 'none',
      corePath,
      errorHandler: (error: unknown) => console.warn('[ocr]', error),
    }),
    INIT_TIMEOUT_MS,
    'OCR engine did not start',
  )
  await worker.setParameters({ preserve_interword_spaces: '1', user_defined_dpi: config.dpi })
  return worker
}

/** The shared worker (created on first use: data from IndexedDB, downloaded first if missing). */
export function getWorker(): Promise<TesseractWorker> {
  if (!workerPromise) {
    workerPromise = createOcrWorker().catch((error: unknown) => {
      workerPromise = null
      if (ocrStatus.getState().phase !== 'error')
        setOcrStatus({ phase: 'error', error: error instanceof Error ? error.message : String(error) })
      throw error
    })
  }
  scheduleIdleRelease()
  return workerPromise
}

export function isWorkerStarted(): boolean {
  return workerPromise !== null
}

export async function releaseWorker(): Promise<void> {
  if (idleTimer) clearTimeout(idleTimer)
  idleTimer = null
  const pending = workerPromise
  workerPromise = null
  if (pending) await pending.then((w) => w.terminate()).catch(() => undefined)
}

/** Recognition jobs in flight; the idle timer never terminates a busy worker. */
let activeJobs = 0

function scheduleIdleRelease() {
  if (idleTimer) clearTimeout(idleTimer)
  idleTimer = setTimeout(() => {
    if (activeJobs === 0) void releaseWorker()
    else scheduleIdleRelease()
  }, IDLE_TERMINATE_MS)
}

export type Psm = '3' | '4' | '6' | '11'

export interface RecognizeOutput {
  lines: OcrLine[]
  /** Mean word confidence 0…1 (Tesseract page confidence). */
  confidence: number
  /** Raw Tesseract blocks (debug / eval). */
  page: TessPage
}

/** Runs OCR on a prepared canvas. */
export async function recognizeCanvas(canvas: HTMLCanvasElement | OffscreenCanvas, psm: Psm): Promise<RecognizeOutput> {
  activeJobs++
  let data: Awaited<ReturnType<TesseractWorker['recognize']>>['data']
  try {
    const worker = await getWorker()
    await worker.setParameters({ tessedit_pageseg_mode: psm as never })
    data = (await worker.recognize(canvas, {}, { blocks: true, text: false })).data
  } finally {
    activeJobs--
    scheduleIdleRelease()
  }
  const page = data as unknown as TessPage
  return { lines: pageToLines(page, canvas.width, canvas.height), confidence: data.confidence / 100, page }
}
