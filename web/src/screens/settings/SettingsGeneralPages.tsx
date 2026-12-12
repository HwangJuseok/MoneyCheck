// 테마 설정 / 글꼴 / 캘린더 설정 (device-local prefs, applied immediately). 첫 화면 구성 is
// SettingsHomeLayoutPage.tsx.

import { useRef } from 'react'
import { APP_THEMES, type AppTheme } from '../../domain'
import { actions, useApp } from '../../data/appStore'
import { fontLoader } from '../../data/fontLoader'
import { FONT_STYLES, THEME_LABELS, type FontStyle } from '../../data/prefs'
import { FontStylePreviewRow } from './FontStylePreviewRow'
import { SettingsCheckRow, SettingsGroup, SettingsPageHeader } from './SettingsUI'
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

const FONT_LOAD_FAILED = '글꼴을 내려받지 못했어요. 인터넷 연결을 확인하고 다시 골라 주세요.'

export function SettingsFontPage({ onBack }: PageProps) {
  const fontStyle = useApp((s) => s.prefs.fontStyle)
  // Latest tap wins: a font that finishes loading after another style was picked is not applied.
  const requested = useRef<FontStyle | null>(null)

  const select = (style: FontStyle) => {
    requested.current = style
    if (fontLoader.status(style) === 'loaded') {
      actions().setPref('fontStyle', style)
      return
    }
    // Handmade / downloadable style: apply once its files are loaded, so the screen never sits on a half-ready font.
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
      <SettingsPageHeader title="글꼴" onBack={onBack} />
      <SettingsGroup
        title="글꼴 선택"
        footer="고른 글꼴은 글자와 숫자 모두에 쓰여요. 동글·뚱글·말랑·쓱싹·콩알은 MoneyCheck가 직접 만들었어요. 기기에 없는 글꼴은 비슷한 글꼴로 보이고, 명조체·Pretendard·주아·개구·고운돋움은 처음 고를 때 한 번만 내려받아요."
      >
        <div role="radiogroup" aria-label="글꼴" style={{ display: 'contents' }}>
          {FONT_STYLES.map((f) => (
            <FontStylePreviewRow key={f} style={f} selected={fontStyle === f} onSelect={() => select(f)} />
          ))}
        </div>
      </SettingsGroup>
    </>
  )
}

/** 캘린더 설정. The former "연간 합계 표시" switch moved to 첫 화면 구성 (same pref), as on iOS. */
export function SettingsCalendarPage({ onBack }: PageProps) {
  const startWeekday = useApp((s) => s.prefs.calendarStartWeekday)
  return (
    <>
      <SettingsPageHeader title="캘린더 설정" onBack={onBack} />
      <SettingsGroup title="캘린더 시작 요일">
        <div role="radiogroup" aria-label="캘린더 시작 요일" style={{ display: 'contents' }}>
          <SettingsCheckRow title="일요일" selected={startWeekday === 1} onSelect={() => actions().setPref('calendarStartWeekday', 1)} />
          <SettingsCheckRow title="월요일" selected={startWeekday === 2} onSelect={() => actions().setPref('calendarStartWeekday', 2)} />
        </div>
      </SettingsGroup>
    </>
  )
}
