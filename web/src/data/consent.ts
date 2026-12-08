// AI receipt-reading consent (web). The server keeps the record (RPCs my_ai_consent / set_ai_consent) and
// /api/ocr refuses cloud reading without it (403 consent_required). This module caches the record for the
// signed-in user, remembers "기기 안에서만 읽기" on this device (localStorage mc.aiConsentDeclined) and asks
// before the first cloud call (ensure()). Any RPC failure (e.g. migration not applied yet) counts as
// "not granted" and never breaks on-device OCR.

import { useStore } from 'zustand'
import { createStore, type StoreApi } from 'zustand/vanilla'
import { AI_CONSENT_VERSION } from '../legal/consentText'
import { browserStorage, type KeyValueStorage } from './storage'
import { getSupabase } from './supabase'

export const AI_CONSENT_DECLINED_KEY = 'mc.aiConsentDeclined'
export const AI_CONSENT_SOURCE = 'web'

export interface AiConsentRecord {
  granted: boolean
  version: number | null
  grantedAt: string | null
}

/** granted: read with AI. ask: show the consent sheet first. declined: this device chose on-device only. */
export type AiConsentDecision = 'granted' | 'ask' | 'declined'

/** What the consent sheet answered. 'cancel' = closed without choosing (the import run stops). */
export type AiConsentChoice = 'agree' | 'decline' | 'cancel'

/** Outcome of ensure(): 'saveFailed' = agreed but the record could not be stored (read on the device). */
export type AiConsentStep = 'cloud' | 'local' | 'cancel' | 'saveFailed'

export type AiConsentStatus = 'idle' | 'loading' | 'ready' | 'error'

export interface AiConsentState {
  userId: string | null
  record: AiConsentRecord | null
  status: AiConsentStatus
  /** Device flag mc.aiConsentDeclined === '1'. */
  declined: boolean
}

// ---------------------------------------------------------------------------
// Pure helpers

function toVersion(value: unknown): number | null {
  const n = typeof value === 'string' ? Number(value) : value
  return typeof n === 'number' && Number.isFinite(n) ? n : null
}

/** RPC answer (object, or a one-row array for `returns table`) → record; anything else → not granted. */
export function parseAiConsent(data: unknown): AiConsentRecord {
  const row = Array.isArray(data) ? data[0] : data
  if (typeof row !== 'object' || row === null) return { granted: false, version: null, grantedAt: null }
  const fields = row as { granted?: unknown; version?: unknown; granted_at?: unknown }
  return {
    granted: fields.granted === true,
    version: toVersion(fields.version),
    grantedAt: typeof fields.granted_at === 'string' ? fields.granted_at : null,
  }
}

/** Granted for the current consent text (an older version must be asked again). */
export function isConsentCurrent(record: AiConsentRecord | null | undefined, required: number = AI_CONSENT_VERSION): boolean {
  return !!record && record.granted && (record.version ?? 0) >= required
}

/**
 * Server grant (current version) wins; otherwise a "기기 안에서만 읽기" choice on this device means no cloud
 * and no question; otherwise ask (never granted, revoked, or granted for an older text).
 */
export function aiConsentDecision(
  record: AiConsentRecord | null | undefined,
  declinedOnDevice: boolean,
  required: number = AI_CONSENT_VERSION,
): AiConsentDecision {
  if (isConsentCurrent(record, required)) return 'granted'
  return declinedOnDevice ? 'declined' : 'ask'
}

// ---------------------------------------------------------------------------
// Store

export type RpcCall = (fn: string, args?: Record<string, unknown>) => Promise<unknown>

export interface AiConsentDeps {
  rpc: RpcCall
  storage: KeyValueStorage
  version?: number
}

export interface AiConsentApi {
  store: StoreApi<AiConsentState>
  /** Session changed: loads the record for a new user, clears it on sign-out. */
  setUser(userId: string | null): void
  /** Re-reads my_ai_consent(). Never throws (failure → status 'error', not granted). */
  refresh(): Promise<void>
  /** set_ai_consent(granted). Throws on failure. On: clears the device "declined" flag; off: sets it. */
  setConsent(granted: boolean): Promise<void>
  /** "기기 안에서만 읽기": remember on this device, do not ask again. */
  decline(): void
  /** /api/ocr answered 403 consent_required: treat as not granted and re-read the record. */
  markRequired(): void
  /** Before the first cloud call of an import run. `ask` shows the consent sheet. */
  ensure(ask: () => Promise<AiConsentChoice>): Promise<AiConsentStep>
}

