// Logged-in backup restore = merge (docs/SYNC_CONTRACT.md §2 "로그인 중 백업 복원"), port of iOS
// BudgetViewModel.mergeBackup. Pure: returns the rows to upsert; nothing is deleted.
//  - Rows that exist locally with deleted: true are never revived (the server refuses to undelete,
//    contract §2): they are skipped and counted.
//  - payment sources: same id → update; same name → reuse the existing one (ids remapped); else insert.
//  - categories: same name + kind → skip (ids remapped); same id → update; else insert.
//  - savings accounts: same id → update; same name + kind → skip; else insert. (Old backups have no
//    savings id: fromBackupJson generates a fresh one, so those fall through to the name + kind check.)
//  - transactions: upsert by id; category keys and payment source ids follow the remaps.
//  - monthly configs: upsert by year-month (existing months not in the backup are kept).

import {
  customKey,
  isBuiltInCategory,
  parseCustomKey,
  type BackupData,
  type CategoryDef,
  type MonthlyConfig,
  type PaymentSource,
  type SavingsAccount,
  type Transaction,
} from '../../domain'

export interface MergeLocal {
  transactions: readonly Transaction[]
  categories: readonly CategoryDef[]
  paymentSources: readonly PaymentSource[]
  monthlyConfigs: readonly MonthlyConfig[]
  savingsAccounts: readonly SavingsAccount[]
}

export interface MergeSummary {
  /** Transactions inserted or changed. */
  transactions: number
  newTransactions: number
  updatedTransactions: number
  /** Backup transactions identical to what is already stored. */
  unchangedTransactions: number
  categories: number
  skippedCategories: number
  paymentSources: number
  reusedPaymentSources: number
  savingsAccounts: number
  skippedSavingsAccounts: number
  monthlyConfigs: number
  /** Backup transactions skipped because the same id was deleted here. */
  skippedDeletedTransactions: number
  /** Categories / payment sources / savings accounts / monthly configs skipped for the same reason. */
  skippedDeletedOther: number
}

export interface MergePlan {
  transactions: Transaction[]
  categories: CategoryDef[]
  paymentSources: PaymentSource[]
  savingsAccounts: SavingsAccount[]
  monthlyConfigs: MonthlyConfig[]
  summary: MergeSummary
}

export interface MergeOptions {
  householdId: string
  nowMs: number
}

const lower = (id: string) => id.toLowerCase()
const sameText = (a: string, b: string) => a.trim() === b.trim()

/** Built-in keys stay; custom keys follow the category remap (lowercase); anything else becomes '기타'. */
export function restoredCategoryKey(raw: string, remap: ReadonlyMap<string, string>): string {
  if (isBuiltInCategory(raw)) return raw
  const id = parseCustomKey(raw)
  if (id) return customKey(remap.get(id) ?? id)
  return '기타'
}

function maxOrder(items: readonly { sortOrder: number; deleted: boolean }[]): number {
  return items.filter((i) => !i.deleted).reduce((max, i) => Math.max(max, i.sortOrder), -1)
}

function sameTransaction(a: Transaction, b: Transaction): boolean {
  return (
    !a.deleted &&
    a.occurredOn === b.occurredOn &&
    a.type === b.type &&
    a.amount === b.amount &&
    a.category === b.category &&
    a.memo === b.memo &&
    a.paymentSourceId === b.paymentSourceId &&
    a.isRecurring === b.isRecurring &&
    a.isAppliedRecurring === b.isAppliedRecurring &&
    a.recurringSeriesId === b.recurringSeriesId
  )
}

