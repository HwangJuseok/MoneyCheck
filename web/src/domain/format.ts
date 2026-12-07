// Number formatting that mirrors the iOS output.

function groupDigits(intDigits: string): string {
  return intDigits.replace(/\B(?=(\d{3})+(?!\d))/g, ',')
}

/** Swift `Int(value).formatted()`: truncates toward zero and groups with commas ("-1,234"). */
export function formatNumber(value: number): string {
  if (!Number.isFinite(value)) return '0'
  const int = Math.trunc(value)
  if (int === 0) return '0'
  const sign = int < 0 ? '-' : ''
  return sign + groupDigits(BigInt(Math.abs(int)).toString())
}

/** "1,234원" (Swift `"\(Int(value).formatted())원"`). */
export function won(value: number): string {
  return `${formatNumber(value)}원`
}

type RoundingMode = 'halfUp' | 'halfEven'

/**
 * Rounds a non-negative number to `digits` fraction digits on its shortest decimal
 * representation (what ICU / NumberFormatter does), then trims trailing zeros.
 * Returns [integerDigits, fractionDigits].
 */
function roundDecimal(absValue: number, digits: number, mode: RoundingMode): [string, string] {
  let text = absValue.toString()
  if (text.includes('e')) {
    // Very large or very small numbers; precision beyond this does not matter for display.
    text = absValue.toFixed(digits)
    if (text.includes('e')) return [text, '']
  }
  const [intPart, fracPart = ''] = text.split('.')
  if (fracPart.length <= digits) {
    return [intPart, fracPart.replace(/0+$/, '')]
  }
  const kept = fracPart.slice(0, digits)
  const rest = fracPart.slice(digits)
  const first = rest.charCodeAt(0) - 48
  const tail = rest.slice(1)
  let roundUp: boolean
  if (mode === 'halfUp') {
    roundUp = first >= 5
  } else {
    const lastKept = (intPart + kept).charCodeAt((intPart + kept).length - 1) - 48
    roundUp = first > 5 || (first === 5 && (/[1-9]/.test(tail) || lastKept % 2 === 1))
  }
  let all = BigInt(intPart + kept)
  if (roundUp) all += 1n
  const allText = all.toString().padStart(digits + 1, '0')
  const newInt = digits > 0 ? allText.slice(0, allText.length - digits) : allText
  const newFrac = digits > 0 ? allText.slice(allText.length - digits) : ''
  return [newInt, newFrac.replace(/0+$/, '')]
}

function formatRounded(value: number, digits: number, mode: RoundingMode, suffix = ''): string {
  const [intPart, frac] = roundDecimal(Math.abs(value), digits, mode)
  const isZero = /^0*$/.test(intPart) && frac === ''
  const sign = value < 0 && !isZero ? '-' : ''
  return `${sign}${groupDigits(intPart.replace(/^0+(?=\d)/, ''))}${frac ? `.${frac}` : ''}${suffix}`
}

/**
 * Calendar cell amount (iOS CustomCalendarView.formatCompact):
 * >= 1,000,000 → "1.6M", >= 1,000 → "12.5K" (1 fraction digit, half-up, no trailing .0),
 * otherwise a grouped integer.
 */
export function formatCompact(value: number): string {
  if (!Number.isFinite(value)) return '0'
  const abs = Math.abs(value)
  if (abs >= 1_000_000) return formatRounded(value / 1_000_000, 1, 'halfUp', 'M')
  if (abs >= 1_000) return formatRounded(value / 1_000, 1, 'halfUp', 'K')
  // NumberFormatter default rounding mode is half-even.
  return formatRounded(value, 0, 'halfEven')
}
