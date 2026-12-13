import { Component, Suspense, type ReactNode } from 'react'
import { retryFailedViews } from './lazyView'
import { ChunkLoadError } from './loadChunk'
import styles from './Placeholder.module.css'

interface LazyBoundaryProps {
  children: ReactNode
  /** Shown while the chunk loads (default: nothing; sheets pass an empty body). */
  fallback?: ReactNode
}

interface ErrorBoundaryState {
  error: unknown
}

/**
 * Catches a chunk that could not be loaded (offline, or still failing after the one reload). Other errors are
 * thrown on to the parent, as before the code split.
 */
class LoadErrorBoundary extends Component<{ children: ReactNode }, ErrorBoundaryState> {
  state: ErrorBoundaryState = { error: null }

  static getDerivedStateFromError(error: unknown): ErrorBoundaryState {
    return { error: error ?? new Error('unknown') }
  }

  componentWillUnmount() {
    if (this.state.error) retryFailedViews()
  }

  render() {
    const { error } = this.state
    if (!error) return this.props.children
    if (!(error instanceof ChunkLoadError)) throw error
    return (
      <div className={styles.placeholder} role="alert">
        <strong className={styles.title}>화면을 불러오지 못했어요</strong>
        <p className={styles.description}>인터넷 연결을 확인한 뒤 다시 열어 주세요.</p>
      </div>
    )
  }
}

/** Suspense + load-error message around a lazily loaded screen (sheets/views.ts). */
export function LazyBoundary({ children, fallback = null }: LazyBoundaryProps) {
  return (
    <LoadErrorBoundary>
      <Suspense fallback={fallback}>{children}</Suspense>
    </LoadErrorBoundary>
  )
}
