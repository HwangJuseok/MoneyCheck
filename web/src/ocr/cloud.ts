// AI receipt reading through the server (POST /api/ocr → Claude). The image is downscaled to JPEG here,
// sent with the Supabase access token, and the answer is mapped to OCR import items. On any failure the
// caller falls back to the on-device Tesseract pipeline (./pipeline).
// The Anthropic SDK and API key live only on the server (web/api); never import them here.

import {
  availableCategories,
  dayKey,
  isDayKey,
  newId,
  sortedPaymentSources,
  type CategoryDef,
  type PaymentSource,
  type TransactionType,
} from '../domain'
import type { OcrItem } from '../screens/OcrImport.logic'
import { decodeImage } from './preprocess'

export const CLOUD_ENDPOINT = '/api/ocr'
export const CLOUD_MAX_LONG_SIDE = 1600
export const CLOUD_JPEG_QUALITY = 0.82
/** Re-encode at a lower quality above this many bytes (Vercel's body limit is ~4.5 MB, base64 adds a third). */
const MAX_JPEG_BYTES = 3_000_000
/** The function may run up to 60 s (vercel.json); give up a little later. */
const REQUEST_TIMEOUT_MS = 70_000

// ---------------------------------------------------------------------------
// Wire types (mirror web/api/_lib/ocrCore.ts)
// ---------------------------------------------------------------------------

export interface CloudCategory {
  key: string
  name: string
  kind: '지출' | '수입'
}

export interface CloudImage {
  mediaType: 'image/jpeg' | 'image/png' | 'image/webp'
  data: string
}

export interface CloudRequestBody {
  images: CloudImage[]
  today: string
  selectedDate: string
  categories: CloudCategory[]
}

export interface CloudTransaction {
  date: string
  amount: number
  type: 'expense' | 'income'
  merchant: string
  categoryKey: string
  paymentHint: string | null
  confidence: number
}

export interface CloudImageResult {
  imageIndex: number
  imageKind: 'receipt' | 'card_app' | 'budget_app' | 'other'
  transactions: CloudTransaction[]
}

export interface CloudResponse {
  results: CloudImageResult[]
  model: string
}

/** Any failure of the cloud path; the caller falls back to on-device OCR. */
export class CloudOcrError extends Error {
  /** HTTP status, or null for network / timeout / encoding errors. */
  readonly status: number | null
  /** Server `code` (e.g. 'user_daily', 'service_paused', 'usage_unavailable'), when the body had one. */
  readonly code: string | null
  /**
   * The 429 body said `upgrade: true` (free plan hit its monthly limit; only when the server's
   * PAYMENTS_ENABLED is on, docs/SUBSCRIPTION_PLAN.md §1-2).
   */
  readonly upgrade: boolean
  constructor(message: string, status: number | null = null, code: string | null = null, upgrade = false) {
    super(message)
    this.name = 'CloudOcrError'
    this.status = status
    this.code = code
    this.upgrade = upgrade
  }
}

/** /api/ocr answered 429 with `upgrade: true`: the caller may offer the 요금제 page (flag permitting). */
export function isUpgradeError(error: unknown): boolean {
  return error instanceof CloudOcrError && error.status === 429 && error.upgrade
}

/** Generic notice when the cloud path failed and the photos were read on the device instead. */
export const CLOUD_FALLBACK = 'AI 인식에 실패해 기기 안에서 인식했어요'

/** Notice when the server refused cloud reading because the AI consent is missing (HTTP 403 consent_required). */
export const CONSENT_REQUIRED_NOTICE = 'AI 인식 동의가 필요해요. 기기 안에서 인식했어요.'

/** /api/ocr answered 403 consent_required: the caller marks the consent as not granted. */
export function isConsentRequiredError(error: unknown): boolean {
  return error instanceof CloudOcrError && error.status === 403 && error.code === 'consent_required'
}

/** 403 codes of the age check / child accounts (docs/CHILD_CONSENT_PLAN.md §2): the server sentence is shown. */
export const AGE_CHECK_OCR_CODES: readonly string[] = ['age_check_required', 'child_inactive', 'guardian_ai_consent_required']

/** Server sentence + " 기기 안에서 인식했어요.", or null when the message is empty / just "HTTP 429". */
function withDeviceSuffix(message: string): string | null {
  const sentence = message.trim()
  if (sentence.length === 0 || /^HTTP \d+$/.test(sentence)) return null
  return `${/[.!?。]$/.test(sentence) ? sentence : `${sentence}.`} 기기 안에서 인식했어요.`
}

