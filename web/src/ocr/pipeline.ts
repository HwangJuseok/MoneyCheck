// Full OCR pipeline for one photo: decode → prepare → Tesseract → parser. Everything runs in the browser;
// the image never leaves the device.

import { recognizeCanvas, type Psm, type RecognizeOutput } from './engine'
import { parseOcrLines } from './parser'
import { binarize, decodeImage, DEFAULT_PREPARE, prepareImage, type PrepareOptions } from './preprocess'
import type { OcrLine, ParsedOcrResult } from './types'

export interface AnalyzeOptions {
  psm: Psm
  /** 'auto': grayscale first, binarized second pass only when confidence is low or nothing parsed. */
  passes: 'auto' | 'gray' | 'binary' | 'both'
  binarize: 'sauvola' | 'otsu'
  prepare: PrepareOptions
  /** Mean confidence (0…1) below which 'auto' runs the second pass. */
  lowConfidence: number
}

export const DEFAULT_ANALYZE: AnalyzeOptions = {
  psm: '11',
  passes: 'auto',
  binarize: 'sauvola',
  prepare: DEFAULT_PREPARE,
  lowConfidence: 0.8,
}

export interface PassResult extends RecognizeOutput {
  kind: 'gray' | 'binary'
  results: ParsedOcrResult[]
  ms: number
}

export interface AnalyzeOutput {
  results: ParsedOcrResult[]
  lines: OcrLine[]
  confidence: number
  passes: PassResult[]
  chosen: 'gray' | 'binary'
  prepareMs: number
  width: number
  height: number
  inverted: boolean
}

function better(a: PassResult, b: PassResult): PassResult {
  if (a.results.length > 0 !== b.results.length > 0) return a.results.length > 0 ? a : b
  return b.confidence > a.confidence ? b : a
}

export async function analyzeImage(file: Blob, defaultDate: Date, options: Partial<AnalyzeOptions> = {}): Promise<AnalyzeOutput> {
  const opts = { ...DEFAULT_ANALYZE, ...options }
  const t0 = performance.now()
  const source = await decodeImage(file)
  const prepared = prepareImage(source, opts.prepare)
  if ('close' in source) source.close()
  const prepareMs = performance.now() - t0

  const run = async (kind: 'gray' | 'binary'): Promise<PassResult> => {
    const start = performance.now()
    const canvas = kind === 'gray' ? prepared.gray : binarize(prepared, opts.binarize)
    const output = await recognizeCanvas(canvas, opts.psm)
    return { ...output, kind, results: parseOcrLines(output.lines, defaultDate), ms: performance.now() - start }
  }

  const passes: PassResult[] = []
  if (opts.passes === 'binary') passes.push(await run('binary'))
  else {
    passes.push(await run('gray'))
    const first = passes[0]
    const weak = first.confidence < opts.lowConfidence || first.results.length === 0
    if (opts.passes === 'both' || (opts.passes === 'auto' && weak)) passes.push(await run('binary'))
  }
  const best = passes.reduce(better)
  return {
    results: best.results,
    lines: best.lines,
    confidence: best.confidence,
    passes,
    chosen: best.kind,
    prepareMs,
    width: prepared.width,
    height: prepared.height,
    inverted: prepared.inverted,
  }
}
