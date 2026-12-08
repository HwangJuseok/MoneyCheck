#!/usr/bin/env node
// Makes the Sign in with Apple client secret (ES256 JWT, valid ~6 months) that Supabase asks for in
// Authentication → Providers → Apple → "Secret Key (for OAuth)". Run it on your own PC:
//
//   node scripts/apple-client-secret.mjs --team-id ABCDE12345 --key-id XYZ9876543 \
//     --client-id <your Services ID> --key-file path/to/AuthKey_XYZ9876543.p8
//
// Prints ONLY the JWT to stdout and its expiry date to stderr. The key itself is never printed.
// Make a new one before it expires (Apple allows at most 15777000 s). Same signing as api/_lib/appleAuth.ts.

import { createPrivateKey, sign } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { pathToFileURL } from 'node:url'

export const MAX_TTL_SEC = 15_777_000

const b64url = (data) => Buffer.from(data).toString('base64url')

export function makeClientSecret({ teamId, keyId, clientId, privateKeyPem, now = Date.now(), ttlSec = MAX_TTL_SEC }) {
  if (!teamId || !keyId || !clientId) throw new Error('team id, key id and client id are required')
  if (!Number.isInteger(ttlSec) || ttlSec < 1 || ttlSec > MAX_TTL_SEC) throw new Error(`ttl must be 1…${MAX_TTL_SEC} s`)
  const key = createPrivateKey(privateKeyPem.trim().replace(/\\n/g, '\n') + '\n')
  if (key.asymmetricKeyType !== 'ec' || key.asymmetricKeyDetails?.namedCurve !== 'prime256v1') throw new Error('the key is not a P-256 (.p8) key')
  const iat = Math.floor(now / 1000)
  const exp = iat + ttlSec
  const input = `${b64url(JSON.stringify({ alg: 'ES256', kid: keyId }))}.${b64url(JSON.stringify({ iss: teamId, iat, exp, aud: 'https://appleid.apple.com', sub: clientId }))}`
  return { jwt: `${input}.${b64url(sign('sha256', Buffer.from(input), { key, dsaEncoding: 'ieee-p1363' }))}`, exp }
}

function parseArgs(argv) {
  const out = {}
  for (let i = 0; i < argv.length; i++) {
    const m = /^--([a-z-]+)(?:=(.*))?$/.exec(argv[i])
    if (!m) throw new Error(`unknown argument: ${argv[i]}`)
    out[m[1]] = m[2] ?? argv[++i]
  }
  return out
}

function main() {
  const usage = 'usage: node scripts/apple-client-secret.mjs --team-id <TEAM> --key-id <KEY> --client-id <SERVICES_ID> --key-file <AuthKey.p8>'
  let args
  try {
    args = parseArgs(process.argv.slice(2))
  } catch (error) {
    console.error(error.message, '\n' + usage)
    process.exit(2)
  }
  const { 'team-id': teamId, 'key-id': keyId, 'client-id': clientId, 'key-file': keyFile } = args
  if (!teamId || !keyId || !clientId || !keyFile) {
    console.error(usage)
    process.exit(2)
  }
  let privateKeyPem
  try {
    privateKeyPem = readFileSync(keyFile, 'utf8')
  } catch {
    console.error('could not read the key file')
    process.exit(1)
  }
  try {
    const { jwt, exp } = makeClientSecret({ teamId, keyId, clientId, privateKeyPem })
    process.stdout.write(jwt + '\n')
    console.error(`expires: ${new Date(exp * 1000).toISOString()} (make a new one before then)`)
  } catch (error) {
    // Message only; never the key contents.
    console.error('could not sign:', error instanceof Error && !error.message.includes('PRIVATE') ? error.message : 'invalid key')
    process.exit(1)
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main()
