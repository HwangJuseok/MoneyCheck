import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  ACCOUNT_DELETE_CONFIRM,
  ACCOUNT_DELETE_ENDPOINT,
  AccountDeleteError,
  accountDeleteBody,
  dropLocalAuthSession,
  accountDeleteErrorMessage,
  appleReturnUrl,
  currentAppleRefreshToken,
  forgetAppleRefreshToken,
  hasAccountDeleteParam,
  isAppleUser,
  isDeleteConfirmText,
  isPendingFresh,
  isReopenRequested,
  needsManualAppleUnlink,
  NETWORK_ERROR_MESSAGE,
  PENDING_DELETE_KEY,
  PENDING_DELETE_USER_KEY,
  PENDING_MAX_AGE_MS,
  rememberAppleReturn,
  requestAccountDelete,
  startPendingDelete,
  stripAccountDeleteParam,
  takePendingReturn,
} from './accountDelete'
import { createMemoryStorage } from './storage'
import { authStorageKeyFor } from './supabase'

const NOW = 1_800_000_000_000

describe('accountDeleteErrorMessage', () => {
  it('maps every server code to Korean', () => {
    expect(accountDeleteErrorMessage('confirm_mismatch', 400)).toContain(ACCOUNT_DELETE_CONFIRM)
    expect(accountDeleteErrorMessage('unauthorized', 401)).toBe('로그인이 만료됐어요. 다시 로그인한 뒤 시도해 주세요.')
    expect(accountDeleteErrorMessage('rate_limited', 429)).toBe('잠시 뒤에 다시 시도해 주세요.')
    expect(accountDeleteErrorMessage('delete_failed', 500)).toBe('계정을 삭제하지 못했어요. 잠시 후 다시 시도해 주세요.')
    expect(accountDeleteErrorMessage('delete_unavailable', 503)).toBe('지금은 계정을 삭제할 수 없어요. 잠시 후 다시 시도해 주세요.')
  })
  it('falls back on the status, then a generic text; no status = network', () => {
    expect(accountDeleteErrorMessage(null, 401)).toBe(accountDeleteErrorMessage('unauthorized', 401))
    expect(accountDeleteErrorMessage('weird', 429)).toBe(accountDeleteErrorMessage('rate_limited', 429))
    expect(accountDeleteErrorMessage(null, 404)).toBe(accountDeleteErrorMessage('delete_failed', 500))
    expect(accountDeleteErrorMessage(null, null)).toBe(NETWORK_ERROR_MESSAGE)
  })
})

