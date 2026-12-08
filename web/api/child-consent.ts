// POST /api/child-consent — the guardian requests, re-sends or withdraws consent for a child under 14.
// Body: { action: 'request', birthYm, isGuardian: true, aiConsent, consentVersion, source }
//     | { action: 'resend', linkId } | { action: 'end', linkId, confirm: '자녀 계정 삭제' }
// Logic and tests: ./_lib/childConsent.ts (docs/CHILD_CONSENT_PLAN.md §2).
// Env: SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, SUPABASE_SECRET_KEY (required → else 503),
//      RESEND_API_KEY + NOTIFY_FROM_EMAIL (optional; without them the e-mail stays "pending"),
//      APP_BASE_URL (link in the e-mail, default https://mnck.vercel.app).

import { CHILD_RATE_LIMIT, createChildConsentHandler, hashConfirmToken, newConfirmToken } from './_lib/childConsent.js'
import { appBaseUrl, getChildServiceClient, lazyNotifier, verifyChildUser } from './_lib/childEntry.js'
import { createRateLimiter } from './_lib/ocrCore.js'

const handler = createChildConsentHandler({
  verifyUser: verifyChildUser,
  getServiceClient: getChildServiceClient,
  rateLimiter: createRateLimiter(CHILD_RATE_LIMIT.requests, CHILD_RATE_LIMIT.windowMs),
  notifier: lazyNotifier,
  get appBaseUrl() {
    return appBaseUrl()
  },
  newToken: newConfirmToken, // crypto.randomBytes(32), base64url
  hashToken: hashConfirmToken, // sha256 hex
})

export function POST(request: Request): Promise<Response> {
  return handler(request)
}
