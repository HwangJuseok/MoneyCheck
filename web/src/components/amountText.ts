// Text helpers for amount inputs with comma grouping (iOS SearchView.amountField behaviour).

import { formatNumber } from '../domain'

/** Longest digit string accepted (stays well inside Number.MAX_SAFE_INTEGER). */
const MAX_DIGITS = 15

/** Keeps only ASCII digits, drops leading zeros ("0012" → "12", "000" → "0") and caps the length. */
export function digitsOnly(text: string): string {
  const digits = text.replace(/[^0-9]/g, '').slice(0, MAX_DIGITS)
  if (digits === '') return ''
  return digits.replace(/^0+(?=\d)/, '')
}

/** "1234567" → "1,234,567"; empty stays empty. */
export function formatDigits(digits: string): string {
  const clean = digitsOnly(digits)
  return clean === '' ? '' : formatNumber(Number(clean))
}

/** "1,234원" → 1234; null when there are no digits. */
export function parseAmountText(text: string): number | null {
  const clean = digitsOnly(text)
  return clean === '' ? null : Number(clean)
}
