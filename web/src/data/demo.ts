// Sample data for demo mode (no Supabase): two groups ("생활비" with a default budget, "개인"), two payment
// sources (one per group), unassigned rows, custom categories (카페·반려동물·주거), recurring items, current and previous month.
// The demo is public: names and memos stay neutral (no real-looking people, children or brand names).

import {
  customKey,
  dayKey,
  daysInMonth,
  makeDate,
  uuidV5,
  type CategoryDef,
  type PaymentGroup,
  type PaymentSource,
  type SavingsAccount,
  type Transaction,
  type TransactionType,
} from '../domain'
import type { Household } from './household'
import type { DataSnapshot } from './repo'

const NS = '6d6f6e65-7963-6865-636b-64656d6f0001'
export const DEMO_HOUSEHOLD_ID = '00000000-0000-4000-8000-00000000de70'

export const DEMO_HOUSEHOLD: Household = {
  id: DEMO_HOUSEHOLD_ID,
  name: '데모 가계부',
  role: 'owner',
  inviteCode: 'DEMO2026',
  inviteExpiresAt: null,
  members: [
    { userId: 'demo-user', displayName: '나', email: 'me@example.com', role: 'owner' },
    { userId: 'demo-family', displayName: '가족', email: 'family@example.com', role: 'member' },
  ],
}

const id = (name: string) => uuidV5(name, NS)

export function buildDemoSnapshot(today: Date = new Date()): DataSnapshot {
  const living: PaymentGroup = {
    id: id('group-living'),
    name: '생활비',
    colorHex: '#10B981',
    sortOrder: 0,
    defaultBudget: 600_000,
    deleted: false,
    clientUpdatedMs: 1,
  }
  const personal: PaymentGroup = {
    id: id('group-personal'),
    name: '개인',
    colorHex: '#E84393',
    sortOrder: 1,
    defaultBudget: 0,
    deleted: false,
    clientUpdatedMs: 1,
  }
  const card: PaymentSource = {
    id: id('src-card'),
    name: '신용카드',
    colorHex: '#FF6B6B',
    sortOrder: 0,
    groupId: living.id,
    deleted: false,
    clientUpdatedMs: 1,
  }
  const mine: PaymentSource = {
    id: id('src-mine'),
    name: '체크카드',
    colorHex: '#2E86DE',
    sortOrder: 1,
    groupId: personal.id,
    deleted: false,
    clientUpdatedMs: 1,
  }
  const cafe: CategoryDef = {
    id: id('cat-cafe'),
    name: '카페',
    iconName: 'cup.and.saucer.fill',
    kind: '지출',
    colorHex: '#A55EEA',
    sortOrder: 0,
    deleted: false,
    clientUpdatedMs: 1,
  }
  const housing: CategoryDef = {
    id: id('cat-housing'),
    name: '주거',
    iconName: 'house.fill',
    kind: '지출',
    colorHex: '#4B7BEC',
    sortOrder: 2,
    deleted: false,
    clientUpdatedMs: 1,
  }
  const pet: CategoryDef = {
    id: id('cat-pet'),
    name: '반려동물',
    iconName: 'pawprint.fill',
    kind: '지출',
    colorHex: '#1DD1A1',
    sortOrder: 1,
    deleted: false,
    clientUpdatedMs: 1,
  }

  const y = today.getFullYear()
  const m = today.getMonth() + 1
  const prev = makeDate(y, m - 1, 1)
  const py = prev.getFullYear()
  const pm = prev.getMonth() + 1

  const dateOf = (year: number, month: number, day: number) => dayKey(makeDate(year, month, Math.min(day, daysInMonth(year, month))))

  const txs: Transaction[] = []
  let n = 0
  const add = (
    occurredOn: string,
    type: TransactionType,
    amount: number,
    category: string,
    memo: string,
    source: PaymentSource | null,
    extra: Partial<Transaction> = {},
  ) => {
    n += 1
    txs.push({
      id: id(`tx-${n}`),
      householdId: DEMO_HOUSEHOLD_ID,
      occurredOn,
      type,
      amount,
      category,
      memo,
      paymentSourceId: source?.id ?? null,
      isRecurring: false,
      isAppliedRecurring: false,
      recurringSeriesId: null,
      deleted: false,
      clientUpdatedMs: 1,
      ...extra,
    })
  }

  // Recurring templates in the previous month; planRecurring generates the following months.
  add(dateOf(py, pm, 25), '수입', 3_200_000, '월급', '회사 월급', null, { isRecurring: true })
  add(dateOf(py, pm, 1), '고정 지출', 650_000, customKey(housing.id), '월세', null, { isRecurring: true })
  add(dateOf(py, pm, 15), '고정 지출', 17_000, '구독비', '영상 구독', mine, { isRecurring: true })

  // Previous month.
  add(dateOf(py, pm, 3), '지출', 54_300, '마트/생필품', '장보기', card)
  add(dateOf(py, pm, 6), '지출', 12_500, '식비', '점심 김밥', mine)
  add(dateOf(py, pm, 9), '지출', 6_800, customKey(cafe.id), '아메리카노 2잔', mine)
  add(dateOf(py, pm, 12), '지출', 45_000, '교통/차량', '주유', card)
  add(dateOf(py, pm, 18), '지출', 32_000, '문화생활', '영화 관람', mine)
  add(dateOf(py, pm, 21), '지출', 28_000, '의료비', '치과', null)
  add(dateOf(py, pm, 27), '수입', 150_000, '보너스', '중고 판매', null)

  // Current month.
  const d = today.getDate()
  const cur = (day: number) => dateOf(y, m, Math.min(day, Math.max(d, 1)))
  add(cur(1), '지출', 23_400, '식비', '배달 치킨', card)
  add(cur(2), '지출', 5_600, customKey(cafe.id), '라떼', mine)
  add(cur(2), '지출', 87_900, '마트/생필품', '대형마트 장보기', card)
  add(cur(3), '지출', 1_450, '교통/차량', '버스', mine)
  add(cur(4), '지출', 39_000, customKey(pet.id), '사료', null)
  add(cur(5), '지출', 120_000, '교육', '온라인 강의', card)
  add(cur(6), '지출', 8_900, '식비', '편의점', null)
  add(cur(7), '지출', 15_000, '문화생활', '전시회', mine)
  add(cur(7), '수입', 50_000, '기타', '중고 거래', null)

  const savings: SavingsAccount[] = [
    { id: id('sav-1'), name: '청년 적금', kind: '적금', amount: 2_400_000, deleted: false, clientUpdatedMs: 1 },
    { id: id('sav-2'), name: '비상금 통장', kind: '비상금', amount: 800_000, deleted: false, clientUpdatedMs: 1 },
  ]

  return {
    transactions: txs,
    categories: [cafe, pet, housing],
    paymentSources: [card, mine],
    monthlyConfigs: [],
    savingsAccounts: savings,
    paymentGroups: [living, personal],
    groupBudgets: [],
    householdSettings: [],
  }
}
