import { describe, expect, it, vi } from 'vitest'
import { createServiceClientFromEnv } from './serviceClient'

describe('createServiceClientFromEnv', () => {
  it('returns null without the URL or the secret key', () => {
    expect(createServiceClientFromEnv({})).toBeNull()
    expect(createServiceClientFromEnv({ SUPABASE_URL: 'https://x.supabase.co' })).toBeNull()
    expect(createServiceClientFromEnv({ SUPABASE_SECRET_KEY: 'sb_secret_x' })).toBeNull()
    expect(createServiceClientFromEnv({ SUPABASE_URL: '  ', SUPABASE_SECRET_KEY: 'sb_secret_x' })).toBeNull()
  })

  it('builds a client from SUPABASE_URL or VITE_SUPABASE_URL', () => {
    const a = createServiceClientFromEnv({ SUPABASE_URL: 'https://x.supabase.co', SUPABASE_SECRET_KEY: 'sb_secret_x' })
    const b = createServiceClientFromEnv({ VITE_SUPABASE_URL: 'https://x.supabase.co', SUPABASE_SECRET_KEY: 'sb_secret_x' })
    expect(typeof a?.rpc).toBe('function')
    expect(typeof b?.auth.admin.deleteUser).toBe('function')
  })

  it('returns null (no throw, no secrets in the log) for a malformed URL', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    expect(createServiceClientFromEnv({ SUPABASE_URL: 'not a url', SUPABASE_SECRET_KEY: 'sb_secret_x' })).toBeNull()
    expect(JSON.stringify(warn.mock.calls)).not.toContain('sb_secret_x')
    warn.mockRestore()
  })
})
