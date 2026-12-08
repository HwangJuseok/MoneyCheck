import { describe, expect, it } from 'vitest'
import { POST as claim } from '../child-claim'
import { POST as consent } from '../child-consent'
import { POST as confirm } from '../child-consent-confirm'
import { POST as inviteCheck } from '../child-invite-check'

// Smoke tests of the deployed entry points: they load and answer the paths that need no network
// (no Supabase or Resend call is made here).
describe('api/child-* entries', () => {
  const req = (path: string, method: string, body?: unknown) =>
    new Request(`https://x.test/api/${path}`, { method, ...(body === undefined ? {} : { body: JSON.stringify(body) }) })

  it('405 for other methods', async () => {
    for (const [path, handler] of [['child-claim', claim], ['child-consent', consent], ['child-consent-confirm', confirm], ['child-invite-check', inviteCheck]] as const) {
      expect((await handler(req(path, 'GET'))).status).toBe(405)
    }
  })

  it('401 without a bearer token for the signed-in endpoints', async () => {
    for (const [path, handler] of [['child-claim', claim], ['child-consent', consent]] as const) {
      const res = await handler(req(path, 'POST', {}))
      expect(res.status).toBe(401)
      expect(await res.json()).toMatchObject({ code: 'unauthorized' })
    }
  })

  it('the anonymous endpoints reject malformed input before any database call', async () => {
    expect(await (await inviteCheck(req('child-invite-check', 'POST', { code: 'a_b!' }))).json()).toEqual({ valid: false })
    const res = await confirm(req('child-consent-confirm', 'POST', { token: 'short' }))
    expect(res.status).toBe(400)
    expect(await res.json()).toMatchObject({ code: 'invalid_token' })
  })
})
