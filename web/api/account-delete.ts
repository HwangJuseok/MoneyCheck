// POST /api/account-delete — Vercel Node function. Deletes the signed-in user's account and data.
// Body: { confirm: '계정 삭제', apple?: { client: 'ios', authorizationCode } | { client: 'web', refreshToken } }
// Logic and tests live in ./_lib (not deployed as functions).
//
// Env (server only, Vercel → Settings → Environment Variables):
//   SUPABASE_URL               (falls back to VITE_SUPABASE_URL)
//   SUPABASE_PUBLISHABLE_KEY   (falls back to VITE_SUPABASE_ANON_KEY) — verifies the user's token
//   SUPABASE_SECRET_KEY        sb_secret_… — required (mc_delete_account_data, auth.admin.deleteUser).
//                              Without it every request gets 503 delete_unavailable.
//   APPLE_TEAM_ID, APPLE_KEY_ID, APPLE_PRIVATE_KEY, APPLE_CLIENT_ID_IOS, APPLE_CLIENT_ID_WEB
//                              optional, Sign in with Apple revocation (see ./_lib/appleAuth.ts)

import { createClient } from '@supabase/supabase-js'
import { ACCOUNT_DELETE_RATE_LIMIT, createAccountDeleteHandler, type AdminClient } from './_lib/accountDelete.js'
import { revokeForDeletion } from './_lib/appleAuth.js'
import { createRateLimiter } from './_lib/ocrCore.js'
import { createServiceClientFromEnv } from './_lib/serviceClient.js'

const env = (name: string): string => process.env[name]?.trim() ?? ''

const supabaseUrl = env('SUPABASE_URL') || env('VITE_SUPABASE_URL')
const supabaseKey = env('SUPABASE_PUBLISHABLE_KEY') || env('VITE_SUPABASE_ANON_KEY')

const supabase =
  supabaseUrl && supabaseKey
    ? createClient(supabaseUrl, supabaseKey, {
        auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
      })
    : null

// Created on first use so a missing / malformed env never breaks loading this module.
let serviceClient: AdminClient | null | undefined

const handler = createAccountDeleteHandler({
  async verifyUser(token) {
    if (!supabase) throw new Error('Supabase env missing')
    const { data, error } = await supabase.auth.getUser(token)
    if (error || !data.user) return null
    const meta = data.user.app_metadata ?? {}
    const raw: unknown = Array.isArray(meta.providers) ? meta.providers : [meta.provider]
    const providers = (raw as unknown[]).filter((p): p is string => typeof p === 'string')
    return { id: data.user.id, providers }
  },
  getServiceClient() {
    if (serviceClient === undefined) serviceClient = createServiceClientFromEnv(process.env) as unknown as AdminClient | null
    return serviceClient
  },
  revokeApple: (apple) => revokeForDeletion(apple, process.env, fetch),
  rateLimiter: createRateLimiter(ACCOUNT_DELETE_RATE_LIMIT.requests, ACCOUNT_DELETE_RATE_LIMIT.windowMs),
})

export function POST(request: Request): Promise<Response> {
  return handler(request)
}
