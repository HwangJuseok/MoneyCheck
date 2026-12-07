// Port of iOS MoneyCheck/Services/OCRParserService.swift. Same row grouping, amount regex, score,
// time/date filter, merchant pick and category mapping. Web additions are marked "web:" and only act
// where the iOS logic gives up (no date found, letterless junk lines from Tesseract, receipts with a
// total line) or add keywords. See parser.test.ts for the covered cases.

import { makeDate, type BuiltInCategory } from '../domain'
import type { OcrLine, ParsedOcrResult } from './types'

interface Candidate {
  value: number
  x: number
  y: number
  height: number
  text: string
  currency: boolean
  keyword: boolean
  signed: boolean
  /** web: '+' sign, used to mark the row as income. */
  plus: boolean
}

interface RowResult extends ParsedOcrResult {
  /** False when the date fell back to defaultDate. */
  hasDate: boolean
}

/** Row grouping tolerance on midY (iOS `threshold`). */
export const ROW_THRESHOLD = 0.035

/** iOS keywords + web: 카드승인 / 결제 / 청구. */
const KEYWORDS = ['합계', '결제금액', '승인금액', '총액', '일시불', '원', '₩', 'total', 'amount', 'payment', '카드승인', '결제', '청구']
const INCOME_KEYWORDS = ['입금', '수입', '급여', '월급', '보너스', 'income', 'deposit', 'credit']

/** web: receipt total lines (compared with spaces removed). */
const TOTAL_KEYWORDS = ['합계', '총액', '총금액', '결제금액', '승인금액', '받을금액', '청구금액', '판매금액', 'total']
/** web: words that only appear on paper / card-slip receipts. */
const RECEIPT_MARKERS = ['사업자', '대표자', '부가세', '부가가치세', '과세', '면세', '승인번호', '카드번호', '영수증', '가맹점', '공급가', '매장용', '고객용', 'tel']

/** web: list header totals. */
const SUMMARY = /(이용|결제|청구|사용|승인)(예정)?금액|합계|총액|누적/
const MERCHANT_SKIP_PATTERNS = [/^\d{1,2}:\d{2}$/, /^\d{1,2}[./-]\d{1,2}$/, /^LTE$/i, /^\d{1,3}%$/]
const AMOUNT_PATTERN = /(?<!\d)([+-]?)(?:₩\s*)?(\d{1,3}(?:,\d{3})+|\d{3,})(?:\s*원)?(?!\d)/g
const TIME_PATTERN = /(^|\s)\d{1,2}[:.]\d{2}($|\s)/
const LETTER = /[가-힣A-Za-z]/

/** Parses OCR lines into transactions (iOS OCRParserService.parse). */
export function parseOcrLines(lines: readonly OcrLine[], defaultDate: Date = new Date()): ParsedOcrResult[] {
  const ordered = lines.filter((l) => l.box.midY > 0.08 && l.box.midY < 0.92).sort((a, b) => b.box.midY - a.box.midY)
  let rows: OcrLine[][] = []
  for (const line of ordered) {
    const row = rows.find((r) => Math.abs((r[0]?.box.midY ?? 0) - line.box.midY) <= ROW_THRESHOLD)
    if (row) row.push(line)
    else rows.push([line])
  }
  rows = mergeVerticalAmountRows(rows.map((r) => [...r].sort((a, b) => a.box.minX - b.box.minX)))

  const perRow = rows.map((row) => parseRow(row, defaultDate))
  const results = perRow.filter((r): r is RowResult => r !== null)

  // web: a paper receipt lists items, a total and a card slip; one transaction (the total) is wanted.
  const receipt = parseTotalReceipt(ordered, results.length, defaultDate)
  if (receipt) return [strip(receipt)]

  if (results.length === 0) return parseReceipt(ordered, defaultDate).map(strip)

  // web: a period total at the top of a card-app list ("12월 이용금액 324,500원") is not a transaction.
  const summaries = new Set(
    perRow.filter((r, i): r is RowResult => {
      if (!r || !SUMMARY.test(rowText(rows[i]).replace(/\s+/g, ''))) return false
      const others = results.filter((o) => o !== r)
      return others.length >= 2 && r.amount >= others.reduce((sum, o) => sum + o.amount, 0)
    }),
  )

  // web: card / bank apps print the date once as a section header above the rows.
  return perRow.flatMap((result, index) => {
    if (!result || summaries.has(result)) return []
    if (result.hasDate) return [strip(result)]
    for (let j = index - 1; j >= 0; j--) {
      const date = parseDate(rowText(rows[j]), defaultDate)
      if (date) return [{ ...strip(result), date }]
    }
    return [strip(result)]
  })
}

