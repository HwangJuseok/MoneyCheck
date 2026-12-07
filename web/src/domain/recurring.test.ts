import { describe, expect, it } from 'vitest'
import { makeDate } from './dates'
import { applyUpserts, planRecurring } from './recurring'
import { makeTx } from './testUtils'
import type { Transaction } from './types'
import { occurrenceId } from './uuid'

const today = (y: number, m: number, d: number) => makeDate(y, m, d)

function run(txs: Transaction[], date: Date) {
  const { upserts } = planRecurring(txs, date)
  return { upserts, merged: applyUpserts(txs, upserts) }
}

function bySeries(txs: Transaction[], seriesId: string) {
  return txs.filter((t) => (t.recurringSeriesId ?? t.id) === seriesId).sort((a, b) => a.occurredOn.localeCompare(b.occurredOn))
}

describe('planRecurring', () => {
  it('catches up through the end of next month and is idempotent', () => {
    const template = makeTx({ occurredOn: '2026-09-15', isRecurring: true, amount: 55_000, memo: '통신비', paymentSourceId: 'p1' })
    const { upserts, merged } = run([template], today(2026, 12, 7))

    const series = bySeries(merged, template.id)
    expect(series.map((t) => t.occurredOn)).toEqual(['2026-09-15', '2026-10-15', '2026-11-15', '2026-12-15', '2027-01-15'])
    expect(series.map((t) => t.isAppliedRecurring)).toEqual([true, true, true, true, false])
    expect(series.every((t) => t.isRecurring && t.recurringSeriesId === template.id)).toBe(true)
    expect(series.slice(1).map((t) => t.id)).toEqual(
      ['2026-10', '2026-11', '2026-12', '2027-01'].map((ym) => occurrenceId(template.id, ym)),
    )
    const clone = series[4]
    expect(clone).toMatchObject({ amount: 55_000, memo: '통신비', paymentSourceId: 'p1', type: '지출', category: '식비', clientUpdatedMs: 1, deleted: false })
    expect(upserts).toHaveLength(5) // template + 4 occurrences

    expect(planRecurring(merged, today(2026, 12, 7)).upserts).toEqual([])
    // Later in the same month: still nothing new.
    expect(planRecurring(merged, today(2026, 12, 31)).upserts).toEqual([])
  })

  it('stops at the end of next month', () => {
    const template = makeTx({ occurredOn: '2026-12-05', isRecurring: true })
    const { merged } = run([template], today(2026, 12, 7))
    expect(bySeries(merged, template.id).map((t) => t.occurredOn)).toEqual(['2026-12-05', '2027-01-05'])
    // Next month the following occurrence appears.
    const next = run(merged, today(2027, 1, 1)).merged
    expect(bySeries(next, template.id).map((t) => t.occurredOn)).toEqual(['2026-12-05', '2027-01-05', '2027-02-05'])
  })

  it('clamps month end and returns to the anchor day (31 → 28 → 31)', () => {
    const template = makeTx({ occurredOn: '2026-12-31', isRecurring: true })
    let txs = run([template], today(2026, 12, 31)).merged
    expect(bySeries(txs, template.id).map((t) => t.occurredOn)).toEqual(['2026-12-31', '2027-01-31'])
    txs = run(txs, today(2027, 1, 15)).merged
    expect(bySeries(txs, template.id).map((t) => t.occurredOn)).toEqual(['2026-12-31', '2027-01-31', '2027-02-28'])
    txs = run(txs, today(2027, 2, 15)).merged
    expect(bySeries(txs, template.id).map((t) => t.occurredOn)).toEqual(['2026-12-31', '2027-01-31', '2027-02-28', '2027-03-31'])
    // Same result when catching up in one go.
    const once = run([template], today(2027, 2, 15)).merged
    expect(bySeries(once, template.id).map((t) => t.occurredOn)).toEqual(['2026-12-31', '2027-01-31', '2027-02-28', '2027-03-31'])
  })

  it('anchors on the earliest row of the series, not the current template', () => {
    const seriesId = '11111111-2222-3333-4444-555555555555'
    const first = makeTx({ occurredOn: '2027-01-31', isRecurring: true, isAppliedRecurring: true, recurringSeriesId: seriesId })
    const feb = makeTx({ id: occurrenceId(seriesId, '2027-02'), occurredOn: '2027-02-28', isRecurring: true, recurringSeriesId: seriesId })
    const { upserts } = run([first, feb], today(2027, 2, 10))
    const created = upserts.find((t) => t.occurredOn.startsWith('2027-03'))
    expect(created?.occurredOn).toBe('2027-03-31')
    expect(created?.id).toBe(occurrenceId(seriesId, '2027-03'))
  })

  it('reuses an existing occurrence with the same id', () => {
    const template = makeTx({ occurredOn: '2026-11-10', isRecurring: true, recurringSeriesId: null })
    const existing = makeTx({
      id: occurrenceId(template.id, '2026-12'),
      occurredOn: '2026-12-10',
      isRecurring: true,
      amount: 77_777,
      recurringSeriesId: template.id,
    })
    const { upserts, merged } = run([template, existing], today(2026, 12, 7))
    const series = bySeries(merged, template.id)
    expect(series.map((t) => t.occurredOn)).toEqual(['2026-11-10', '2026-12-10', '2027-01-10'])
    expect(series[1].amount).toBe(77_777)
    expect(series[1].isAppliedRecurring).toBe(true)
    // Clone copies the current template (the reused row).
    expect(series[2].amount).toBe(77_777)
    expect(upserts.filter((t) => t.occurredOn === '2026-12-10')).toHaveLength(1)
    expect(planRecurring(merged, today(2026, 12, 7)).upserts).toEqual([])
  })

  it('reuses a same-series row in the same month with a different id', () => {
    const template = makeTx({ occurredOn: '2026-11-10', isRecurring: true })
    const moved = makeTx({ occurredOn: '2026-12-03', isRecurring: true, recurringSeriesId: template.id })
    const { merged } = run([template, moved], today(2026, 12, 7))
    const series = bySeries(merged, template.id)
    expect(series.map((t) => t.occurredOn)).toEqual(['2026-11-10', '2026-12-03', '2027-01-10'])
    expect(merged.some((t) => t.id === occurrenceId(template.id, '2026-12'))).toBe(false)
  })

  it('ends the series at a reused row that is no longer recurring', () => {
    const template = makeTx({ occurredOn: '2026-11-10', isRecurring: true })
    const stopped = makeTx({ id: occurrenceId(template.id, '2026-12'), occurredOn: '2026-12-10', isRecurring: false, recurringSeriesId: template.id })
    const { merged } = run([template, stopped], today(2026, 12, 7))
    expect(bySeries(merged, template.id).map((t) => t.occurredOn)).toEqual(['2026-11-10', '2026-12-10'])
    expect(planRecurring(merged, today(2026, 12, 7)).upserts).toEqual([])
  })

  it('does not resurrect a deleted occurrence', () => {
    const template = makeTx({ occurredOn: '2026-11-10', isRecurring: true, recurringSeriesId: null })
    const deleted = makeTx({ id: occurrenceId(template.id, '2026-12'), occurredOn: '2026-12-10', isRecurring: true, recurringSeriesId: template.id, deleted: true })
    const { upserts } = run([template, deleted], today(2026, 12, 7))
    expect(upserts.map((t) => t.id)).toEqual([template.id]) // only the series id write-back
    expect(upserts[0]).toMatchObject({ recurringSeriesId: template.id, isAppliedRecurring: false })
  })

  it('ignores non-recurring, applied and deleted templates', () => {
    const txs = [
      makeTx({ occurredOn: '2026-09-01' }),
      makeTx({ occurredOn: '2026-09-01', isRecurring: true, isAppliedRecurring: true }),
      makeTx({ occurredOn: '2026-09-01', isRecurring: true, deleted: true }),
    ]
    expect(planRecurring(txs, today(2026, 12, 7)).upserts).toEqual([])
  })

  it('stamps automatic changes below any real edit: existing rows input + 1, new occurrences 1', () => {
    const userMs = 1_800_000_000_000
    const template = makeTx({ occurredOn: '2026-10-15', isRecurring: true, recurringSeriesId: null, clientUpdatedMs: userMs })
    const reused = makeTx({
      id: occurrenceId(template.id, '2026-11'),
      occurredOn: '2026-11-15',
      isRecurring: true,
      recurringSeriesId: template.id,
      clientUpdatedMs: 500,
    })
    const { upserts } = run([template, reused], today(2026, 12, 7))
    const byId = new Map(upserts.map((t) => [t.id, t]))
    // Series id write-back and isAppliedRecurring together: still only previous + 1.
    expect(byId.get(template.id)).toMatchObject({ recurringSeriesId: template.id, isAppliedRecurring: true, clientUpdatedMs: userMs + 1 })
    expect(byId.get(reused.id)).toMatchObject({ isAppliedRecurring: true, clientUpdatedMs: 501 })
    const dec = byId.get(occurrenceId(template.id, '2026-12'))
    const jan = byId.get(occurrenceId(template.id, '2027-01'))
    // A created occurrence that this run also marks applied keeps 1.
    expect(dec).toMatchObject({ isAppliedRecurring: true, clientUpdatedMs: 1 })
    expect(jan).toMatchObject({ isAppliedRecurring: false, clientUpdatedMs: 1 })
    expect(upserts).toHaveLength(4)
  })

  it('does not mutate its input', () => {
    const template = makeTx({ occurredOn: '2026-11-10', isRecurring: true })
    const snapshot = { ...template }
    planRecurring([template], today(2026, 12, 7))
    expect(template).toEqual(snapshot)
  })
})
