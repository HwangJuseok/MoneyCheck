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
  /** Extra angular gap between segments in degrees. Default 0: slices are already split by a 2px paper-colored stroke. */
  gapDeg?: number
}

/**
 * SVG donut (iOS SectorMark innerRadius 0.6) with a caption + total in the middle. Slices are separated by a
 * 2px stroke in the color of the surface underneath (--donut-gap, default the sheet paper), so the gap has the
 * same width from the inner to the outer edge.
 */
export function DonutChart({ segments, centerValue, centerCaption, size = 220, innerRatio = 0.6, gapDeg = 0 }: DonutChartProps) {
  const r = size / 2
  const inner = r * innerRatio
  const arcs = donutArcs(
    segments.map((s) => s.value),
    gapDeg,
  )
  const total = segments.reduce((sum, s) => sum + Math.max(0, s.value), 0)
  const split = segments.filter((s) => s.value > 0).length > 1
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
          <path d={sectorPath(r, r, r, inner, { start: 0, end: 360 })} fill="var(--control)" fillRule="evenodd" />
        ) : (
          segments.map((s, i) => {
            const d = sectorPath(r, r, r, inner, arcs[i])
            return d ? <path key={s.key} d={d} fill={s.color} fillRule="evenodd" className={split ? styles.slice : undefined} /> : null
          })
        )}
      </svg>
      <figcaption className={styles.center} style={{ width: inner * 1.6 }} aria-hidden="true">
        {centerCaption && <span className={styles.caption}>{centerCaption}</span>}
        <span className={styles.value} style={{ fontSize: centerValue.length > 11 ? 'var(--fs-label)' : centerValue.length > 9 ? 'var(--fs-body)' : undefined }}>
          {centerValue}
        </span>
      </figcaption>
    </figure>
  )
}
