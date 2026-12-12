// 테마 설정 / 글자 스타일 / 캘린더 설정 (device-local prefs, applied immediately).

import { Smile } from 'lucide-react'
import { APP_THEMES, dottedDateWithWeekday, type AppTheme } from '../../domain'
import { actions, useApp } from '../../data/appStore'
import { FONT_STYLE_LABELS, FONT_STYLES, THEME_LABELS } from '../../data/prefs'
import { SettingsCheckRow, SettingsGroup, SettingsPageHeader, SettingsRow, SettingsToggle } from './SettingsUI'
import styles from './Settings.module.css'

interface PageProps {
  onBack: () => void
}

const THEME_PREVIEW: Record<AppTheme, { bg: string; accent: string; subtitle?: string }> = {
  System: { bg: 'linear-gradient(135deg, #F7F2E6 50%, #211E1A 50%)', accent: '#2B4FA0', subtitle: '기기 설정에 따라 밝게 / 어둡게' },
  Light: { bg: '#F7F2E6', accent: '#2B4FA0' },
  Dark: { bg: '#211E1A', accent: '#8FB0F0' },
  Pink: { bg: '#FFF5F7', accent: '#C2255A' },
  BlackPink: { bg: '#000000', accent: '#FF2A85' },
}

export function SettingsThemePage({ onBack }: PageProps) {
  const theme = useApp((s) => s.prefs.theme)
  return (
    <>
      <SettingsPageHeader title="테마 설정" onBack={onBack} />
      <SettingsGroup footer="테마는 이 기기에만 저장돼요.">
        <div role="radiogroup" aria-label="테마" style={{ display: 'contents' }}>
          {APP_THEMES.map((t) => (
            <SettingsCheckRow
              key={t}
              title={THEME_LABELS[t]}
              subtitle={THEME_PREVIEW[t].subtitle}
              selected={theme === t}
              onSelect={() => actions().setPref('theme', t)}
              leading={
                <span className={styles.themeSwatch} style={{ background: THEME_PREVIEW[t].bg }} aria-hidden="true">
                  <span className={styles.themeSwatchDot} style={{ background: THEME_PREVIEW[t].accent }} />
                </span>
              }
            />
          ))}
        </div>
      </SettingsGroup>
    </>
  )
}

export function SettingsFontPage({ onBack }: PageProps) {
  const fontStyle = useApp((s) => s.prefs.fontStyle)
  return (
    <>
      <SettingsPageHeader title="글자 스타일" onBack={onBack} />
      <div className={styles.preview}>
        <Smile size={48} strokeWidth={1.8} style={{ color: 'var(--accent)' }} aria-hidden="true" />
        <span className={styles.periodText}>{dottedDateWithWeekday(new Date())}</span>
        <span className={styles.previewSentence}>꼬박꼬박 오늘의 지출을 기록해보세요.</span>
        <span className={styles.periodText}>글꼴을 변경할 수 있어요!</span>
      </div>
      <SettingsGroup title="글꼴 선택" footer="기기에 해당 글꼴이 없으면 비슷한 글꼴로 보여요.">
        <div role="radiogroup" aria-label="글꼴" style={{ display: 'contents' }}>
          {FONT_STYLES.map((f) => (
            <SettingsCheckRow
              key={f}
              title={
                <span className={styles.fontLabel} data-font={f}>
                  {FONT_STYLE_LABELS[f]}
                </span>
              }
              selected={fontStyle === f}
              onSelect={() => actions().setPref('fontStyle', f)}
            />
          ))}
        </div>
      </SettingsGroup>
    </>
  )
}

export function SettingsCalendarPage({ onBack }: PageProps) {
  const startWeekday = useApp((s) => s.prefs.calendarStartWeekday)
  const showYearly = useApp((s) => s.prefs.showYearlyTotal)
  return (
    <>
      <SettingsPageHeader title="캘린더 설정" onBack={onBack} />
      <SettingsGroup title="캘린더 시작 요일">
        <div role="radiogroup" aria-label="캘린더 시작 요일" style={{ display: 'contents' }}>
          <SettingsCheckRow title="일요일" selected={startWeekday === 1} onSelect={() => actions().setPref('calendarStartWeekday', 1)} />
          <SettingsCheckRow title="월요일" selected={startWeekday === 2} onSelect={() => actions().setPref('calendarStartWeekday', 2)} />
        </div>
      </SettingsGroup>
      <SettingsGroup title="요약 표시" footer="메인 화면 요약에 연간 합계를 함께 보여줘요.">
        <SettingsRow
          title="연간 합계 표시"
          trailing={
            <SettingsToggle label="연간 합계 표시" checked={showYearly} onChange={(v) => actions().setPref('showYearlyTotal', v)} />
          }
        />
      </SettingsGroup>
    </>
  )
}
