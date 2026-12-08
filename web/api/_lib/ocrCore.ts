// Server-side receipt / transaction-list extraction with Claude (vision + structured outputs).
// Used by api/ocr.ts (Vercel Node function). Files under api/_lib are not deployed as functions.
// Nothing under web/src may import this file or @anthropic-ai/sdk: the API key stays on the server.

import { randomUUID } from 'node:crypto'
import Anthropic from '@anthropic-ai/sdk'
import { betaZodOutputFormat } from '@anthropic-ai/sdk/helpers/beta/zod'
import { z } from 'zod'
import { parseEffort, type AiConfig, type Effort } from './aiConfig.js'
import { effectiveLimits, type PlanLimits } from './billingConfig.js'
import type { PlanId } from './payments/types.js'
import { costUsd, MODEL_CATALOG, toKrw, worstCaseCostKrw, type TokenUsage } from './pricing.js'
import type { FinalizeRow, UsageStore } from './usageStore.js'

export { parseEffort, type Effort }

// ---------------------------------------------------------------------------
// Request validation
// ---------------------------------------------------------------------------

export const MAX_IMAGES_PER_REQUEST = 5
/** Per image, after base64 decoding. Vercel's request body limit (~4.5 MB) is the real ceiling. */
export const MAX_IMAGE_BYTES = 4.5 * 1024 * 1024
export const MAX_TOTAL_IMAGE_BYTES = 4.5 * 1024 * 1024
export const MAX_CATEGORIES = 200
/** JSON.stringify(categories).length cap (the list goes into every prompt). */
export const MAX_CATEGORIES_JSON_CHARS = 12_000
/** Clients downscale to 1600 px on the long side; anything above this did not come from our apps. */
export const MAX_IMAGE_LONG_SIDE = 2000

export const MEDIA_TYPES = ['image/jpeg', 'image/png', 'image/webp'] as const
export type MediaType = (typeof MEDIA_TYPES)[number]

export interface OcrImageInput {
  mediaType: MediaType
  /** Base64 without a data: prefix. */
  data: string
}

export interface OcrCategoryInput {
  key: string
  name: string
  kind: '지출' | '수입'
}

export interface OcrRequest {
  images: OcrImageInput[]
  /** 'yyyy-MM-dd' */
  today: string
  /** 'yyyy-MM-dd' */
  selectedDate: string
  categories: OcrCategoryInput[]
}

export type Validation<T> = { ok: true; value: T } | { ok: false; status: number; message: string }

const DAY_KEY_RE = /^(\d{4})-(\d{2})-(\d{2})$/
const BASE64_RE = /^[A-Za-z0-9+/]*={0,2}$/

export function isDayKey(value: unknown): value is string {
  if (typeof value !== 'string') return false
  const m = DAY_KEY_RE.exec(value)
  if (!m) return false
  const year = Number(m[1])
  const month = Number(m[2])
  const day = Number(m[3])
  if (month < 1 || month > 12 || day < 1) return false
  return day <= new Date(Date.UTC(year, month, 0)).getUTCDate()
}

/** Decoded byte length of a base64 string (no decoding needed). */
export function base64DecodedBytes(data: string): number {
  const padding = data.endsWith('==') ? 2 : data.endsWith('=') ? 1 : 0
  return Math.floor((data.length * 3) / 4) - padding
}

/** First bytes of each format, base64-encoded: JPEG FF D8 FF, PNG 89 50 4E 47, WEBP "RIFF". */
function matchesMediaType(data: string, mediaType: MediaType): boolean {
  switch (mediaType) {
    case 'image/jpeg':
      return data.startsWith('/9j/')
    case 'image/png':
      return data.startsWith('iVBORw0KGgo')
    case 'image/webp':
      return data.startsWith('UklGR')
  }
}

export interface ImageSize {
  width: number
  height: number
}

const u16be = (b: Uint8Array, i: number) => (b[i] << 8) | b[i + 1]
const u16le = (b: Uint8Array, i: number) => b[i] | (b[i + 1] << 8)
const u24le = (b: Uint8Array, i: number) => b[i] | (b[i + 1] << 8) | (b[i + 2] << 16)
const u32be = (b: Uint8Array, i: number) => ((b[i] << 24) >>> 0) + ((b[i + 1] << 16) | (b[i + 2] << 8) | b[i + 3])
const ascii = (b: Uint8Array, i: number, len: number) => String.fromCharCode(...b.subarray(i, i + len))

