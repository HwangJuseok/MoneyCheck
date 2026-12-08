import { describe, expect, it } from 'vitest'
import { POST as billing } from '../billing'
import { POST as webhook } from '../billing-webhook'

// Smoke test of the deployed entry points with the default env (PAYMENTS_ENABLED unset): both answer
// 404 payments_disabled and make no network call.
describe('api/billing entries (payments off)', () => {
  it('404 payments_disabled for both endpoints', async () => {
    expect(process.env.PAYMENTS_ENABLED ?? '').toBe('')
    for (const [url, handler] of [['https://x.test/api/billing', billing], ['https://x.test/api/billing-webhook?provider=toss', webhook]] as const) {
      const res = await handler(new Request(url, { method: 'POST', headers: { Authorization: 'Bearer x' }, body: '{}' }))
      expect(res.status).toBe(404)
      expect(await res.json()).toEqual({ error: '지원하지 않는 기능이에요.', code: 'payments_disabled' })
    }
  })
})