function strip({ date, amount, merchant, type, category }: RowResult): ParsedOcrResult {
  return { date, amount, merchant, type, category }
}

const rowText = (row: readonly OcrLine[]) => row.map((l) => l.text).join(' ')

function parseRow(row: readonly OcrLine[], defaultDate: Date): RowResult | null {
  const rowHeight = Math.max(0, ...row.map((l) => l.box.height))
  const candidates = row
    .flatMap(candidatesIn)
    .filter((c) => c.x >= 0.42 && !isTimeOrDate(c.value, c.text) && (rowHeight === 0 || c.height >= rowHeight * 0.55))
  const best = maxByScore(candidates)
  if (!best) return null
  return makeResult(rowText(row), best, row, defaultDate)
}

function mergeVerticalAmountRows(rows: OcrLine[][]): OcrLine[][] {
  const merged: OcrLine[][] = []
  for (const row of rows) {
    const amountLines = row.filter((l) => candidatesIn(l).length > 0 && l.box.minX > 0.5)
    const isNumericRightRow = amountLines.length > 0 && row.every((l) => l.box.minX > 0.5 || !merchantText(l.text))
    const previous = merged[merged.length - 1]
    if (isNumericRightRow && previous && previous[0].box.midY - (row[0]?.box.midY ?? 0) < 0.14) previous.push(...row)
    else merged.push(row)
  }
  return merged
}

/** iOS parseReceipt: best candidate anywhere when no row produced a result. */
function parseReceipt(lines: readonly OcrLine[], defaultDate: Date): RowResult[] {
  const best = maxByScore(lines.flatMap(candidatesIn).filter((c) => !isTimeOrDate(c.value, c.text)))
  if (!best) return []
  return [makeResult(rowText(lines), best, lines, defaultDate)]
}

/** web: one expense for a receipt that has a total line (합계 / 결제금액 …). */
function parseTotalReceipt(lines: readonly OcrLine[], rowResultCount: number, defaultDate: Date): RowResult | null {
  const totalLines = lines.filter((l) => hasAny(l.text, TOTAL_KEYWORDS))
  if (totalLines.length === 0) return null
  const text = rowText(lines)
  if (rowResultCount > 1 && !hasAny(text, RECEIPT_MARKERS)) return null

  const candidates = totalLines.flatMap((total) => {
    const sameRow = lines.filter(
      (l) => l === total || (Math.abs(l.box.midY - total.box.midY) <= ROW_THRESHOLD && l.box.minX > total.box.minX),
    )
    return sameRow.flatMap(candidatesIn).filter((c) => !isTimeOrDate(c.value, c.text))
  })
  const best = maxByScore(candidates)
  if (!best) return null

  const merchant =
    lines.find(
      (l) =>
        merchantText(l.text) &&
        LETTER.test(l.text) &&
        candidatesIn(l).length === 0 &&
        !parseDate(l.text, defaultDate) &&
        !hasAny(l.text, RECEIPT_MARKERS) &&
        !hasAny(l.text, TOTAL_KEYWORDS),
    )?.text ?? '인식된 거래'
  const date = parseDate(text, defaultDate)
  const normalized = text.toLowerCase()
  return {
    date: date ?? defaultDate,
    hasDate: date !== null,
    amount: best.value,
    merchant: prefix(merchant.trim(), 80),
    type: '지출',
    category: category(normalized, '지출'),
  }
}

