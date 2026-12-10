// 분류 관리 (port of iOS PaymentSourceManagementView; "결제수단" is called "분류" on screen): sections per group
// (+ "그룹 없음"), add / edit name + color + group, delete, reorder within a section, empty state and quick add
// (신용카드 / 체크카드 / 현금, skipping names already in use).

import { useMemo, useState } from 'react'
import { CirclePlus, CreditCard, Plus } from 'lucide-react'
import { nextPaletteColor, type PaymentGroup, type PaymentSource } from '../../domain'
import { actions, useApp } from '../../data/appStore'
import { usePaymentGroups, usePaymentSources } from '../../data/selectors'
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
import { liveGroupIdOf, missingQuickAddNames, paymentSourceUsage, reorderWithinSection, sourceSections } from './settingsUtil'
import styles from './Settings.module.css'

const DELETE_MESSAGE = "이 분류를 삭제하면 해당 내역은 '미지정'으로 표시돼요."
const NEW_GROUP = '__new__'
const LIST_FOOTER = '누르면 이름·색·그룹을 바꿀 수 있어요. 화살표로 순서를 바꿀 수 있어요.'

type Editing = { mode: 'add' } | { mode: 'edit'; source: PaymentSource }

export function SettingsPaymentSourcesPage({ onBack }: { onBack: () => void }) {
  const sources = usePaymentSources()
  const groups = usePaymentGroups()
  const transactions = useApp((s) => s.transactions)
  const usage = useMemo(() => paymentSourceUsage(transactions), [transactions])
  const sections = useMemo(() => sourceSections(sources, groups), [sources, groups])
  const quickAdd = missingQuickAddNames(sources)
  const [editing, setEditing] = useState<Editing | null>(null)

  const move = (sectionIds: string[], index: number, delta: -1 | 1) => {
    void actions().reorderPaymentSources(reorderWithinSection(sources.map((s) => s.id), sectionIds, index, delta))
  }

  const renderList = (list: PaymentSource[]) => {
    const ids = list.map((s) => s.id)
    return (
      <ul className={styles.list}>
        {list.map((source, index) => {
          const count = usage.get(source.id.toLowerCase()) ?? 0
          return (
            <li key={source.id} className={styles.itemRow}>
              <SettingsRow
                leading={<span className={styles.dot} style={{ background: source.colorHex }} aria-hidden="true" />}
                title={source.name}
                value={`${count}건`}
                onClick={() => setEditing({ mode: 'edit', source })}
                ariaLabel={`${source.name}, ${count}건, 편집`}
              />
              <SettingsReorder name={source.name} canUp={index > 0} canDown={index < list.length - 1} onMove={(d) => move(ids, index, d)} />
            </li>
          )
        })}
      </ul>
    )
  }

  return (
    <>
      <SettingsPageHeader
        title="분류 관리"
        onBack={onBack}
        action={
          <button type="button" className={styles.headerAction} onClick={() => setEditing({ mode: 'add' })} aria-label="분류 추가">
            <Plus size={20} strokeWidth={2.4} aria-hidden="true" />
            추가
          </button>
        }
      />

      {sources.length === 0 && groups.length === 0 ? (
        <SettingsEmpty
          icon={CreditCard}
          title="등록된 분류가 없어요"
          text={
            <>
              아래 버튼으로 빠르게 추가하거나
              <br />
              오른쪽 위 + 추가 버튼으로 직접 추가해 보세요.
            </>
          }
        />
      ) : groups.length === 0 ? (
        <SettingsGroup footer={LIST_FOOTER}>{renderList(sources)}</SettingsGroup>
      ) : (
        sections.map((section, i) => (
          <SettingsGroup
            key={section.group?.id ?? 'none'}
            title={
              section.group ? (
                <span className={styles.sectionTitle}>
                  <span className={styles.dot} style={{ background: section.group.colorHex, width: 10, height: 10 }} aria-hidden="true" />
                  {section.group.name}
                </span>
              ) : (
                '그룹 없음'
              )
            }
            footer={i === sections.length - 1 ? LIST_FOOTER : undefined}
          >
            {section.sources.length === 0 ? (
              <SettingsRow title="이 그룹에 분류가 없어요" subtitle="분류를 눌러 그룹을 고르거나 그룹 관리에서 넣을 수 있어요." muted />
            ) : (
              renderList(section.sources)
            )}
          </SettingsGroup>
        ))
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
          groups={groups}
          defaultColor={nextPaletteColor(sources.length)}
          onClose={() => setEditing(null)}
        />
      )}
    </>
  )
}

