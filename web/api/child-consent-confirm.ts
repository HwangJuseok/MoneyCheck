// POST /api/child-consent-confirm — the guardian's e-mail link (/guardian-confirm?token=…) confirms consent.
// No login (the token is the proof); 10 requests per 10 minutes per IP. Body: { token }.
// Logic and tests: ./_lib/childConsent.ts. Env: SUPABASE_URL, SUPABASE_SECRET_KEY (required → else 503),
// RESEND_API_KEY + NOTIFY_FROM_EMAIL (optional, the "동의 완료" notice), APP_BASE_URL.

import { CHILD_RATE_LIMIT, createConsentConfirmHandler, hashConfirmToken } from './_lib/childConsent.js'
import { appBaseUrl, getChildServiceClient, lazyNotifier } from './_lib/childEntry.js'
import { createRateLimiter } from './_lib/ocrCore.js'

const handler = createConsentConfirmHandler({
  getServiceClient: getChildServiceClient,
  rateLimiter: createRateLimiter(CHILD_RATE_LIMIT.requests, CHILD_RATE_LIMIT.windowMs),
  notifier: lazyNotifier,
  get appBaseUrl() {
    return appBaseUrl()
  },
  hashToken: hashConfirmToken, // sha256 hex
})

export function POST(request: Request): Promise<Response> {
  return handler(request)
}
