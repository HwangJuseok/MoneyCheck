// The one place that builds the service-role Supabase client (SUPABASE_SECRET_KEY = sb_secret_…).
// Server only: never a VITE_ variable, never imported by web/src. Used by the AI usage ledger
// (usageStore.ts) and account deletion (accountDelete.ts).

import { createClient, type SupabaseClient } from '@supabase/supabase-js'

type Env = Record<string, string | undefined>

/**
 * Service-role client from SUPABASE_URL (falls back to VITE_SUPABASE_URL) + SUPABASE_SECRET_KEY,
 * or null when either is missing or the URL is malformed. Never throws and never logs the URL or key.
 */
export function createServiceClientFromEnv(env: Env = process.env): SupabaseClient | null {
  const url = env.SUPABASE_URL?.trim() || env.VITE_SUPABASE_URL?.trim() || ''
  const key = env.SUPABASE_SECRET_KEY?.trim() || ''
  if (!url || !key) return null
  try {
    return createClient(url, key, {
      auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    })
  } catch {
    console.warn('[service-client] could not create the service-role client')
    return null
  }
}
