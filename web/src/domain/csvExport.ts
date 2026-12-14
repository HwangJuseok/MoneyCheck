// 내역 내보내기 (CSV). Spec: docs/csv-export.md. iOS has the same rules in MoneyCheck/Helpers/TransactionCSV.swift:
// the two must produce byte-identical files for the same data.

import { resolveCategory } from './categories'
import type { CategoryDef, PaymentGroup, PaymentSource, Transaction } from './types'

/** 이번 달(보고 있는 달) / 그 해 / 전체. */
export const CSV_PERIODS = ['month', 'year', 'all'] as const
export type CsvPeriod = (typeof CSV_PERIODS)[number]

export const CSV_HEADERS = ['날짜', '구분', '카테고리', '금액', '결제수단', '그룹', '메모', '고정 지출', '반복'] as const

/** UTF-8 byte order mark: Excel only reads a CSV as UTF-8 when the file starts with it. */
export const CSV_BOM = '﻿'
export const CSV_EOL = '\r\n'
/** 결제수단 cell of a transaction without a (live) payment source. */
export const CSV_UNASSIGNED_SOURCE = '미지정'
/** 고정 지출 / 반복 cell when the flag is on (empty otherwise). */
export const CSV_FLAG = 'O'

export interface CsvExportData {
  transactions: readonly Transaction[]
  categories: readonly CategoryDef[]
  paymentSources: readonly PaymentSource[]
  paymentGroups: readonly PaymentGroup[]
}

export interface CsvExportOptions {
  period: CsvPeriod
  /** 'yyyy-MM' of the month shown on the main screen; 'year' uses its year. Ignored for 'all'. */
  yearMonth: string
  /** Lowercase group uuid, or null = every transaction (전체 tab). */
  groupId: string | null
}

/** Characters that make Excel / Numbers / Sheets read a cell as a formula (CSV injection). */
const FORMULA_LEADS = new Set(['=', '+', '-', '@', '\t', '\r'])

/** Text cell: a leading formula character gets a single quote in front, then RFC 4180 quoting. */
export function csvTextCell(value: string): string {
  const guarded = value.length > 0 && FORMULA_LEADS.has(value[0]) ? `'${value}` : value
  return csvQuote(guarded)
}

/** RFC 4180: quote when the value holds a quote, comma, CR or LF; inner quotes are doubled. */
export function csvQuote(value: string): string {
  return /[",\r\n]/.test(value) ? `"${value.replace(/"/g, '""')}"` : value
}

/**
 * 금액 cell: plain integer (no separators, no 원). Rounds half up like iOS floor(x + 0.5). Values that are
 * not finite or too large for exact integers (|x| ≥ 9e15, iOS Int64 path) become 0.
 */
export function csvAmount(amount: number): string {
  const n = Number.isFinite(amount) ? Math.floor(amount + 0.5) : 0
  if (Math.abs(n) >= 9e15) return '0'
  return String(n === 0 ? 0 : n) // no "-0"
}

/** File name: MoneyCheck-내역-2026-12.csv / MoneyCheck-내역-2026.csv / MoneyCheck-내역-전체.csv */
export function csvFileName(period: CsvPeriod, yearMonth: string): string {
  const suffix = period === 'month' ? yearMonth.slice(0, 7) : period === 'year' ? yearMonth.slice(0, 4) : '전체'
  return `MoneyCheck-내역-${suffix}.csv`
}

function liveSourceMap(sources: readonly PaymentSource[]): Map<string, PaymentSource> {
  return new Map(sources.filter((s) => !s.deleted).map((s) => [s.id.toLowerCase(), s]))
}

function liveGroupMap(groups: readonly PaymentGroup[]): Map<string, PaymentGroup> {
  return new Map(groups.filter((g) => !g.deleted).map((g) => [g.id.toLowerCase(), g]))
}

/** Live group of the transaction's live source (null = no source, deleted source or no / deleted group). */
function groupOfTransaction(
  tx: Transaction,
  sources: ReadonlyMap<string, PaymentSource>,
  groups: ReadonlyMap<string, PaymentGroup>,
): PaymentGroup | null {
  const source = tx.paymentSourceId ? sources.get(tx.paymentSourceId.toLowerCase()) : undefined
  const groupId = source?.groupId?.toLowerCase()
  return (groupId && groups.get(groupId)) || null
}

/**
 * Rows that go into the file: live (not deleted) stored transactions in the period and group, sorted by
 * date, then id (no creation time is stored, and both apps must give the same order).
 */
export function csvExportTransactions(data: CsvExportData, options: CsvExportOptions): Transaction[] {
  const sources = liveSourceMap(data.paymentSources)
  const groups = liveGroupMap(data.paymentGroups)
  const prefix = options.period === 'month' ? options.yearMonth.slice(0, 7) : options.period === 'year' ? options.yearMonth.slice(0, 4) : ''
  const groupId = options.groupId?.toLowerCase() ?? null
  return data.transactions
    .filter((tx) => !tx.deleted)
    .filter((tx) => (prefix ? tx.occurredOn.startsWith(prefix) : true))
    .filter((tx) => groupId == null || groupOfTransaction(tx, sources, groups)?.id.toLowerCase() === groupId)
    .sort((a, b) => cmp(a.occurredOn, b.occurredOn) || cmp(a.id.toLowerCase(), b.id.toLowerCase()))
}

/** Code-unit comparison (same as Swift String `<` on ASCII ids and dates). */
function cmp(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0
}

/** The whole file: BOM + header + one line per transaction, every line ending in CRLF. */
export function buildTransactionsCsv(data: CsvExportData, options: CsvExportOptions): string {
  const sources = liveSourceMap(data.paymentSources)
  const groups = liveGroupMap(data.paymentGroups)
  const lines = [CSV_HEADERS.map(csvTextCell).join(',')]
  for (const tx of csvExportTransactions(data, options)) {
    const source = tx.paymentSourceId ? sources.get(tx.paymentSourceId.toLowerCase()) : undefined
    const group = groupOfTransaction(tx, sources, groups)
    lines.push(
      [
        csvTextCell(tx.occurredOn),
        csvTextCell(tx.type === '수입' ? '수입' : '지출'),
        csvTextCell(resolveCategory(tx.category, data.categories).name),
        csvAmount(tx.amount),
        csvTextCell(source?.name ?? CSV_UNASSIGNED_SOURCE),
        csvTextCell(group?.name ?? ''),
        csvTextCell(tx.memo),
        csvTextCell(tx.type === '고정 지출' ? CSV_FLAG : ''),
        csvTextCell(tx.isRecurring ? CSV_FLAG : ''),
      ].join(','),
    )
  }
  return CSV_BOM + lines.map((line) => line + CSV_EOL).join('')
}
