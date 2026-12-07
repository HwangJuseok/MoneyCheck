import { donutArcs, sectorPath } from './donut'
import styles from './DonutChart.module.css'

export interface DonutSegment {
  key: string
  value: number
  color: string
  label: string
}

export interface DonutChartProps {
  segments: readonly DonutSegment[]
  /** Big text in the hole, e.g. "12,000원". */
  centerValue: string
  /** Small caption above it, e.g. "총 지출". */
  centerCaption?: string
  /** Diameter in px. Default 220. */
  size?: number
  /** Inner radius / outer radius. Default 0.6. */
  innerRatio?: number
  /** Gap between segments in degrees. Default 2. */
  gapDeg?: number
}

/** SVG donut (iOS SectorMark innerRadius 0.6, small angular inset) with a label in the middle. */
export function DonutChart({ segments, centerValue, centerCaption, size = 220, innerRatio = 0.6, gapDeg = 2 }: DonutChartProps) {
  const r = size / 2
  const inner = r * innerRatio
  const arcs = donutArcs(
    segments.map((s) => s.value),
    gapDeg,
  )
  const total = segments.reduce((sum, s) => sum + Math.max(0, s.value), 0)
  const description = segments
    .filter((s) => s.value > 0)
    .map((s) => `${s.label} ${total > 0 ? Math.trunc((s.value / total) * 100) : 0}%`)
    .join(', ')

  return (
    <figure className={styles.chart} style={{ width: size, height: size }}>
      <svg
        width={size}
        height={size}
        viewBox={`0 0 ${size} ${size}`}
        role="img"
        aria-label={`${centerCaption ? `${centerCaption} ` : ''}${centerValue}${description ? `: ${description}` : ''}`}
      >
        {total <= 0 ? (
          <path d={sectorPath(r, r, r, inner, { start: 0, end: 360 })} fill="var(--track)" fillRule="evenodd" />
        ) : (
          segments.map((s, i) => {
            const d = sectorPath(r, r, r, inner, arcs[i])
            return d ? <path key={s.key} d={d} fill={s.color} fillRule="evenodd" /> : null
          })
        )}
      </svg>
      <figcaption className={styles.center} style={{ width: inner * 1.6 }} aria-hidden="true">
        {centerCaption && <span className={styles.caption}>{centerCaption}</span>}
        <span className={styles.value} style={{ fontSize: centerValue.length > 11 ? 13 : centerValue.length > 9 ? 15 : 17 }}>
          {centerValue}
        </span>
      </figcaption>
    </figure>
  )
}
