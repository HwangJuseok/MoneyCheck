// POST /api/child-claim — a child's new account joins the guardian's household with an invite code.
// Body: { code: string | null, deleteIfInvalid: boolean, confirmDelete?: boolean }. Without a valid code and
// with deleteIfInvalid, mc_age_suspend (0007) decides: a brand-new account is deleted; an account already in use
// is suspended for 7 days (409 age_suspended, with confirmDelete:true; else 409 delete_confirm_required) and
// deleted only after that (expired → purge); accounts confirmed as 14+ are never deleted.
// Logic and tests: ./_lib/childConsent.ts, ./_lib/suspendPurge.ts.
// Env: SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY (token check), SUPABASE_SECRET_KEY (required → else 503).

import { CHILD_RATE_LIMIT, createChildClaimHandler } from './_lib/childConsent.js'
import { getChildServiceClient, verifyChildUser } from './_lib/childEntry.js'
import { createRateLimiter } from './_lib/ocrCore.js'

const handler = createChildClaimHandler({
  verifyUser: verifyChildUser,
  getServiceClient: getChildServiceClient,
  rateLimiter: createRateLimiter(CHILD_RATE_LIMIT.requests, CHILD_RATE_LIMIT.windowMs),
})

export function POST(request: Request): Promise<Response> {
  return handler(request)
}
