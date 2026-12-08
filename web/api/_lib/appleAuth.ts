// Sign in with Apple token revocation for account deletion (App Store Review Guideline 5.1.1(v)).
// Apple's REST API wants a client secret: an ES256 JWT signed with the .p8 key from the developer portal.
//
// Env (server only, Vercel → Settings → Environment Variables; never a VITE_ variable):
//   APPLE_TEAM_ID         10-character Team ID
//   APPLE_KEY_ID          Key ID of the Sign in with Apple key (.p8)
//   APPLE_PRIVATE_KEY     contents of AuthKey_XXXX.p8 (PEM; literal "\n" escapes are accepted)
//   APPLE_CLIENT_ID_IOS   the iOS app's bundle id (com.juseok.Money-Check)
//   APPLE_CLIENT_ID_WEB   the Services ID used for web sign-in
// Without them revocation is skipped ('skipped') and the account is still deleted.

import { createPrivateKey, sign, type KeyObject } from 'node:crypto'

export const APPLE_AUDIENCE = 'https://appleid.apple.com'
export const APPLE_TOKEN_URL = 'https://appleid.apple.com/auth/token'
export const APPLE_REVOKE_URL = 'https://appleid.apple.com/auth/revoke'
/** Apple rejects client secrets that expire more than 6 months (15777000 s) after iat. */
export const APPLE_MAX_SECRET_TTL_SEC = 15_777_000
/** Per Apple call (token exchange, revoke). */
export const APPLE_TIMEOUT_MS = 8_000
/** Upper bound for codes / tokens we accept from clients and send to Apple. */
export const APPLE_MAX_TOKEN_CHARS = 4096

export type FetchLike = (url: string, init: RequestInit) => Promise<Response>

/** Errors carry only short codes: never the key, the secret, the token or Apple's response body. */
export class AppleAuthError extends Error {
  readonly code: string
  constructor(code: string) {
    super(`apple ${code}`)
    this.name = 'AppleAuthError'
    this.code = code
  }
}

export interface AppleSecretInput {
  teamId: string
  keyId: string
  /** PEM (PKCS#8) of the .p8 key; literal "\n" escapes (as stored in env vars) are accepted. */
  privateKeyPem: string
  /** iOS bundle id or the web Services ID. */
  clientId: string
  /** Milliseconds since epoch (default Date.now()). */
  now?: number
  /** Lifetime in seconds, 1 … 15777000 (default 300: the server makes a fresh one per request). */
  ttlSec?: number
}

const base64url = (data: Buffer | string) => Buffer.from(data).toString('base64url')

function normalizePem(pem: string): string {
  let text = pem.trim()
  if ((text.startsWith('"') && text.endsWith('"')) || (text.startsWith("'") && text.endsWith("'"))) text = text.slice(1, -1)
  return text.replace(/\\r/g, '').replace(/\\n/g, '\n').trim() + '\n'
}

function loadP256Key(pem: string): KeyObject {
  let key: KeyObject
  try {
    key = createPrivateKey(normalizePem(pem))
  } catch {
    throw new AppleAuthError('invalid_key')
  }
  if (key.asymmetricKeyType !== 'ec' || key.asymmetricKeyDetails?.namedCurve !== 'prime256v1') throw new AppleAuthError('invalid_key')
  return key
}

/** ES256 client secret JWT for appleid.apple.com. Throws AppleAuthError('invalid_key' | 'invalid_input'). */
export function makeAppleClientSecret(input: AppleSecretInput): string {
  const { teamId, keyId, clientId } = input
  const ttlSec = input.ttlSec ?? 300
  if (!teamId || !keyId || !clientId) throw new AppleAuthError('invalid_input')
  if (!Number.isInteger(ttlSec) || ttlSec < 1 || ttlSec > APPLE_MAX_SECRET_TTL_SEC) throw new AppleAuthError('invalid_input')
  const key = loadP256Key(input.privateKeyPem)
  const iat = Math.floor((input.now ?? Date.now()) / 1000)
  const header = base64url(JSON.stringify({ alg: 'ES256', kid: keyId }))
  const claims = base64url(JSON.stringify({ iss: teamId, iat, exp: iat + ttlSec, aud: APPLE_AUDIENCE, sub: clientId }))
  const signingInput = `${header}.${claims}`
  const signature = sign('sha256', Buffer.from(signingInput), { key, dsaEncoding: 'ieee-p1363' })
  return `${signingInput}.${base64url(signature)}`
}

/** Apple's own error field (e.g. invalid_grant) when it looks like a short code; never other body text. */
async function appleErrorCode(res: Response): Promise<string> {
  try {
    const body: unknown = await res.json()
    const code = typeof body === 'object' && body !== null ? (body as Record<string, unknown>).error : undefined
    if (typeof code === 'string' && /^[a-z_]{1,40}$/.test(code)) return `http_${res.status}_${code}`
  } catch {
    // not JSON
  }
  return `http_${res.status}`
}

