import { describe, expect, it } from 'vitest'
import { CHUNK_RELOAD_KEY, CHUNK_RELOAD_WINDOW_MS, ChunkLoadError, claimChunkReload, loadChunk } from './loadChunk'

function memoryStorage(initial: Record<string, string> = {}) {
  const data = new Map(Object.entries(initial))
  return {
    data,
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => void data.set(key, value),
  }
}

describe('claimChunkReload', () => {
  it('reloads the first time and records when', () => {
    const storage = memoryStorage()
    expect(claimChunkReload({ storage, online: true, now: 1_000 })).toBe(true)
    expect(storage.data.get(CHUNK_RELOAD_KEY)).toBe('1000')
  })

  it('does not reload again within the window (no reload loop)', () => {
    const storage = memoryStorage({ [CHUNK_RELOAD_KEY]: '1000' })
    expect(claimChunkReload({ storage, online: true, now: 1_000 + CHUNK_RELOAD_WINDOW_MS - 1 })).toBe(false)
    expect(claimChunkReload({ storage, online: true, now: 1_000 + CHUNK_RELOAD_WINDOW_MS })).toBe(true)
  })

  it('never reloads offline or without storage', () => {
    expect(claimChunkReload({ storage: memoryStorage(), online: false, now: 1_000 })).toBe(false)
    expect(claimChunkReload({ storage: null, online: true, now: 1_000 })).toBe(false)
  })

  it('treats a broken stored value or a clock change as no earlier reload, and storage errors as no reload', () => {
    expect(claimChunkReload({ storage: memoryStorage({ [CHUNK_RELOAD_KEY]: 'x' }), online: true, now: 1_000 })).toBe(true)
    expect(claimChunkReload({ storage: memoryStorage({ [CHUNK_RELOAD_KEY]: '5000' }), online: true, now: 1_000 })).toBe(true)
    const throwing = {
      getItem: () => null,
      setItem: () => {
        throw new Error('quota')
      },
    }
    expect(claimChunkReload({ storage: throwing, online: true, now: 1_000 })).toBe(false)
  })
})

describe('loadChunk', () => {
  it('passes the module through', async () => {
    await expect(loadChunk(() => Promise.resolve({ value: 1 }))).resolves.toEqual({ value: 1 })
  })

  it('rejects with a ChunkLoadError when no reload is wanted', async () => {
    const cause = new TypeError('Failed to fetch dynamically imported module')
    const result = loadChunk(() => Promise.reject(cause), () => false)
    await expect(result).rejects.toBeInstanceOf(ChunkLoadError)
    await expect(result).rejects.toMatchObject({ cause, message: cause.message })
  })
})
