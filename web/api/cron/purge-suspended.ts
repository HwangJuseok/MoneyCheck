// GET /api/cron/purge-suspended — Vercel Cron (web/vercel.json, daily 18:00 UTC = 03:00 KST).
// Removes accounts whose 7-day age suspension ran out: mc_suspended_due → per user mc_suspended_purge →
// auth.admin.deleteUser. Asks for up to 200 due candidates, shuffles them and handles up to 20 per run
// (so users that keep failing cannot block the rest), stops starting new ones after 45 s.
// Logic and tests: ../_lib/suspendPurge.ts (docs/AGE_SUSPENSION_PLAN.md §2-2).
//
// Env (server only, Vercel → Settings → Environment Variables):
//   CRON_SECRET          16+ random characters. Vercel Cron sends it as "Authorization: Bearer …".
//                        Missing / shorter → 503 cron_unconfigured (nothing is deleted).
//   SUPABASE_URL, SUPABASE_SECRET_KEY   service-role client (missing → 503 purge_unavailable)

import { getChildServiceClient } from '../_lib/childEntry.js'
import { createPurgeSuspendedHandler } from '../_lib/suspendPurge.js'

const handler = createPurgeSuspendedHandler({
  getServiceClient: getChildServiceClient,
  cronSecret: () => process.env.CRON_SECRET,
})

export function GET(request: Request): Promise<Response> {
  return handler(request)
}
