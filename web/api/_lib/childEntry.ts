// Real dependencies shared by the four child-consent entry files (api/child-*.ts).
// Created lazily so a missing / malformed env never breaks loading a function module.

import { createClient, type SupabaseClient } from '@supabase/supabase-js'
import { DEFAULT_APP_BASE_URL, normalizeBaseUrl, type ChildAdminClient, type ChildUser } from './childConsent.js'
import { createNotifierFromEnv, type Notifier } from './notifier.js'
import { createServiceClientFromEnv } from './serviceClient.js'

const env = (name: string): string => process.env[name]?.trim() ?? ''

let publicClient: SupabaseClient | null | undefined
let serviceClient: ChildAdminClient | null | undefined
let notifier: Notifier | undefined

/** Publishable-key client, only for auth.getUser (same as api/account-delete.ts). */
function getPublicClient(): SupabaseClient | null {
  if (publicClient === undefined) {
    const url = env('SUPABASE_URL') || env('VITE_SUPABASE_URL')
    const key = env('SUPABASE_PUBLISHABLE_KEY') || env('VITE_SUPABASE_ANON_KEY')
    publicClient =
      url && key
        ? createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false } })
        : null
  }
  return publicClient
}

export async function verifyChildUser(token: string): Promise<ChildUser | null> {
  const client = getPublicClient()
  if (!client) throw new Error('Supabase env missing')
  const { data, error } = await client.auth.getUser(token)
  if (error || !data.user) return null
  const meta: Record<string, unknown> = data.user.user_metadata ?? {}
  const name = typeof meta.full_name === 'string' ? meta.full_name : typeof meta.name === 'string' ? meta.name : ''
  return { id: data.user.id, email: data.user.email || null, fullName: name.trim().slice(0, 100) || null }
}

export function getChildServiceClient(): ChildAdminClient | null {
  if (serviceClient === undefined) serviceClient = createServiceClientFromEnv(process.env) as unknown as ChildAdminClient | null
  return serviceClient
}

export function getNotifier(): Notifier {
  if (!notifier) notifier = createNotifierFromEnv(process.env, fetch)
  return notifier
}

/** Lazy wrapper so the env is read on first send, not at module load. */
export const lazyNotifier: Notifier = { send: (message) => getNotifier().send(message) }

export const appBaseUrl = (): string => normalizeBaseUrl(env('APP_BASE_URL') || DEFAULT_APP_BASE_URL)
