import { createPublicKey, generateKeyPairSync, verify } from 'node:crypto'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  APPLE_MAX_SECRET_TTL_SEC,
  APPLE_REVOKE_URL,
  APPLE_TOKEN_URL,
  AppleAuthError,
  exchangeAppleCode,
  makeAppleClientSecret,
  revokeAppleToken,
  revokeForDeletion,
  type FetchLike,
} from './appleAuth'

const { privateKey, publicKey } = generateKeyPairSync('ec', { namedCurve: 'P-256' })
const pem = privateKey.export({ type: 'pkcs8', format: 'pem' }).toString()
const escapedPem = pem.trim().replace(/\n/g, '\\n')

const decode = (part: string) => JSON.parse(Buffer.from(part, 'base64url').toString('utf8'))

function verifies(jwt: string, key = publicKey) {
  const [h, c, s] = jwt.split('.')
  return verify('sha256', Buffer.from(`${h}.${c}`), { key, dsaEncoding: 'ieee-p1363' }, Buffer.from(s, 'base64url'))
}

const NOW = Date.UTC(2026, 11, 8, 0, 0, 0)
const input = { teamId: 'TEAM123456', keyId: 'KEY1234567', privateKeyPem: pem, clientId: 'com.juseok.Money-Check', now: NOW }

describe('makeAppleClientSecret', () => {
  it('builds an ES256 JWT with the Apple header and claims that verifies with the public key', () => {
    const jwt = makeAppleClientSecret({ ...input, ttlSec: 600 })
    const [h, c, s] = jwt.split('.')
    expect(decode(h)).toEqual({ alg: 'ES256', kid: 'KEY1234567' })
    const iat = Math.floor(NOW / 1000)
    expect(decode(c)).toEqual({ iss: 'TEAM123456', iat, exp: iat + 600, aud: 'https://appleid.apple.com', sub: 'com.juseok.Money-Check' })
    expect(Buffer.from(s, 'base64url')).toHaveLength(64) // r || s, not DER
    expect(verifies(jwt)).toBe(true)
    expect(verifies(jwt, createPublicKey(generateKeyPairSync('ec', { namedCurve: 'P-256' }).privateKey))).toBe(false)
  })

  it('accepts a PEM with literal \\n escapes (and surrounding quotes) as stored in env vars', () => {
    expect(verifies(makeAppleClientSecret({ ...input, privateKeyPem: escapedPem }))).toBe(true)
    expect(verifies(makeAppleClientSecret({ ...input, privateKeyPem: `"${escapedPem}"` }))).toBe(true)
  })

  it('defaults to a short lifetime and caps it at 6 months', () => {
    const claims = decode(makeAppleClientSecret(input).split('.')[1])
    expect(claims.exp - claims.iat).toBe(300)
    const max = decode(makeAppleClientSecret({ ...input, ttlSec: APPLE_MAX_SECRET_TTL_SEC }).split('.')[1])
    expect(max.exp - max.iat).toBe(15_777_000)
    expect(() => makeAppleClientSecret({ ...input, ttlSec: APPLE_MAX_SECRET_TTL_SEC + 1 })).toThrow(AppleAuthError)
    expect(() => makeAppleClientSecret({ ...input, ttlSec: 0 })).toThrow(AppleAuthError)
  })

  it('rejects garbage, RSA and non-P-256 keys without echoing the key', () => {
    const rsa = generateKeyPairSync('rsa', { modulusLength: 2048 }).privateKey.export({ type: 'pkcs8', format: 'pem' }).toString()
    const p384 = generateKeyPairSync('ec', { namedCurve: 'P-384' }).privateKey.export({ type: 'pkcs8', format: 'pem' }).toString()
    for (const privateKeyPem of ['not a key', rsa, p384]) {
      const error = (() => {
        try {
          makeAppleClientSecret({ ...input, privateKeyPem })
        } catch (e) {
          return e as AppleAuthError
        }
      })()
      expect(error).toBeInstanceOf(AppleAuthError)
      expect(error?.code).toBe('invalid_key')
      expect(error?.message).not.toContain('PRIVATE')
    }
    expect(() => makeAppleClientSecret({ ...input, teamId: '' })).toThrow(AppleAuthError)
  })
})

