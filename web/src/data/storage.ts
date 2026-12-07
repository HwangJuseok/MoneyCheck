// Safe localStorage access (works in tests / private mode where storage may be missing or throw).

export interface KeyValueStorage {
  getItem(key: string): string | null
  setItem(key: string, value: string): void
  removeItem(key: string): void
  /** Enumeration (window.localStorage and the memory storage have it). */
  readonly length?: number
  key?(index: number): string | null
}

/** In-memory storage used when window.localStorage is unavailable (and in tests). */
export function createMemoryStorage(): KeyValueStorage & { readonly length: number; key(index: number): string | null } {
  const map = new Map<string, string>()
  return {
    getItem: (key) => map.get(key) ?? null,
    setItem: (key, value) => void map.set(key, value),
    removeItem: (key) => void map.delete(key),
    get length() {
      return map.size
    },
    key: (index) => [...map.keys()][index] ?? null,
  }
}

/** Removes every key starting with `prefix` (no-op when the storage cannot be enumerated). */
export function removeKeysWithPrefix(storage: KeyValueStorage, prefix: string): void {
  try {
    const count = storage.length ?? 0
    const keys: string[] = []
    for (let i = 0; i < count; i += 1) {
      const key = storage.key?.(i)
      if (key != null && key.startsWith(prefix)) keys.push(key)
    }
    keys.forEach((key) => storage.removeItem(key))
  } catch {
    // best effort
  }
}

let fallback: KeyValueStorage | null = null

export function browserStorage(): KeyValueStorage {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      const probe = '__mc_probe__'
      window.localStorage.setItem(probe, '1')
      window.localStorage.removeItem(probe)
      return window.localStorage
    }
  } catch {
    // Fall through to memory storage.
  }
  fallback ??= createMemoryStorage()
  return fallback
}

export function readJson<T>(storage: KeyValueStorage, key: string): T | null {
  try {
    const text = storage.getItem(key)
    return text == null ? null : (JSON.parse(text) as T)
  } catch {
    return null
  }
}

export function writeJson(storage: KeyValueStorage, key: string, value: unknown): void {
  try {
    storage.setItem(key, JSON.stringify(value))
  } catch {
    // Quota exceeded or storage disabled: caching is best effort.
  }
}
