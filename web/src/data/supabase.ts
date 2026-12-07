import { createClient, type SupabaseClient } from '@supabase/supabase-js'

const url = import.meta.env.VITE_SUPABASE_URL?.trim() ?? ''
const key = import.meta.env.VITE_SUPABASE_ANON_KEY?.trim() ?? ''

/** True when both env vars are set (key may be a legacy anon JWT or an sb_publishable_ key). */
export const isConfigured = url.length > 0 && key.length > 0

let client: SupabaseClient | null = null

/** The shared Supabase client. Throws when the env vars are missing; check isConfigured first. */
export function getSupabase(): SupabaseClient {
  if (!isConfigured) throw new Error('Supabase is not configured (VITE_SUPABASE_URL / VITE_SUPABASE_ANON_KEY)')
  client ??= createClient(url, key, {
    auth: {
      flowType: 'pkce',
      detectSessionInUrl: true,
      persistSession: true,
      autoRefreshToken: true,
    },
  })
  return client
}
