// POST /api/child-invite-check — is a child invite code valid? No login; 10 requests per 10 minutes per IP.
// Body: { code }. Logic and tests live in ./_lib/childConsent.ts (see docs/CHILD_CONSENT_PLAN.md §2).
// Env: SUPABASE_URL (or VITE_SUPABASE_URL), SUPABASE_SECRET_KEY (required; without it → 503 check_unavailable).

import { CHILD_RATE_LIMIT, createInviteCheckHandler } from './_lib/childConsent.js'
import { getChildServiceClient } from './_lib/childEntry.js'
import { createRateLimiter } from './_lib/ocrCore.js'

const handler = createInviteCheckHandler({
  getServiceClient: getChildServiceClient,
  rateLimiter: createRateLimiter(CHILD_RATE_LIMIT.requests, CHILD_RATE_LIMIT.windowMs),
})

export function POST(request: Request): Promise<Response> {
  return handler(request)
}
