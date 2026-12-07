// Realtime: postgres_changes on the 8 data tables (DATA_TABLES) + household_members of one household.
// Incoming rows are LWW-applied to the store; after a channel error / reconnect and when the window
// regains focus the store pulls changes since lastServerTimeMs - 10s.

import type { RealtimeChannel, RealtimePostgresChangesPayload } from '@supabase/supabase-js'
import type { StoreApi } from 'zustand/vanilla'
import {
  categoryFromRow,
  groupBudgetFromRow,
  householdSettingFromRow,
  monthlyConfigFromRow,
  paymentGroupFromRow,
  paymentSourceFromRow,
  savingsAccountFromRow,
  transactionFromRow,
} from '../domain'
import type { DataSnapshot } from './repo'
import { DATA_TABLES, type DataTable } from './repo'
import type { AppStore } from './store'
import { getSupabase } from './supabase'

type Row = Record<string, unknown>

/** Converts one realtime row of `table` into a partial snapshot for store.applyRemote. */
export function rowToChanges(table: DataTable, row: Row): Partial<DataSnapshot> {
  switch (table) {
    case 'transactions':
      return { transactions: [transactionFromRow(row)] }
    case 'categories':
      return { categories: [categoryFromRow(row)] }
    case 'payment_sources':
      return { paymentSources: [paymentSourceFromRow(row)] }
    case 'monthly_configs':
      return { monthlyConfigs: [monthlyConfigFromRow(row)] }
    case 'savings_accounts':
      return { savingsAccounts: [savingsAccountFromRow(row)] }
    case 'payment_groups':
      return { paymentGroups: [paymentGroupFromRow(row)] }
    case 'group_budgets':
      return { groupBudgets: [groupBudgetFromRow(row)] }
    case 'household_settings':
      return { householdSettings: [householdSettingFromRow(row)] }
  }
}

/** Subscribes to the household's changes. Returns a stop function. */
export function startRealtime(store: StoreApi<AppStore>, householdId: string): () => void {
  const supabase = getSupabase()
  const filter = `household_id=eq.${householdId.toLowerCase()}`
  let hadError = false
  let subscribedOnce = false
  let membersTimer: ReturnType<typeof setTimeout> | null = null

  let channel: RealtimeChannel = supabase.channel(`mc-household-${householdId}`)

  for (const table of DATA_TABLES) {
    channel = channel.on(
      'postgres_changes',
      { event: '*', schema: 'public', table, filter },
      (payload: RealtimePostgresChangesPayload<Row>) => {
        const row = payload.new as Row | undefined
        if (!row || Object.keys(row).length === 0) return
        store.getState().applyRemote(rowToChanges(table, row))
      },
    )
  }

  channel = channel.on('postgres_changes', { event: '*', schema: 'public', table: 'household_members', filter }, () => {
    // Someone joined / left: refresh the member list (debounced).
    if (membersTimer) clearTimeout(membersTimer)
    membersTimer = setTimeout(() => void store.getState().loadHousehold(), 500)
  })

  channel.subscribe((status) => {
    if (status === 'SUBSCRIBED') {
      // Catch up on anything missed while (re)connecting.
      if (hadError || subscribedOnce) void store.getState().pull()
      hadError = false
      subscribedOnce = true
    } else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') {
      hadError = true
      void store.getState().pull()
    }
  })

  return () => {
    if (membersTimer) clearTimeout(membersTimer)
    void supabase.removeChannel(channel)
  }
}

/** Pulls when the window regains focus / becomes visible / comes back online (throttled). */
export function startFocusRefresh(store: StoreApi<AppStore>, minIntervalMs = 3000): () => void {
  let last = 0
  const refresh = () => {
    if (document.visibilityState === 'hidden') return
    const t = Date.now()
    if (t - last < minIntervalMs) return
    last = t
    void store.getState().pull()
  }
  window.addEventListener('focus', refresh)
  window.addEventListener('online', refresh)
  document.addEventListener('visibilitychange', refresh)
  return () => {
    window.removeEventListener('focus', refresh)
    window.removeEventListener('online', refresh)
    document.removeEventListener('visibilitychange', refresh)
  }
}