function jpegSize(b: Uint8Array): ImageSize | null {
  if (b.length < 4 || b[0] !== 0xff || b[1] !== 0xd8) return null
  let i = 2
  while (i + 3 < b.length) {
    if (b[i] !== 0xff) return null
    const marker = b[i + 1]
    if (marker === 0xff) {
      i++ // fill byte
      continue
    }
    // Standalone markers (no length).
    if (marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) {
      i += 2
      continue
    }
    if (marker === 0xd9 || marker === 0xda) return null // end of image / start of scan before any SOF
    const length = u16be(b, i + 2)
    if (length < 2) return null
    // SOF0..SOF15 except DHT (C4), JPG (C8) and DAC (CC).
    if (marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc) {
      if (i + 8 >= b.length) return null
      return { height: u16be(b, i + 5), width: u16be(b, i + 7) }
    }
    i += 2 + length
  }
  return null
}

function pngSize(b: Uint8Array): ImageSize | null {
  if (b.length < 24 || ascii(b, 12, 4) !== 'IHDR') return null
  return { width: u32be(b, 16), height: u32be(b, 20) }
}

function webpSize(b: Uint8Array): ImageSize | null {
  if (b.length < 30 || ascii(b, 0, 4) !== 'RIFF' || ascii(b, 8, 4) !== 'WEBP') return null
  switch (ascii(b, 12, 4)) {
    case 'VP8X':
      return { width: u24le(b, 24) + 1, height: u24le(b, 27) + 1 }
    case 'VP8 ':
      // Frame tag (3 bytes) + start code 9D 01 2A, then 14-bit width / height.
      if (b[23] !== 0x9d || b[24] !== 0x01 || b[25] !== 0x2a) return null
      return { width: u16le(b, 26) & 0x3fff, height: u16le(b, 28) & 0x3fff }
    case 'VP8L': {
      if (b[20] !== 0x2f) return null
      const bits = (b[21] | (b[22] << 8) | (b[23] << 16) | (b[24] << 24)) >>> 0
      return { width: (bits & 0x3fff) + 1, height: ((bits >>> 14) & 0x3fff) + 1 }
    }
    default:
      return null
  }
}

/** Pixel size from the image header (JPEG SOF, PNG IHDR, WebP VP8/VP8L/VP8X), or null when unreadable. */
export function readImageSize(bytes: Uint8Array, mediaType: MediaType): ImageSize | null {
  const size = mediaType === 'image/jpeg' ? jpegSize(bytes) : mediaType === 'image/png' ? pngSize(bytes) : webpSize(bytes)
  return size && size.width > 0 && size.height > 0 ? size : null
}

const bad = (message: string): Validation<never> => ({ ok: false, status: 400, message })

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)

/** Validates the JSON body of POST /api/ocr. Messages are shown to the user (Korean). */
export function validateOcrRequest(body: unknown): Validation<OcrRequest> {
  if (!isRecord(body)) return bad('요청 형식이 올바르지 않아요.')

  const { images, today, selectedDate, categories } = body
  if (!Array.isArray(images) || images.length === 0) return bad('사진이 없어요.')
  if (images.length > MAX_IMAGES_PER_REQUEST) return bad(`사진은 한 번에 ${MAX_IMAGES_PER_REQUEST}장까지 보낼 수 있어요.`)

  const parsedImages: OcrImageInput[] = []
  let total = 0
  for (const image of images) {
    if (!isRecord(image)) return bad('사진 형식이 올바르지 않아요.')
    const { mediaType, data } = image
    if (typeof mediaType !== 'string' || !(MEDIA_TYPES as readonly string[]).includes(mediaType)) {
      return bad('JPEG, PNG, WEBP 사진만 보낼 수 있어요.')
    }
    if (typeof data !== 'string' || data.length === 0 || data.length % 4 !== 0 || !BASE64_RE.test(data)) {
      return bad('사진 데이터가 올바르지 않아요.')
    }
    if (!matchesMediaType(data, mediaType as MediaType)) return bad('사진 데이터가 형식과 맞지 않아요.')
    const bytes = base64DecodedBytes(data)
    if (bytes > MAX_IMAGE_BYTES) return bad('사진이 너무 커요. 4.5MB 이하로 줄여 주세요.')
    const size = readImageSize(Buffer.from(data, 'base64'), mediaType as MediaType)
    if (!size) return bad('사진 크기를 확인할 수 없어요.')
    if (Math.max(size.width, size.height) > MAX_IMAGE_LONG_SIDE) {
      return bad(`사진이 너무 커요. 긴 변을 ${MAX_IMAGE_LONG_SIDE}px 이하로 줄여 주세요.`)
    }
    total += bytes
    parsedImages.push({ mediaType: mediaType as MediaType, data })
  }
  if (total > MAX_TOTAL_IMAGE_BYTES) return bad('사진이 너무 커요. 한 번에 한 장씩 보내 주세요.')

  if (!isDayKey(today) || !isDayKey(selectedDate)) return bad('날짜 형식이 올바르지 않아요.')

  if (!Array.isArray(categories) || categories.length > MAX_CATEGORIES) return bad('카테고리 목록이 올바르지 않아요.')
  const parsedCategories: OcrCategoryInput[] = []
  for (const c of categories) {
    if (
      !isRecord(c) ||
      typeof c.key !== 'string' ||
      c.key.length === 0 ||
      c.key.length > 100 ||
      typeof c.name !== 'string' ||
      c.name.length > 60 ||
      (c.kind !== '지출' && c.kind !== '수입')
    ) {
      return bad('카테고리 목록이 올바르지 않아요.')
    }
    parsedCategories.push({ key: c.key, name: c.name, kind: c.kind })
  }
  if (JSON.stringify(parsedCategories).length > MAX_CATEGORIES_JSON_CHARS) return bad('카테고리 목록이 너무 길어요.')

  return { ok: true, value: { images: parsedImages, today, selectedDate, categories: parsedCategories } }
}