describe('pure helpers', () => {
  it('confirm text must be exactly 계정 삭제 (outer spaces ignored)', () => {
    expect(isDeleteConfirmText('계정 삭제')).toBe(true)
    expect(isDeleteConfirmText(' 계정 삭제 ')).toBe(true)
    expect(isDeleteConfirmText('계정삭제')).toBe(false)
    expect(isDeleteConfirmText('')).toBe(false)
  })
  it('detects Apple users from app_metadata', () => {
    const s = (app_metadata: Record<string, unknown>) => ({ user: { app_metadata } }) as never
    expect(isAppleUser(s({ providers: ['google', 'apple'] }))).toBe(true)
    expect(isAppleUser(s({ provider: 'apple' }))).toBe(true)
    expect(isAppleUser(s({ providers: ['google'], provider: 'google' }))).toBe(false)
    expect(isAppleUser(null)).toBe(false)
  })
  it('return URL / marker handling', () => {
    expect(appleReturnUrl('https://mnck.vercel.app')).toBe('https://mnck.vercel.app/?account-delete=1')
    expect(hasAccountDeleteParam('?account-delete=1')).toBe(true)
    expect(hasAccountDeleteParam('?code=x')).toBe(false)
    expect(stripAccountDeleteParam('https://a.app/?account-delete=1')).toBe('https://a.app/')
    expect(stripAccountDeleteParam('https://a.app/?demo=0&account-delete=1#x')).toBe('https://a.app/?demo=0#x')
  })
  it('pending start time must be under 10 minutes old', () => {
    expect(isPendingFresh(String(NOW - 1000), NOW)).toBe(true)
    expect(isPendingFresh(String(NOW - PENDING_MAX_AGE_MS), NOW)).toBe(false)
    expect(isPendingFresh(String(NOW + 60_000), NOW)).toBe(false)
    expect(isPendingFresh('abc', NOW)).toBe(false)
    expect(isPendingFresh(null, NOW)).toBe(false)
  })
  it('request body: Apple token or null', () => {
    expect(accountDeleteBody('tok')).toEqual({ confirm: '계정 삭제', apple: { client: 'web', refreshToken: 'tok' } })
    expect(accountDeleteBody('  ')).toEqual({ confirm: '계정 삭제', apple: null })
    expect(accountDeleteBody(null)).toEqual({ confirm: '계정 삭제', apple: null })
  })
  it('manual Apple unlink notice unless the server revoked the token', () => {
    expect(needsManualAppleUnlink(true, { appleRevoke: 'revoked' })).toBe(false)
    expect(needsManualAppleUnlink(true, { appleRevoke: 'skipped' })).toBe(true)
    expect(needsManualAppleUnlink(true, { appleRevoke: 'failed' })).toBe(true)
    expect(needsManualAppleUnlink(false, { appleRevoke: 'not_applicable' })).toBe(false)
  })
})

describe('Apple round trip', () => {
  afterEach(() => forgetAppleRefreshToken())

  it('a fresh marker for the same user activates the return and is cleared', () => {
    const storage = createMemoryStorage()
    startPendingDelete(storage, 'USER-1', NOW - 5000)
    expect(takePendingReturn(storage, '?account-delete=1', 'user-1', NOW)).toEqual({ active: true, otherAccount: false })
    expect(storage.getItem(PENDING_DELETE_KEY)).toBeNull()
    expect(storage.getItem(PENDING_DELETE_USER_KEY)).toBeNull()
  })
  it('stale marker, no marker or no query param → inactive', () => {
    const storage = createMemoryStorage()
    startPendingDelete(storage, 'u', NOW - PENDING_MAX_AGE_MS - 1)
    expect(takePendingReturn(storage, '?account-delete=1', 'u', NOW).active).toBe(false)
    expect(takePendingReturn(createMemoryStorage(), '?account-delete=1', 'u', NOW).active).toBe(false)
    const kept = createMemoryStorage()
    startPendingDelete(kept, 'u', NOW)
    expect(takePendingReturn(kept, '', 'u', NOW).active).toBe(false)
    expect(kept.getItem(PENDING_DELETE_KEY)).not.toBeNull()
  })
  it('another account came back → not active, flagged', () => {
    const storage = createMemoryStorage()
    startPendingDelete(storage, 'user-a', NOW)
    expect(takePendingReturn(storage, '?account-delete=1', 'user-b', NOW)).toEqual({ active: false, otherAccount: true })
  })
  it('keeps the token in memory until forgotten', () => {
    rememberAppleReturn(' tok ')
    expect(currentAppleRefreshToken()).toBe('tok')
    expect(isReopenRequested()).toBe(true)
    forgetAppleRefreshToken()
    expect(currentAppleRefreshToken()).toBeNull()
    expect(isReopenRequested()).toBe(false)
    rememberAppleReturn(undefined)
    expect(currentAppleRefreshToken()).toBeNull()
    expect(isReopenRequested()).toBe(true)
  })
})

