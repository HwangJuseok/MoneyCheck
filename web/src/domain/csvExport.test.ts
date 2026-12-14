import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import {
  buildTransactionsCsv,
  csvAmount,
  csvExportTransactions,
  csvFileName,
  csvQuote,
  csvTextCell,
  type CsvExportData,
  type CsvPeriod,
} from './csvExport'
import { makeGroup, makeSource, makeTx } from './testUtils'
import type { CategoryDef, PaymentGroup, PaymentSource, Transaction } from './types'

const HEADER = '﻿날짜,구분,카테고리,금액,결제수단,그룹,메모,고정 지출,반복\r\n'

function category(id: string, name: string, deleted = false): CategoryDef {
  return { id, name, iconName: 'tag', kind: '지출', colorHex: null, sortOrder: 0, deleted, clientUpdatedMs: 1 }
}

function data(over: Partial<CsvExportData> = {}): CsvExportData {
  return { transactions: [], categories: [], paymentSources: [], paymentGroups: [], ...over }
}

describe('csv cells', () => {
  it('quotes commas, quotes and line breaks (RFC 4180)', () => {
    expect(csvQuote('plain')).toBe('plain')
    expect(csvQuote('a,b')).toBe('"a,b"')
    expect(csvQuote('say "hi"')).toBe('"say ""hi"""')
    expect(csvQuote('a\nb')).toBe('"a\nb"')
    expect(csvQuote('a\r\nb')).toBe('"a\r\nb"')
  })

  it('puts a single quote before formula characters', () => {
    expect(csvTextCell('=1+2')).toBe("'=1+2")
    expect(csvTextCell('+82')).toBe("'+82")
    expect(csvTextCell('-할인')).toBe("'-할인")
    expect(csvTextCell('@sum')).toBe("'@sum")
    expect(csvTextCell('\tx')).toBe("'\tx")
    expect(csvTextCell('\rx')).toBe('"\'\rx"')
    expect(csvTextCell('\r\nx')).toBe('"\'\r\nx"')
    expect(csvTextCell('=A1,B1')).toBe('"\'=A1,B1"')
    expect(csvTextCell('점심 = 8000')).toBe('점심 = 8000')
    expect(csvTextCell('')).toBe('')
  })

  it('writes amounts as plain integers', () => {
    expect(csvAmount(3_250_000)).toBe('3250000')
    expect(csvAmount(55000.5)).toBe('55001')
    expect(csvAmount(0)).toBe('0')
    expect(csvAmount(-0.2)).toBe('0')
    expect(csvAmount(-1500)).toBe('-1500')
    expect(csvAmount(Number.NaN)).toBe('0')
    expect(csvAmount(1e21)).toBe('0')
  })

  it('names the file by period', () => {
    expect(csvFileName('month', '2026-12')).toBe('MoneyCheck-내역-2026-12.csv')
    expect(csvFileName('year', '2026-12')).toBe('MoneyCheck-내역-2026.csv')
    expect(csvFileName('all', '2026-12')).toBe('MoneyCheck-내역-전체.csv')
  })
})