export function planBackupMerge(local: MergeLocal, backup: BackupData, options: MergeOptions): MergePlan {
  const householdId = lower(options.householdId)
  const ms = options.nowMs
  const summary: MergeSummary = {
    transactions: 0,
    newTransactions: 0,
    updatedTransactions: 0,
    unchangedTransactions: 0,
    categories: 0,
    skippedCategories: 0,
    paymentSources: 0,
    reusedPaymentSources: 0,
    savingsAccounts: 0,
    skippedSavingsAccounts: 0,
    monthlyConfigs: 0,
    skippedDeletedTransactions: 0,
    skippedDeletedOther: 0,
  }

  // ----- payment sources -----
  const sourceRemap = new Map<string, string>()
  const sourcesById = new Map(local.paymentSources.map((p) => [lower(p.id), p]))
  const liveSources = local.paymentSources.filter((p) => !p.deleted)
  let nextSourceOrder = maxOrder(local.paymentSources) + 1
  const sourceUpserts = new Map<string, PaymentSource>()
  for (const b of backup.paymentSources) {
    const id = lower(b.id)
    const sameId = sourceUpserts.get(id) ?? sourcesById.get(id)
    if (sameId?.deleted) {
      summary.skippedDeletedOther += 1
      // Not revived; transactions still follow a live source with the same name, if any.
      const sameName = liveSources.find((p) => sameText(p.name, b.name))
      if (sameName) sourceRemap.set(id, lower(sameName.id))
      continue
    }
    if (sameId) {
      const next: PaymentSource = { ...sameId, name: b.name, colorHex: b.colorHex, sortOrder: b.sortOrder, deleted: false, clientUpdatedMs: ms }
      const unchanged =
        sameId.name === next.name && sameId.colorHex === next.colorHex && sameId.sortOrder === next.sortOrder
      if (!unchanged) sourceUpserts.set(id, next)
      continue
    }
    const sameName = liveSources.find((p) => sameText(p.name, b.name))
    if (sameName) {
      sourceRemap.set(id, lower(sameName.id))
      summary.reusedPaymentSources += 1
      continue
    }
    const created: PaymentSource = { ...b, id, sortOrder: nextSourceOrder, deleted: false, clientUpdatedMs: ms }
    nextSourceOrder += 1
    sourceUpserts.set(id, created)
    liveSources.push(created)
  }

  // ----- custom categories -----
  const categoryRemap = new Map<string, string>()
  const categoriesById = new Map(local.categories.map((c) => [lower(c.id), c]))
  const liveCategories = local.categories.filter((c) => !c.deleted)
  let nextCategoryOrder = maxOrder(local.categories) + 1
  const categoryUpserts = new Map<string, CategoryDef>()
  for (const b of backup.categories) {
    const id = lower(b.id)
    const sameName = liveCategories.find((c) => c.kind === b.kind && sameText(c.name, b.name))
    if (sameName) {
      if (lower(sameName.id) !== id) categoryRemap.set(id, lower(sameName.id))
      summary.skippedCategories += 1
      continue
    }
    const sameId = categoryUpserts.get(id) ?? categoriesById.get(id)
    if (sameId?.deleted) {
      summary.skippedDeletedOther += 1
      continue
    }
    if (sameId) {
      const next: CategoryDef = {
        ...sameId,
        name: b.name,
        iconName: b.iconName,
        kind: b.kind,
        colorHex: b.colorHex ?? sameId.colorHex,
        deleted: false,
        clientUpdatedMs: ms,
      }
      categoryUpserts.set(id, next)
      const index = liveCategories.indexOf(sameId)
      if (index < 0) liveCategories.push(next)
      else liveCategories.splice(index, 1, next)
      continue
    }
    const created: CategoryDef = { ...b, id, sortOrder: nextCategoryOrder, deleted: false, clientUpdatedMs: ms }
    nextCategoryOrder += 1
    categoryUpserts.set(id, created)
    liveCategories.push(created)
  }

  // ----- savings accounts -----
  const savingsById = new Map(local.savingsAccounts.map((s) => [lower(s.id), s]))
  const liveSavings = local.savingsAccounts.filter((s) => !s.deleted)
  const savingsUpserts = new Map<string, SavingsAccount>()
  for (const b of backup.savingsAccounts) {
    const id = lower(b.id)
    const sameId = savingsUpserts.get(id) ?? savingsById.get(id)
    if (sameId?.deleted) {
      summary.skippedDeletedOther += 1
      continue
    }
    if (sameId) {
      if (sameId.name === b.name && sameId.kind === b.kind && sameId.amount === b.amount) {
        summary.skippedSavingsAccounts += 1
        continue
      }
      const next: SavingsAccount = { ...sameId, name: b.name, kind: b.kind, amount: b.amount, deleted: false, clientUpdatedMs: ms }
      savingsUpserts.set(id, next)
      const index = liveSavings.indexOf(sameId)
      if (index < 0) liveSavings.push(next)
      else liveSavings.splice(index, 1, next)
      continue
    }
    if (liveSavings.some((s) => s.kind === b.kind && sameText(s.name, b.name))) {
      summary.skippedSavingsAccounts += 1
      continue
    }
    const created: SavingsAccount = { ...b, id, deleted: false, clientUpdatedMs: ms }
    savingsUpserts.set(id, created)
    liveSavings.push(created)
  }

  // ----- transactions -----
  const txById = new Map(local.transactions.map((t) => [lower(t.id), t]))
  const txUpserts = new Map<string, Transaction>()
  for (const b of backup.transactions) {
    const id = lower(b.id)
    const category = restoredCategoryKey(b.category, categoryRemap)
    const sourceId = b.paymentSourceId ? (sourceRemap.get(lower(b.paymentSourceId)) ?? lower(b.paymentSourceId)) : null
    const existing = txById.get(id)
    if (existing?.deleted) {
      summary.skippedDeletedTransactions += 1
      continue
    }
    const seriesId = b.recurringSeriesId ? lower(b.recurringSeriesId) : null
    const next: Transaction = existing
      ? {
          ...existing,
          occurredOn: b.occurredOn,
          type: b.type,
          amount: b.amount,
          category,
          memo: b.memo,
          paymentSourceId: sourceId,
          isRecurring: b.isRecurring,
          // Old backups have no isAppliedRecurring: never turn an applied row back into a template.
          isAppliedRecurring: b.isAppliedRecurring || existing.isAppliedRecurring,
          recurringSeriesId: seriesId ?? existing.recurringSeriesId,
          deleted: false,
          clientUpdatedMs: ms,
        }
      : {
          ...b,
          id,
          householdId,
          category,
          paymentSourceId: sourceId,
          recurringSeriesId: seriesId,
          deleted: false,
          clientUpdatedMs: ms,
        }
    if (existing && sameTransaction(existing, next)) {
      if (!txUpserts.has(id)) summary.unchangedTransactions += 1
      continue
    }
    if (!txUpserts.has(id)) {
      if (existing) summary.updatedTransactions += 1
      else summary.newTransactions += 1
    }
    txUpserts.set(id, next)
    txById.set(id, next)
  }

  // ----- monthly configs -----
  const configUpserts = new Map<string, MonthlyConfig>()
  for (const b of backup.monthlyConfigs ?? []) {
    const current = local.monthlyConfigs.find((m) => m.yearMonth === b.yearMonth)
    if (current?.deleted) {
      summary.skippedDeletedOther += 1
      continue
    }
    if (current && current.budget === b.budget && current.salaryDay === b.salaryDay) continue
    configUpserts.set(b.yearMonth, { ...b, deleted: false, clientUpdatedMs: ms })
  }

  const plan: MergePlan = {
    transactions: [...txUpserts.values()],
    categories: [...categoryUpserts.values()],
    paymentSources: [...sourceUpserts.values()],
    savingsAccounts: [...savingsUpserts.values()],
    monthlyConfigs: [...configUpserts.values()],
    summary,
  }
  summary.transactions = plan.transactions.length
  summary.categories = plan.categories.length
  summary.paymentSources = plan.paymentSources.length
  summary.savingsAccounts = plan.savingsAccounts.length
  summary.monthlyConfigs = plan.monthlyConfigs.length
  return plan
}

/** Toast text after a merge restore ("N건을 가져왔어요"). */
export function mergeResultMessage(summary: MergeSummary): string {
  let text = `${summary.transactions}건을 가져왔어요`
  if (summary.unchangedTransactions > 0) text += ` (이미 있던 ${summary.unchangedTransactions}건은 그대로예요)`
  if (summary.skippedDeletedTransactions > 0) text += `. 삭제된 내역 ${summary.skippedDeletedTransactions}건은 건너뛰었어요`
  return text
}
