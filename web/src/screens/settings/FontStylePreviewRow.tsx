// 글꼴 rows (iOS FontChoiceRow / FontStylePreviewRow): the font's own name drawn large in that font (the name is the
// preview), the usual settings checkmark when selected, and a second line while a handmade / downloadable font is
// loading or failed; downloadable styles also show their description · download size. FontChoiceRow is the plain
// row, so other font lists can use it; FontStylePreviewRow fills it in for a 글꼴 style. Handmade fonts draw their
// name with the full font through data-font (fetched when the page opens, ~70–100 KB each); downloadable styles
// use a tiny preview subset until downloaded (data/fontPreview.ts).

import type { CSSProperties, ReactNode } from 'react'
import { LoaderCircle } from 'lucide-react'
import { useFontLoadStatus, WEB_FONTS } from '../../data/fontLoader'
import { FONT_DESCRIPTIONS, fontPreviewFamily } from '../../data/fontPreview'
import { fontDisplayName, isDownloadableFontStyle, type FontStyle } from '../../data/prefs'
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
  if (status === 'loading') {
    subtitle = (
      <span className={styles.fontStatus}>
        <LoaderCircle className={styles.fontSpinner} size={14} strokeWidth={2.2} aria-hidden="true" />
        {isDownloadableFontStyle(style) ? '글꼴을 내려받는 중이에요' : '글꼴을 불러오는 중이에요'}
      </span>
    )
  } else if (status === 'error') {
    subtitle = <span className={styles.fontError}>글꼴을 받지 못했어요. 다시 눌러 주세요.</span>
  } else if (isDownloadableFontStyle(style)) {
    const description = FONT_DESCRIPTIONS[style]
    subtitle = status === 'idle' ? `${description} · 처음 고를 때 ${WEB_FONTS[style].sizeLabel}를 내려받아요` : description
  }

  return (
    <FontChoiceRow
      name={fontDisplayName(style)}
      dataFont={style}
      nameStyle={fontFamily ? { fontFamily } : undefined}
      subtitle={subtitle}
      selected={selected}
      onSelect={onSelect}
      busy={status === 'loading'}
    />
  )
}
