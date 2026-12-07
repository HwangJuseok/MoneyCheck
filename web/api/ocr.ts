// POST /api/ocr — Vercel Node function. Reads receipts / card-app / budgeting-app screenshots with Claude
// and returns the individual transactions. Logic and tests live in ./_lib (not deployed as functions).
//
// Env (server only, set in Vercel → Settings → Environment Variables):
//   ANTHROPIC_API_KEY          required, read by the SDK. Never put it in a VITE_ variable or the iOS app.
//   SUPABASE_URL               (falls back to VITE_SUPABASE_URL)
//   SUPABASE_PUBLISHABLE_KEY   (falls back to VITE_SUPABASE_ANON_KEY)
//   CLAUDE_OCR_MODEL           default claude-opus-5-5
//   CLAUDE_OCR_EFFORT          low | medium | high | xhigh | max, default medium
//   CLAUDE_OCR_FALLBACKS       "off" disables the server-side refusal fallback
//
// Local dev: `npm run dev` (Vite) does not serve /api. Use `vercel dev` in web/ to run it locally;
// otherwise the web client gets a 404 here and falls back to on-device OCR.

import Anthropic from '@anthropic-ai/sdk'
import { createClient } from '@supabase/supabase-js'
import { createOcrHandler, createRateLimiter, parseEffort } from './_lib/ocrCore.js'

const env = (name: string): string => process.env[name]?.trim() ?? ''

const supabaseUrl = env('SUPABASE_URL') || env('VITE_SUPABASE_URL')
const supabaseKey = env('SUPABASE_PUBLISHABLE_KEY') || env('VITE_SUPABASE_ANON_KEY')

const supabase =
  supabaseUrl && supabaseKey
    ? createClient(supabaseUrl, supabaseKey, {
        auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
      })
    : null

let anthropic: Anthropic | null = null

const handler = createOcrHandler({
  async verifyUser(token) {
    if (!supabase) throw new Error('Supabase env missing')
    const { data, error } = await supabase.auth.getUser(token)
    if (error || !data.user) return null
    return data.user.id
  },
  getClient() {
    if (!env('ANTHROPIC_API_KEY')) return null
    // Reads ANTHROPIC_API_KEY from the environment. Short timeout + one retry so we answer before the
    // function's maxDuration (vercel.json) and the client can fall back to on-device OCR.
    anthropic ??= new Anthropic({ timeout: 50_000, maxRetries: 1 })
    return anthropic
  },
  rateLimiter: createRateLimiter(20, 10 * 60 * 1000),
  options: {
    model: env('CLAUDE_OCR_MODEL') || 'claude-opus-5-5',
    effort: parseEffort(process.env.CLAUDE_OCR_EFFORT),
    fallbacks: env('CLAUDE_OCR_FALLBACKS').toLowerCase() !== 'off',
  },
})

export function POST(request: Request): Promise<Response> {
  return handler(request)
}
