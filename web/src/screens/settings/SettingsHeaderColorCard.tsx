// 상단 색상 (design comp S): preview of the month summary panel + six named round swatches. A device-local
// pref like the theme (data/headerColors.ts); applies at once, no save button.

import { useId, useRef, type KeyboardEvent } from 'react'
import { Check } from 'lucide-react'
import { formatNumber } from '../../domain'
import { actions, useApp } from '../../data/appStore'
import { HEADER_COLOR_LABELS, HEADER_COLORS, headerPalette, headerPanelVars, type HeaderColor } from '../../data/headerColors'
import { NumberedText } from '../../components/NumberedText'
import { useMonthSummary } from '../../components/useMonthSummary'
import { budgetUsageText, monthTitle } from '../../components/uiText'
import { WonAmount } from '../../components/WonAmount'
import { useIsDarkScheme } from '../../hooks/useColorScheme'
import styles from './Settings.module.css'

/** Small copy of the main screen's panel with this month's real figures (decorative; the swatches carry the choice). */
function HeaderPreview({ color, dark }: { color: HeaderColor; dark: boolean }) {
  const { currentDate, sum, status, group } = useMonthSummary()
  const over = status.budget > 0 && status.remaining < 0
  const progress = Math.max(status.progress, 0)
  return (
    <div className={styles.headerPreview} style={headerPanelVars(color, dark) as React.CSSProperties} aria-hidden="true">
      <div className={styles.headerPreviewTop}>
        <span className={styles.headerPreviewMonth}>{monthTitle(currentDate)}</span>
        <span className={styles.headerPreviewSec}>
          월간 합계{' '}
          <b className={styles.headerPreviewNet}>
            <WonAmount value={sum.monthlyNet} />
          </b>
        </span>
      </div>
      <div className={styles.headerPreviewLine}>
        <b>
          {status.budget <= 0 ? (
            budgetUsageText(status, group?.name)
          ) : (
            <NumberedText
              text={over ? `예산보다 ${formatNumber(-status.remaining)}원 더 썼어요` : `남은 예산 ${formatNumber(status.remaining)}원`}
            />
          )}
        </b>
        {status.budget > 0 && <span className={styles.headerPreviewSec}>{budgetUsageText(status, group?.name)}</span>}
      </div>
      <div className={styles.headerPreviewBar}>
        <i style={{ width: `${(over ? 1 / progress : Math.min(progress, 1)) * 100}%` }} />
      </div>
    </div>
  )
}

export function SettingsHeaderColorCard() {
  const value = useApp((s) => s.prefs.headerColor)
  const dark = useIsDarkScheme()
  const titleId = useId()
  const descId = useId()
  const buttons = useRef<(HTMLButtonElement | null)[]>([])

  const choose = (color: HeaderColor, focus = false) => {
    actions().setPref('headerColor', color)
    if (focus) buttons.current[HEADER_COLORS.indexOf(color)]?.focus()
  }

  // Radio group keys: arrows move and select (wrapping), Home / End jump to the ends.
  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    const index = HEADER_COLORS.indexOf(value)
    const last = HEADER_COLORS.length - 1
    let next: number | null = null
    if (e.key === 'ArrowRight' || e.key === 'ArrowDown') next = index >= last ? 0 : index + 1
    else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') next = index <= 0 ? last : index - 1
    else if (e.key === 'Home') next = 0
    else if (e.key === 'End') next = last
    if (next == null) return
    e.preventDefault()
    choose(HEADER_COLORS[next], true)
  }

  return (
    <section className={styles.group} aria-labelledby={titleId}>
      <div className={`${styles.card} ${styles.headerColorCard}`}>
        <h4 id={titleId} className={styles.headerColorTitle}>
          상단 색상
        </h4>
        <p id={descId} className={styles.headerColorText}>
          첫 화면 맨 위와 요약 칸에 쓰여요. 테마와 따로 정하고, 어두운 화면에서는 같은 색이 어둡게 바뀌어요.
        </p>
        <HeaderPreview color={value} dark={dark} />
        <div
          className={styles.headerSwatches}
          role="radiogroup"
          aria-label="상단 색상"
          aria-describedby={descId}
          onKeyDown={onKeyDown}
        >
          {HEADER_COLORS.map((color, i) => {
            const selected = color === value
            const palette = headerPalette(color, dark)
            return (
              <button
                key={color}
                ref={(el) => {
                  buttons.current[i] = el
                }}
                type="button"
                role="radio"
                aria-checked={selected}
                tabIndex={selected ? 0 : -1}
                className={styles.headerSwatch}
                onClick={() => choose(color)}
              >
                <span className={styles.headerSwatchFill} style={{ background: palette.bg, color: palette.fg }} aria-hidden="true">
                  {selected && <Check size={20} strokeWidth={3} />}
                </span>
                {HEADER_COLOR_LABELS[color]}
              </button>
            )
          })}
        </div>
      </div>
    </section>
  )
}
