import { v4 as uuidv4, v5 as uuidv5 } from 'uuid'

/** Random id for a new record (lowercase uuid v4). */
export function newId(): string {
  return uuidv4().toLowerCase()
}

const UUID_TEXT_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

/**
 * UUID text → 16 bytes without version/variant validation (iOS UUID and Node crypto accept any
 * 128-bit value as a namespace; the `uuid` package's parser would reject e.g. 1111…-3333-4444-…).
 */
function uuidBytes(text: string): Uint8Array {
  if (!UUID_TEXT_RE.test(text)) throw new TypeError(`Invalid UUID: ${text}`)
  const hex = text.replace(/-/g, '')
  const bytes = new Uint8Array(16)
  for (let i = 0; i < 16; i++) bytes[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16)
  return bytes
}

/** Deterministic UUID v5 (SHA-1, UTF-8 name), lowercase. `namespace` may be upper or lower case. */
export function uuidV5(name: string, namespace: string): string {
  return uuidv5(name, uuidBytes(namespace)).toLowerCase()
}

/** Id of a recurring occurrence: uuidv5(name: "yyyy-MM", namespace: seriesId). */
export function occurrenceId(seriesId: string, yearMonth: string): string {
  return uuidV5(yearMonth, seriesId)
}