describe('buildTransactionsCsv', () => {
  it('starts with a BOM and the header, every line ends in CRLF', () => {
    const csv = buildTransactionsCsv(data(), { period: 'all', yearMonth: '2026-12', groupId: null })
    expect(csv).toBe(HEADER)
    const one = buildTransactionsCsv(data({ transactions: [makeTx({ memo: '점심' })] }), {
      period: 'all',
      yearMonth: '2026-12',
      groupId: null,
    })
    expect(one).toBe(`${HEADER}2026-12-01,지출,식비,1000,미지정,,점심,,\r\n`)
    expect(one.split('\r\n')).toHaveLength(3)
    expect(one.replace(/\r\n/g, '')).not.toMatch(/\n/)
  })

  it('leaves out deleted rows and filters by period', () => {
    const txs = [
      makeTx({ occurredOn: '2026-12-03' }),
      makeTx({ occurredOn: '2026-12-04', deleted: true }),
      makeTx({ occurredOn: '2026-11-30' }),
      makeTx({ occurredOn: '2025-12-03' }),
    ]
    const count = (period: CsvPeriod) =>
      csvExportTransactions(data({ transactions: txs }), { period, yearMonth: '2026-12', groupId: null }).length
    expect(count('month')).toBe(1)
    expect(count('year')).toBe(2)
    expect(count('all')).toBe(3)
  })

  it('sorts by date, then id', () => {
    const txs = [
      makeTx({ id: 'b', occurredOn: '2026-12-02' }),
      makeTx({ id: 'c', occurredOn: '2026-12-01' }),
      makeTx({ id: 'a', occurredOn: '2026-12-02' }),
    ]
    const ids = csvExportTransactions(data({ transactions: txs }), { period: 'all', yearMonth: '2026-12', groupId: null }).map((t) => t.id)
    expect(ids).toEqual(['c', 'a', 'b'])
  })

  it('filters by the group of the live payment source', () => {
    const groups: PaymentGroup[] = [makeGroup('g1', { name: '생활비' }), makeGroup('g2', { name: '개인', deleted: true })]
    const sources: PaymentSource[] = [
      makeSource('s1', { name: '카드', groupId: 'g1' }),
      makeSource('s2', { name: '현금', groupId: 'g2' }),
      makeSource('s3', { name: '옛 카드', groupId: 'g1', deleted: true }),
    ]
    const txs: Transaction[] = [
      makeTx({ id: 't1', paymentSourceId: 's1' }),
      makeTx({ id: 't2', paymentSourceId: 's2' }),
      makeTx({ id: 't3', paymentSourceId: 's3' }),
      makeTx({ id: 't4', paymentSourceId: null }),
    ]
    const d = data({ transactions: txs, paymentSources: sources, paymentGroups: groups })
    const ids = (groupId: string | null) => csvExportTransactions(d, { period: 'all', yearMonth: '2026-12', groupId }).map((t) => t.id)
    expect(ids(null)).toEqual(['t1', 't2', 't3', 't4'])
    expect(ids('G1')).toEqual(['t1'])
    expect(ids('g2')).toEqual([])

    const csv = buildTransactionsCsv(d, { period: 'all', yearMonth: '2026-12', groupId: null }).split('\r\n')
    expect(csv[1]).toBe('2026-12-01,지출,식비,1000,카드,생활비,,,')
    expect(csv[2]).toBe('2026-12-01,지출,식비,1000,현금,,,,') // deleted group → empty
    expect(csv[3]).toBe('2026-12-01,지출,식비,1000,미지정,,,,') // deleted source → 미지정
  })

  it('writes category names (custom ones too) and the type flags', () => {
    const cats = [category('c1', '카페'), category('c2', '지운 것', true)]
    const txs = [
      makeTx({ id: '1', category: 'custom:c1' }),
      makeTx({ id: '2', category: 'custom:c2' }),
      makeTx({ id: '3', category: '월급', type: '수입', isRecurring: true }),
      makeTx({ id: '4', category: '구독비', type: '고정 지출', isRecurring: true, isAppliedRecurring: true }),
    ]
    const lines = buildTransactionsCsv(data({ transactions: txs, categories: cats }), {
      period: 'all',
      yearMonth: '2026-12',
      groupId: null,
    }).split('\r\n')
    expect(lines.slice(1, 5)).toEqual([
      '2026-12-01,지출,카페,1000,미지정,,,,',
      '2026-12-01,지출,기타,1000,미지정,,,,',
      '2026-12-01,수입,월급,1000,미지정,,,,O',
      '2026-12-01,지출,구독비,1000,미지정,,,O,O',
    ])
  })
})

// Shared sample: iOS (tools/csv-export/parity.sh) must give the same bytes for the same file.
describe('shared sample (web = iOS)', () => {
  interface Sample {
    categories: { id: string; name: string; deleted: boolean }[]
    paymentGroups: { id: string; name: string; deleted: boolean }[]
    paymentSources: { id: string; name: string; groupId: string | null; deleted: boolean }[]
    transactions: (Pick<Transaction, 'id' | 'occurredOn' | 'type' | 'amount' | 'category' | 'memo' | 'paymentSourceId' | 'isRecurring' | 'deleted'>)[]
    cases: { period: CsvPeriod; yearMonth: string; groupId: string | null; file: string }[]
  }
  const dir = new URL('./fixtures/', import.meta.url)
  const sample = JSON.parse(readFileSync(new URL('csv-export-sample.json', dir), 'utf8')) as Sample
  const d = data({
    categories: sample.categories.map((c) => category(c.id, c.name, c.deleted)),
    paymentGroups: sample.paymentGroups.map((g) => makeGroup(g.id, { name: g.name, deleted: g.deleted })),
    paymentSources: sample.paymentSources.map((s) => makeSource(s.id, { name: s.name, groupId: s.groupId, deleted: s.deleted })),
    transactions: sample.transactions.map((t) => makeTx(t)),
  })

  for (const c of sample.cases) {
    it(c.file, () => {
      const expected = readFileSync(new URL(c.file, dir), 'utf8')
      expect(buildTransactionsCsv(d, c)).toBe(expected)
    })
  }
})
