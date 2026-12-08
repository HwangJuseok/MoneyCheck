import { describe, expect, it } from 'vitest'
import { POST } from '../account-delete'

// Smoke test of the deployed entry point: it loads and rejects unauthenticated calls before any
// network access (no Supabase or Apple call is made on these paths).
describe('api/account-delete entry', () => {
  it('405 for other methods, 401 without a bearer token', async () => {
    expect((await POST(new Request('https://x.test/api/account-delete', { method: 'GET' }))).status).toBe(405)
    const res = await POST(new Request('https://x.test/api/account-delete', { method: 'POST', body: '{}' }))
    expect(res.status).toBe(401)
    expect(await res.json()).toMatchObject({ code: 'unauthorized' })
  })
})
