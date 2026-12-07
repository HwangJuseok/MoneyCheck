// Converts Tesseract word boxes into Vision-like OCR lines for the iOS parser.
//
// Vision returns separate observations for text runs that are far apart on the same baseline
// (merchant on the left, amount on the right). Tesseract returns one line for the whole row, so each
// Tesseract line is split at wide word gaps. Boxes are converted from pixels (top-left origin) to
// Vision's normalized boxes (bottom-left origin).

import type { OcrLine } from './types'

export interface TessBox {
  x0: number
  y0: number
  x1: number
  y1: number
}

export interface TessWord {
  text: string
  /** 0…100 */
  confidence: number
  bbox: TessBox
}

export interface TessLine {
  words: TessWord[]
  bbox: TessBox
}

export interface TessPage {
  blocks: { paragraphs: { lines: TessLine[] }[] }[] | null
}

/** A gap wider than this many word heights starts a new run. */
const GAP_FACTOR = 1.5
/** Words below this confidence (0…100) are dropped as noise. */
const MIN_WORD_CONFIDENCE = 10
const MEANINGFUL = /[0-9A-Za-z가-힣₩]/

export function pageToLines(page: TessPage, width: number, height: number): OcrLine[] {
  const runs: TessWord[][] = []
  for (const block of page.blocks ?? []) {
    for (const paragraph of block.paragraphs) {
      for (const line of paragraph.lines) runs.push(...splitRuns(line.words))
    }
  }
  const out: OcrLine[] = []
  for (const run of mergeRuns(runs)) {
    const text = normalizeOcrText(joinWords(run))
    const confidence = run.reduce((sum, w) => sum + w.confidence, 0) / run.length / 100
    if (isNoise(text, confidence)) continue
    const box = unionBox(run.map((w) => w.bbox))
    out.push({ text, confidence, box: toVisionBox(box, width, height) })
  }
  return out
}

const medianHeight = (words: readonly TessWord[]) => {
  const heights = words.map((w) => w.bbox.y1 - w.bbox.y0).sort((a, b) => a - b)
  return heights[Math.floor(heights.length / 2)] ?? 0
}

/**
 * Sparse-text mode (PSM 11) returns neighbouring words of one text run as separate lines. Runs on the
 * same baseline with a word-sized gap are merged back so "이디야커피" + "선릉점" stay one merchant.
 */
export function mergeRuns(input: readonly TessWord[][]): TessWord[][] {
  const runs = input.filter((r) => r.length > 0).map((r) => [...r])
  let merged = true
  while (merged) {
    merged = false
    runs.sort((a, b) => unionBox(a.map((w) => w.bbox)).x0 - unionBox(b.map((w) => w.bbox)).x0)
    outer: for (let i = 0; i < runs.length; i++) {
      const a = unionBox(runs[i].map((w) => w.bbox))
      const ha = medianHeight(runs[i])
      for (let j = 0; j < runs.length; j++) {
        if (i === j) continue
        const b = unionBox(runs[j].map((w) => w.bbox))
        const hb = medianHeight(runs[j])
        const h = Math.max(ha, hb)
        const gap = b.x0 - a.x1
        const centerDiff = Math.abs((a.y0 + a.y1) / 2 - (b.y0 + b.y1) / 2)
        if (gap >= -0.3 * h && gap <= GAP_FACTOR * Math.min(ha, hb) && centerDiff <= 0.35 * h && Math.min(ha, hb) >= 0.5 * h) {
          runs[i] = [...runs[i], ...runs[j]].sort((x, y) => x.bbox.x0 - y.bbox.x0)
          runs.splice(j, 1)
          merged = true
          break outer
        }
      }
    }
  }
  return runs
}

const HANGUL = /[가-힣ㄱ-ㅣ]/
/** Hangul words closer than this many word heights are one word (Tesseract splits Korean by syllable). */
const JOIN_FACTOR = 0.35