// ---------------------------------------------------------------------------
// Rate limit (best effort)
// ---------------------------------------------------------------------------

export interface RateLimiter {
  /** Records one request; false when the user is over the limit (the request is not recorded then). */
  hit(userId: string): boolean
}

/**
 * Sliding-window limiter kept in memory. It is per function instance only: Vercel may run several
 * instances and recycles them, so this only blunts bursts from one user. Spend is capped for real by
 * the monthly limit in the Anthropic Console.
 */
export function createRateLimiter(limit = 20, windowMs = 10 * 60 * 1000, now: () => number = Date.now): RateLimiter {
  const hits = new Map<string, number[]>()
  return {
    hit(userId) {
      const t = now()
      const recent = (hits.get(userId) ?? []).filter((x) => t - x < windowMs)
      if (recent.length >= limit) {
        hits.set(userId, recent)
        return false
      }
      recent.push(t)
      hits.set(userId, recent)
      // Drop idle users so the map does not grow without bound.
      if (hits.size > 1000) {
        for (const [key, list] of hits) if (list.every((x) => t - x >= windowMs)) hits.delete(key)
      }
      return true
    },
  }
}

// ---------------------------------------------------------------------------
// Claude call
// ---------------------------------------------------------------------------

export const IMAGE_KINDS = ['receipt', 'card_app', 'budget_app', 'other'] as const
export type ImageKind = (typeof IMAGE_KINDS)[number]

const TransactionSchema = z.object({
  date: z.string().describe('yyyy-MM-dd'),
  amount: z.number().describe('Positive amount in won, no separators'),
  type: z.enum(['expense', 'income']),
  merchant: z.string(),
  categoryKey: z.string(),
  paymentHint: z.string().nullable(),
  confidence: z.number().describe('0 to 1'),
})

export const ExtractionSchema = z.object({
  transactions: z.array(TransactionSchema),
  imageKind: z.enum(IMAGE_KINDS),
})

export type Extraction = z.infer<typeof ExtractionSchema>
export type ExtractedTransaction = z.infer<typeof TransactionSchema>

export interface OcrImageResult {
  imageIndex: number
  imageKind: ImageKind
  transactions: ExtractedTransaction[]
}

export interface OcrResponse {
  results: OcrImageResult[]
  model: string
}

