// AI usage ledger (supabase/migrations/0003_ai_usage.sql): reserve before calling Claude, finalize after.
// This is the ONLY place that uses SUPABASE_SECRET_KEY (sb_secret_…, server only, never a VITE_ variable),
// and only for the two RPCs below, which are executable by service_role only.

import { createClient } from '@supabase/supabase-js'
import type { AiLimits } from './aiConfig.js'

export interface ReserveArgs {
  userId: string
  feature: 'receipt_ocr'
  images: number
  requestedModel: string
  /** Worst-case cost reserved PER IMAGE (KRW). */
  reservedCostKrw: number
  limits: AiLimits
  /** uuid shared by all rows of one request. */
  requestId: string
}

export type ReserveResult =
  | { ok: true; ids: string[]; householdId: string | null; usageDay: string | null }
  | { ok: false; code: string; limit: number | null; used: number | null }

export interface FinalizeRow {
  id: string
  status: 'success' | 'failed'
  billable: boolean
  model: string
  input_tokens: number
  output_tokens: number
  cache_read_tokens: number
  cache_creation_tokens: number
  cost_usd: number
  cost_krw: number
  krw_per_usd: number
  latency_ms: number
  error_code: string | null
}

export interface UsageStore {
  reserve(args: ReserveArgs): Promise<ReserveResult>
  /** Only pending rows are updated; calling it twice is harmless. */
  finalize(rows: FinalizeRow[]): Promise<void>
}

/** The part of a Supabase client this file needs (lets tests pass a fake). */
export interface RpcClient {
  rpc(fn: string, args: Record<string, unknown>): PromiseLike<{ data: unknown; error: unknown }>
}

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)
const numOrNull = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : typeof v === 'string' && v.trim() !== '' && Number.isFinite(Number(v)) ? Number(v) : null)
const strOrNull = (v: unknown): string | null => (typeof v === 'string' ? v : null)

/** Errors carry only the RPC name: never the key, the URL or the database message. */
class UsageStoreError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'UsageStoreError'
  }
}

/**
 * Only the PostgREST / Postgres error code (e.g. PGRST202 = function missing, i.e. 0003 not applied;
 * 42501 = permission denied; PGRST301 = bad key) so deploy problems can be told apart in the logs.
 * Never the message, key or URL.
 */
function errorCode(error: unknown): string {
  const code = isRecord(error) && typeof error.code === 'string' ? error.code : ''
  return /^[A-Za-z0-9_]{1,16}$/.test(code) ? ` (code ${code})` : ''
}

export function createUsageStore(client: RpcClient): UsageStore {
  return {
    async reserve(args) {
      const { data, error } = await client.rpc('ai_usage_reserve', {
        p_user_id: args.userId,
        p_feature: args.feature,
        p_images: args.images,
        p_requested_model: args.requestedModel,
        p_reserved_cost_krw: args.reservedCostKrw,
        p_limits: args.limits,
        p_request_id: args.requestId,
      })
      if (error) throw new UsageStoreError(`ai_usage_reserve failed${errorCode(error)}`)
      if (!isRecord(data)) throw new UsageStoreError('ai_usage_reserve returned an unexpected shape')
      if (data.ok === true) {
        const ids = data.ids
        if (!Array.isArray(ids) || ids.length !== args.images || !ids.every((id) => typeof id === 'string')) {
          throw new UsageStoreError('ai_usage_reserve returned unexpected ids')
        }
        return { ok: true, ids: ids as string[], householdId: strOrNull(data.household_id), usageDay: strOrNull(data.usage_day) }
      }
      if (data.ok === false && typeof data.code === 'string') {
        return { ok: false, code: data.code, limit: numOrNull(data.limit), used: numOrNull(data.used) }
      }
      throw new UsageStoreError('ai_usage_reserve returned an unexpected shape')
    },
    async finalize(rows) {
      if (rows.length === 0) return
      const { error } = await client.rpc('ai_usage_finalize', { p_rows: rows })
      if (error) throw new UsageStoreError(`ai_usage_finalize failed${errorCode(error)}`)
    },
  }
}

/**
 * Store backed by the service-role key, or null when SUPABASE_URL (or VITE_SUPABASE_URL) or
 * SUPABASE_SECRET_KEY is missing. Never throws (a malformed URL also gives null).
 */
export function createUsageStoreFromEnv(env: Record<string, string | undefined> = process.env): UsageStore | null {
  const url = env.SUPABASE_URL?.trim() || env.VITE_SUPABASE_URL?.trim() || ''
  const key = env.SUPABASE_SECRET_KEY?.trim() || ''
  if (!url || !key) return null
  try {
    const client = createClient(url, key, {
      auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    })
    return createUsageStore(client as unknown as RpcClient)
  } catch {
    console.warn('[ocr] could not create the usage store client')
    return null
  }
}