type Call = { url: string; form: URLSearchParams; init: RequestInit }

function fakeFetch(handler: (url: string, form: URLSearchParams) => Response | Promise<Response>) {
  const calls: Call[] = []
  const fn: FetchLike = vi.fn(async (url: string, init: RequestInit) => {
    const form = new URLSearchParams(String(init.body))
    calls.push({ url, form, init })
    return handler(url, form)
  })
  return { fetch: fn, calls }
}

const jsonRes = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })

describe('exchangeAppleCode / revokeAppleToken', () => {
  it('posts form-encoded requests to Apple', async () => {
    const { fetch, calls } = fakeFetch((url) => (url === APPLE_TOKEN_URL ? jsonRes(200, { refresh_token: 'r1', access_token: 'a1' }) : new Response('', { status: 200 })))
    expect(await exchangeAppleCode('code1', 'cid', 'secret', fetch)).toBe('r1')
    await revokeAppleToken('r1', 'refresh_token', 'cid', 'secret', fetch)
    expect(calls[0].url).toBe(APPLE_TOKEN_URL)
    expect(Object.fromEntries(calls[0].form)).toEqual({ client_id: 'cid', client_secret: 'secret', code: 'code1', grant_type: 'authorization_code' })
    expect((calls[0].init.headers as Record<string, string>)['Content-Type']).toBe('application/x-www-form-urlencoded')
    expect(calls[0].init.method).toBe('POST')
    expect(calls[1].url).toBe(APPLE_REVOKE_URL)
    expect(Object.fromEntries(calls[1].form)).toEqual({ client_id: 'cid', client_secret: 'secret', token: 'r1', token_type_hint: 'refresh_token' })
  })

  it('throws short codes on Apple errors (Apple error field only)', async () => {
    const bad = fakeFetch(() => jsonRes(400, { error: 'invalid_grant', error_description: 'secret detail' }))
    await expect(exchangeAppleCode('c', 'cid', 's', bad.fetch)).rejects.toMatchObject({ code: 'token_http_400_invalid_grant' })
    await expect(revokeAppleToken('t', 'access_token', 'cid', 's', bad.fetch)).rejects.toMatchObject({ code: 'revoke_http_400_invalid_grant' })
    const noRefresh = fakeFetch(() => jsonRes(200, { access_token: 'a' }))
    await expect(exchangeAppleCode('c', 'cid', 's', noRefresh.fetch)).rejects.toMatchObject({ code: 'token_no_refresh_token' })
    const down = fakeFetch(() => Promise.reject(new TypeError('fetch failed')))
    await expect(revokeAppleToken('t', 'refresh_token', 'cid', 's', down.fetch)).rejects.toMatchObject({ code: 'network' })
  })

  it('times out a hanging call and aborts it', async () => {
    let signal: AbortSignal | undefined
    const hanging: FetchLike = (_url, init) => {
      signal = init.signal ?? undefined
      return new Promise(() => {})
    }
    await expect(revokeAppleToken('t', 'refresh_token', 'cid', 's', hanging, 20)).rejects.toMatchObject({ code: 'timeout' })
    expect(signal?.aborted).toBe(true)
  })
})

