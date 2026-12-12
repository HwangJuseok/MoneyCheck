import { useEffect } from 'react'
import { WifiOff } from 'lucide-react'
import { actions, useApp } from '../data/appStore'
import { Calendar } from '../components/Calendar'
import { Dashboard } from '../components/Dashboard'
import { DayList } from '../components/DayList'
import { Fabs } from '../components/Fabs'
import { GroupTabs } from '../components/GroupTabs'
import { PaymentSourceChips } from '../components/PaymentSourceChips'
import { RightPanel } from '../components/RightPanel'
import { TopBar } from '../components/TopBar'
import { headerPalette, headerPanelVars } from '../data/headerColors'
import { setStatusBarColor } from '../data/statusBar'
import { useIsDarkScheme } from '../hooks/useColorScheme'
import { DESKTOP_QUERY, useMediaQuery } from '../hooks/useMediaQuery'
import { useOnline } from '../hooks/useOnline'
import { GraphContent } from './GraphSheet'
import { ListContent } from './ListSheet'
import styles from './MainScreen.module.css'

function isTypingTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false
  return target.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName)
}

/** Keyboard: ←/→ change month, T jumps to today (ignored while a sheet is open or typing). */
function useMainKeyboard(): void {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey) return
      if (actions().sheet || isTypingTarget(e.target)) return
      if (e.key === 'ArrowLeft') {
        e.preventDefault()
        actions().moveMonth(-1)
      } else if (e.key === 'ArrowRight') {
        e.preventDefault()
        actions().moveMonth(1)
      } else if (e.key === 't' || e.key === 'T') {
        actions().goToday()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])
}

function StatusBanner() {
  const status = useApp((s) => s.status)
  const error = useApp((s) => s.error)
  const online = useOnline()
  if (status === 'offline' || !online) {
    return (
      <div className={styles.banner} data-kind="offline" role="status">
        <span className={styles.bannerText}>
          <WifiOff size={14} aria-hidden="true" />
          오프라인이에요. 연결되면 자동으로 맞춰요.
        </span>
      </div>
    )
  }
  if (status === 'error') {
    return (
      <div className={styles.banner} data-kind="error" role="alert">
        <span>동기화하지 못했어요{error ? ` (${error})` : ''}.</span>
        <button type="button" className={styles.retry} onClick={() => void actions().pull()}>
          다시 시도
        </button>
      </div>
    )
  }
  return null
}

/** Demo notice, in the page flow under the header panel (where the status banner goes), so it covers nothing. */
function DemoBadge() {
  const mode = useApp((s) => s.mode)
  if (mode !== 'demo') return null
  return (
    <span className={styles.demoBadge} title="Supabase 없이 메모리에 저장되는 데모 데이터예요. 새로고침하면 처음 상태로 돌아가요.">
      데모 모드
    </span>
  )
}

/**
 * The status-bar area takes the header panel color (design comp D: the panel reaches the very top), see
 * data/statusBar.ts: the page canvas (<html> background) and theme-color are the panel color while this screen
 * is shown, and go back to the ground when it goes away (login, onboarding, …). The fixed strip below (as tall
 * as the top safe area) keeps the panel color under the status bar of the home-screen app while the page is
 * scrolled, instead of the numbers running under the clock.
 */
function useStatusBarColor(color: string): void {
  useEffect(() => {
    setStatusBarColor(color)
    return () => setStatusBarColor(null)
  }, [color])
}

export function MainScreen() {
  const desktop = useMediaQuery(DESKTOP_QUERY)
  const rightTab = useApp((s) => s.rightTab)
  const headerColor = useApp((s) => s.prefs.headerColor)
  const dark = useIsDarkScheme()
  useMainKeyboard()
  useStatusBarColor(headerPalette(headerColor, dark).bg)

  const onList = desktop ? () => actions().setRightTab('month') : () => actions().openSheet({ kind: 'list' })
  const onGraph = desktop ? () => actions().setRightTab('graph') : () => actions().openSheet({ kind: 'graph' })

  return (
    <div className={styles.screen} data-layout={desktop ? 'desktop' : 'single'}>
      <div className={styles.statusBar} aria-hidden="true" />
      <main className={styles.main}>
        {/* Header panel (design comp D): top bar, group tabs and month summary on the 상단 색상 colors, from the
            very top. */}
        <div className={styles.panel} style={headerPanelVars(headerColor, dark) as React.CSSProperties}>
          <TopBar
            onList={onList}
            onGraph={onGraph}
            listActive={desktop && rightTab === 'month'}
            graphActive={desktop && rightTab === 'graph'}
          />
          <GroupTabs />
          <Dashboard />
        </div>
        <StatusBanner />
        <DemoBadge />
        <PaymentSourceChips />
        <Calendar />
        {!desktop && <DayList />}
        {!desktop && <Fabs />}
      </main>
      {desktop && (
        <div className={styles.side}>
          <RightPanel month={<ListContent embedded />} graph={<GraphContent embedded />} />
          <Fabs />
        </div>
      )}
    </div>
  )
}