function readDeclined(storage: KeyValueStorage): boolean {
  try {
    return storage.getItem(AI_CONSENT_DECLINED_KEY) === '1'
  } catch {
    return false
  }
}

function writeDeclined(storage: KeyValueStorage, declined: boolean): void {
  try {
    if (declined) storage.setItem(AI_CONSENT_DECLINED_KEY, '1')
    else storage.removeItem(AI_CONSENT_DECLINED_KEY)
  } catch {
    // best effort
  }
}

export function createAiConsent({ rpc, storage, version = AI_CONSENT_VERSION }: AiConsentDeps): AiConsentApi {
  const store = createStore<AiConsentState>(() => ({
    userId: null,
    record: null,
    status: 'idle',
    declined: readDeclined(storage),
  }))
  let loading: Promise<void> | null = null

  const load = (): Promise<void> => {
    const userId = store.getState().userId
    if (!userId) return Promise.resolve()
    if (loading) return loading
    store.setState({ status: 'loading' })
    const run = (async () => {
      try {
        const record = parseAiConsent(await rpc('my_ai_consent'))
        if (store.getState().userId === userId) store.setState({ record, status: 'ready' })
      } catch {
        if (store.getState().userId === userId) store.setState({ record: null, status: 'error' })
      } finally {
        loading = null
      }
    })()
    loading = run
    return run
  }

  const setDeclined = (declined: boolean) => {
    writeDeclined(storage, declined)
    store.setState({ declined })
  }

  const api: AiConsentApi = {
    store,
    setUser(userId) {
      const id = userId?.toLowerCase() ?? null
      if (id === store.getState().userId) return
      loading = null
      store.setState({ userId: id, record: null, status: 'idle' })
      if (id) void load()
    },
    refresh: load,
    async setConsent(granted) {
      const data = await rpc('set_ai_consent', { p_granted: granted, p_version: version, p_source: AI_CONSENT_SOURCE })
      const parsed = parseAiConsent(data)
      // Some RPC versions may answer void: fall back to what we just stored.
      const record: AiConsentRecord =
        data == null ? { granted, version: granted ? version : null, grantedAt: null } : parsed
      store.setState({ record, status: 'ready' })
      setDeclined(!granted)
    },
    decline() {
      setDeclined(true)
    },
    markRequired() {
      const current = store.getState().record
      store.setState({ record: { granted: false, version: current?.version ?? null, grantedAt: null } })
      loading = null
      void load()
    },
    async ensure(ask) {
      if (!store.getState().userId) return 'local'
      if (store.getState().status !== 'ready') await load()
      const { record, declined } = store.getState()
      const decision = aiConsentDecision(record, declined, version)
      if (decision === 'granted') return 'cloud'
      if (decision === 'declined') return 'local'
      const choice = await ask()
      if (choice === 'cancel') return 'cancel'
      if (choice === 'decline') {
        api.decline()
        return 'local'
      }
      try {
        await api.setConsent(true)
        return isConsentCurrent(store.getState().record, version) ? 'cloud' : 'saveFailed'
      } catch {
        return 'saveFailed'
      }
    },
  }
  return api
}

async function supabaseRpc(fn: string, args?: Record<string, unknown>): Promise<unknown> {
  const { data, error } = await getSupabase().rpc(fn, args)
  if (error) throw new Error(error.message)
  return data
}

/** App-wide instance (Supabase RPCs, browser localStorage). */
export const aiConsent: AiConsentApi = createAiConsent({ rpc: supabaseRpc, storage: browserStorage() })

/** Selects from the consent store. Selectors must return stable values. */
export function useAiConsent<T>(selector: (state: AiConsentState) => T): T {
  return useStore(aiConsent.store, selector)
}
