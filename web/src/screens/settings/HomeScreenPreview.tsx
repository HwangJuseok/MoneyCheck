// Live, scaled-down main screen for the 첫 화면 구성 page (iOS HomeScreenPreview): the real HomeColumn drawn at a
// phone width and shrunk, so it follows the theme, 상단 색상, 글자 스타일, 숫자 글꼴, the layout and switches and
// this month's real data. Not interactive (inert) and read by screen readers as one line.

import { TopBar } from '../../components/TopBar'
import { HomeColumn } from '../../components/HomeColumn'
import { useHomeLayout } from '../../components/useHomeLayout'
import styles from './Settings.module.css'

/** Width the column is drawn at before scaling (an iPhone column, like iOS). */
export const PREVIEW_BASE_WIDTH = 390
/** Height shown, at the base width (one phone screen). */
export const PREVIEW_BASE_HEIGHT = 780

const noop = () => undefined

interface HomeScreenPreviewProps {
  /** Width on screen. */
  displayWidth?: number
  label: string
}

export function HomeScreenPreview({ displayWidth = 220, label }: HomeScreenPreviewProps) {
  const home = useHomeLayout()
  const scale = displayWidth / PREVIEW_BASE_WIDTH
  return (
    <div
      className={styles.homePreview}
      style={{ width: displayWidth, height: Math.round(PREVIEW_BASE_HEIGHT * scale) }}
      role="img"
      aria-label={label}
    >
      <div
        className={styles.homePreviewCanvas}
        style={{ width: PREVIEW_BASE_WIDTH, height: PREVIEW_BASE_HEIGHT, transform: `scale(${scale})` }}
        inert
        aria-hidden="true"
      >
        <HomeColumn
          order={home.order}
          visibility={home.visibility}
          weekly={home.weekly}
          weekExpanded={false}
          includesDayList
          topBar={<TopBar onList={noop} onGraph={noop} />}
          preview
        />
      </div>
    </div>
  )
}
