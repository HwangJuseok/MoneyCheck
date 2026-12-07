// Geometry for DonutChart. Angles are degrees, clockwise from 12 o'clock.

export interface DonutArc {
  start: number
  end: number
}

/** Smallest visible arc, so tiny shares still show up as a sliver. */
const MIN_SWEEP = 0.8

/**
 * Splits 360° among `values` in order, leaving `gapDeg` between neighbouring segments.
 * Values <= 0 get an empty arc (start === end). A single non-zero value gets the full circle.
 */
export function donutArcs(values: readonly number[], gapDeg = 2): DonutArc[] {
  const positive = values.map((v) => (Number.isFinite(v) && v > 0 ? v : 0))
  const total = positive.reduce((a, b) => a + b, 0)
  const nonZero = positive.filter((v) => v > 0).length
  let cursor = 0
  return positive.map((v) => {
    if (v <= 0 || total <= 0) return { start: cursor, end: cursor }
    const sweep = (v / total) * 360
    const start = cursor
    cursor += sweep
    if (nonZero === 1) return { start: 0, end: 360 }
    const inset = Math.min(gapDeg / 2, Math.max(0, (sweep - MIN_SWEEP) / 2))
    return { start: start + inset, end: start + sweep - inset }
  })
}

function point(cx: number, cy: number, r: number, deg: number): [number, number] {
  const rad = ((deg - 90) * Math.PI) / 180
  return [round(cx + r * Math.cos(rad)), round(cy + r * Math.sin(rad))]
}

function round(n: number): number {
  return Math.round(n * 1000) / 1000
}

/** Full ring (outer circle minus inner circle; draw with fill-rule="evenodd"). */
export function ringPath(cx: number, cy: number, outer: number, inner: number): string {
  const circle = (r: number) =>
    `M ${round(cx - r)} ${cy} A ${r} ${r} 0 1 0 ${round(cx + r)} ${cy} A ${r} ${r} 0 1 0 ${round(cx - r)} ${cy} Z`
  return `${circle(outer)} ${circle(inner)}`
}

/** Annular sector between two angles. Sweeps of 360° or more become a full ring. */
export function sectorPath(cx: number, cy: number, outer: number, inner: number, arc: DonutArc): string {
  const sweep = arc.end - arc.start
  if (sweep <= 0) return ''
  if (sweep >= 359.999) return ringPath(cx, cy, outer, inner)
  const large = sweep > 180 ? 1 : 0
  const [ox1, oy1] = point(cx, cy, outer, arc.start)
  const [ox2, oy2] = point(cx, cy, outer, arc.end)
  const [ix2, iy2] = point(cx, cy, inner, arc.end)
  const [ix1, iy1] = point(cx, cy, inner, arc.start)
  return [
    `M ${ox1} ${oy1}`,
    `A ${outer} ${outer} 0 ${large} 1 ${ox2} ${oy2}`,
    `L ${ix2} ${iy2}`,
    `A ${inner} ${inner} 0 ${large} 0 ${ix1} ${iy1}`,
    'Z',
  ].join(' ')
}
