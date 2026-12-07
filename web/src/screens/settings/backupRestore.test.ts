import { describe, expect, it } from 'vitest'
import { fromBackupJson, makeDate, toBackupJson, type PaymentSource } from '../../domain'
import { makeTx } from '../../domain/testUtils'
import type { Household } from '../../data/household'
import { createMemoryRepo } from '../../data/memoryRepo'
import type { DataSnapshot } from '../../data/repo'
import { createMemoryStorage } from '../../data/storage'
import { createAppStore, snapshotOf } from '../../data/store'
import { planBackupMerge } from './backupMerge'

const HID = '00000000-0000-4000-8000-0000000000bb'
const household: Household = { id: HID, name: '테스트', role: 'owner', inviteCode: null, inviteExpiresAt: null, members: [] }

function setup(seed: Partial<DataSnapshot>) {
  let clock = 2_000_000
  const now = () => ++clock
  const repo = createMemoryRepo({ household, now, seed })
  const store = createAppStore({
    repo,
    storage: createMemoryStorage(),
    mode: 'demo',
    now,
    today: () => makeDate(2026, 12, 7),
    isOnline: () => true,
  })
  return { repo, store, now }
}

const dad: PaymentSource = { id: '11111111-0000-4000-8000-000000000001', name: '아빠카드', colorHex: '#FF6B6B', sortOrder: 0, deleted: false, clientUpdatedMs: 1 }

describe('backup restore merge through the store (importRows)', () => {
  it('merges another household backup: reuses same-name sources, keeps local rows, syncs to the repo', async () => {
    const localTx = makeTx({ id: '22222222-0000-4000-8000-000000000001', householdId: HID, clientUpdatedMs: 1, paymentSourceId: dad.id })
    const { repo, store, now } = setup({ transactions: [localTx], paymentSources: [dad] })
    await store.getState().enterDemo(household)

    const otherDad = { ...dad, id: '33333333-0000-4000-8000-000000000001' }
    const cash = { ...dad, id: '33333333-0000-4000-8000-000000000002', name: '현금', sortOrder: 1 }
    const json = toBackupJson({
      transactions: [
        makeTx({ id: '44444444-0000-4000-8000-000000000001', occurredOn: '2026-12-03', paymentSourceId: otherDad.id, amount: 7000 }),
        makeTx({ id: '44444444-0000-4000-8000-000000000002', occurredOn: '2026-12-04', paymentSourceId: cash.id, amount: 3000 }),
      ],
      categories: [],
      savingsAccounts: [],
      paymentSources: [otherDad, cash],
      monthlyConfigs: [],
    })
    const data = fromBackupJson(json, { householdId: HID, nowMs: now() })
    const plan = planBackupMerge(snapshotOf(store.getState()), data, { householdId: HID, nowMs: now() })
    expect(plan.summary).toMatchObject({ transactions: 2, reusedPaymentSources: 1, paymentSources: 1 })

    expect(await store.getState().importRows(plan)).toBe(true)

    const state = store.getState()
    expect(state.transactions.filter((t) => !t.deleted)).toHaveLength(3)
    expect(state.paymentSources.filter((p) => !p.deleted).map((p) => p.name)).toEqual(['아빠카드', '현금'])
    expect(state.transactions.find((t) => t.id === '44444444-0000-4000-8000-000000000001')?.paymentSourceId).toBe(dad.id)

    const server = await repo.pullChanges(null)
    expect(server?.transactions).toHaveLength(3)
    expect(server?.paymentSources).toHaveLength(2)
  })

  it('keeps recurring flags so importing a series does not create duplicate occurrences', async () => {
    const { store, now } = setup({})
    await store.getState().enterDemo(household)
    const series = '55555555-0000-4000-8000-000000000001'
    const first = makeTx({ id: series, occurredOn: '2026-11-25', isRecurring: true, isAppliedRecurring: true, recurringSeriesId: series })
    const json = toBackupJson({ transactions: [first], categories: [], savingsAccounts: [], paymentSources: [], monthlyConfigs: [] })
    const plan = planBackupMerge(snapshotOf(store.getState()), fromBackupJson(json, { householdId: HID, nowMs: now() }), {
      householdId: HID,
      nowMs: now(),
    })
    await store.getState().importRows(plan)
    // An applied row is not a template: nothing new is generated from it.
    expect(store.getState().transactions).toHaveLength(1)
    expect(store.getState().transactions[0]).toMatchObject({ isAppliedRecurring: true, recurringSeriesId: series })
  })

  it('restores groups, group budgets and household settings with the source links', async () => {
    const { repo, store, now } = setup({})
    await store.getState().enterDemo(household)
    const groupId = '66666666-0000-4000-8000-000000000001'
    const json = toBackupJson({
      transactions: [],
      categories: [],
      savingsAccounts: [],
      paymentSources: [{ ...dad, groupId }],
      monthlyConfigs: [],
      paymentGroups: [{ id: groupId, name: '주석', colorHex: '#10B981', sortOrder: 0, defaultBudget: 200_000, deleted: false, clientUpdatedMs: 1 }],
      groupBudgets: [{ groupId, yearMonth: '2026-12', budget: 300_000, deleted: false, clientUpdatedMs: 1 }],
      householdSettings: [{ key: 'budget_period_basis', value: 'calendar', deleted: false, clientUpdatedMs: 1 }],
    })
    const plan = planBackupMerge(snapshotOf(store.getState()), fromBackupJson(json, { householdId: HID, nowMs: now() }), {
      householdId: HID,
      nowMs: now(),
    })
    expect(await store.getState().importRows(plan)).toBe(true)
    const state = store.getState()
    expect(state.paymentGroups.map((g) => g.name)).toEqual(['주석'])
    expect(state.paymentSources[0].groupId).toBe(groupId)
    expect(state.groupBudgets).toMatchObject([{ groupId, yearMonth: '2026-12', budget: 300_000 }])
    expect(state.householdSettings).toMatchObject([{ key: 'budget_period_basis', value: 'calendar' }])
    const server = await repo.pullChanges(null)
    expect(server?.paymentGroups).toHaveLength(1)
    expect(server?.groupBudgets).toHaveLength(1)
    expect(server?.householdSettings).toHaveLength(1)
  })
})
