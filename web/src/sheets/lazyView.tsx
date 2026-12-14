import { lazy, useState, type ComponentType } from 'react'
import { loadChunk } from './loadChunk'

/** Resets of views whose chunk failed to load, run by retryFailedViews(). */
const failedViews = new Set<() => void>()

/**
 * Lets views whose chunk failed load again on their next render. Called when the error message
 * (sheets/LazyBoundary.tsx) goes away, e.g. the sheet is closed.
 */
export function retryFailedViews(): void {
  for (const reset of failedViews) reset()
  failedViews.clear()
}

export interface LazyView<P extends object> {
  /** Renders the real component; suspends (needs a <Suspense> above) only while its chunk is not loaded yet. */
  Component: ComponentType<P>
  /** Starts loading the chunk in the background (idle prefetch). Never rejects and never reloads the page. */
  preload: () => Promise<void>
  /** Whether the chunk is in (Component then renders without suspending). */
  isLoaded: () => boolean
}

/**
 * A component whose code is split into its own chunk (`load` = `() => import('…')`).
 *
 * Once the chunk is in (prefetched or opened before), the component renders right away without suspending,
 * so a prefetched sheet shows its content on the first frame. When the user opens it and the load fails, the
 * page reloads once (see ./loadChunk). A failed load is not cached: after the error message is closed, the next
 * open tries again.
 */
export function lazyView<M, P extends object>(load: () => Promise<M>, pick: (module: M) => ComponentType<P>): LazyView<P> {
  let loaded: ComponentType<P> | undefined
  let pending: Promise<{ default: ComponentType<P> }> | undefined
  // Set once something on screen waits for the chunk: only then may a failure reload the page.
  let needed = false

  const start = () =>
    (pending ??= loadChunk(load, () => needed).then(
      (module) => ({ default: (loaded = pick(module)) }),
      (error: unknown) => {
        pending = undefined
        // Not replaced right away: a render retried now must see the same failed lazy and show the error
        // (a fresh one would load again, fail again, … in a loop). The next open after the error gets a new one.
        failedViews.add(() => {
          Lazy = makeLazy()
        })
        throw error
      },
    ))
  const makeLazy = () =>
    lazy(() => {
      needed = true
      return start()
    })
  let Lazy = makeLazy()

  function LazyViewComponent(props: P) {
    // Chosen once per mount: switching from the lazy wrapper to the loaded component later would remount it.
    const [Target] = useState<ComponentType<P>>(() => loaded ?? Lazy)
    return <Target {...props} />
  }

  return {
    Component: LazyViewComponent,
    preload: () =>
      start().then(
        () => undefined,
        () => undefined,
      ),
    isLoaded: () => loaded !== undefined,
  }
}