/**
 * Notice after falling back to on-device OCR. A usage limit (HTTP 429) or an age-check / child refusal
 * (403 age_check_required / child_inactive / guardian_ai_consent_required) shows the server's sentence
 * (e.g. "오늘 쓸 수 있는 AI 인식 20장을 다 썼어요.") followed by "기기 안에서 인식했어요."; a missing
 * AI consent (403 consent_required) shows CONSENT_REQUIRED_NOTICE; anything else keeps the generic text.
 */
export function cloudFallbackNotice(error: unknown): string {
  if (isConsentRequiredError(error)) return CONSENT_REQUIRED_NOTICE
  if (error instanceof CloudOcrError) {
    const serverSentence =
      error.status === 429 || (error.status === 403 && error.code != null && AGE_CHECK_OCR_CODES.includes(error.code))
    if (serverSentence) return withDeviceSuffix(error.message) ?? CLOUD_FALLBACK
  }
  return CLOUD_FALLBACK
}

// ---------------------------------------------------------------------------
// Pure helpers
// ---------------------------------------------------------------------------

/** Target size so the long side is at most `maxLongSide` (never upscales). */
export function scaledSize(width: number, height: number, maxLongSide = CLOUD_MAX_LONG_SIDE): { width: number; height: number } {
  if (!(width > 0) || !(height > 0)) return { width: 1, height: 1 }
  const scale = Math.min(1, maxLongSide / Math.max(width, height))
  return { width: Math.max(1, Math.round(width * scale)), height: Math.max(1, Math.round(height * scale)) }
}

/** Built-in + custom categories for both kinds, as the server expects them. */
export function cloudCategories(customDefs: readonly CategoryDef[]): CloudCategory[] {
  const expense = availableCategories('지출', customDefs).map((c) => ({ key: c.key, name: c.name, kind: '지출' as const }))
  const income = availableCategories('수입', customDefs).map((c) => ({ key: c.key, name: c.name, kind: '수입' as const }))
  return [...expense, ...income]
}

const normalize = (s: string) => s.toLowerCase().replace(/\s+/g, '')

/**
 * Payment source whose name matches the hint (case / space-insensitive, either contains the other).
 * Ambiguous matches prefer names contained in the hint, then the longest name; a tie returns null.
 */
export function matchPaymentSource(hint: string | null | undefined, sources: readonly PaymentSource[]): string | null {
  const h = normalize(hint ?? '')
  if (h.length === 0) return null
  const candidates = sortedPaymentSources(sources)
    .map((s) => ({ id: s.id.toLowerCase(), name: normalize(s.name) }))
    .filter((s) => s.name.length > 0 && (h.includes(s.name) || s.name.includes(h)))
  if (candidates.length <= 1) return candidates[0]?.id ?? null
  const inHint = candidates.filter((s) => h.includes(s.name))
  const pool = inHint.length > 0 ? inHint : candidates
  const longest = Math.max(...pool.map((s) => s.name.length))
  const best = pool.filter((s) => s.name.length === longest)
  return best.length === 1 ? best[0].id : null
}

export interface MapContext {
  customDefs: readonly CategoryDef[]
  sources: readonly PaymentSource[]
  /** Used when no payment hint matches (existing default payment source logic). */
  defaultSourceId: string | null
  /** Used when the date is missing or malformed. */
  selectedDate: Date
}

/** Server results → OCR import items (validated again: categories, dates, amounts). */
export function itemsFromCloud(results: readonly CloudImageResult[], ctx: MapContext): OcrItem[] {
  const keys: Record<'수입' | '지출', Set<string>> = {
    수입: new Set(availableCategories('수입', ctx.customDefs).map((c) => c.key)),
    지출: new Set(availableCategories('지출', ctx.customDefs).map((c) => c.key)),
  }
  const fallbackDate = dayKey(ctx.selectedDate)
  const items: OcrItem[] = []
  for (const result of [...results].sort((a, b) => a.imageIndex - b.imageIndex)) {
    for (const t of result.transactions) {
      const amount = Math.round(Number(t.amount))
      if (!Number.isFinite(amount) || amount <= 0) continue
      const type: TransactionType = t.type === 'income' ? '수입' : '지출'
      const category = keys[type].has(t.categoryKey) ? t.categoryKey : '기타'
      items.push({
        id: newId(),
        date: typeof t.date === 'string' && isDayKey(t.date) ? t.date : fallbackDate,
        type,
        amount,
        category,
        memo: (t.merchant ?? '').trim().slice(0, 80),
        selected: true,
        paymentSourceId: matchPaymentSource(t.paymentHint, ctx.sources) ?? ctx.defaultSourceId,
      })
    }
  }
  return items
}

