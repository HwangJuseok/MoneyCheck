// 저축 관리 (iOS SavingsManagementView / SavingsEditorView).

import { useMemo, useState } from 'react'
import { Plus } from 'lucide-react'
import { iconForSymbol } from '../../components/icons'
import { SAVINGS_KINDS, won, type SavingsAccount, type SavingsKind } from '../../domain'
import { actions, useApp } from '../../data/appStore'
import {
  SettingsConfirm,
  SettingsDialog,
  SettingsEditorActions,
  SettingsGroup,
  SettingsPageHeader,
  SettingsRow,
  SettingsSegmented,
} from './SettingsUI'
import { formatAmountInput, parseAmountInput } from './settingsUtil'
import styles from './Settings.module.css'

/** iOS SavingsAccountKind.iconName */
const KIND_ICON: Record<SavingsKind, string> = {
  예금: 'building.columns.fill',
  적금: 'banknote.fill',
  비상금: 'envelope.fill',
  투자: 'chart.line.uptrend.xyaxis',
}

type Editing = { mode: 'add' } | { mode: 'edit'; account: SavingsAccount }

export function SettingsSavingsPage({ onBack }: { onBack: () => void }) {
  const all = useApp((s) => s.savingsAccounts)
  const accounts = useMemo(() => all.filter((a) => !a.deleted), [all])
  const total = accounts.reduce((sum, a) => sum + a.amount, 0)
  const [editing, setEditing] = useState<Editing | null>(null)

  return (
    <>
      <SettingsPageHeader
        title="저축 관리"
        onBack={onBack}
        action={
          <button type="button" className={styles.headerAction} onClick={() => setEditing({ mode: 'add' })} aria-label="계좌 추가">
            <Plus size={20} strokeWidth={2.4} aria-hidden="true" />
            추가
          </button>
        }
      />
      {/* Ledger order: account rows → double rule → 총 자산 (iOS SavingsManagementView does the same). */}
      <SettingsGroup title="계좌 목록" footer="계좌를 누르면 수정할 수 있어요.">
        {accounts.length === 0 && <SettingsRow title="등록된 계좌가 없어요" subtitle="아래 계좌 추가 버튼으로 만들어 보세요." muted />}
        {accounts.map((account) => {
          const Icon = iconForSymbol(KIND_ICON[account.kind])
          return (
            <SettingsRow
              key={account.id}
              leading={
                <span className={styles.rowIcon} style={{ color: 'var(--accent)' }} aria-hidden="true">
                  <Icon size={20} />
                </span>
              }
              title={account.kind}
              subtitle={account.name}
              value={<span style={{ color: 'var(--text)' }}>{won(account.amount)}</span>}
              onClick={() => setEditing({ mode: 'edit', account })}
              ariaLabel={`${account.kind} ${account.name} ${won(account.amount)}, 편집`}
            />
          )
        })}
        <div role="group" aria-label="총 자산" className={`${styles.total} ${accounts.length > 0 ? styles.totalRuled : ''}`}>
          <span className={styles.totalLabel}>총 자산</span>
          <span className={styles.totalValue}>{won(total)}</span>
        </div>
      </SettingsGroup>
      <SettingsGroup>
        <SettingsRow
          leading={
            <span className={styles.rowIcon} style={{ color: 'var(--accent)' }} aria-hidden="true">
              <Plus size={20} />
            </span>
          }
          title="계좌 추가"
          accent
          chevron={false}
          onClick={() => setEditing({ mode: 'add' })}
        />
      </SettingsGroup>
      {editing && (
        <SavingsEditor
          key={editing.mode === 'edit' ? editing.account.id : 'new'}
          account={editing.mode === 'edit' ? editing.account : null}
          onClose={() => setEditing(null)}
        />
      )}
    </>
  )
}

function SavingsEditor({ account, onClose }: { account: SavingsAccount | null; onClose: () => void }) {
  const [kind, setKind] = useState<SavingsKind>(account?.kind ?? '예금')
  const [name, setName] = useState(account?.name ?? '')
  const [amount, setAmount] = useState(account ? formatAmountInput(String(Math.trunc(account.amount))) : '')
  const [confirmDelete, setConfirmDelete] = useState(false)

  const save = () => {
    const finalName = name.trim() || kind
    const value = parseAmountInput(amount)
    if (account) void actions().updateSavingsAccount(account.id, { name: finalName, kind, amount: value })
    else void actions().addSavingsAccount({ name: finalName, kind, amount: value })
    onClose()
  }

  const remove = () => {
    if (account) void actions().deleteSavingsAccount(account.id)
    onClose()
  }

  return (
    <SettingsDialog
      title={account ? '계좌 수정' : '계좌 추가'}
      onClose={onClose}
      actions={<SettingsEditorActions onCancel={onClose} onSave={save} canSave />}
    >
      <SettingsSegmented options={SAVINGS_KINDS} value={kind} onChange={setKind} label="종류" />
      <input
        className={styles.input}
        value={name}
        maxLength={30}
        placeholder={`계좌 이름 (비우면 '${kind}')`}
        aria-label="계좌 이름"
        data-autofocus
        onChange={(e) => setName(e.target.value)}
      />
      <label className={styles.inputRow}>
        <input
          className={`${styles.input} ${styles.amountInput}`}
          inputMode="numeric"
          value={amount}
          placeholder="금액"
          aria-label="금액"
          onChange={(e) => setAmount(formatAmountInput(e.target.value))}
          onKeyDown={(e) => {
            if (e.key === 'Enter') save()
          }}
        />
        <span className={styles.unit}>원</span>
      </label>
      {account && (
        <button type="button" className={styles.deleteLink} onClick={() => setConfirmDelete(true)}>
          계좌 삭제
        </button>
      )}
      {confirmDelete && (
        <SettingsConfirm
          title="계좌를 삭제할까요?"
          message={`${account?.name ?? ''} 계좌가 저축 목록에서 사라져요.`}
          confirmLabel="삭제"
          destructive
          onConfirm={remove}
          onCancel={() => setConfirmDelete(false)}
        />
      )}
    </SettingsDialog>
  )
}