export const SYSTEM_PROMPT = `You extract transactions for a Korean household budgeting app (가계부) from one image.

The image is one of:
- receipt: a paper or e-receipt from one store (영수증).
- card_app: a card company or bank app's transaction list (카드/은행 앱 이용내역).
- budget_app: a screenshot of another budgeting app, usually a month calendar plus a list of entries.
- other: anything else.

Extract ONLY individual transactions: line items that have a merchant/description AND an amount.

Never extract totals or summaries, including:
- monthly totals (월간 합계, 지출 합계, 수입 합계, 이번 달 사용금액) and summary rows such as "0원";
- per-day totals written inside calendar cells;
- balances (잔액), remaining budget (남은 예산), card limits (한도), points/rewards (포인트, 적립);
- tax / VAT lines (부가세, 과세물품가액, 면세), subtotals (소계), discounts shown as separate lines, change (거스름돈), received cash (받은금액).

Receipts: return exactly ONE transaction for the whole receipt, with the final amount actually paid (합계, 결제금액, 승인금액, 받을금액) and the store name as merchant (not the individual menu lines).

Dates (output yyyy-MM-dd):
- Use the date visible next to the item: section headers like "12월 4일 (금)", list rows like "12.04", or the receipt's transaction date.
- In a budget_app screenshot whose list belongs to the highlighted/selected day of the calendar, use that day for every item in the list.
- Year: use the year of "today" from the request unless a year is clearly shown. If that would put the date more than a month after today, use the previous year.
- If no date can be inferred, use selectedDate from the request.

Amount: a positive number in won, digits only (no commas, no currency sign). Ignore foreign-currency amounts when a won amount is shown for the same item.

Type: "expense" unless the item is clearly income: 입금, 급여, 월급, 이자, 환불, 취소, or an amount shown with a "+" sign / in the income color.

merchant: the item's title exactly as written in the image (store name, description, or memo). Read Korean carefully and copy it character for character (for example "감동란", "컴활비용"). Do not translate, summarize, or add words. Remove only card-number fragments and approval numbers.

categoryKey: choose the best "key" from the categories list in the request, using only categories whose kind matches the type ("지출" for expense, "수입" for income). If nothing fits, use "기타".

paymentHint: the card or payment label shown on that row or receipt (e.g. "체크카드", "신용카드", "현금", a card product or bank name), or null if none is visible.

confidence: 0 to 1, how sure you are that the item, amount and date are read correctly.

If the image contains no transactions, return an empty transactions list.`

function userText(request: OcrRequest): string {
  const categories = request.categories.map((c) => ({ key: c.key, name: c.name, kind: c.kind }))
  if (!categories.some((c) => c.key === '기타')) {
    categories.push({ key: '기타', name: '기타', kind: '지출' }, { key: '기타', name: '기타', kind: '수입' })
  }
  return [
    `today: ${request.today}`,
    `selectedDate: ${request.selectedDate}`,
    `categories (JSON): ${JSON.stringify(categories)}`,
    'Extract the transactions from the image above.',
  ].join('\n')
}

export type OcrErrorCode = 'refusal' | 'max_tokens' | 'parse'

/**
 * Our own failures (refusal, truncated or unparsable output), mapped to an HTTP response. They happen
 * after Claude answered, so they carry the response's usage and model: the call is still billed.
 */
export class OcrError extends Error {
  readonly status: number
  readonly code: OcrErrorCode | null
  readonly usage: TokenUsage | null
  readonly model: string | null
  constructor(status: number, message: string, details: { code?: OcrErrorCode; usage?: TokenUsage | null; model?: string | null } = {}) {
    super(message)
    this.name = 'OcrError'
    this.status = status
    this.code = details.code ?? null
    this.usage = details.usage ?? null
    this.model = details.model ?? null
  }
}

export interface ClaudeOptions {
  model: string
  effort: Effort
  /** Server-side refusal fallback (beta server-side-fallback-2026-07-01, fallbacks: "default"); sent only for models that support it. */
  fallbacks: boolean
  maxTokens: number
}

export function claudeOptionsFrom(config: Pick<AiConfig, 'model' | 'effort' | 'fallbacks' | 'maxTokens'>): ClaudeOptions {
  return { model: config.model, effort: config.effort, fallbacks: config.fallbacks, maxTokens: config.maxTokens }
}

export interface ClaudeExtraction {
  extraction: Extraction
  /** response.model (may differ from the requested model after a server-side fallback). */
  model: string
  usage: TokenUsage
  stopReason: string | null
}

const outputFormat = betaZodOutputFormat(ExtractionSchema)

/**
 * One image → one Claude call. Uses client.beta.messages.create so the server-side refusal fallback
 * can be sent; structured output is requested with output_config.format, and the JSON is parsed only
 * after stop_reason has been checked.
 */
