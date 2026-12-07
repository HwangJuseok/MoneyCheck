import { describe, expect, it } from 'vitest'
import { newId, occurrenceId, uuidV5 } from './uuid'

describe('uuid', () => {
  it('matches contract v5 vectors', () => {
    expect(uuidV5('python.org', '6ba7b810-9dad-11d1-80b4-00c04fd430c8')).toBe('886313e1-3b8a-5372-9b90-0c9aee199e5d')
    expect(occurrenceId('11111111-2222-3333-4444-555555555555', '2026-12')).toBe('3a5e1ac8-d4f8-53a2-99b8-6f1b98f96b17')
  })

  it('accepts an uppercase namespace and returns lowercase', () => {
    expect(occurrenceId('11111111-2222-3333-4444-555555555555'.toUpperCase(), '2026-12')).toBe(
      '3a5e1ac8-d4f8-53a2-99b8-6f1b98f96b17',
    )
  })

  it('newId is a lowercase v4', () => {
    const id = newId()
    expect(id).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/)
    expect(newId()).not.toBe(id)
  })
})
