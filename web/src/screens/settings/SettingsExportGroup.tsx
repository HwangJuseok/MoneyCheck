import { useMemo, useState } from 'react'
import { FileSpreadsheet } from 'lucide-react'
import {
  ALL_GROUP_KEY,
  buildTransactionsCsv,
  csvExportTransactions,
  csvFileName,
  CSV_PERIODS,
  yearMonth,
  type CsvPeriod,
} from '../../domain'
import { actions, appStore, useApp } from '../../data/appStore'
import { usePaymentGroups, useSelectedGroupKey } from '../../data/selectors'
import { shareOrDownloadFile } from './settingsDom'
import { SettingsDialog, SettingsGroup, SettingsRow, SettingsSegmented } from './SettingsUI'
import styles from './Settings.module.css'

/** 내역 내보내기 (CSV for Excel / Numbers / Google Sheets). Spec: docs/csv-export.md. */
export function SettingsExportGroup() {
  const [open, setOpen] = useState(false)
  return (
    <>
      <SettingsGroup
        title="내보내기"
        footer="엑셀·Numbers·구글 시트에서 열 수 있는 CSV 파일로 저장해요. 메인 화면에서 보고 있는 달과 그룹 탭을 기준으로 골라요."
      >
        <SettingsRow
          icon={FileSpreadsheet}
          title="내역 내보내기"
          subtitle="엑셀·CSV 파일"
          onClick={() => setOpen(true)}
          chevron={false}
        />
      </SettingsGroup>
      {open && <ExportDialog onClose={() => setOpen(false)} />}
    </>
  )
}

function ExportDialog({ onClose }: { onClose: () => void }) {
  const currentDate = useApp((s) => s.currentDate)
  const transactions = useApp((s) => s.transactions)
  const categories = useApp((s) => s.categories)
  const paymentSources = useApp((s) => s.paymentSources)
  const paymentGroups = useApp((s) => s.paymentGroups)
  const groups = usePaymentGroups()
  const tabKey = useSelectedGroupKey()
  const tabGroup = tabKey === ALL_GROUP_KEY ? null : (groups.find((g) => g.id.toLowerCase() === tabKey) ?? null)

  const [period, setPeriod] = useState<CsvPeriod>('month')
  const [groupKey, setGroupKey] = useState<string>(tabKey)
  const [busy, setBusy] = useState(false)

  const ym = yearMonth(currentDate)
  const periodLabels: Record<CsvPeriod, string> = {
    month: `${Number(ym.slice(5, 7))}월`,
    year: `${ym.slice(0, 4)}년`,
    all: '전체',
  }
  const groupId = groupKey === ALL_GROUP_KEY ? null : groupKey
  const count = useMemo(
    () => csvExportTransactions({ transactions, categories, paymentSources, paymentGroups }, { period, yearMonth: ym, groupId }).length,
    [transactions, categories, paymentSources, paymentGroups, period, ym, groupId],
  )

  const exportCsv = async () => {
    if (busy || count === 0) return
    // Built synchronously in the click so the share sheet keeps the user activation.
    const s = appStore.getState()
    const csv = buildTransactionsCsv(
      { transactions: s.transactions, categories: s.categories, paymentSources: s.paymentSources, paymentGroups: s.paymentGroups },
      { period, yearMonth: ym, groupId },
    )
    const fileName = csvFileName(period, ym)
    setBusy(true)
    const result = await shareOrDownloadFile(fileName, csv, 'text/csv')
    setBusy(false)
    if (result === 'cancelled') return
    onClose()
    actions().showToast(result === 'shared' ? '내역 파일을 만들었어요' : `${fileName} 파일을 저장했어요`)
  }

  return (
    <SettingsDialog
      title="내역 내보내기"
      message="엑셀·Numbers·구글 시트에서 열 수 있는 CSV 파일로 저장해요. 지운 내역은 들어가지 않아요."
      onClose={onClose}
      actions={
        <>
          <button type="button" className={styles.cancelButton} onClick={onClose}>
            취소
          </button>
          <button type="button" className={styles.confirmButton} onClick={exportCsv} disabled={busy || count === 0}>
            내보내기
          </button>
        </>
      }
    >
      <div className={styles.dialogSection}>
        <span className={styles.fieldLabel}>기간</span>
        <SettingsSegmented options={CSV_PERIODS} value={period} onChange={setPeriod} label="기간" labels={periodLabels} />
      </div>
      {tabGroup && (
        <div className={styles.dialogSection}>
          <span className={styles.fieldLabel}>그룹</span>
          <SettingsSegmented
            options={[tabGroup.id.toLowerCase(), ALL_GROUP_KEY]}
            value={groupKey}
            onChange={setGroupKey}
            label="그룹"
            labels={{ [tabGroup.id.toLowerCase()]: tabGroup.name, [ALL_GROUP_KEY]: '전체' }}
          />
        </div>
      )}
      <span className={styles.fieldLabel} aria-live="polite" data-testid="csv-export-count">
        {count > 0 ? `내역 ${count.toLocaleString('ko-KR')}건을 ${csvFileName(period, ym)} 파일로 만들어요` : '이 기간에는 내보낼 내역이 없어요'}
      </span>
    </SettingsDialog>
  )
}