function isCloudResponse(value: unknown): value is CloudResponse {
  if (typeof value !== 'object' || value === null) return false
  const results = (value as { results?: unknown }).results
  return (
    Array.isArray(results) &&
    results.every((r) => typeof r === 'object' && r !== null && Array.isArray((r as { transactions?: unknown }).transactions))
  )
}

// ---------------------------------------------------------------------------
// Browser side effects
// ---------------------------------------------------------------------------

function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => {
      const url = String(reader.result)
      resolve(url.slice(url.indexOf(',') + 1))
    }
    reader.onerror = () => reject(reader.error ?? new Error('read failed'))
    reader.readAsDataURL(blob)
  })
}

async function encodeJpeg(source: ImageBitmap | HTMLImageElement, width: number, height: number, quality: number): Promise<Blob> {
  if (typeof OffscreenCanvas !== 'undefined') {
    const canvas = new OffscreenCanvas(width, height)
    const ctx = canvas.getContext('2d')
    if (!ctx) throw new CloudOcrError('canvas unavailable')
    ctx.fillStyle = '#fff'
    ctx.fillRect(0, 0, width, height)
    ctx.drawImage(source, 0, 0, width, height)
    return canvas.convertToBlob({ type: 'image/jpeg', quality })
  }
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new CloudOcrError('canvas unavailable')
  ctx.fillStyle = '#fff'
  ctx.fillRect(0, 0, width, height)
  ctx.drawImage(source, 0, 0, width, height)
  return new Promise((resolve, reject) =>
    canvas.toBlob((b) => (b ? resolve(b) : reject(new CloudOcrError('encode failed'))), 'image/jpeg', quality),
  )
}

/** Decodes (EXIF orientation applied), downscales to 1600 px long side, encodes JPEG q0.82 → base64. */
export async function encodeImageForCloud(file: Blob): Promise<CloudImage> {
  const source = await decodeImage(file)
  try {
    const sw = 'naturalWidth' in source ? source.naturalWidth : source.width
    const sh = 'naturalHeight' in source ? source.naturalHeight : source.height
    const { width, height } = scaledSize(sw, sh)
    let blob = await encodeJpeg(source, width, height, CLOUD_JPEG_QUALITY)
    if (blob.size > MAX_JPEG_BYTES) blob = await encodeJpeg(source, width, height, 0.6)
    return { mediaType: 'image/jpeg', data: await blobToBase64(blob) }
  } finally {
    if ('close' in source) source.close()
  }
}

/** One POST /api/ocr. Throws CloudOcrError on any non-2xx, network error, timeout or malformed body. */
export async function requestCloudOcr(body: CloudRequestBody, token: string, fetchImpl: typeof fetch = fetch): Promise<CloudResponse> {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS)
  let res: Response
  try {
    res = await fetchImpl(CLOUD_ENDPOINT, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify(body),
      signal: controller.signal,
    })
  } catch {
    throw new CloudOcrError('network')
  } finally {
    clearTimeout(timer)
  }
  let payload: unknown = null
  try {
    payload = await res.json()
  } catch {
    // 404 from a static host, HTML error pages…
  }
  if (!res.ok) {
    const fields = (payload ?? {}) as { error?: unknown; code?: unknown; upgrade?: unknown }
    const message = typeof fields.error === 'string' ? fields.error : `HTTP ${res.status}`
    const code = typeof fields.code === 'string' ? fields.code : null
    throw new CloudOcrError(message, res.status, code, res.status === 429 && fields.upgrade === true)
  }
  if (!isCloudResponse(payload)) throw new CloudOcrError('malformed response', res.status)
  return payload
}

export interface CloudRunContext extends MapContext {
  today: Date
  getToken: () => Promise<string | null>
  fetchImpl?: typeof fetch
}

/** Reads one photo through the server (one request per image keeps each body well under 4.5 MB). */
export async function analyzeWithCloud(file: Blob, ctx: CloudRunContext): Promise<OcrItem[]> {
  const token = await ctx.getToken()
  if (!token) throw new CloudOcrError('signed out', 401)
  let image: CloudImage
  try {
    image = await encodeImageForCloud(file)
  } catch (error) {
    throw error instanceof CloudOcrError ? error : new CloudOcrError('encode failed')
  }
  const response = await requestCloudOcr(
    { images: [image], today: dayKey(ctx.today), selectedDate: dayKey(ctx.selectedDate), categories: cloudCategories(ctx.customDefs) },
    token,
    ctx.fetchImpl,
  )
  return itemsFromCloud(response.results, ctx)
}