function makeResult(text: string, candidate: Candidate, lines: readonly OcrLine[], defaultDate: Date): RowResult {
  const normalized = text.toLowerCase()
  const income = candidate.plus || INCOME_KEYWORDS.some((k) => normalized.includes(k))
  const type = income ? '수입' : '지출'
  const merchant = pickMerchant(lines, defaultDate)
  const date = parseDate(text, defaultDate)
  return {
    date: date ?? defaultDate,
    hasDate: date !== null,
    amount: candidate.value,
    merchant: prefix(merchant.trim(), 80),
    type,
    category: category(normalized, type),
  }
}

/**
 * iOS: the top-most line that is not a clock / date / amount. web: lines holding a clock time
 * ("14:23 · 신한카드" under the merchant) are only used when nothing else qualifies.
 */
function pickMerchant(lines: readonly OcrLine[], defaultDate: Date): string {
  const texts = [...lines].sort((a, b) => b.box.midY - a.box.midY).map((l) => l.text)
  const eligible = texts.filter((t) => merchantText(t) && LETTER.test(t) && candidatesInText(t).length === 0 && parseDate(t, defaultDate) === null)
  return eligible.find((t) => !TIME_PATTERN.test(t)) ?? eligible[0] ?? '인식된 거래'
}

/** iOS merchantText: false for status-bar / clock / short-date fragments. */
export function merchantText(text: string): boolean {
  const value = text.trim()
  return !MERCHANT_SKIP_PATTERNS.some((p) => p.test(value))
}

function candidatesInText(text: string): Candidate[] {
  return candidatesIn({ text, confidence: 1, box: { minX: 0, midY: 0, width: 0, height: 0 } })
}

function candidatesIn(line: OcrLine): Candidate[] {
  const text = line.text
  const lower = text.toLowerCase()
  const hasKeyword = KEYWORDS.some((k) => lower.includes(k.toLowerCase()))
  const out: Candidate[] = []
  for (const match of text.matchAll(AMOUNT_PATTERN)) {
    const sign = match[1]
    const digits = match[2]
    const value = Number(digits.replace(/,/g, ''))
    if (!(value > 0 && value < 100_000_000) || digits.length === 10) continue
    const start = match.index
    const digitsEnd = start + match[0].indexOf(digits) + digits.length
    const hasCurrency = text.slice(0, start).includes('₩') || match[0].includes('₩') || text.slice(digitsEnd).includes('원')
    // iOS divides a UTF-16 offset by the UTF-8 length; web uses UTF-16 for both (a true proportion).
    const x = line.box.minX + (start / Math.max(text.length, 1)) * line.box.width
    out.push({
      value,
      x,
      y: line.box.midY,
      height: line.box.height,
      text,
      currency: hasCurrency,
      keyword: hasKeyword,
      signed: sign !== '',
      plus: sign === '+',
    })
  }
  return out
}

/** iOS score(_:) */
export function score(c: Pick<Candidate, 'y' | 'height' | 'value' | 'signed' | 'currency' | 'keyword' | 'x'>): number {
  return (
    Math.trunc(c.y * 500) +
    Math.trunc(c.height * 300) +
    Math.trunc(Math.min(c.value / 1000, 80)) +
    (c.signed ? 220 : 0) +
    (c.currency ? 100 : 0) +
    (c.keyword ? 80 : 0) +
    (c.x > 0.65 ? 25 : 0)
  )
}

/** Swift `max(by:)`: the first element with the highest score. */
function maxByScore(candidates: readonly Candidate[]): Candidate | null {
  let best: Candidate | null = null
  let bestScore = -Infinity
  for (const c of candidates) {
    const s = score(c)
    if (s > bestScore) {
      best = c
      bestScore = s
    }
  }
  return best
}

/** iOS isTimeOrDate: the line holds a clock time, or the number looks like yyyyMMdd. */
export function isTimeOrDate(value: number, text: string): boolean {
  if (TIME_PATTERN.test(text)) return true
  const n = Math.trunc(value)
  return n >= 19000101 && n <= 20991231
}

