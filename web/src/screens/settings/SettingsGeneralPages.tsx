// 테마 설정 / 글자 스타일 / 숫자 글꼴 / 캘린더 설정 (device-local prefs, applied immediately).

import { useRef, type ReactNode } from 'react'
import { LoaderCircle, Smile } from 'lucide-react'
import { APP_THEMES, dottedDateWithWeekday, type AppTheme } from '../../domain'
import { actions, useApp } from '../../data/appStore'
import { fontLoader, useFontLoadStatus, WEB_FONTS } from '../../data/fontLoader'
import { NUMBER_FONT_LABELS, NUMBER_FONT_SAMPLE, NUMBER_FONTS } from '../../data/numberFont'
import {
  FONT_STYLE_LABELS,
  FONT_STYLES,
  isDownloadableFontStyle,
  THEME_LABELS,
  type DownloadableFontStyle,
  type FontStyle,
} from '../../data/prefs'
import { SettingsCheckRow, SettingsGroup, SettingsPageHeader, SettingsRow, SettingsToggle } from './SettingsUI'
import styles from './Settings.module.css'

interface PageProps {
  onBack: () => void
}

const THEME_PREVIEW: Record<AppTheme, { bg: string; accent: string; subtitle?: string }> = {
  System: { bg: 'linear-gradient(135deg, #F1F2F4 50%, #1D2025 50%)', accent: '#1F62E0', subtitle: '기기 설정에 따라 밝게 / 어둡게' },
  Light: { bg: '#F1F2F4', accent: '#1F62E0' },
  Dark: { bg: '#1D2025', accent: '#76A6FF' },
  Pink: { bg: '#FCEDF2', accent: '#C2255A' },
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

const FONT_DESCRIPTIONS: Record<DownloadableFontStyle, string> = {
  pretendard: '깔끔한 고딕',
  jua: '굵고 동글동글',
  gaegu: '귀여운 손글씨',
  gowundodum: '부드러운 돋움',
}

const FONT_LOAD_FAILED = '글꼴을 내려받지 못했어요. 인터넷 연결을 확인하고 다시 골라 주세요.'

function FontStyleRow({ style, selected, onSelect }: { style: FontStyle; selected: boolean; onSelect: () => void }) {
  const status = useFontLoadStatus(style)
  let subtitle: ReactNode = null
  if (isDownloadableFontStyle(style)) {
    const description = FONT_DESCRIPTIONS[style]
    if (status === 'loading') {
      subtitle = (
        <span className={styles.fontStatus}>
          <LoaderCircle className={styles.fontSpinner} size={14} strokeWidth={2.2} aria-hidden="true" />
          글꼴을 내려받는 중이에요
        </span>
      )
    } else if (status === 'error') {
      subtitle = <span className={styles.fontError}>글꼴을 받지 못했어요. 다시 눌러 주세요.</span>
    } else if (status === 'idle') {
      subtitle = `${description} · 처음 고를 때 ${WEB_FONTS[style].sizeLabel}를 내려받아요`
    } else {
      subtitle = description
    }
  }
  return (
    <SettingsCheckRow
      title={
        <span className={styles.fontLabel} data-font={style} aria-busy={status === 'loading' || undefined}>
          {FONT_STYLE_LABELS[style]}
        </span>
      }
      subtitle={subtitle}
      selected={selected}
      onSelect={onSelect}
    />
  )
}

export function SettingsFontPage({ onBack }: PageProps) {
  const fontStyle = useApp((s) => s.prefs.fontStyle)
  // Latest tap wins: a font that finishes downloading after another style was picked is not applied.
  const requested = useRef<FontStyle | null>(null)

  const select = (style: FontStyle) => {
    requested.current = style
    if (fontLoader.status(style) === 'loaded') {
      actions().setPref('fontStyle', style)
      return
    }
    // Downloadable style: apply once its files are loaded, so the screen never sits on a half-ready font.
    fontLoader.load(style).then(
      () => {
        if (requested.current === style) actions().setPref('fontStyle', style)
      },
      () => {
        if (requested.current === style) actions().showToast(FONT_LOAD_FAILED, 'error')
      },
    )
  }

  return (
    <>
      <SettingsPageHeader title="글자 스타일" onBack={onBack} />
      <div className={styles.preview}>
        <Smile size={48} strokeWidth={1.8} style={{ color: 'var(--accent)' }} aria-hidden="true" />
        <span className={styles.periodText}>{dottedDateWithWeekday(new Date())}</span>
        <span className={styles.previewSentence}>꼬박꼬박 오늘의 지출을 기록해보세요.</span>
        <span className={styles.periodText}>글꼴을 변경할 수 있어요!</span>
      </div>
      <SettingsGroup
        title="글꼴 선택"
        footer="기기에 해당 글꼴이 없으면 비슷한 글꼴로 보여요. Pretendard, 주아, 개구, 고운돋움은 처음 고를 때 한 번만 내려받아요."
      >
        <div role="radiogroup" aria-label="글꼴" style={{ display: 'contents' }}>
          {FONT_STYLES.map((f) => (
            <FontStyleRow key={f} style={f} selected={fontStyle === f} onSelect={() => select(f)} />
          ))}
        </div>
      </SettingsGroup>
    </>
  )
}

/**
 * 숫자 글꼴: each row shows the sample line in that numeral font (over the current 글자 스타일), radio rows with a
 * checkmark. Applied at once and kept on this device only (iOS NumberFontSettingsView).
 */
export function SettingsNumberFontPage({ onBack }: PageProps) {
  const numberFont = useApp((s) => s.prefs.numberFont)
  return (
    <>
      <SettingsPageHeader title="숫자 글꼴" onBack={onBack} />
      <SettingsGroup
        title="글꼴 선택"
        footer="숫자와 원·년·월·일 같은 단위 글자에 쓰여요. 숫자 글꼴에 없는 글자는 고른 글자 스타일로 보여요. 이 기기에만 저장돼요."
      >
        <div role="radiogroup" aria-label="숫자 글꼴" style={{ display: 'contents' }}>
          {NUMBER_FONTS.map((f) => (
            <SettingsCheckRow
              key={f}
              title={NUMBER_FONT_LABELS[f]}
              subtitle={
                <span className={styles.numberSample} data-num={f} aria-hidden="true">
                  {NUMBER_FONT_SAMPLE}
                </span>
              }
              selected={numberFont === f}
              onSelect={() => actions().setPref('numberFont', f)}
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
