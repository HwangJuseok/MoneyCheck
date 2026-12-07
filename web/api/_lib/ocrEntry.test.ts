import { describe, expect, it } from 'vitest'
import { POST } from '../ocr'

// Smoke test of the deployed entry point: it loads and rejects unauthenticated calls before any
// network access (no Supabase or Anthropic call is made on these paths).
describe('api/ocr entry', () => {
  it('405 for other methods, 401 without a bearer token', async () => {
    expect((await POST(new Request('https://x.test/api/ocr', { method: 'GET' }))).status).toBe(405)
    const res = await POST(new Request('https://x.test/api/ocr', { method: 'POST', body: '{}' }))
    expect(res.status).toBe(401)
    expect(res.headers.get('content-type')).toContain('application/json')
  })
})