export async function extractWithClaude(
  client: Anthropic,
  image: OcrImageInput,
  request: OcrRequest,
  options: ClaudeOptions,
): Promise<ClaudeExtraction> {
  const base = {
    model: options.model,
    max_tokens: options.maxTokens,
    system: [{ type: 'text' as const, text: SYSTEM_PROMPT, cache_control: { type: 'ephemeral' as const } }],
    messages: [
      {
        role: 'user' as const,
        content: [
          { type: 'image' as const, source: { type: 'base64' as const, media_type: image.mediaType, data: image.data } },
          { type: 'text' as const, text: userText(request) },
        ],
      },
    ],
    output_config: { effort: options.effort, format: outputFormat },
  }

  let response: Anthropic.Beta.BetaMessage
  if (options.fallbacks && MODEL_CATALOG[options.model]?.supportsServerFallback) {
    try {
      response = await client.beta.messages.create({ ...base, betas: ['server-side-fallback-2026-07-01'], fallbacks: 'default' })
    } catch (error) {
      // A beta header the organization is not enabled for is a 400. Retry once without the fallback
      // (a 400 caused by the image itself fails again and is reported normally).
      if (!(error instanceof Anthropic.BadRequestError)) throw error
      console.warn('[ocr] retrying without server-side fallback', error.status, error.requestID ?? '')
      response = await client.beta.messages.create(base)
    }
  } else {
    response = await client.beta.messages.create(base)
  }

  const usage: TokenUsage = response.usage ?? {}
  const billed = { usage, model: response.model }
  if (response.stop_reason === 'refusal') {
    console.warn('[ocr] refusal', response.stop_details?.category ?? null)
    throw new OcrError(422, '이 사진은 AI가 처리하지 못했어요.', { code: 'refusal', ...billed })
  }
  if (response.stop_reason === 'max_tokens') {
    throw new OcrError(502, '내역이 너무 많아 다 읽지 못했어요. 사진을 나눠서 찍어 주세요.', { code: 'max_tokens', ...billed })
  }

  const unreadable = () => new OcrError(502, 'AI 응답을 읽지 못했어요.', { code: 'parse', ...billed })
  const text = response.content.find((b): b is Anthropic.Beta.BetaTextBlock => b.type === 'text')?.text
  if (!text) throw unreadable()
  let json: unknown
  try {
    json = JSON.parse(text)
  } catch {
    throw unreadable()
  }
  const parsed = ExtractionSchema.safeParse(json)
  if (!parsed.success) throw unreadable()
  return { extraction: parsed.data, model: response.model, usage, stopReason: response.stop_reason ?? null }
}

// ---------------------------------------------------------------------------
// Post-processing
// ---------------------------------------------------------------------------

/** Drops non-positive amounts, fixes dates / categories / confidence so the client gets clean rows. */
export function sanitizeExtraction(extraction: Extraction, request: OcrRequest): ExtractedTransaction[] {
  const out: ExtractedTransaction[] = []
  for (const t of extraction.transactions) {
    const amount = Math.round(Math.abs(t.amount))
    if (!Number.isFinite(amount) || amount <= 0 || amount > 1_000_000_000_000) continue
    const kind = t.type === 'income' ? '수입' : '지출'
    const categoryOk = request.categories.some((c) => c.key === t.categoryKey && c.kind === kind)
    const hint = t.paymentHint?.trim() ?? ''
    out.push({
      date: isDayKey(t.date) ? t.date : request.selectedDate,
      amount,
      type: t.type,
      merchant: t.merchant.trim().slice(0, 80),
      categoryKey: categoryOk ? t.categoryKey : '기타',
      paymentHint: hint.length > 0 ? hint.slice(0, 40) : null,
      confidence: Number.isFinite(t.confidence) ? Math.min(1, Math.max(0, t.confidence)) : 0.5,
    })
  }
  return out
}

// ---------------------------------------------------------------------------
// Error mapping
// ---------------------------------------------------------------------------

export const CONFIG_ERROR = '서버 설정 오류(ANTHROPIC_API_KEY)'
export const RETRY_LATER = '잠시 후 다시 시도해 주세요'

/** Maps SDK errors (most specific first) and OcrError to a status + Korean message. Never includes the key. */
export function mapError(error: unknown): { status: number; message: string } {
  if (error instanceof OcrError) return { status: error.status, message: error.message }
  if (error instanceof Anthropic.EnforcedSpendLimitReachedError) {
    return { status: 429, message: '이번 달 AI 사용 한도에 도달했어요.' }
  }
  if (error instanceof Anthropic.RateLimitError) return { status: 429, message: RETRY_LATER }
  if (error instanceof Anthropic.AuthenticationError || error instanceof Anthropic.PermissionDeniedError) {
    return { status: 500, message: CONFIG_ERROR }
  }
  if (error instanceof Anthropic.NotFoundError) return { status: 500, message: '서버 설정 오류(CLAUDE_OCR_MODEL)' }
  if (error instanceof Anthropic.ContentTooLargeError) return { status: 413, message: '사진이 너무 커요. 더 작게 줄여 주세요.' }
  if (error instanceof Anthropic.BadRequestError) return { status: 400, message: '이 사진은 AI가 읽지 못했어요.' }
  if (error instanceof Anthropic.APIConnectionError) return { status: 503, message: `AI 서버에 연결하지 못했어요. ${RETRY_LATER}` }
  if (error instanceof Anthropic.InternalServerError) return { status: 503, message: `AI 서버가 바빠요. ${RETRY_LATER}` }
  if (error instanceof Anthropic.APIError) return { status: 502, message: `AI 요청에 실패했어요. ${RETRY_LATER}` }
  return { status: 500, message: `처리 중 오류가 났어요. ${RETRY_LATER}` }
}

