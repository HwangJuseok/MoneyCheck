import { execFileSync } from 'node:child_process'
import { generateKeyPairSync, verify } from 'node:crypto'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { makeClientSecret, MAX_TTL_SEC } from './apple-client-secret.mjs'

const { privateKey, publicKey } = generateKeyPairSync('ec', { namedCurve: 'P-256' })
const pem = privateKey.export({ type: 'pkcs8', format: 'pem' }).toString()
const decode = (part) => JSON.parse(Buffer.from(part, 'base64url').toString('utf8'))

describe('apple-client-secret', () => {
  it('makes a 6-month ES256 JWT for Supabase that verifies', () => {
    const now = Date.UTC(2026, 11, 8)
    const { jwt, exp } = makeClientSecret({ teamId: 'T', keyId: 'K', clientId: 'svc.id', privateKeyPem: pem, now })
    const [h, c, s] = jwt.split('.')
    expect(decode(h)).toEqual({ alg: 'ES256', kid: 'K' })
    expect(decode(c)).toEqual({ iss: 'T', iat: now / 1000, exp, aud: 'https://appleid.apple.com', sub: 'svc.id' })
    expect(exp - now / 1000).toBe(MAX_TTL_SEC)
    expect(verify('sha256', Buffer.from(`${h}.${c}`), { key: publicKey, dsaEncoding: 'ieee-p1363' }, Buffer.from(s, 'base64url'))).toBe(true)
  })

  it('CLI prints only the JWT on stdout and never the key', () => {
    const dir = mkdtempSync(join(tmpdir(), 'apple-secret-'))
    try {
      const keyFile = join(dir, 'AuthKey_TEST.p8')
      writeFileSync(keyFile, pem)
      const script = fileURLToPath(new URL('./apple-client-secret.mjs', import.meta.url))
      const out = execFileSync(process.execPath, [script, '--team-id', 'T', '--key-id', 'K', '--client-id', 'svc.id', '--key-file', keyFile], {
        encoding: 'utf8',
        stdio: ['ignore', 'pipe', 'pipe'],
      })
      expect(out.trim()).toMatch(/^[\w-]+\.[\w-]+\.[\w-]+$/)
      expect(out).not.toContain('PRIVATE')
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })
})
