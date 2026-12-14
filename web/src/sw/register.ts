// Registers the service worker (/sw.js, built from ./sw.ts) and applies new deploys.
//
// The worker serves the app from its cache, so a launch shows the version that was installed before. A new
// deploy is found by the update check (every page load, and when the app comes back to the foreground); its
// worker installs in the background (downloading only changed files) and then waits. It is switched on, with
// one reload, at a safe moment:
//   - right after launch: within LAUNCH_WINDOW_MS of page start and before the first tap / key press, or
//   - when the app comes back after being in the background for RESUME_MIN_HIDDEN_MS or more
//     (an iPhone home-screen app is often resumed rather than started again),
// and only when no sheet / dialog is open and no field is being edited. A closed app that is started again
// gets the new worker directly (no page is left on the old one). sessionStorage limits this to one reload per
// RELOAD_WINDOW_MS, so it can never loop; chunk reloads (../sheets/loadChunk.ts) keep their own guard.

export const SW_URL = '/sw.js'
/**
 * Message that activates a waiting worker. Same value as SKIP_WAITING_MESSAGE in ./routes.ts (register.test.ts
 * checks): not imported from there, because a module shared with the app would be split into a chunk sw.js
 * cannot load.
 */
export const SKIP_WAITING_MESSAGE = 'mc-sw-skip-waiting'
/** sessionStorage key: time (ms) of the last reload done to switch to a new worker. */
export const SW_RELOAD_KEY = 'mc.swReloadAt'
export const RELOAD_WINDOW_MS = 60_000
/** An update found this soon after start (and before any input) is applied right away. */
export const LAUNCH_WINDOW_MS = 10_000
/** Coming back to the foreground after at least this long counts as a new launch. */
export const RESUME_MIN_HIDDEN_MS = 30_000
/** At most one update check per this interval when the app comes to the foreground. */
export const UPDATE_CHECK_INTERVAL_MS = 60_000

export type ApplyMoment =
  | { kind: 'launch'; msSinceStart: number; interacted: boolean }
  | { kind: 'resume'; hiddenMs: number }

/** Whether a waiting worker may be switched on now (the page reloads). `busy`: a sheet/dialog is open or typing. */
export function shouldApplyUpdate(moment: ApplyMoment, busy: boolean): boolean {
  if (busy) return false
  if (moment.kind === 'launch') return !moment.interacted && moment.msSinceStart <= LAUNCH_WINDOW_MS
  return moment.hiddenMs >= RESUME_MIN_HIDDEN_MS
}

/** Whether the reload may happen (and if so, marks it in `storage`): at most one per RELOAD_WINDOW_MS. */
export function claimSwReload(storage: Pick<Storage, 'getItem' | 'setItem'> | null, now: number): boolean {
  if (!storage) return false
  try {
    const last = Number(storage.getItem(SW_RELOAD_KEY))
    if (Number.isFinite(last) && last > 0 && now - last >= 0 && now - last < RELOAD_WINDOW_MS) return false
    storage.setItem(SW_RELOAD_KEY, String(now))
    return true
  } catch {
    return false
  }
}

interface ElementLike {
  tagName: string
  isContentEditable?: boolean
}

interface DocumentLike {
  querySelector(selectors: string): unknown
  activeElement: ElementLike | null
}

/** A sheet, dialog or confirmation is open, or a text field has focus: a reload would lose what the user is doing. */
export function isBusy(doc: DocumentLike): boolean {
  if (doc.querySelector('[role="dialog"], [role="alertdialog"], [aria-modal="true"]')) return true
  const active = doc.activeElement
  if (!active) return false
  return active.isContentEditable === true || ['INPUT', 'TEXTAREA', 'SELECT'].includes(active.tagName)
}

function sessionStore(): Storage | null {
  try {
    return window.sessionStorage
  } catch {
    return null
  }
}

async function start(): Promise<void> {
  const container = navigator.serviceWorker
  // Start of the current "launch": page load, or coming back after RESUME_MIN_HIDDEN_MS in the background.
  let startedAt = Date.now()
  let interacted = false
  const markInteracted = () => {
    interacted = true
  }
  const watchInput = () => {
    interacted = false
    window.addEventListener('pointerdown', markInteracted, { capture: true, once: true, passive: true })
    window.addEventListener('keydown', markInteracted, { capture: true, once: true, passive: true })
  }
  watchInput()

  let switching = false
  container.addEventListener('controllerchange', () => {
    // Only the switch this page asked for reloads (first install / other tabs: keep running).
    if (!switching) return
    switching = false
    window.location.reload()
  })

  const registration = await container.register(SW_URL, { scope: '/', updateViaCache: 'none' })
  // Look for a new deploy now (the browser's own check on navigation is not guaranteed on every launch).
  if (registration.active) registration.update().catch(() => undefined)

  const tryApply = (moment: ApplyMoment) => {
    const waiting = registration.waiting
    // No controller: this page is not served by any worker yet, nothing old to replace.
    if (!waiting || !container.controller || switching) return
    if (document.visibilityState !== 'visible') return
    if (!shouldApplyUpdate(moment, isBusy(document))) return
    if (!claimSwReload(sessionStore(), Date.now())) return
    switching = true
    waiting.postMessage({ type: SKIP_WAITING_MESSAGE })
  }
  const atLaunch = (): ApplyMoment => ({ kind: 'launch', msSinceStart: Date.now() - startedAt, interacted })

  const whenInstalled = (worker: ServiceWorker | null) => {
    worker?.addEventListener('statechange', () => {
      if (worker.state === 'installed') tryApply(atLaunch())
    })
  }
  registration.addEventListener('updatefound', () => whenInstalled(registration.installing))
  // The browser's own update check on navigation may already be installing one.
  whenInstalled(registration.installing)
  // Installed during an earlier session and still waiting (e.g. another tab kept the old one alive).
  tryApply(atLaunch())

  let hiddenAt: number | null = null
  let lastCheck = Date.now()
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') {
      hiddenAt = Date.now()
      return
    }
    const now = Date.now()
    const hiddenMs = hiddenAt === null ? 0 : now - hiddenAt
    hiddenAt = null
    tryApply({ kind: 'resume', hiddenMs })
    if (hiddenMs >= RESUME_MIN_HIDDEN_MS) {
      // A new launch for the update found by the check below.
      startedAt = now
      watchInput()
    }
    if (now - lastCheck >= UPDATE_CHECK_INTERVAL_MS) {
      lastCheck = now
      registration.update().catch(() => undefined)
    }
  })
}

/** Registers the worker after the page has loaded (production builds only). Never throws. */
export function registerServiceWorker(): void {
  if (!import.meta.env.PROD || typeof navigator === 'undefined' || !('serviceWorker' in navigator)) return
  const run = () => {
    start().catch(() => undefined)
  }
  if (document.readyState === 'complete') run()
  else window.addEventListener('load', run, { once: true })
}
