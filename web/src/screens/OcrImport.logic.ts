// Pure helpers for the OCR import sheet (iOS OCRImportView).

import { dayKey, newId, type TransactionType } from '../domain'
import type { TransactionDraft } from '../data/store'
import type { ParsedOcrResult } from '../ocr/types'

export interface OcrItem {
  id: string
  /** 'yyyy-MM-dd' */
  date: string
  type: TransactionType
  amount: number
  /** Category key */
  category: string
  memo: string
  selected: boolean
  paymentSourceId: string | null
}

export const MAX_IMAGES = 5

/** Type color for FILLS (the 구분 segment selection). */
export function typeColorVar(type: TransactionType): string {
  return type === '수입' ? 'var(--income)' : type === '고정 지출' ? 'var(--fixed)' : 'var(--expense)'
}

/** Type color for TEXT (recognized amounts): the text-safe -ink variant (styles/tokens.css). */
export function typeInkVar(type: TransactionType): string {
  return type === '수입' ? 'var(--income-ink)' : type === '고정 지출' ? 'var(--fixed-ink)' : 'var(--expense-ink)'
}

/** iOS OCRItem(result:paymentSourceID:) */
export function itemFromResult(result: ParsedOcrResult, paymentSourceId: string | null): OcrItem {
  return {
    id: newId(),
    date: dayKey(result.date),
    type: result.type,
    amount: result.amount,
    category: result.category,
    memo: result.merchant,
    selected: true,
    paymentSourceId,
  }
}

/** Selected items → drafts for actions().addTransactions. */
export function draftsFromItems(items: readonly OcrItem[]): TransactionDraft[] {
  return items
    .filter((i) => i.selected && i.amount > 0)
    .map((i) => ({
      occurredOn: i.date,
      type: i.type,
      amount: i.amount,
      category: i.category,
      memo: i.memo,
      paymentSourceId: i.paymentSourceId,
    }))
}
