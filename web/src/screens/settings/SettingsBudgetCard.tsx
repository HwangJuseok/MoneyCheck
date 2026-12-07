import { useState } from 'react'
import {
  formatNumber,
  groupBudgetFor,
  monthlyBudgetInfo,
  won,
  yearMonth,
  type BudgetPeriodBasis,
  type PaymentGroup,
} from '../../domain'
import { actions, useApp } from '../../data/appStore'
import { useBudgetBasis, usePaymentGroups } from '../../data/selectors'
import { SettingsGroup, SettingsSegmented } from './SettingsUI'
import { budgetPeriodText, formatAmountInput, parseAmountInput } from './settingsUtil'
import styles from './Settings.module.css'

const DAYS = Array.from({ length: 31 }, (_, i) => i + 1)
const BASES = ['salary', 'calendar'] as const satisfies readonly BudgetPeriodBasis[]
const BASIS_LABELS: Record<BudgetPeriodBasis, string> = { salary: '월급날 기준', calendar: '달력 한 달' }

/** "{M}월 재정 목표" for the month on screen (iOS SettingsHubView.budgetSection) + per-group budgets of that month. */
export function SettingsBudgetCard() {
  const currentDate = useApp((s) => s.currentDate)
  const configs = useApp((s) => s.monthlyConfigs)
  const basis = useBudgetBasis()
  const info = monthlyBudgetInfo(currentDate, configs)
  const ym = yearMonth(currentDate)
  // Re-initialize the form when the month or its saved values change.
  return (
    <>
      <BudgetForm
        key={`${ym}|${info.budget}|${info.salaryDay}`}
        date={currentDate}
        basis={basis}
        budget={info.budget}
        salaryDay={info.salaryDay}
      />
      <GroupBudgets date={currentDate} />
    </>
  )
}

interface BudgetFormProps {
  date: Date
  basis: BudgetPeriodBasis
  budget: number
  salaryDay: number
}

function BudgetForm({ date, basis, budget, salaryDay }: BudgetFormProps) {
  const [budgetText, setBudgetText] = useState(() => formatNumber(budget))
  const [day, setDay] = useState(salaryDay)
  const [saving, setSaving] = useState(false)
  const month = date.getMonth() + 1
  const value = parseAmountInput(budgetText)
  const changed = value !== budget || day !== salaryDay
  const calendar = basis === 'calendar'

  const save = async () => {
    setSaving(true)
    const ok = await actions().setMonthlyConfig(yearMonth(date), { budget: value, salaryDay: day })
    setSaving(false)
    if (ok) actions().showToast(`${month}월 재정 목표를 저장했어요`)
  }

  const changeBasis = async (next: BudgetPeriodBasis) => {
    if (next === basis) return
    const ok = await actions().setBudgetPeriodBasis(next)
    if (ok) actions().showToast(next === 'calendar' ? '예산 기간을 달력 한 달로 바꿨어요' : '예산 기간을 월급날 기준으로 바꿨어요')
  }

  return (
    <SettingsGroup
      title={`${month}월 재정 목표`}
      padded
      footer={
        calendar
          ? '예산은 달마다 따로 저장돼요. 예산 기간은 그 달 1일부터 말일까지예요.'
          : '예산과 월급날은 달마다 따로 저장돼요. 예산 기간은 월급날부터 다음 월급날 전날까지예요.'
      }
    >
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
      <label className={styles.inputRow}>
        <span className={styles.inputLabel}>목표 예산</span>
        <input
          className={`${styles.input} ${styles.amountInput}`}
          inputMode="numeric"
          value={budgetText}
          placeholder="0"
          aria-label="목표 예산"
          onChange={(e) => setBudgetText(formatAmountInput(e.target.value))}
        />
        <span className={styles.unit}>원</span>
      </label>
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

/** "{M}월 그룹 예산": each group's budget of the month (override ?? default; "기본값 사용" clears the override). */
function GroupBudgets({ date }: { date: Date }) {
  const groups = usePaymentGroups()
  const rawGroups = useApp((s) => s.paymentGroups)
  const groupBudgets = useApp((s) => s.groupBudgets)
  if (groups.length === 0) return null
  const ym = yearMonth(date)
  const month = date.getMonth() + 1

  return (
    <SettingsGroup
      title={`${month}월 그룹 예산`}
      padded
      footer="입력하면 이 달에만 적용돼요. 기본 예산은 그룹 관리에서 바꿀 수 있어요. 0원이면 예산 없음으로 봐요."
    >
      {groups.map((group) => {
        const override = groupBudgets.find(
          (b) => !b.deleted && b.groupId.toLowerCase() === group.id.toLowerCase() && b.yearMonth === ym,
        )
        const overrideValue = override?.budget ?? null
        const effective = groupBudgetFor(group.id, ym, rawGroups, groupBudgets)
        return (
          <GroupBudgetItem
            key={`${group.id}|${ym}|${overrideValue ?? ''}`}
            group={group}
            yearMonth={ym}
            month={month}
            overrideValue={overrideValue}
            effective={effective}
          />
        )
      })}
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
  const [text, setText] = useState(() => (overrideValue != null ? formatNumber(overrideValue) : ''))
  const usesDefault = overrideValue == null

  const commit = () => {
    if (text === '') {
      if (overrideValue != null) setText(formatNumber(overrideValue))
      return
    }
    const value = parseAmountInput(text)
    if (value !== overrideValue) void actions().setGroupMonthBudget(group.id, ym, value)
  }

  const useDefault = () => {
    setText('')
    void actions().setGroupMonthBudget(group.id, ym, null)
  }

  const defaultText = group.defaultBudget > 0 ? won(group.defaultBudget) : '없음'
  const status = usesDefault
    ? `기본값 사용 중 (기본 ${defaultText})`
    : `${month}월만 ${effective > 0 ? won(effective) : '예산 없음'} · 기본 ${defaultText}`

  return (
    <div className={styles.groupBudgetItem}>
      <label className={styles.inputRow}>
        <span className={styles.dot} style={{ background: group.colorHex, width: 12, height: 12 }} aria-hidden="true" />
        <span className={styles.inputLabel} style={{ maxWidth: '40%', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
          {group.name}
        </span>
        <input
          className={`${styles.input} ${styles.amountInput}`}
          inputMode="numeric"
          value={text}
          placeholder={group.defaultBudget > 0 ? formatNumber(group.defaultBudget) : '예산 없음'}
          aria-label={`${group.name} ${month}월 예산`}
          onChange={(e) => setText(formatAmountInput(e.target.value))}
          onBlur={commit}
          onKeyDown={(e) => {
            if (e.key === 'Enter') e.currentTarget.blur()
          }}
        />
        <span className={styles.unit}>원</span>
      </label>
      <div className={styles.groupBudgetMeta}>
        <span>{status}</span>
        {!usesDefault && (
          <button type="button" className={styles.smallButton} onClick={useDefault}>
            기본값 사용
          </button>
        )}
      </div>
    </div>
  )
}