/**
 * iOS parseDate patterns first (yyyy.MM.dd / yy-MM-dd / yyyy년 MM월 dd, then MM/dd HH:mm), then web
 * additions (M월 d일, standalone MM.dd). Month / day out of range are skipped instead of rolled over.
 */
export function parseDate(text: string, defaultDate: Date): Date | null {
  const year = defaultDate.getFullYear()
  const patterns: [RegExp, (m: RegExpMatchArray) => [number, number, number]][] = [
    [/(20\d{2}|\d{2})[.\-/년]\s*(\d{1,2})[.\-/월]\s*(\d{1,2})/g, (m) => {
      const y = Number(m[1])
      return [y < 100 ? y + 2000 : y, Number(m[2]), Number(m[3])]
    }],
    [/(\d{1,2})\/(\d{1,2})\s*\d{1,2}:\d{2}/g, (m) => [year, Number(m[1]), Number(m[2])]],
    [/(\d{1,2})월\s*(\d{1,2})일/g, (m) => [year, Number(m[1]), Number(m[2])]],
    [/(?<![\d.,])(\d{1,2})[./](\d{1,2})(?=$|\s|\()/g, (m) => [year, Number(m[1]), Number(m[2])]],
    // "12월 5일" where OCR read 월 as 8 ("128 5일")
    [/(?<!\d)(1[0-2]|[1-9])8\s*(\d{1,2})일/g, (m) => [year, Number(m[1]), Number(m[2])]],
  ]
  for (const [pattern, pick] of patterns) {
    for (const match of text.matchAll(pattern)) {
      const [y, month, day] = pick(match)
      if (month < 1 || month > 12 || day < 1 || day > 31) continue
      const date = makeDate(y, month, day)
      if (date.getMonth() !== month - 1) continue
      return date
    }
  }
  return null
}

/** iOS category(_:type:) + web merchant-name hints. Returns a built-in category key. */
export function category(text: string, type: '수입' | '지출'): BuiltInCategory {
  // web: also match with spaces removed (OCR splits Korean words: "올리 브영").
  const compact = text.replace(/\s+/g, '')
  const has = (words: readonly string[]) => words.some((w) => text.includes(w) || compact.includes(w))
  if (type === '수입') return has(['월급', '급여']) ? '월급' : has(['보너스']) ? '보너스' : '기타'
  if (has(['카페', '식당', '커피', ...FOOD_HINTS])) return '식비'
  if (has(['택시', '버스', '주유', ...TRANSPORT_HINTS])) return '교통/차량'
  if (has(['병원', '약국', ...MEDICAL_HINTS])) return '의료비'
  if (has(['마트', '편의점', ...MART_HINTS])) return '마트/생필품'
  if (has(['구독', ...SUBSCRIPTION_HINTS])) return '구독비'
  return '기타'
}

const FOOD_HINTS = ['스타벅스', 'starbucks', '이디야', '투썸', '메가커피', '메가엠지씨', '빽다방', '컴포즈', '할리스', '커피빈', '배달의민족', '배민', '요기요', '쿠팡이츠', '맥도날드', '버거킹', '롯데리아', '파리바게뜨', '뚜레쥬르', '베이커리', '치킨', '김밥', '분식']
const TRANSPORT_HINTS = ['지하철', '티머니', '카카오t', '주차', '톨게이트', '고속도로', '하이패스', '코레일']
const MEDICAL_HINTS = ['의원', '치과', '한의원']
const MART_HINTS = ['gs25', '세븐일레븐', '홈플러스', '코스트코', '다이소', '올리브영']
const SUBSCRIPTION_HINTS = ['넷플릭스', 'netflix', '유튜브', 'youtube', '멜론', '디즈니', '왓챠', '티빙', '스포티파이', 'spotify']

function hasAny(text: string, words: readonly string[]): boolean {
  const compact = text.replace(/\s+/g, '').toLowerCase()
  return words.some((w) => compact.includes(w))
}

/** Swift String.prefix(n) on user-perceived characters (code points here). */
function prefix(text: string, n: number): string {
  return Array.from(text).slice(0, n).join('')
}
