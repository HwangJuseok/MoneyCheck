import { useState } from 'react'
import { budgetPeriod, formatNumber, koreanMonthDay, monthlyBudgetInfo, yearMonth } from '../../domain'
import { actions, useApp } from '../../data/appStore'
import { SettingsGroup } from './SettingsUI'
import { formatAmountInput, parseAmountInput } from './settingsUtil'
import styles from './Settings.module.css'

const DAYS = Array.from({ length: 31 }, (_, i) => i + 1)

/** "{M}월 재정 목표" for the month on screen (iOS SettingsHubView.budgetSection). */
export function SettingsBudgetCard() {
  const currentDate = useApp((s) => s.currentDate)
  const configs = useApp((s) => s.monthlyConfigs)
  const info = monthlyBudgetInfo(currentDate, configs)
  const ym = yearMonth(currentDate)
  // Re-initialize the form when the month or its saved values change.
  return <BudgetForm key={`${ym}|${info.budget}|${info.salaryDay}`} date={currentDate} budget={info.budget} salaryDay={info.salaryDay} />
}

function BudgetForm({ date, budget, salaryDay }: { date: Date; budget: number; salaryDay: number }) {
  const [budgetText, setBudgetText] = useState(() => formatNumber(budget))
  const [day, setDay] = useState(salaryDay)
  const [saving, setSaving] = useState(false)
  const month = date.getMonth() + 1
  const period = budgetPeriod(date, day)
  const value = parseAmountInput(budgetText)
  const changed = value !== budget || day !== salaryDay

  const save = async () => {
    setSaving(true)
    const ok = await actions().setMonthlyConfig(yearMonth(date), { budget: value, salaryDay: day })
    setSaving(false)
    if (ok) actions().showToast(`${month}월 재정 목표를 저장했어요`)
  }

  return (
    <SettingsGroup
      title={`${month}월 재정 목표`}
      padded
      footer="예산과 월급날은 달마다 따로 저장돼요. 정산 기간은 월급날부터 다음 월급날 전날까지예요."
    >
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
        <select className={styles.select} value={day} onChange={(e) => setDay(Number(e.target.value))} aria-label="기준 월급날">
          {DAYS.map((d) => (
            <option key={d} value={d}>
              매월 {d}일
            </option>
          ))}
        </select>
      </label>
      <span className={styles.periodText}>
        정산 기간 {koreanMonthDay(period.start)} ~ {koreanMonthDay(period.end)}
      </span>
      <button type="button" className={styles.primaryButton} onClick={save} disabled={!changed || saving}>
        {saving ? '저장 중…' : '설정 저장'}
      </button>
    </SettingsGroup>
  )
}
