import { useEffect, useState } from 'react'
import { WifiOff } from 'lucide-react'
import { actions, useApp } from '../data/appStore'
import { Fabs } from '../components/Fabs'
import { HomeColumn } from '../components/HomeColumn'
import { RightPanel } from '../components/RightPanel'
import { TopBar } from '../components/TopBar'
import { useHomeLayout } from '../components/useHomeLayout'
import { headerPalette } from '../data/headerColors'
import { setStatusBarColor } from '../data/statusBar'
import { useIsDarkScheme } from '../hooks/useColorScheme'
import { DESKTOP_QUERY, useMediaQuery } from '../hooks/useMediaQuery'
import { useOnline } from '../hooks/useOnline'
import { graphContentView, listContentView } from '../sheets/views'
import styles from './MainScreen.module.css'

// Desktop right panel tabs, loaded on first use (or by the idle prefetch with the list / graph sheets).
const ListContent = listContentView.Component
const GraphContent = graphContentView.Component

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
function useStatusBarColor(color: string | null): void {
  useEffect(() => {
    setStatusBarColor(color)
    return () => setStatusBarColor(null)
  }, [color])
}

/**
 * With the payment-source chips turned off (첫 화면 구성), a hidden filter would silently change the numbers:
 * go back to "전체" (iOS MainView onChange(of: showSourceChips, initial: true)), also when it was turned off
 * elsewhere (another tab).
 */
function useClearFilterWithoutChips(chipsShown: boolean): void {
  const hiddenCount = useApp((s) => s.hiddenPaymentSourceKeys.length)
  useEffect(() => {
    if (!chipsShown && hiddenCount > 0) actions().showAllSources()
  }, [chipsShown, hiddenCount])
}

export function MainScreen() {
  const desktop = useMediaQuery(DESKTOP_QUERY)
  const rightTab = useApp((s) => s.rightTab)
  const headerColor = useApp((s) => s.prefs.headerColor)
  const dark = useIsDarkScheme()
  const home = useHomeLayout()
  // 주간 달력 "한 달 보기": not stored, a reload shows one week again.
  const [weekExpanded, setWeekExpanded] = useState(false)
  useMainKeyboard()
  // Desktop: no status bar to color, and a panel-colored body would show around the two columns.
  useStatusBarColor(desktop ? null : headerPalette(headerColor, dark).bg)
  useClearFilterWithoutChips(home.visibility.sourceChips)

  const onList = desktop ? () => actions().setRightTab('month') : () => actions().openSheet({ kind: 'list' })
  const onGraph = desktop ? () => actions().setRightTab('graph') : () => actions().openSheet({ kind: 'graph' })

  return (
    <div className={styles.screen} data-layout={desktop ? 'desktop' : 'single'}>
      <div className={styles.statusBar} aria-hidden="true" />
      <main className={styles.main}>
        <HomeColumn
          order={home.order}
          visibility={home.visibility}
          weekly={home.weekly}
          weekExpanded={weekExpanded}
          onToggleWeek={() => setWeekExpanded((v) => !v)}
          includesDayList={!desktop}
          topBar={
            <TopBar
              onList={onList}
              onGraph={onGraph}
              listActive={desktop && rightTab === 'month'}
              graphActive={desktop && rightTab === 'graph'}
            />
          }
          afterPanel={
            <>
              <StatusBanner />
              <DemoBadge />
            </>
          }
        />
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