interface PaymentSourceEditorProps {
  source: PaymentSource | null
  /** Live groups in display order. */
  groups: readonly PaymentGroup[]
  defaultColor: string
  onClose: () => void
}

function PaymentSourceEditor({ source, groups, defaultColor, onClose }: PaymentSourceEditorProps) {
  const initialGroup = source ? (liveGroupIdOf(source, groups) ?? '') : ''
  const [name, setName] = useState(source?.name ?? '')
  const [color, setColor] = useState(source?.colorHex ?? defaultColor)
  const [groupChoice, setGroupChoice] = useState(initialGroup)
  const [newGroupName, setNewGroupName] = useState('')
  const [confirmDelete, setConfirmDelete] = useState(false)
  const [saving, setSaving] = useState(false)
  const trimmed = name.trim()
  const creatingGroup = groupChoice === NEW_GROUP
  const canSave = trimmed.length > 0 && (!creatingGroup || newGroupName.trim().length > 0) && !saving

  const save = async () => {
    if (!canSave) return
    setSaving(true)
    const store = actions()
    let groupId: string | null = groupChoice || null
    if (creatingGroup) {
      groupId = (await store.addPaymentGroup({ name: newGroupName.trim() }))?.id ?? null
      if (!groupId) {
        setSaving(false)
        return
      }
    }
    if (source) {
      const patch: { name: string; colorHex: string; groupId?: string | null } = { name: trimmed, colorHex: color }
      // Only a real change moves the 분류 to the end of the order.
      if ((groupId ?? '') !== initialGroup) patch.groupId = groupId
      await store.updatePaymentSource(source.id, patch)
    } else {
      await store.addPaymentSource({ name: trimmed, colorHex: color, groupId })
    }
    setSaving(false)
    onClose()
  }

  const remove = () => {
    if (source) void actions().deletePaymentSource(source.id)
    onClose()
  }

  return (
    <SettingsDialog
      title={source ? '분류 수정' : '분류 추가'}
      onClose={onClose}
      actions={<SettingsEditorActions onCancel={onClose} onSave={() => void save()} canSave={canSave} />}
    >
      <div className={styles.inputRow}>
        <span className={styles.dot} style={{ background: color, width: 18, height: 18 }} aria-hidden="true" />
        <input
          className={styles.input}
          value={name}
          maxLength={20}
          placeholder="분류 이름 (예: 공용 카드)"
          aria-label="분류 이름"
          data-autofocus
          onChange={(e) => setName(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') void save()
          }}
        />
      </div>
      <div className={styles.dialogSection}>
        <span className={styles.fieldLabel}>그룹</span>
        <select className={styles.select} value={groupChoice} onChange={(e) => setGroupChoice(e.target.value)} aria-label="그룹">
          <option value="">그룹 없음</option>
          {groups.map((g) => (
            <option key={g.id} value={g.id.toLowerCase()}>
              {g.name}
            </option>
          ))}
          <option value={NEW_GROUP}>+ 새 그룹 만들기</option>
        </select>
        {creatingGroup && (
          <input
            className={styles.input}
            value={newGroupName}
            maxLength={20}
            placeholder="새 그룹 이름 (예: 생활비)"
            aria-label="새 그룹 이름"
            autoFocus
            onChange={(e) => setNewGroupName(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') void save()
            }}
          />
        )}
      </div>
      <div className={styles.dialogSection}>
        <span className={styles.fieldLabel}>색상</span>
        <SettingsColorPicker value={color} onChange={setColor} />
      </div>
      {source && (
        <button type="button" className={styles.deleteLink} onClick={() => setConfirmDelete(true)}>
          분류 삭제
        </button>
      )}
      {confirmDelete && (
        <SettingsConfirm
          title="분류를 삭제할까요?"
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
