// Dev-only harness for scripts/ocr-eval.mjs (served by Vite at /ocr-eval.html, not in the production build).

import { dayKey } from '../../domain'
import { configureOcr, currentModel, ensureModelData, getWorker, isModelCached, type EngineConfig } from '../engine'
import { analyzeImage, type AnalyzeOptions } from '../pipeline'

async function dataUrlToBlob(dataUrl: string): Promise<Blob> {
  return (await fetch(dataUrl)).blob()
}

const api = {
  async configure(patch: Partial<EngineConfig>) {
    await configureOcr(patch)
    return currentModel().label
  },
  isCached: () => isModelCached(),
  /** Loads the tesseract.js chunk from the dev server (so an offline test only exercises the cache). */
  async importTesseract() {
    await import('tesseract.js')
    await import('tesseract.js/package.json')
  },
  /** Downloads data if needed and starts the worker; returns timings in ms. */
  async prepare() {
    const t0 = performance.now()
    const cached = await isModelCached()
    await ensureModelData()
    const t1 = performance.now()
    await getWorker()
    const t2 = performance.now()
    return { cached, dataMs: t1 - t0, workerMs: t2 - t1 }
  },
  async run(dataUrl: string, defaultDateKey: string, options: Partial<AnalyzeOptions> = {}, debugWords = false) {
    const [y, m, d] = defaultDateKey.split('-').map(Number)
    const blob = await dataUrlToBlob(dataUrl)
    const t0 = performance.now()
    const out = await analyzeImage(blob, new Date(y, m - 1, d), options)
    const totalMs = performance.now() - t0
    return {
      totalMs,
      prepareMs: out.prepareMs,
      size: [out.width, out.height],
      inverted: out.inverted,
      chosen: out.chosen,
      confidence: out.confidence,
      passes: out.passes.map((p) => ({ kind: p.kind, ms: p.ms, confidence: p.confidence, results: p.results.length })),
      results: out.results.map((r) => ({ ...r, date: dayKey(r.date) })),
      words: debugWords ? out.passes.find((p) => p.kind === out.chosen)?.page.blocks?.flatMap((b) => b.paragraphs.flatMap((p) => p.lines.map((l) => l.words.map((w) => `${w.text}[${Math.round(w.bbox.x0)}-${Math.round(w.bbox.x1)} h${Math.round(w.bbox.y1 - w.bbox.y0)}]`).join(' ')))) : undefined,
      lines: out.lines.map((l) => ({ text: l.text, c: Math.round(l.confidence * 100), x: +l.box.minX.toFixed(3), y: +l.box.midY.toFixed(3), h: +l.box.height.toFixed(4) })),
    }
  },
}

declare global {
  interface Window {
    ocrEval: typeof api
  }
}

window.ocrEval = api
document.body.dataset.ready = '1'
