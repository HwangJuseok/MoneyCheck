// 결제수단 관리 (port of iOS PaymentSourceManagementView): list, add / edit name + color, delete, reorder,
// empty state and quick add (신용카드 / 체크카드 / 현금, skipping names already in use).

import { useMemo, useState } from 'react'
import { CirclePlus, CreditCard, Plus } from 'lucide-react'
import { nextPaletteColor, type PaymentSource } from '../../domain'
import { actions, useApp } from '../../data/appStore'
import { usePaymentSources } from '../../data/selectors'
import {
  SettingsColorPicker,
  SettingsConfirm,
  SettingsDialog,
  SettingsEditorActions,
  SettingsEmpty,
  SettingsGroup,
  SettingsPageHeader,
  SettingsReorder,
  SettingsRow,
} from './SettingsUI'
import { missingQuickAddNames, moveItem, paymentSourceUsage } from './settingsUtil'
import styles from './Settings.module.css'

const DELETE_MESSAGE = "이 결제수단을 삭제하면 해당 내역은 '미지정'으로 표시돼요."

type Editing = { mode: 'add' } | { mode: 'edit'; source: PaymentSource }

export function SettingsPaymentSourcesPage({ onBack }: { onBack: () => void }) {
  const sources = usePaymentSources()
  const transactions = useApp((s) => s.transactions)
  const usage = useMemo(() => paymentSourceUsage(transactions), [transactions])
  const quickAdd = missingQuickAddNames(sources)
  const [editing, setEditing] = useState<Editing | null>(null)

  const move = (index: number, delta: -1 | 1) => {
    void actions().reorderPaymentSources(moveItem(sources, index, delta).map((s) => s.id))
  }

  return (
    <>
      <SettingsPageHeader
        title="결제수단 관리"
        onBack={onBack}
        action={
          <button type="button" className={styles.headerAction} onClick={() => setEditing({ mode: 'add' })} aria-label="결제수단 추가">
            <Plus size={20} strokeWidth={2.4} aria-hidden="true" />
            추가
          </button>
        }
      />

      {sources.length === 0 ? (
        <SettingsEmpty
          icon={CreditCard}
          title="등록된 결제수단이 없어요"
          text={
            <>
              아래 버튼으로 빠르게 추가하거나
              <br />
              오른쪽 위 + 추가 버튼으로 직접 추가해 보세요.
            </>
          }
        />
      ) : (
        <SettingsGroup footer="누르면 이름과 색을 바꿀 수 있어요. 화살표로 순서를 바꿀 수 있어요.">
          <ul className={styles.list}>
            {sources.map((source, index) => (
              <li key={source.id} className={styles.itemRow}>
                <SettingsRow
                  leading={<span className={styles.dot} style={{ background: source.colorHex }} aria-hidden="true" />}
                  title={source.name}
                  value={`${usage.get(source.id.toLowerCase()) ?? 0}건`}
                  onClick={() => setEditing({ mode: 'edit', source })}
                  ariaLabel={`${source.name}, ${usage.get(source.id.toLowerCase()) ?? 0}건, 편집`}
                />
                <SettingsReorder name={source.name} canUp={index > 0} canDown={index < sources.length - 1} onMove={(d) => move(index, d)} />
              </li>
            ))}
          </ul>
        </SettingsGroup>
      )}

      {quickAdd.length > 0 && (
        <SettingsGroup title="빠른 추가">
          {quickAdd.map((name) => (
            <SettingsRow
              key={name}
              leading={
                <span className={styles.rowIcon} style={{ color: 'var(--accent)' }} aria-hidden="true">
                  <CirclePlus size={20} />
                </span>
              }
              title={name}
              chevron={false}
              onClick={() => void actions().addPaymentSource({ name })}
              ariaLabel={`${name} 추가`}
            />
          ))}
        </SettingsGroup>
      )}

      {editing && (
        <PaymentSourceEditor
          key={editing.mode === 'edit' ? editing.source.id : 'new'}
          source={editing.mode === 'edit' ? editing.source : null}
          defaultColor={nextPaletteColor(sources.length)}
          onClose={() => setEditing(null)}
        />
      )}
    </>
  )
}

interface PaymentSourceEditorProps {
  source: PaymentSource | null
  defaultColor: string
  onClose: () => void
}

function PaymentSourceEditor({ source, defaultColor, onClose }: PaymentSourceEditorProps) {
  const [name, setName] = useState(source?.name ?? '')
  const [color, setColor] = useState(source?.colorHex ?? defaultColor)
  const [confirmDelete, setConfirmDelete] = useState(false)
  const trimmed = name.trim()

  const save = () => {
    if (!trimmed) return
    if (source) void actions().updatePaymentSource(source.id, { name: trimmed, colorHex: color })
    else void actions().addPaymentSource({ name: trimmed, colorHex: color })
    onClose()
  }

  const remove = () => {
    if (source) void actions().deletePaymentSource(source.id)
    onClose()
  }

  return (
    <SettingsDialog
      title={source ? '결제수단 수정' : '결제수단 추가'}
      onClose={onClose}
      actions={<SettingsEditorActions onCancel={onClose} onSave={save} canSave={trimmed.length > 0} />}
    >
      <div className={styles.inputRow}>
        <span className={styles.dot} style={{ background: color, width: 18, height: 18 }} aria-hidden="true" />
        <input
          className={styles.input}
          value={name}
          maxLength={20}
          placeholder="결제수단 이름 (예: 신용카드)"
          aria-label="결제수단 이름"
          data-autofocus
          onChange={(e) => setName(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') save()
          }}
        />
      </div>
      <div className={styles.dialogSection}>
        <span className={styles.fieldLabel}>색상</span>
        <SettingsColorPicker value={color} onChange={setColor} />
      </div>
      {source && (
        <button type="button" className={styles.deleteLink} onClick={() => setConfirmDelete(true)}>
          결제수단 삭제
        </button>
      )}
      {confirmDelete && (
        <SettingsConfirm
          title="결제수단을 삭제할까요?"
          message={DELETE_MESSAGE}
          confirmLabel="삭제"
          destructive
          onConfirm={remove}
          onCancel={() => setConfirmDelete(false)}
        />
      )}
    </SettingsDialog>
  )
}