describe('revokeForDeletion', () => {
  const env = {
    APPLE_TEAM_ID: 'TEAM123456',
    APPLE_KEY_ID: 'KEY1234567',
    APPLE_PRIVATE_KEY: escapedPem,
    APPLE_CLIENT_ID_IOS: 'com.juseok.Money-Check',
    APPLE_CLIENT_ID_WEB: 'com.example.web',
  }
  let warn: ReturnType<typeof vi.spyOn>
  beforeEach(() => {
    warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
  })
  afterEach(() => warn.mockRestore())

  const ok = () => fakeFetch((url) => (url === APPLE_TOKEN_URL ? jsonRes(200, { refresh_token: 'refresh-from-code' }) : new Response('', { status: 200 })))

  it('not_applicable without Apple input (no call)', async () => {
    const { fetch } = ok()
    expect(await revokeForDeletion(null, env, fetch)).toBe('not_applicable')
    expect(fetch).not.toHaveBeenCalled()
  })

  it('ios: exchanges the code with the iOS client id, then revokes the refresh token', async () => {
    const { fetch, calls } = ok()
    expect(await revokeForDeletion({ client: 'ios', authorizationCode: 'code-1' }, env, fetch, { now: NOW })).toBe('revoked')
    expect(calls.map((c) => c.url)).toEqual([APPLE_TOKEN_URL, APPLE_REVOKE_URL])
    expect(calls[0].form.get('client_id')).toBe('com.juseok.Money-Check')
    expect(calls[0].form.get('code')).toBe('code-1')
    expect(calls[1].form.get('token')).toBe('refresh-from-code')
    expect(calls[1].form.get('token_type_hint')).toBe('refresh_token')
    const secret = calls[1].form.get('client_secret') ?? ''
    expect(verifies(secret)).toBe(true)
    expect(decode(secret.split('.')[1]).sub).toBe('com.juseok.Money-Check')
  })

  it('web: revokes the refresh token with the web client id (no exchange)', async () => {
    const { fetch, calls } = ok()
    expect(await revokeForDeletion({ client: 'web', refreshToken: 'web-refresh' }, env, fetch)).toBe('revoked')
    expect(calls.map((c) => c.url)).toEqual([APPLE_REVOKE_URL])
    expect(calls[0].form.get('client_id')).toBe('com.example.web')
    expect(calls[0].form.get('token')).toBe('web-refresh')
  })

  it('skipped when any Apple env value is missing (no call)', async () => {
    for (const missing of ['APPLE_TEAM_ID', 'APPLE_KEY_ID', 'APPLE_PRIVATE_KEY', 'APPLE_CLIENT_ID_IOS']) {
      const { fetch } = ok()
      expect(await revokeForDeletion({ client: 'ios', authorizationCode: 'c' }, { ...env, [missing]: ' ' }, fetch)).toBe('skipped')
      expect(fetch).not.toHaveBeenCalled()
    }
    const { fetch } = ok()
    expect(await revokeForDeletion({ client: 'web', refreshToken: 'r' }, { ...env, APPLE_CLIENT_ID_WEB: undefined }, fetch)).toBe('skipped')
  })

  it('failed (never throws, logs no secrets) on Apple errors, network errors, bad keys and timeouts', async () => {
    const cases: [Parameters<typeof revokeForDeletion>[0], Record<string, string | undefined>, FetchLike][] = [
      [{ client: 'ios', authorizationCode: 'c' }, env, fakeFetch(() => jsonRes(400, { error: 'invalid_grant' })).fetch],
      [{ client: 'web', refreshToken: 'r' }, env, fakeFetch(() => new Response('', { status: 500 })).fetch],
      [{ client: 'web', refreshToken: 'r' }, env, fakeFetch(() => Promise.reject(new Error('boom'))).fetch],
      [{ client: 'web', refreshToken: 'r' }, { ...env, APPLE_PRIVATE_KEY: 'garbage' }, ok().fetch],
      [{ client: 'web', refreshToken: 'r' }, env, () => new Promise<Response>(() => {})],
      [{ client: 'web', refreshToken: 'r' }, env, (() => { throw new Error('sync throw') }) as FetchLike],
    ]
    for (const [apple, e, f] of cases) {
      expect(await revokeForDeletion(apple, e, f, { timeoutMs: 20 })).toBe('failed')
    }
    const logged = JSON.stringify(warn.mock.calls)
    expect(logged).not.toContain('PRIVATE')
    expect(logged).not.toContain('web-refresh')
  })
})