/** Minimal log line: class name, status, request id. No image data, no key. */
function logError(error: unknown): void {
  if (error instanceof Anthropic.APIError) {
    console.warn('[ocr] anthropic error', error.constructor.name, error.status ?? null, error.requestID ?? null)
  } else if (error instanceof OcrError) {
    console.warn('[ocr]', error.status, error.message)
  } else {
    console.warn('[ocr] unexpected error', error instanceof Error ? error.name : typeof error)
  }
}

// ---------------------------------------------------------------------------
// Usage limits and billing rows
// ---------------------------------------------------------------------------

export const USAGE_UNAVAILABLE = 'AI 인식을 잠시 쓸 수 없어요.'
/** 403 when ai_usage_reserve answers consent_required (the user has not agreed to AI reading yet). */
export const CONSENT_REQUIRED = 'AI 인식 동의가 필요해요.'
/** 403 messages for the age / guardian codes of ai_usage_reserve (0005). */
export const AGE_GATE_MESSAGES: Readonly<Record<string, string>> = {
  age_check_required: '만 14세 이상인지 먼저 확인해 주세요.',
  child_inactive: '보호자 동의가 끝나야 쓸 수 있어요.',
  guardian_ai_consent_required: 'AI 영수증 인식은 보호자가 허락해야 쓸 수 있어요.',
}

/** 429 messages for ai_usage_reserve codes. The clients append their own "on-device" sentence. */
export function limitMessage(code: string, limit: number | null): string {
  switch (code) {
    case 'user_daily':
      return `오늘 쓸 수 있는 AI 인식 ${limit ?? ''}장을 다 썼어요. 내일 다시 쓸 수 있어요.`
    case 'user_monthly':
      return `이번 달 AI 인식 ${limit ?? ''}장을 다 썼어요. 다음 달에 다시 쓸 수 있어요.`
    case 'household_daily':
      return `가족이 함께 쓰는 오늘 AI 인식 ${limit ?? ''}장을 다 썼어요.`
    case 'household_monthly':
      return `가족이 함께 쓰는 이번 달 AI 인식 ${limit ?? ''}장을 다 썼어요.`
    case 'user_daily_attempts':
      return '오늘 AI 인식 시도가 너무 많았어요. 내일 다시 시도해 주세요.'
    case 'service_paused':
      return '지금은 AI 인식을 잠시 쉬고 있어요.'
    default:
      return `AI 인식 사용 한도에 도달했어요. ${RETRY_LATER}`
  }
}

/** Short error_code for an ai_usage row. */
export function usageErrorCode(error: unknown): string {
  if (error instanceof OcrError) return error.code ?? 'unknown'
  if (error instanceof Anthropic.APIConnectionTimeoutError) return 'timeout'
  if (error instanceof Anthropic.APIConnectionError) return 'connection'
  if (error instanceof Anthropic.APIError && typeof error.status === 'number') {
    if (error.status === 529) return 'overloaded'
    return error.status >= 500 ? 'api_5xx' : 'api_4xx'
  }
  return 'unknown'
}

export interface BillingContext {
  requestedModel: string
  krwPerUsd: number
  /** Reserved worst case per image (KRW), charged when we cannot know the real cost. */
  reservedCostKrw: number
}

/**
 * ai_usage_finalize row for one image.
 * - success, or a failure after Claude answered (refusal / max_tokens / parse): billable, real cost.
 * - Anthropic status error (4xx / 5xx before generation): not billable, cost 0.
 * - timeout, connection or unexpected error (no usage): billable at the reserved cost, since Claude
 *   may have generated (and charged for) a response we never received.
 */
