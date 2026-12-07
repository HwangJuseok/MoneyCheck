import { useRef, useState, type ChangeEvent } from 'react'
import { CircleArrowDown, CircleArrowUp } from 'lucide-react'
import { BackupParseError, fromBackupJson, toBackupJson, type BackupData } from '../../domain'
import { actions, appStore } from '../../data/appStore'
import { snapshotOf } from '../../data/store'
import { mergeResultMessage, planBackupMerge } from './backupMerge'
import { downloadTextFile } from './settingsDom'
import { SettingsConfirm, SettingsGroup, SettingsRow } from './SettingsUI'
import { backupContentsLine, prefsFromBackupSettings } from './settingsUtil'

const BACKUP_FILE_NAME = 'MoneyCheck-Backup.json'

/** 데이터 백업 (iOS-compatible JSON) / 데이터 복원 (merge into the current household, contract §2). */
export function SettingsBackupGroup() {
  const fileInput = useRef<HTMLInputElement>(null)
  const [pending, setPending] = useState<BackupData | null>(null)
  const [busy, setBusy] = useState(false)

  const exportBackup = () => {
    const s = appStore.getState()
    // Device settings are left out on purpose: iOS would overwrite its notification settings with them.
    const json = toBackupJson({
      transactions: s.transactions,
      categories: s.categories,
      savingsAccounts: s.savingsAccounts,
      paymentSources: s.paymentSources,
      monthlyConfigs: s.monthlyConfigs,
      // Groups go into the file too (GROUPS_PLAN §4): paymentGroups / groupBudgets / householdSettings keys.
      paymentGroups: s.paymentGroups,
      groupBudgets: s.groupBudgets,
      householdSettings: s.householdSettings,
    })
    downloadTextFile(BACKUP_FILE_NAME, json)
    actions().showToast('백업 파일을 저장했어요')
  }

  const onFile = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    e.target.value = '' // the same file can be chosen again
    if (!file) return
    try {
      const text = await file.text()
      const householdId = appStore.getState().household?.id ?? ''
      setPending(fromBackupJson(text, { householdId }))
    } catch (error) {
      const detail = error instanceof BackupParseError ? ` (${error.message})` : ''
      actions().showToast(`올바른 백업 파일이 아니에요${detail}`, 'error')
    }
  }

  const restore = async () => {
    const data = pending
    const state = appStore.getState()
    if (!data || !state.household) return
    setBusy(true)
    const plan = planBackupMerge(snapshotOf(state), data, { householdId: state.household.id, nowMs: Date.now() })
    const ok = await actions().importRows(plan)
    const prefs = prefsFromBackupSettings(data.settings)
    for (const key of Object.keys(prefs) as (keyof typeof prefs)[]) {
      actions().setPref(key, prefs[key] as never)
    }
    setBusy(false)
    setPending(null)
    if (ok) actions().showToast(mergeResultMessage(plan.summary))
  }

  return (
    <>
      <SettingsGroup
        title="백업/복원"
        footer="백업 파일은 아이폰 앱과 서로 주고받을 수 있어요. 복원하면 현재 가계부에 합쳐지고, 지워지는 내역은 없어요."
      >
        <SettingsRow icon={CircleArrowUp} title="데이터 백업" subtitle={BACKUP_FILE_NAME} onClick={exportBackup} chevron={false} />
        <SettingsRow icon={CircleArrowDown} title="데이터 복원" subtitle="백업 파일 선택" onClick={() => fileInput.current?.click()} chevron={false} />
        <input
          ref={fileInput}
          type="file"
          accept=".json,application/json"
          hidden
          onChange={onFile}
          aria-label="백업 파일 선택"
          data-testid="backup-file-input"
        />
      </SettingsGroup>
      {pending && (
        <SettingsConfirm
          title="데이터를 복원할까요?"
          message={`백업 파일의 내역을 현재 가계부에 합쳐요(지금 있는 내역은 지우지 않아요).\n${backupContentsLine({
            transactions: pending.transactions.length,
            categories: pending.categories.length,
            paymentSources: pending.paymentSources.length,
            savingsAccounts: pending.savingsAccounts.length,
            paymentGroups: pending.paymentGroups?.length ?? 0,
          })}`}
          confirmLabel={busy ? '합치는 중…' : '합치기'}
          busy={busy}
          onConfirm={restore}
          onCancel={() => !busy && setPending(null)}
        />
      )}
    </>
  )
}
