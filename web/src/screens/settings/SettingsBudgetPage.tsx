// 예산 관리 (docs/GROUPS_PLAN.md §4): budget period basis + salary day, then the amounts of the month on screen.
// Without groups: one 전체 월 예산 (monthly_configs.budget). With groups: each group's budget (기본 월 예산 +
// "{M}월만" override), the "그룹 없는 지출" budget, and the read-only 전체 예산 = their sum.

import { useState, type KeyboardEvent } from 'react'
import {
  formatNumber,
  groupBudgetFor,
  monthlyBudgetInfo,
  totalGroupBudgetFor,
  ungroupedBudget,
  won,
  yearMonth,
  type BudgetPeriodBasis,
  type PaymentGroup,
} from '../../domain'
import { actions, useApp } from '../../data/appStore'
import { useBudgetBasis, usePaymentGroups } from '../../data/selectors'
import { SettingsGroup, SettingsPageHeader, SettingsSegmented } from './SettingsUI'
import { budgetPeriodText, formatAmountInput, parseAmountInput } from './settingsUtil'
import styles from './Settings.module.css'

const DAYS = Array.from({ length: 31 }, (_, i) => i + 1)
const BASES = ['salary', 'calendar'] as const satisfies readonly BudgetPeriodBasis[]
const BASIS_LABELS: Record<BudgetPeriodBasis, string> = { salary: '월급날 기준', calendar: '달력 한 달' }

/** Note under the 전체 예산 line (web and iOS). */
const TOTAL_BUDGET_NOTE = '전체 예산은 그룹별 예산을 더한 값이에요.'
/** Note under the "그룹 없는 지출" row (web and iOS). */
const UNGROUPED_BUDGET_NOTE = '그룹에 넣지 않은 분류와 미지정 내역이에요.'

export function SettingsBudgetPage({ onBack }: { onBack: () => void }) {
  const currentDate = useApp((s) => s.currentDate)
  const configs = useApp((s) => s.monthlyConfigs)
  const basis = useBudgetBasis()
  const groups = usePaymentGroups()
  const info = monthlyBudgetInfo(currentDate, configs)
  const ym = yearMonth(currentDate)
  const hasGroups = groups.length > 0
  return (
    <>
      <SettingsPageHeader title="예산 관리" onBack={onBack} />
      {/* Re-initialize the form when the month or its saved values change. */}
      <BudgetForm
        key={`${ym}|${info.budget}|${info.salaryDay}|${hasGroups}`}
        date={currentDate}
        basis={basis}
        budget={info.budget}
        salaryDay={info.salaryDay}
        hasGroups={hasGroups}
      />
      {hasGroups && <GroupBudgets date={currentDate} groups={groups} />}
    </>
  )
}

interface BudgetFormProps {
  date: Date
  basis: BudgetPeriodBasis
  budget: number
  salaryDay: number
  /** With groups the 전체 월 예산 input is not shown (the 전체 budget is the sum of the group budgets). */
  hasGroups: boolean
}