export function usageRow(id: string, outcome: PromiseSettledResult<ClaudeExtraction>, latencyMs: number, ctx: BillingContext): FinalizeRow {
  const base = { id, krw_per_usd: ctx.krwPerUsd, latency_ms: Math.max(0, Math.round(latencyMs)) }
  const fromUsage = (model: string, usage: TokenUsage) => {
    const usd = costUsd(model, usage)
    return {
      model,
      input_tokens: usage.input_tokens ?? 0,
      output_tokens: usage.output_tokens ?? 0,
      cache_read_tokens: usage.cache_read_input_tokens ?? 0,
      cache_creation_tokens: usage.cache_creation_input_tokens ?? 0,
      cost_usd: usd,
      cost_krw: toKrw(usd, ctx.krwPerUsd),
    }
  }
  const noTokens = { model: ctx.requestedModel, input_tokens: 0, output_tokens: 0, cache_read_tokens: 0, cache_creation_tokens: 0 }

  if (outcome.status === 'fulfilled') {
    return { ...base, status: 'success', billable: true, error_code: null, ...fromUsage(outcome.value.model, outcome.value.usage) }
  }
  const error: unknown = outcome.reason
  const error_code = usageErrorCode(error)
  if (error instanceof OcrError && error.usage) {
    return { ...base, status: 'failed', billable: true, error_code, ...fromUsage(error.model ?? ctx.requestedModel, error.usage) }
  }
  if (error instanceof Anthropic.APIError && !(error instanceof Anthropic.APIConnectionError) && typeof error.status === 'number') {
    return { ...base, status: 'failed', billable: false, error_code, ...noTokens, cost_usd: 0, cost_krw: 0 }
  }
  return {
    ...base,
    status: 'failed',
    billable: true,
    error_code,
    ...noTokens,
    cost_usd: Math.round((ctx.reservedCostKrw / ctx.krwPerUsd) * 1e6) / 1e6,
    cost_krw: ctx.reservedCostKrw,
  }
}

// ---------------------------------------------------------------------------
// HTTP handler
// ---------------------------------------------------------------------------

export interface HandlerDeps {
  /** Returns the user id for a Supabase access token, or null when it is invalid. */
  verifyUser(token: string): Promise<string | null>
  /** Returns null when ANTHROPIC_API_KEY is missing. */
  getClient(): Anthropic | null
  /** Usage ledger; null (or a throw) when SUPABASE_SECRET_KEY / URL are missing → 503, no Claude call. */
  getUsageStore(): UsageStore | null
  /** Per-instance burst limiter (config.burst). */
  rateLimiter: RateLimiter
  config: AiConfig
  /**
   * Set only when PAYMENTS_ENABLED is on (api/ocr.ts): the user's plan (mc_subscription_for_user, 0006).
   * Without it nothing about plans happens (limits and 429 bodies are exactly config's). A throw →
   * 503 usage_unavailable, Claude is not called.
   */
  getPlan?: (userId: string) => Promise<PlanId>
  /** Per-plan limits merged over config.limits when getPlan is set (default DEFAULT_PLAN_LIMITS). */
  planLimits?: PlanLimits
  now?: () => number
  newRequestId?: () => string
}

export function json(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' },
  })
}

const errorBody = (status: number, message: string, extra: { code?: string; limit?: number; plan?: PlanId; upgrade?: boolean } = {}) =>
  json(status, { error: message, ...extra })

/** Monthly image limits a paid plan raises: a free user who hits one is offered the upgrade (429 upgrade: true). */
const UPGRADABLE_CODES: readonly string[] = ['household_monthly', 'user_monthly']

export function bearerToken(header: string | null): string | null {
  const m = header ? /^Bearer\s+(\S+)$/i.exec(header.trim()) : null
  return m ? m[1] : null
}

/** How long the handler waits for ai_usage_finalize before answering anyway. */
export const FINALIZE_TIMEOUT_MS = 4000

function withTimeout<T>(promise: Promise<T>, ms: number, message: string): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error(message)), ms)
  })
  return Promise.race([promise, timeout]).finally(() => clearTimeout(timer))
}

