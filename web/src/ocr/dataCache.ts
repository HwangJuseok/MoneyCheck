// Tiny IndexedDB store for recognition data ('mc-ocr' → 'files', key → ArrayBuffer).

const DB_NAME = 'mc-ocr'
const STORE = 'files'

let dbPromise: Promise<IDBDatabase> | null = null

function openDb(): Promise<IDBDatabase> {
  if (!dbPromise) {
    dbPromise = new Promise<IDBDatabase>((resolve, reject) => {
      if (typeof indexedDB === 'undefined') {
        reject(new Error('IndexedDB unavailable'))
        return
      }
      const request = indexedDB.open(DB_NAME, 1)
      request.onupgradeneeded = () => request.result.createObjectStore(STORE)
      request.onsuccess = () => resolve(request.result)
      request.onerror = () => reject(request.error)
    })
    dbPromise.catch(() => {
      dbPromise = null
    })
  }
  return dbPromise
}

function run<T>(mode: IDBTransactionMode, body: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  return openDb().then(
    (db) =>
      new Promise<T>((resolve, reject) => {
        const tx = db.transaction(STORE, mode)
        const request = body(tx.objectStore(STORE))
        tx.oncomplete = () => resolve(request.result)
        tx.onerror = () => reject(tx.error ?? request.error)
        tx.onabort = () => reject(tx.error ?? new Error('IndexedDB transaction aborted'))
      }),
  )
}

export async function readFile(key: string): Promise<ArrayBuffer | null> {
  const value = await run<unknown>('readonly', (s) => s.get(key))
  return value instanceof ArrayBuffer ? value : null
}

export async function hasFile(key: string): Promise<boolean> {
  return (await run<number>('readonly', (s) => s.count(key))) > 0
}

export function writeFile(key: string, data: ArrayBuffer): Promise<IDBValidKey> {
  return run('readwrite', (s) => s.put(data, key))
}

/** Removes entries that are not in `keep` (data of an older model version). */
export async function pruneFiles(keep: readonly string[]): Promise<void> {
  const keys = await run<IDBValidKey[]>('readonly', (s) => s.getAllKeys())
  const stale = keys.filter((k) => typeof k === 'string' && !keep.includes(k))
  for (const key of stale) await run('readwrite', (s) => s.delete(key))
}