function BudgetForm({ date, basis, budget, salaryDay, hasGroups }: BudgetFormProps) {
  const [budgetText, setBudgetText] = useState(() => formatNumber(budget))
  const [day, setDay] = useState(salaryDay)
  const [saving, setSaving] = useState(false)
  const month = date.getMonth() + 1
  const value = parseAmountInput(budgetText)
  const changed = (!hasGroups && value !== budget) || day !== salaryDay
  const calendar = basis === 'calendar'

  const save = async () => {
    setSaving(true)
    const patch = hasGroups ? { salaryDay: day } : { budget: value, salaryDay: day }
    const ok = await actions().setMonthlyConfig(yearMonth(date), patch)
    setSaving(false)
    if (ok) actions().showToast(hasGroups ? `${month}월 월급날을 저장했어요` : `${month}월 재정 목표를 저장했어요`)
  }

  const changeBasis = async (next: BudgetPeriodBasis) => {
    if (next === basis) return
    const ok = await actions().setBudgetPeriodBasis(next)
    if (ok) actions().showToast(next === 'calendar' ? '예산 기간을 달력 한 달로 바꿨어요' : '예산 기간을 월급날 기준으로 바꿨어요')
  }

  const footer = hasGroups
    ? calendar
      ? '예산 기간은 그 달 1일부터 말일까지예요.'
      : '월급날은 달마다 따로 저장돼요. 예산 기간은 월급날부터 다음 월급날 전날까지예요.'
    : calendar
      ? '예산은 달마다 따로 저장돼요. 예산 기간은 그 달 1일부터 말일까지예요.'
      : '예산과 월급날은 달마다 따로 저장돼요. 예산 기간은 월급날부터 다음 월급날 전날까지예요.'

  return (
    <SettingsGroup title={hasGroups ? `${month}월 예산 기간` : `${month}월 재정 목표`} padded footer={footer}>
      <div className={styles.dialogSection}>
        <span className={styles.fieldLabel}>예산 기간 기준</span>
        <SettingsSegmented
          options={BASES}
          value={basis}
          onChange={(next) => void changeBasis(next)}
          label="예산 기간 기준"
          labels={BASIS_LABELS}
          onSurface
        />
        <span className={styles.periodText}>가족 모두에게 적용돼요</span>
      </div>
      {!hasGroups && (
        <label className={styles.inputRow}>
          <span className={styles.inputLabel}>전체 월 예산</span>
          <input
            className={`${styles.input} ${styles.amountInput}`}
            inputMode="numeric"
            value={budgetText}
            placeholder="0"
            aria-label="전체 월 예산"
            onChange={(e) => setBudgetText(formatAmountInput(e.target.value))}
          />
          <span className={styles.unit}>원</span>
        </label>
      )}
      <label className={styles.inputRow}>
        <span className={styles.inputLabel} style={{ flex: 1 }}>
          기준 월급날
        </span>
        <select
          className={styles.select}
          value={day}
          onChange={(e) => setDay(Number(e.target.value))}
          aria-label="기준 월급날"
          disabled={calendar}
        >
          {DAYS.map((d) => (
            <option key={d} value={d}>
              매월 {d}일
            </option>
          ))}
        </select>
      </label>
      {calendar && <span className={styles.periodText}>달력 한 달 기준에서는 월급날을 예산 기간에 쓰지 않아요.</span>}
      <span className={styles.periodText} data-testid="budget-period">
        예산 기간 {budgetPeriodText(date, basis, day)}
      </span>
      <button type="button" className={styles.primaryButton} onClick={save} disabled={!changed || saving}>
        {saving ? '저장 중…' : '설정 저장'}
      </button>
    </SettingsGroup>
  )
}

/**
 * "{M}월 그룹별 예산": each group's budget of the month (기본 월 예산 + optional "{M}월만" override; "기본값 사용"
 * clears it), the "그룹 없는 지출" budget, and the read-only 전체 예산 (their sum). Inputs save on blur.
 */
function GroupBudgets({ date, groups }: { date: Date; groups: readonly PaymentGroup[] }) {
  const rawGroups = useApp((s) => s.paymentGroups)
  const groupBudgets = useApp((s) => s.groupBudgets)
  const settings = useApp((s) => s.householdSettings)
  const ym = yearMonth(date)
  const month = date.getMonth() + 1
  const ungrouped = ungroupedBudget(settings)
  const total = totalGroupBudgetFor(ym, rawGroups, groupBudgets, settings) ?? 0

  return (
    <SettingsGroup title={`${month}월 그룹별 예산`} padded footer="0원이면 예산 없음으로 봐요.">
      {groups.map((group) => {
        const override = groupBudgets.find(
          (b) => !b.deleted && b.groupId.toLowerCase() === group.id.toLowerCase() && b.yearMonth === ym,
        )
        const overrideValue = override?.budget ?? null
        const effective = groupBudgetFor(group.id, ym, rawGroups, groupBudgets)
        return (
          <GroupBudgetItem
            key={`${group.id}|${ym}|${overrideValue ?? ''}|${group.defaultBudget}`}
            group={group}
            yearMonth={ym}
            month={month}
            overrideValue={overrideValue}
            effective={effective}
          />
        )
      })}
      <UngroupedBudgetItem key={`ungrouped|${ungrouped}`} value={ungrouped} />
      <div className={styles.budgetTotal} data-testid="budget-total">
        <div className={styles.budgetItemHead}>
          <span className={styles.budgetItemName}>{month}월 전체 예산</span>
          <strong className={styles.budgetTotalAmount}>{total > 0 ? won(total) : '예산 없음'}</strong>
        </div>
        <span className={styles.periodText}>{TOTAL_BUDGET_NOTE}</span>
      </div>
    </SettingsGroup>
  )
}

interface GroupBudgetItemProps {
  group: PaymentGroup
  yearMonth: string
  month: number
  /** This month's override (null = uses the default). */
  overrideValue: number | null
  effective: number
}