export function createOcrHandler(deps: HandlerDeps): (request: Request) => Promise<Response> {
  const now = deps.now ?? Date.now
  const newRequestId = deps.newRequestId ?? randomUUID
  const options = claudeOptionsFrom(deps.config)

  return async (request) => {
    if (request.method !== 'POST') {
      return new Response(JSON.stringify({ error: 'POST만 지원해요.' }), {
        status: 405,
        headers: { 'Content-Type': 'application/json; charset=utf-8', Allow: 'POST' },
      })
    }

    const token = bearerToken(request.headers.get('authorization'))
    if (!token) return errorBody(401, '로그인이 필요해요.')
    let userId: string | null
    try {
      userId = await deps.verifyUser(token)
    } catch {
      return errorBody(503, `로그인 확인에 실패했어요. ${RETRY_LATER}`)
    }
    if (!userId) return errorBody(401, '로그인이 만료됐어요. 다시 로그인해 주세요.')

    let body: unknown
    try {
      body = await request.json()
    } catch {
      return errorBody(400, '요청 형식이 올바르지 않아요.')
    }
    const validation = validateOcrRequest(body)
    if (!validation.ok) return errorBody(validation.status, validation.message)

    if (!deps.rateLimiter.hit(userId)) return errorBody(429, `요청이 너무 많아요. ${RETRY_LATER}`)
    if (deps.config.disabled) return errorBody(429, limitMessage('service_paused', null), { code: 'service_paused' })

    const client = deps.getClient()
    if (!client) {
      console.warn('[ocr] ANTHROPIC_API_KEY is not set')
      return errorBody(500, CONFIG_ERROR)
    }

    const req = validation.value
    const billing: BillingContext = {
      requestedModel: options.model,
      krwPerUsd: deps.config.krwPerUsd,
      reservedCostKrw: worstCaseCostKrw(options.model, options.maxTokens, deps.config.krwPerUsd),
    }

    // Reserve one ai_usage row per image before calling Claude. No ledger → no AI call.
    let store: UsageStore | null
    let ids: string[]
    try {
      store = deps.getUsageStore()
      if (!store) {
        console.warn('[ocr] usage store is not configured (SUPABASE_SECRET_KEY)')
        return errorBody(503, USAGE_UNAVAILABLE, { code: 'usage_unavailable' })
      }
      let plan: PlanId | null = null
      if (deps.getPlan) {
        try {
          plan = await deps.getPlan(userId)
        } catch (error) {
          console.warn('[ocr] plan lookup failed', error instanceof Error ? error.message : typeof error)
          return errorBody(503, USAGE_UNAVAILABLE, { code: 'usage_unavailable' })
        }
      }
      const limits = plan ? effectiveLimits(deps.config.limits, plan, deps.planLimits) : deps.config.limits
      const reserved = await store.reserve({
        userId,
        feature: 'receipt_ocr',
        images: req.images.length,
        requestedModel: options.model,
        reservedCostKrw: billing.reservedCostKrw,
        limits: {
          ...limits,
          requireConsent: deps.config.consentRequired,
          consentMinVersion: deps.config.consentMinVersion,
          requireAgeCheck: deps.config.ageCheckRequired,
        },
        requestId: newRequestId(),
      })
      if (!reserved.ok && reserved.code === 'consent_required') {
        return errorBody(403, CONSENT_REQUIRED, { code: 'consent_required' })
      }
      if (!reserved.ok && Object.hasOwn(AGE_GATE_MESSAGES, reserved.code)) {
        return errorBody(403, AGE_GATE_MESSAGES[reserved.code], { code: reserved.code })
      }
      if (!reserved.ok) {
        return errorBody(429, limitMessage(reserved.code, reserved.limit), {
          code: reserved.code,
          ...(reserved.limit !== null ? { limit: reserved.limit } : {}),
          ...(plan === 'free' && UPGRADABLE_CODES.includes(reserved.code) ? { plan: 'free' as const, upgrade: true } : {}),
        })
      }
      ids = reserved.ids
    } catch (error) {
      console.warn('[ocr] usage reserve failed', error instanceof Error ? error.message : typeof error)
      return errorBody(503, USAGE_UNAVAILABLE, { code: 'usage_unavailable' })
    }

    const latencies: number[] = []
    const settled = await Promise.allSettled(
      req.images.map(async (image, i) => {
        const started = now()
        try {
          return await extractWithClaude(client, image, req, options)
        } finally {
          latencies[i] = now() - started
        }
      }),
    )

    try {
      // Bounded wait: a stuck finalize must not keep a finished result from the user (rows stay pending
      // and keep counting, which is the conservative side).
      await withTimeout(
        store.finalize(settled.map((outcome, i) => usageRow(ids[i], outcome, latencies[i] ?? 0, billing))),
        FINALIZE_TIMEOUT_MS,
        'ai_usage_finalize timed out',
      )
    } catch (error) {
      console.warn('[ocr] usage finalize failed', error instanceof Error ? error.message : typeof error)
    }

    const failure = settled.find((s): s is PromiseRejectedResult => s.status === 'rejected')
    if (failure) {
      logError(failure.reason)
      const mapped = mapError(failure.reason)
      return errorBody(mapped.status, mapped.message)
    }
    const outputs = settled.map((s) => (s as PromiseFulfilledResult<ClaudeExtraction>).value)
    const results: OcrImageResult[] = outputs.map((o, imageIndex) => ({
      imageIndex,
      imageKind: o.extraction.imageKind,
      transactions: sanitizeExtraction(o.extraction, req),
    }))
    const response: OcrResponse = { results, model: outputs[0]?.model ?? options.model }
    return json(200, response)
  }
}