/** Joins the words of a run; Hangul syllables Tesseract split apart ("스 타 벅스") are glued back. */
export function joinWords(run: readonly TessWord[]): string {
  const heights = run.map((w) => w.bbox.y1 - w.bbox.y0).sort((a, b) => a - b)
  const h = heights[Math.floor(heights.length / 2)] ?? 0
  let text = ''
  run.forEach((word, i) => {
    if (i > 0) {
      const prev = run[i - 1]
      const gap = word.bbox.x0 - prev.bbox.x1
      const glue = HANGUL.test(prev.text.slice(-1)) && HANGUL.test(word.text.charAt(0)) && gap < h * JOIN_FACTOR
      if (!glue) text += ' '
    }
    text += word.text
  })
  return text
}

/** Icon / ruler fragments: letterless, very low confidence, or 1–2 stray characters. */
export function isNoise(text: string, confidence: number): boolean {
  if (!MEANINGFUL.test(text) || confidence < 0.3) return true
  const meaningful = text.match(/[0-9A-Za-z가-힣₩]/g)?.length ?? 0
  return meaningful <= 2 && (confidence < 0.75 || !/[0-9가-힣]/.test(text))
}

function splitRuns(words: readonly TessWord[]): TessWord[][] {
  const kept = words
    .filter((w) => w.text.trim() !== '' && w.confidence >= MIN_WORD_CONFIDENCE)
    .sort((a, b) => a.bbox.x0 - b.bbox.x0)
  if (kept.length === 0) return []
  const heights = kept.map((w) => w.bbox.y1 - w.bbox.y0).sort((a, b) => a - b)
  const wordHeight = heights[Math.floor(heights.length / 2)]
  const runs: TessWord[][] = [[kept[0]]]
  for (let i = 1; i < kept.length; i++) {
    const gap = kept[i].bbox.x0 - kept[i - 1].bbox.x1
    if (gap > wordHeight * GAP_FACTOR) runs.push([kept[i]])
    else runs[runs.length - 1].push(kept[i])
  }
  return runs
}

function unionBox(boxes: readonly TessBox[]): TessBox {
  return {
    x0: Math.min(...boxes.map((b) => b.x0)),
    y0: Math.min(...boxes.map((b) => b.y0)),
    x1: Math.max(...boxes.map((b) => b.x1)),
    y1: Math.max(...boxes.map((b) => b.y1)),
  }
}

/** Pixel box (top-left origin) → Vision normalized box (bottom-left origin). */
export function toVisionBox(box: TessBox, width: number, height: number) {
  return {
    minX: box.x0 / width,
    midY: 1 - (box.y0 + box.y1) / 2 / height,
    width: (box.x1 - box.x0) / width,
    height: (box.y1 - box.y0) / height,
  }
}

/** Fixes OCR slips that break the amount / date patterns. */
export function normalizeOcrText(raw: string): string {
  let text = raw
    .normalize('NFC')
    .replace(/[０-９]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0xfee0))
    .replace(/[，‚]/g, ',')
    .replace(/[．]/g, '.')
    .replace(/[−–—－]/g, '-')
    .replace(/＋/g, '+')
    .replace(/[￦]/g, '₩')
    .replace(/\s+/g, ' ')
    .replace(/([([])\s+/g, '$1')
    .replace(/\s+([)\]])/g, '$1')
    .trim()
  // ₩ read as W or backslash right before a number.
  text = text.replace(/(^|[\s(+-])[W\\](?=\s?\d)/g, '$1₩')
  // O / o between digits or commas → 0 ("1O,000").
  text = text.replace(/(?<=[\d,])[Oo](?=[\d,])/g, '0')
  // "12, 500" / "12 ,500" → "12,500"
  text = text.replace(/(\d)\s*,\s*(?=\d{3}(?!\d))/g, '$1,')
  // Thousands separators read as periods: "12.500" → "12,500" (not dates such as 2026.12.05).
  text = text.replace(/(?<![\d.,])(\d{1,3})((?:\.\d{3})+)(?![\d.,])/g, (_, head: string, groups: string) => head + groups.replace(/\./g, ','))
  // 원 misread right after a number.
  text = text.replace(/(\d)\s?[윈웬왼운]/g, '$1원')
  // "12 월 5 일" → "12월 5일"
  text = text.replace(/(\d)\s+(?=[년월일])/g, '$1')
  return text
}
