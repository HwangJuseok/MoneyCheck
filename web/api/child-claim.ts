// POST /api/child-claim — a child's new account joins the guardian's household with an invite code.
// Body: { code: string | null, deleteIfInvalid: boolean, confirmDelete?: boolean }. Without a valid code and
// with deleteIfInvalid an account that was never age-checked is deleted (never one confirmed as 14+); a 가계부
// member only with confirmDelete:true, else 409 delete_confirm_required. Logic and tests: ./_lib/childConsent.ts.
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
