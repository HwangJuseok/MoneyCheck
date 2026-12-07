// Server-side receipt / transaction-list extraction with Claude (vision + structured outputs).
// Used by api/ocr.ts (Vercel Node function). Files under api/_lib are not deployed as functions.
// Nothing under web/src may import this file or @anthropic-ai/sdk: the API key stays on the server.

import Anthropic from '@anthropic-ai/sdk'
import { betaZodOutputFormat } from '@anthropic-ai/sdk/helpers/beta/zod'
import { z } from 'zod'

// ---------------------------------------------------------------------------
// Request validation
// ---------------------------------------------------------------------------

export const MAX_IMAGES_PER_REQUEST = 5
/** Per image, after base64 decoding. Vercel's request body limit (~4.5 MB) is the real ceiling. */
export const MAX_IMAGE_BYTES = 4.5 * 1024 * 1024
export const MAX_TOTAL_IMAGE_BYTES = 4.5 * 1024 * 1024
export const MAX_CATEGORIES = 200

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

/** Our own failures (refusal, truncated or unparsable output), mapped to an HTTP response. */
export class OcrError extends Error {
  readonly status: number
  constructor(status: number, message: string) {
    super(message)
    this.name = 'OcrError'
    this.status = status
  }
}

export type Effort = 'low' | 'medium' | 'high' | 'xhigh' | 'max'
const EFFORTS: readonly Effort[] = ['low', 'medium', 'high', 'xhigh', 'max']

export function parseEffort(value: string | undefined): Effort {
  const v = value?.trim().toLowerCase()
  return v && (EFFORTS as readonly string[]).includes(v) ? (v as Effort) : 'medium'
}

export interface ClaudeOptions {
  model: string
  effort: Effort
  /** Server-side refusal fallback (beta server-side-fallback-2026-07-01, fallbacks: "default"). */
  fallbacks: boolean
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
): Promise<{ extraction: Extraction; model: string }> {
  const base = {
    model: options.model,
    max_tokens: 16000,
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
  if (options.fallbacks) {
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

  if (response.stop_reason === 'refusal') {
    console.warn('[ocr] refusal', response.stop_details?.category ?? null)
    throw new OcrError(422, '이 사진은 AI가 처리하지 못했어요.')
  }
  if (response.stop_reason === 'max_tokens') {
    throw new OcrError(502, '내역이 너무 많아 다 읽지 못했어요. 사진을 나눠서 찍어 주세요.')
  }

  const text = response.content.find((b): b is Anthropic.Beta.BetaTextBlock => b.type === 'text')?.text
  if (!text) throw new OcrError(502, 'AI 응답을 읽지 못했어요.')
  let json: unknown
  try {
    json = JSON.parse(text)
  } catch {
    throw new OcrError(502, 'AI 응답을 읽지 못했어요.')
  }
  const parsed = ExtractionSchema.safeParse(json)
  if (!parsed.success) throw new OcrError(502, 'AI 응답을 읽지 못했어요.')
  return { extraction: parsed.data, model: response.model }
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
    return { status: 429, message: '이번 달 AI 사용 한도에 도달했어요. 기기 안에서 인식할게요.' }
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
// HTTP handler
// ---------------------------------------------------------------------------

export interface HandlerDeps {
  /** Returns the user id for a Supabase access token, or null when it is invalid. */
  verifyUser(token: string): Promise<string | null>
  /** Returns null when ANTHROPIC_API_KEY is missing. */
  getClient(): Anthropic | null
  rateLimiter: RateLimiter
  options: ClaudeOptions
}

export function json(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' },
  })
}

const errorBody = (status: number, message: string) => json(status, { error: message })

export function bearerToken(header: string | null): string | null {
  const m = header ? /^Bearer\s+(\S+)$/i.exec(header.trim()) : null
  return m ? m[1] : null
}

export function createOcrHandler(deps: HandlerDeps): (request: Request) => Promise<Response> {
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

    const client = deps.getClient()
    if (!client) {
      console.warn('[ocr] ANTHROPIC_API_KEY is not set')
      return errorBody(500, CONFIG_ERROR)
    }
    if (!deps.rateLimiter.hit(userId)) return errorBody(429, `요청이 너무 많아요. ${RETRY_LATER}`)

    const req = validation.value
    try {
      const outputs = await Promise.all(req.images.map((image) => extractWithClaude(client, image, req, deps.options)))
      const results: OcrImageResult[] = outputs.map((o, imageIndex) => ({
        imageIndex,
        imageKind: o.extraction.imageKind,
        transactions: sanitizeExtraction(o.extraction, req),
      }))
      const response: OcrResponse = { results, model: outputs[0]?.model ?? deps.options.model }
      return json(200, response)
    } catch (error) {
      logError(error)
      const mapped = mapError(error)
      return errorBody(mapped.status, mapped.message)
    }
  }
}