/** POSTs a form to Apple and runs `read` on the response, all within timeoutMs. */
async function postForm<T>(fetchFn: FetchLike, url: string, form: Record<string, string>, timeoutMs: number, read: (res: Response) => Promise<T>): Promise<T> {
  const controller = new AbortController()
  let timer: ReturnType<typeof setTimeout> | undefined
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => {
      controller.abort()
      reject(new AppleAuthError('timeout'))
    }, timeoutMs)
  })
  const run = async () => {
    let res: Response
    try {
      res = await fetchFn(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded', Accept: 'application/json' },
        body: new URLSearchParams(form).toString(),
        signal: controller.signal,
      })
    } catch {
      throw new AppleAuthError('network')
    }
    return read(res)
  }
  try {
    return await Promise.race([run(), timeout])
  } finally {
    clearTimeout(timer)
  }
}

/** Exchanges an authorization code (from the iOS app) for Apple's refresh token. */
export function exchangeAppleCode(code: string, clientId: string, secret: string, fetchFn: FetchLike, timeoutMs = APPLE_TIMEOUT_MS): Promise<string> {
  return postForm(fetchFn, APPLE_TOKEN_URL, { client_id: clientId, client_secret: secret, code, grant_type: 'authorization_code' }, timeoutMs, async (res) => {
    if (!res.ok) throw new AppleAuthError(`token_${await appleErrorCode(res)}`)
    let body: unknown
    try {
      body = await res.json()
    } catch {
      throw new AppleAuthError('token_bad_response')
    }
    const token = typeof body === 'object' && body !== null ? (body as Record<string, unknown>).refresh_token : undefined
    if (typeof token !== 'string' || token === '') throw new AppleAuthError('token_no_refresh_token')
    return token
  })
}

/** Revokes a refresh or access token. Resolves on HTTP 200. */
export function revokeAppleToken(
  token: string,
  tokenTypeHint: 'refresh_token' | 'access_token',
  clientId: string,
  secret: string,
  fetchFn: FetchLike,
  timeoutMs = APPLE_TIMEOUT_MS,
): Promise<void> {
  return postForm(fetchFn, APPLE_REVOKE_URL, { client_id: clientId, client_secret: secret, token, token_type_hint: tokenTypeHint }, timeoutMs, async (res) => {
    if (!res.ok) throw new AppleAuthError(`revoke_${await appleErrorCode(res)}`)
  })
}

/** What the client sends to revoke Apple access: the iOS app an authorization code, the web a refresh token. */
export type AppleRevokeInput = null | { client: 'ios'; authorizationCode: string } | { client: 'web'; refreshToken: string }

export type AppleRevokeStatus = 'revoked' | 'failed' | 'skipped' | 'not_applicable'

/**
 * Revokes the user's Sign in with Apple grant before the account is deleted. Never throws:
 * 'not_applicable' (no Apple input), 'skipped' (server not configured), 'failed' (Apple / network / key
 * error; deletion goes on), 'revoked'.
 */
export async function revokeForDeletion(
  apple: AppleRevokeInput,
  env: Record<string, string | undefined>,
  fetchFn: FetchLike,
  options: { now?: number; timeoutMs?: number } = {},
): Promise<AppleRevokeStatus> {
  if (!apple) return 'not_applicable'
  try {
    const get = (name: string) => env[name]?.trim() ?? ''
    const teamId = get('APPLE_TEAM_ID')
    const keyId = get('APPLE_KEY_ID')
    const privateKeyPem = get('APPLE_PRIVATE_KEY')
    const clientId = get(apple.client === 'ios' ? 'APPLE_CLIENT_ID_IOS' : 'APPLE_CLIENT_ID_WEB')
    if (!teamId || !keyId || !privateKeyPem || !clientId) {
      console.warn('[account-delete] apple revoke skipped: not configured', apple.client)
      return 'skipped'
    }
    const secret = makeAppleClientSecret({ teamId, keyId, privateKeyPem, clientId, now: options.now })
    const timeoutMs = options.timeoutMs ?? APPLE_TIMEOUT_MS
    const refreshToken =
      apple.client === 'ios' ? await exchangeAppleCode(apple.authorizationCode, clientId, secret, fetchFn, timeoutMs) : apple.refreshToken
    await revokeAppleToken(refreshToken, 'refresh_token', clientId, secret, fetchFn, timeoutMs)
    return 'revoked'
  } catch (error) {
    console.warn('[account-delete] apple revoke failed', apple.client, error instanceof AppleAuthError ? error.code : 'unexpected')
    return 'failed'
  }
}
