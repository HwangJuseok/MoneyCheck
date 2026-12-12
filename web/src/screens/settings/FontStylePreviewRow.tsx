// 글꼴 rows (iOS FontChoiceRow / FontStylePreviewRow): the font's own name drawn large in that font (the name is the
// preview), the usual settings checkmark when selected, and for downloadable styles a second line with the
// description · download size, the download state or the failure. FontChoiceRow is the plain row, so other font
// lists (e.g. the bundled numeral fonts) can use it; FontStylePreviewRow fills it in for a 글꼴 style, with the
// preview subset for downloadable styles (data/fontPreview.ts).

import type { CSSProperties, ReactNode } from 'react'
import { LoaderCircle } from 'lucide-react'
import { useFontLoadStatus, WEB_FONTS } from '../../data/fontLoader'
import { FONT_DESCRIPTIONS, fontPreviewFamily } from '../../data/fontPreview'
import { FONT_STYLE_LABELS, isDownloadableFontStyle, type FontStyle } from '../../data/prefs'
import { SettingsCheckRow } from './SettingsUI'
import styles from './Settings.module.css'

interface FontChoiceRowProps {
  /** Shown in the font itself. */
  name: string
  /** Sets the 글꼴 style variables on the name (styles/themes.css [data-font]). */
  dataFont?: string
  /** Extra style for the name, e.g. an explicit font-family. */
  nameStyle?: CSSProperties
  /** Optional line under the name (page font, secondary color). */
  subtitle?: ReactNode
  selected: boolean
  onSelect: () => void
  busy?: boolean
}

export function FontChoiceRow({ name, dataFont, nameStyle, subtitle, selected, onSelect, busy }: FontChoiceRowProps) {
  return (
    <SettingsCheckRow
      title={
        <span className={styles.fontName} data-font={dataFont} style={nameStyle} aria-busy={busy || undefined}>
          {name}
        </span>
      }
      subtitle={subtitle}
      selected={selected}
      onSelect={onSelect}
    />
  )
}

interface FontStylePreviewRowProps {
  style: FontStyle
  selected: boolean
  onSelect: () => void
}

export function FontStylePreviewRow({ style, selected, onSelect }: FontStylePreviewRowProps) {
  const status = useFontLoadStatus(style)
  const fontFamily = fontPreviewFamily(style)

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
    <FontChoiceRow
      name={FONT_STYLE_LABELS[style]}
      dataFont={style}
      nameStyle={fontFamily ? { fontFamily } : undefined}
      subtitle={subtitle}
      selected={selected}
      onSelect={onSelect}
      busy={status === 'loading'}
    />
  )
}
