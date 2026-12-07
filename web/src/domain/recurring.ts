import { dayKey, daysInMonth, endOfMonth, makeDate, shiftYearMonth } from './dates'
import type { Transaction } from './types'
import { occurrenceId } from './uuid'

/** Safety cap on catch-up months per series (same as iOS). */
const MAX_CATCH_UP_MONTHS = 600

export interface RecurringPlan {
  /** New occurrences and changed templates. Upsert these (they are dirty). */
  upserts: Transaction[]
}

function isTemplate(tx: Transaction): boolean {
  return tx.isRecurring && !tx.isAppliedRecurring && !tx.deleted
}

/** Series id a row belongs to (legacy rows without recurringSeriesId are their own series). */
function seriesOf(tx: Transaction): string {
  return (tx.recurringSeriesId ?? tx.id).toLowerCase()
}

/**
 * Plans recurring occurrences (contract §4).
 *
 * - Template = isRecurring && !isAppliedRecurring && !deleted. Series id = recurringSeriesId ?? template id
 *   (written back to the template when missing).
 * - Anchor day = day of the earliest live row in the series (so 31 → 28 → 31 works).
 * - From the month after the template through the end of next month (relative to `today`), each month's
 *   occurrence id is uuidv5("yyyy-MM", seriesId) and its date is min(anchor, last day of month).
 * - A live row with that id, or a live row of the same series in that month, is reused as the next
 *   template instead of creating one. If it is no longer recurring the series ends there.
 * - If a deleted row already holds the occurrence id the series stops without changes (never resurrect).
 * - The previous template becomes isAppliedRecurring = true.
 *
 * Stamps (contract §5): automatic changes must never win last-write-wins over a real user edit, so a
 * changed existing row gets its input clientUpdatedMs + 1 and a newly created occurrence gets 1.
 *
 * Pure: input rows are not mutated. Running it again on the result yields no upserts.
 */
export function planRecurring(transactions: readonly Transaction[], today: Date): RecurringPlan {
  const limitKey = dayKey(endOfMonth(makeDate(today.getFullYear(), today.getMonth() + 2, 1)))

  const deletedIds = new Set<string>()
  const known = new Map<string, Transaction>()
  /** clientUpdatedMs of each input row; rows not in it are created by this run. */
  const inputMs = new Map<string, number>()
  for (const tx of transactions) {
    const id = tx.id.toLowerCase()
    inputMs.set(id, tx.clientUpdatedMs)
    if (tx.deleted) deletedIds.add(id)
    else known.set(id, tx)
  }
  const changed = new Map<string, Transaction>()

  const update = (tx: Transaction, patch: Partial<Transaction>): Transaction => {
    const id = tx.id.toLowerCase()
    const previousMs = inputMs.get(id)
    // Same stamp however many times this run touches the row: input + 1, or 1 for a row created now.
    const next: Transaction = { ...tx, ...patch, clientUpdatedMs: previousMs == null ? 1 : previousMs + 1 }
    known.set(id, next)
    changed.set(id, next)
    return next
  }

  const templates = [...known.values()]
    .filter(isTemplate)
    .sort((a, b) => a.occurredOn.localeCompare(b.occurredOn) || a.id.localeCompare(b.id))

  for (const original of templates) {
    let current = known.get(original.id.toLowerCase())
    // An earlier series in this run may already have consumed this template.
    if (!current || !isTemplate(current)) continue

    const seriesId = seriesOf(current)
    if (current.recurringSeriesId !== seriesId) {
      current = update(current, { recurringSeriesId: seriesId })
    }

    // Anchor: earliest live row of the series.
    let first = current
    for (const tx of known.values()) {
      if (seriesOf(tx) === seriesId && tx.occurredOn < first.occurredOn) first = tx
    }
    const anchorDay = Number(first.occurredOn.slice(8, 10))

    let ym = shiftYearMonth(current.occurredOn.slice(0, 7), 1)
    for (let step = 0; step < MAX_CATCH_UP_MONTHS; step++, ym = shiftYearMonth(ym, 1)) {
      const year = Number(ym.slice(0, 4))
      const month = Number(ym.slice(5, 7))
      const occurredOn = dayKey(makeDate(year, month, Math.min(anchorDay, daysInMonth(year, month))))
      if (occurredOn > limitKey) break

      const occId = occurrenceId(seriesId, ym)
      const currentId = current.id.toLowerCase()
      let existing = known.get(occId)
      if (!existing && deletedIds.has(occId)) break
      if (!existing) {
        for (const tx of known.values()) {
          if (tx.id.toLowerCase() !== currentId && seriesOf(tx) === seriesId && tx.occurredOn.slice(0, 7) === ym) {
            existing = tx
            break
          }
        }
      }

      let nextTemplate: Transaction
      if (existing) {
        nextTemplate = existing
      } else {
        nextTemplate = {
          id: occId,
          householdId: current.householdId,
          occurredOn,
          type: current.type,
          amount: current.amount,
          category: current.category,
          memo: current.memo,
          paymentSourceId: current.paymentSourceId,
          isRecurring: true,
          isAppliedRecurring: false,
          recurringSeriesId: seriesId,
          deleted: false,
          clientUpdatedMs: 1,
        }
        known.set(occId, nextTemplate)
        changed.set(occId, nextTemplate)
      }

      if (!current.isAppliedRecurring) update(current, { isAppliedRecurring: true })
      // A reused row that is no longer recurring ends the series.
      if (!nextTemplate.isRecurring) break
      current = known.get(nextTemplate.id.toLowerCase()) ?? nextTemplate
    }
  }

  return { upserts: [...changed.values()] }
}

/** Convenience: merges planned upserts into a list (replacing rows with the same id). */
export function applyUpserts(transactions: readonly Transaction[], upserts: readonly Transaction[]): Transaction[] {
  if (upserts.length === 0) return [...transactions]
  const byId = new Map(upserts.map((tx) => [tx.id.toLowerCase(), tx]))
  const result = transactions.map((tx) => {
    const replacement = byId.get(tx.id.toLowerCase())
    if (replacement) byId.delete(tx.id.toLowerCase())
    return replacement ?? tx
  })
  return [...result, ...byId.values()]
}
