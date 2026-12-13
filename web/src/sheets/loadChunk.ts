// Loading code-split chunks (dynamic import()) with one page reload when a chunk is missing.
//
// After a new deploy, a page that is still open runs the old index.html, whose chunk files are gone from the
// server: import() fails. Reloading picks up the new index.html and its chunks. sessionStorage remembers the
// reload so a chunk that keeps failing (offline, a broken deploy) shows the error instead of reloading in a loop.

/** sessionStorage key: time (ms) of the last reload done for a failed chunk. */
export const CHUNK_RELOAD_KEY = 'mc.chunkReloadAt'
/** No second reload within this time after the last one. */
export const CHUNK_RELOAD_WINDOW_MS = 60_000

interface ReloadEnv {
  storage: Pick<Storage, 'getItem' | 'setItem'> | null
  online: boolean
  now: number
}

/** Whether a failed chunk load should reload the page (and if so, marks the reload in `storage`). */
export function claimChunkReload({ storage, online, now }: ReloadEnv): boolean {
  // Offline: the reload would fail too (and lose the page); without storage there is no loop guard.
  if (!online || !storage) return false
  try {
    const last = Number(storage.getItem(CHUNK_RELOAD_KEY))
    if (Number.isFinite(last) && last > 0 && now - last >= 0 && now - last < CHUNK_RELOAD_WINDOW_MS) return false
    storage.setItem(CHUNK_RELOAD_KEY, String(now))
    return true
  } catch {
    return false
  }
}

function browserEnv(): ReloadEnv {
  let storage: Storage | null
  try {
    storage = window.sessionStorage
  } catch {
    storage = null
  }
  return { storage, online: navigator.onLine !== false, now: Date.now() }
}

/** A chunk that could not be loaded (the original error is `cause`). */
export class ChunkLoadError extends Error {
  constructor(cause: unknown) {
    super(cause instanceof Error ? cause.message : String(cause), { cause })
    this.name = 'ChunkLoadError'
  }
}

/**
 * Runs `load` (an `() => import('…')`). On failure, when `reload()` says so, reloads the page once and leaves
 * the returned promise pending (the page goes away); otherwise rejects with a ChunkLoadError.
 */
export function loadChunk<T>(load: () => Promise<T>, reload: () => boolean = () => true): Promise<T> {
  return load().catch((error: unknown) => {
    if (reload() && claimChunkReload(browserEnv())) {
      window.location.reload()
      return new Promise<T>(() => {})
    }
    throw new ChunkLoadError(error)
  })
}
