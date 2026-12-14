import { describe, expect, it } from 'vitest'
import {
  LAUNCH_WINDOW_MS,
  RELOAD_WINDOW_MS,
  RESUME_MIN_HIDDEN_MS,
  SKIP_WAITING_MESSAGE,
  SW_RELOAD_KEY,
  claimSwReload,
  isBusy,
  shouldApplyUpdate,
} from './register'
import { SKIP_WAITING_MESSAGE as WORKER_SKIP_WAITING_MESSAGE } from './routes'

function memoryStorage(initial: Record<string, string> = {}) {
  const data = new Map(Object.entries(initial))
  return {
    data,
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => void data.set(key, value),
  }
}

describe('shouldApplyUpdate', () => {
  it('applies right after launch, before the first tap', () => {
    expect(shouldApplyUpdate({ kind: 'launch', msSinceStart: 2_000, interacted: false }, false)).toBe(true)
    expect(shouldApplyUpdate({ kind: 'launch', msSinceStart: LAUNCH_WINDOW_MS, interacted: false }, false)).toBe(true)
  })

  it('waits once the user has started using the app', () => {
    expect(shouldApplyUpdate({ kind: 'launch', msSinceStart: 2_000, interacted: true }, false)).toBe(false)
    expect(shouldApplyUpdate({ kind: 'launch', msSinceStart: LAUNCH_WINDOW_MS + 1, interacted: false }, false)).toBe(false)
  })

  it('applies when the app comes back after a while, not after a quick app switch', () => {
    expect(shouldApplyUpdate({ kind: 'resume', hiddenMs: RESUME_MIN_HIDDEN_MS }, false)).toBe(true)
    expect(shouldApplyUpdate({ kind: 'resume', hiddenMs: RESUME_MIN_HIDDEN_MS - 1 }, false)).toBe(false)
  })

  it('never applies while a sheet or dialog is open or a field is being edited', () => {
    expect(shouldApplyUpdate({ kind: 'launch', msSinceStart: 0, interacted: false }, true)).toBe(false)
    expect(shouldApplyUpdate({ kind: 'resume', hiddenMs: 3_600_000 }, true)).toBe(false)
  })
})

describe('claimSwReload', () => {
  it('allows one reload per window (no reload loop)', () => {
    const storage = memoryStorage()
    expect(claimSwReload(storage, 1_000)).toBe(true)
    expect(storage.data.get(SW_RELOAD_KEY)).toBe('1000')
    expect(claimSwReload(storage, 1_000 + RELOAD_WINDOW_MS - 1)).toBe(false)
    expect(claimSwReload(storage, 1_000 + RELOAD_WINDOW_MS)).toBe(true)
  })

  it('never reloads without storage or when it throws', () => {
    expect(claimSwReload(null, 1_000)).toBe(false)
    const throwing = {
      getItem: () => {
        throw new Error('denied')
      },
      setItem: () => undefined,
    }
    expect(claimSwReload(throwing, 1_000)).toBe(false)
  })

  it('ignores a garbage or future timestamp', () => {
    expect(claimSwReload(memoryStorage({ [SW_RELOAD_KEY]: 'x' }), 1_000)).toBe(true)
    expect(claimSwReload(memoryStorage({ [SW_RELOAD_KEY]: '5000' }), 1_000)).toBe(true)
  })
})

describe('isBusy', () => {
  const doc = (open: boolean, active: { tagName: string; isContentEditable?: boolean } | null) => ({
    querySelector: () => (open ? {} : null),
    activeElement: active,
  })

  it('is busy with a dialog open or a field focused', () => {
    expect(isBusy(doc(true, null))).toBe(true)
    expect(isBusy(doc(false, { tagName: 'INPUT' }))).toBe(true)
    expect(isBusy(doc(false, { tagName: 'TEXTAREA' }))).toBe(true)
    expect(isBusy(doc(false, { tagName: 'DIV', isContentEditable: true }))).toBe(true)
  })

  it('is idle on the main screen', () => {
    expect(isBusy(doc(false, { tagName: 'BODY' }))).toBe(false)
    expect(isBusy(doc(false, { tagName: 'BUTTON' }))).toBe(false)
    expect(isBusy(doc(false, null))).toBe(false)
  })
})

it('uses the same skip-waiting message as the worker', () => {
  expect(SKIP_WAITING_MESSAGE).toBe(WORKER_SKIP_WAITING_MESSAGE)
})