describe('requestAccountDelete', () => {
  const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })

  it('posts the confirm text with the bearer token and returns the result', async () => {
    const fetchImpl = vi.fn(async () => json(200, { ok: true, householdDeleted: true, appleRevoke: 'revoked' }))
    const result = await requestAccountDelete('access', 'apple-tok', fetchImpl as unknown as typeof fetch)
    expect(result).toEqual({ ok: true, householdDeleted: true, appleRevoke: 'revoked' })
    const [url, init] = fetchImpl.mock.calls[0] as unknown as [string, RequestInit]
    expect(url).toBe(ACCOUNT_DELETE_ENDPOINT)
    expect(init.method).toBe('POST')
    expect((init.headers as Record<string, string>).Authorization).toBe('Bearer access')
    expect(JSON.parse(String(init.body))).toEqual({ confirm: '계정 삭제', apple: { client: 'web', refreshToken: 'apple-tok' } })
  })

  it('maps error codes to Korean AccountDeleteError', async () => {
    const fetchImpl = vi.fn(async () => json(429, { error: 'x', code: 'rate_limited' }))
    const error = await requestAccountDelete('a', null, fetchImpl as unknown as typeof fetch).catch((e: unknown) => e)
    expect(error).toBeInstanceOf(AccountDeleteError)
    expect(error).toMatchObject({ status: 429, code: 'rate_limited', message: '잠시 뒤에 다시 시도해 주세요.' })
  })

  it('network failure and non-JSON bodies', async () => {
    const offline = vi.fn(async () => {
      throw new TypeError('fetch failed')
    })
    await expect(requestAccountDelete('a', null, offline as unknown as typeof fetch)).rejects.toMatchObject({ message: NETWORK_ERROR_MESSAGE })
    const html = vi.fn(async () => new Response('<html>', { status: 404 }))
    await expect(requestAccountDelete('a', null, html as unknown as typeof fetch)).rejects.toMatchObject({ status: 404 })
  })
})

describe('dropLocalAuthSession', () => {
  const KEY = 'sb-abcdefgh-auth-token'
  const seeded = () => {
    const storage = createMemoryStorage()
    storage.setItem(KEY, '{"access_token":"x"}')
    storage.setItem(`${KEY}-code-verifier`, 'v')
    storage.setItem(`${KEY}-user`, '{}')
    storage.setItem('mc.prefs', 'keep')
    return storage
  }
  const authKeys = (storage: ReturnType<typeof createMemoryStorage>) =>
    [KEY, `${KEY}-code-verifier`, `${KEY}-user`].filter((k) => storage.getItem(k) != null)

  it('signOut throws → stored session keys are still removed, other keys kept, no throw', async () => {
    const storage = seeded()
    const signOutLocal = vi.fn(async () => {
      throw new Error('로그아웃하지 못했어요: network')
    })
    await expect(dropLocalAuthSession(signOutLocal, storage, KEY)).resolves.toBeUndefined()
    expect(signOutLocal).toHaveBeenCalledTimes(1)
    expect(authKeys(storage)).toEqual([])
    expect(storage.getItem('mc.prefs')).toBe('keep')
  })

  it('signOut succeeds or resolves with an error → keys removed too', async () => {
    for (const result of [undefined, { error: new Error('x') }]) {
      const storage = seeded()
      await dropLocalAuthSession(async () => result, storage, KEY)
      expect(authKeys(storage)).toEqual([])
      expect(storage.getItem('mc.prefs')).toBe('keep')
    }
  })

  it('without a storage key only signOut runs', async () => {
    const storage = seeded()
    const signOutLocal = vi.fn(async () => undefined)
    await dropLocalAuthSession(signOutLocal, storage, null)
    expect(signOutLocal).toHaveBeenCalledTimes(1)
    expect(authKeys(storage).length).toBe(3)
  })

  it('authStorageKeyFor matches the supabase-js default key', () => {
    expect(authStorageKeyFor('https://abcdefgh.supabase.co')).toBe('sb-abcdefgh-auth-token')
    expect(authStorageKeyFor('http://127.0.0.1:54321')).toBe('sb-127-auth-token')
    expect(authStorageKeyFor('')).toBeNull()
    expect(authStorageKeyFor('not a url')).toBeNull()
  })
})