function GroupBudgetItem({ group, yearMonth: ym, month, overrideValue, effective }: GroupBudgetItemProps) {
  const [defaultText, setDefaultText] = useState(() => (group.defaultBudget > 0 ? formatNumber(group.defaultBudget) : ''))
  const [overrideText, setOverrideText] = useState(() => (overrideValue != null ? formatNumber(overrideValue) : ''))
  const [showOverride, setShowOverride] = useState(overrideValue != null)

  const commitDefault = () => {
    const value = parseAmountInput(defaultText)
    if (value !== group.defaultBudget) void actions().updatePaymentGroup(group.id, { defaultBudget: value })
  }

  const resetToDefault = () => {
    setOverrideText('')
    setShowOverride(false)
    // Text left in the field may have been saved by its blur just before this tap.
    if (overrideValue != null || overrideText !== '') void actions().setGroupMonthBudget(group.id, ym, null)
  }

  const commitOverride = () => {
    // An empty "{M}월만" field goes back to the default.
    if (overrideText === '') return resetToDefault()
    const value = parseAmountInput(overrideText)
    if (value !== overrideValue) void actions().setGroupMonthBudget(group.id, ym, value)
  }

  const blurOnEnter = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter') e.currentTarget.blur()
  }

  return (
    <div className={styles.groupBudgetItem}>
      <div className={styles.budgetItemHead}>
        <span className={styles.dot} style={{ background: group.colorHex, width: 12, height: 12 }} aria-hidden="true" />
        <span className={styles.budgetItemName}>{group.name}</span>
        <span className={styles.budgetItemAmount}>
          {month}월 {effective > 0 ? won(effective) : '예산 없음'}
        </span>
      </div>
      <label className={styles.inputRow}>
        <span className={`${styles.inputLabel} ${styles.budgetInputLabel}`}>기본 월 예산</span>
        <input
          className={`${styles.input} ${styles.amountInput}`}
          inputMode="numeric"
          value={defaultText}
          placeholder="예산 없음"
          aria-label={`${group.name} 기본 월 예산`}
          onChange={(e) => setDefaultText(formatAmountInput(e.target.value))}
          onBlur={commitDefault}
          onKeyDown={blurOnEnter}
        />
        <span className={styles.unit}>원</span>
      </label>
      {showOverride ? (
        <>
          <label className={styles.inputRow}>
            <span className={`${styles.inputLabel} ${styles.budgetInputLabel}`}>{month}월만</span>
            <input
              className={`${styles.input} ${styles.amountInput}`}
              inputMode="numeric"
              value={overrideText}
              placeholder={group.defaultBudget > 0 ? formatNumber(group.defaultBudget) : '예산 없음'}
              aria-label={`${group.name} ${month}월 예산`}
              autoFocus={overrideValue == null}
              onChange={(e) => setOverrideText(formatAmountInput(e.target.value))}
              onBlur={commitOverride}
              onKeyDown={blurOnEnter}
            />
            <span className={styles.unit}>원</span>
          </label>
          <div className={styles.groupBudgetMeta}>
            <span>{month}월에만 적용돼요</span>
            <button type="button" className={styles.smallButton} onMouseDown={(e) => e.preventDefault()} onClick={resetToDefault}>
              기본값 사용
            </button>
          </div>
        </>
      ) : (
        <button type="button" className={styles.budgetOverrideButton} onClick={() => setShowOverride(true)}>
          {month}월만 다르게 정하기
        </button>
      )}
    </div>
  )
}

function UngroupedBudgetItem({ value }: { value: number }) {
  const [text, setText] = useState(() => (value > 0 ? formatNumber(value) : ''))

  const commit = () => {
    const next = parseAmountInput(text)
    if (next !== value) void actions().setUngroupedBudget(next)
  }

  return (
    <div className={styles.groupBudgetItem}>
      <div className={styles.budgetItemHead}>
        <span className={styles.dot} style={{ background: 'var(--faded)', width: 12, height: 12 }} aria-hidden="true" />
        <span className={styles.budgetItemName}>그룹 없는 지출</span>
      </div>
      <label className={styles.inputRow}>
        <span className={`${styles.inputLabel} ${styles.budgetInputLabel}`}>월 예산</span>
        <input
          className={`${styles.input} ${styles.amountInput}`}
          inputMode="numeric"
          value={text}
          placeholder="예산 없음"
          aria-label="그룹 없는 지출 월 예산"
          onChange={(e) => setText(formatAmountInput(e.target.value))}
          onBlur={commit}
          onKeyDown={(e) => {
            if (e.key === 'Enter') e.currentTarget.blur()
          }}
        />
        <span className={styles.unit}>원</span>
      </label>
      <span className={styles.periodText}>{UNGROUPED_BUDGET_NOTE}</span>
    </div>
  )
}
