import { describe, expect, it, vi } from 'vitest'

const calls = vi.hoisted(() => [] as { table: string; payload: Record<string, unknown>[]; onConflict: string }[])

vi.mock('./supabase', () => ({
  isConfigured: true,
  getSupabase: () => ({
    from: (table: string) => ({
      upsert: async (payload: Record<string, unknown>[], options: { onConflict: string }) => {
        calls.push({ table, payload, onConflict: options.onConflict })
        return { error: null }
      },
    }),
  }),
}))

import { mergeSnapshot } from './merge'
import { rowToChanges } from './realtime'
import { createSupabaseRepo, DATA_TABLES, emptySnapshot, parsePullResult } from './repo'

const H = '00000000-0000-4000-8000-0000000000aa'
const G = '99999999-0000-4000-8000-000000000001'

describe('supabase repo: group tables (GROUPS_PLAN §3)', () => {
  it('upserts with the right conflict keys and columns', async () => {
    calls.length = 0
    const repo = createSupabaseRepo(() => 5_000)
    await repo.upsertPaymentGroups(H, [{ id: G, name: '주석', colorHex: '#10B981', sortOrder: 0, defaultBudget: 1, deleted: false, clientUpdatedMs: 1 }])
    await repo.upsertGroupBudgets(H, [{ groupId: G, yearMonth: '2026-12', budget: null, deleted: false, clientUpdatedMs: 1 }])
    await repo.upsertHouseholdSettings(H, [{ key: 'budget_period_basis', value: 'calendar', deleted: false, clientUpdatedMs: 1 }])
    await repo.upsertPaymentSources(H, [{ id: 'P', name: '현금', colorHex: '#FECA57', sortOrder: 0, deleted: false, clientUpdatedMs: 1 }])
    expect(calls.map((c) => [c.table, c.onConflict])).toEqual([
      ['payment_groups', 'household_id,id'],
      ['group_budgets', 'household_id,group_id,year_month'],
      ['household_settings', 'household_id,key'],
      ['payment_sources', 'household_id,id'],
    ])
    expect(calls[1].payload[0]).toEqual({ household_id: H, group_id: G, year_month: '2026-12', budget: null, deleted: false, client_updated_ms: 5_000 })
    expect(calls[3].payload[0]).toHaveProperty('group_id', null)
  })
})

describe('pull / realtime parsing', () => {
  it('parses the new arrays and tolerates a server without them', () => {
    const base = { household_id: H.toUpperCase(), server_time_ms: 10, transactions: [], categories: [], payment_sources: [], monthly_configs: [], savings_accounts: [] }
    expect(parsePullResult(base)).toMatchObject({ householdId: H, paymentGroups: [], groupBudgets: [], householdSettings: [] })
    const full = parsePullResult({
      ...base,
      payment_sources: [{ id: 'P', name: '현금', color_hex: '#FECA57', sort_order: 0, group_id: G.toUpperCase() }],
      payment_groups: [{ id: G, name: '주석', color_hex: '#10B981', sort_order: 0, default_budget: '500000.00' }],
      group_budgets: [{ group_id: G, year_month: '2026-12', budget: null, client_updated_ms: 3 }],
      household_settings: [{ key: 'budget_period_basis', value: 'calendar' }],
    })
    expect(full?.paymentSources[0].groupId).toBe(G)
    expect(full?.paymentGroups[0].defaultBudget).toBe(500_000)
    expect(full?.groupBudgets[0]).toMatchObject({ groupId: G, budget: null })
    expect(full?.householdSettings[0]).toMatchObject({ key: 'budget_period_basis', value: 'calendar' })
  })

  it('realtime covers the 8 data tables and merges by the right keys', () => {
    expect(DATA_TABLES).toEqual([
      'transactions',
      'categories',
      'payment_sources',
      'monthly_configs',
      'savings_accounts',
      'payment_groups',
      'group_budgets',
      'household_settings',
    ])
    const budget = (value: number | null, ms: number) =>
      rowToChanges('group_budgets', { household_id: H, group_id: G.toUpperCase(), year_month: '2026-12', budget: value, deleted: false, client_updated_ms: ms })
    let snap = mergeSnapshot(emptySnapshot(), budget(100, 1))
    snap = mergeSnapshot(snap, budget(null, 2))
    expect(snap.groupBudgets).toEqual([{ groupId: G, yearMonth: '2026-12', budget: null, deleted: false, clientUpdatedMs: 2 }])
    snap = mergeSnapshot(snap, rowToChanges('household_settings', { key: 'budget_period_basis', value: 'salary', client_updated_ms: 1 }))
    snap = mergeSnapshot(snap, rowToChanges('household_settings', { key: 'budget_period_basis', value: 'calendar', client_updated_ms: 2 }))
    expect(snap.householdSettings.map((s) => s.value)).toEqual(['calendar'])
    expect(rowToChanges('payment_groups', { id: G, name: '주석', color_hex: '#10B981' }).paymentGroups?.[0].id).toBe(G)
  })
})
