// 그룹 관리 (docs/GROUPS_PLAN.md §3): list with this month's budget, reorder, add; editor with name, color,
// default monthly budget, member 분류 checklist (a 분류 belongs to at most one group), "새 분류 추가", delete.
// Editor changes are applied together on 저장.

import { useMemo, useState } from 'react'
import { Check, CirclePlus, Layers, Plus } from 'lucide-react'
import { groupBudgetFor, nextPaletteColor, won, yearMonth, type PaymentGroup, type PaymentSource } from '../../domain'
import { AmountField } from '../../components/AmountField'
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
import { liveGroupIdOf, moveItem } from './settingsUtil'
import styles from './Settings.module.css'

const DELETE_MESSAGE = '그룹을 삭제해도 분류와 내역은 남아요.'

type Editing = { mode: 'add' } | { mode: 'edit'; group: PaymentGroup }

export function SettingsGroupsPage({ onBack }: { onBack: () => void }) {
  const groups = usePaymentGroups()
  const sources = usePaymentSources()
  const rawGroups = useApp((s) => s.paymentGroups)
  const groupBudgets = useApp((s) => s.groupBudgets)
  const currentDate = useApp((s) => s.currentDate)
  const ym = yearMonth(currentDate)
  const month = currentDate.getMonth() + 1
  const [editing, setEditing] = useState<Editing | null>(null)

  const memberCounts = useMemo(() => {
    const counts = new Map<string, number>()
    for (const source of sources) {
      const groupId = liveGroupIdOf(source, rawGroups)
      if (groupId) counts.set(groupId, (counts.get(groupId) ?? 0) + 1)
    }
    return counts
  }, [sources, rawGroups])

  const move = (index: number, delta: -1 | 1) => {
    void actions().reorderPaymentGroups(moveItem(groups, index, delta).map((g) => g.id))
  }

  return (
    <>
      <SettingsPageHeader
        title="그룹 관리"
        onBack={onBack}
        action={
          <button type="button" className={styles.headerAction} onClick={() => setEditing({ mode: 'add' })} aria-label="그룹 추가">
            <Plus size={20} strokeWidth={2.4} aria-hidden="true" />
            추가
          </button>
        }
      />

      {groups.length === 0 ? (
        <>
          <SettingsEmpty
            icon={Layers}
            title="아직 그룹이 없어요"
            text={
              <>
                여러 분류를 하나로 묶어 따로 볼 수 있어요.
                <br />
                예: 생활비 / 개인
                <br />
                그룹마다 월 예산도 정할 수 있어요.
              </>
            }
          />
          <SettingsGroup>
            <SettingsRow
              leading={
                <span className={styles.rowIcon} style={{ color: 'var(--accent)' }} aria-hidden="true">
                  <CirclePlus size={20} />
                </span>
              }
              title="그룹 만들기"
              accent
              chevron={false}
              onClick={() => setEditing({ mode: 'add' })}
            />
          </SettingsGroup>
        </>
      ) : (
        <SettingsGroup footer="그룹을 누르면 이름·색·예산·소속 분류를 바꿀 수 있어요. 화살표로 순서를 바꿀 수 있어요. 메인 화면 위쪽 탭에서 그룹별로 볼 수 있어요.">
          <ul className={styles.list}>
            {groups.map((group, index) => {
              const count = memberCounts.get(group.id.toLowerCase()) ?? 0
              const budget = groupBudgetFor(group.id, ym, rawGroups, groupBudgets)
              const budgetText = budget > 0 ? `${month}월 예산 ${won(budget)}` : `${month}월 예산 없음`
              return (
                <li key={group.id} className={styles.itemRow}>
                  <SettingsRow
                    leading={<span className={styles.dot} style={{ background: group.colorHex }} aria-hidden="true" />}
                    title={group.name}
                    subtitle={`분류 ${count}개 · ${budgetText}`}
                    onClick={() => setEditing({ mode: 'edit', group })}
                    ariaLabel={`${group.name}, 분류 ${count}개, ${budgetText}, 편집`}
                  />
                  <SettingsReorder name={group.name} canUp={index > 0} canDown={index < groups.length - 1} onMove={(d) => move(index, d)} />
                </li>
              )
            })}
          </ul>
        </SettingsGroup>
      )}

      {editing && (
        <GroupEditor
          key={editing.mode === 'edit' ? editing.group.id : 'new'}
          group={editing.mode === 'edit' ? editing.group : null}
          groups={rawGroups}
          sources={sources}
          defaultColor={nextPaletteColor(groups.length)}
          onClose={() => setEditing(null)}
        />
      )}
    </>
  )
}

interface GroupEditorProps {
  group: PaymentGroup | null
  /** All groups (deleted included) to resolve where a 분류 belongs now. */
  groups: readonly PaymentGroup[]
  /** Live 분류 in display order. */
  sources: readonly PaymentSource[]
  defaultColor: string
  onClose: () => void
}

function GroupEditor({ group, groups, sources, defaultColor, onClose }: GroupEditorProps) {
  const groupId = group?.id.toLowerCase() ?? null
  // Captured once when the editor opens.
  const [initialMembers] = useState(
    () => new Set(sources.filter((s) => groupId && liveGroupIdOf(s, groups) === groupId).map((s) => s.id)),
  )
  const [name, setName] = useState(group?.name ?? '')
  const [color, setColor] = useState(group?.colorHex ?? defaultColor)
  const [budget, setBudget] = useState<number | null>(group && group.defaultBudget > 0 ? group.defaultBudget : null)
  const [members, setMembers] = useState<Set<string>>(() => new Set(initialMembers))
  const [newNames, setNewNames] = useState<string[]>([])
  const [newName, setNewName] = useState('')
  const [addingSource, setAddingSource] = useState(false)
  const [confirmDelete, setConfirmDelete] = useState(false)
  const [saving, setSaving] = useState(false)
  const trimmed = name.trim()
  const groupName = (id: string) => groups.find((g) => !g.deleted && g.id.toLowerCase() === id)?.name ?? ''

  const toggle = (id: string) => {
    setMembers((current) => {
      const next = new Set(current)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }

  const addNewName = () => {
    const value = newName.trim()
    if (!value) return
    setNewNames((names) => (names.includes(value) ? names : [...names, value]))
    setNewName('')
  }

  const save = async () => {
    if (!trimmed || saving) return
    setSaving(true)
    const store = actions()
    const defaultBudget = budget ?? 0
    let id = group?.id ?? null
    if (group) {
      await store.updatePaymentGroup(group.id, { name: trimmed, colorHex: color, defaultBudget })
    } else {
      id = (await store.addPaymentGroup({ name: trimmed, colorHex: color, defaultBudget }))?.id ?? null
    }
    if (id) {
      // One at a time: each move puts the 분류 at the end of the order (sort_order = max + 1).
      for (const source of sources) {
        const was = initialMembers.has(source.id)
        const now = members.has(source.id)
        if (was !== now) await store.updatePaymentSource(source.id, { groupId: now ? id : null })
      }
      for (const sourceName of newNames) await store.addPaymentSource({ name: sourceName, groupId: id })
    }
    setSaving(false)
    onClose()
  }

  const remove = () => {
    if (group) void actions().deletePaymentGroup(group.id)
    onClose()
  }

  return (
    <SettingsDialog
      title={group ? '그룹 수정' : '그룹 추가'}
      onClose={onClose}
      actions={<SettingsEditorActions onCancel={onClose} onSave={() => void save()} canSave={trimmed.length > 0 && !saving} />}
    >
      <div className={styles.inputRow}>
        <span className={styles.dot} style={{ background: color, width: 18, height: 18 }} aria-hidden="true" />
        <input
          className={styles.input}
          value={name}
          maxLength={20}
          placeholder="그룹 이름 (예: 생활비)"
          aria-label="그룹 이름"
          data-autofocus
          onChange={(e) => setName(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') void save()
          }}
        />
      </div>
      <div className={styles.dialogSection}>
        <span className={styles.fieldLabel}>색상</span>
        <SettingsColorPicker value={color} onChange={setColor} />
      </div>
      <div className={styles.dialogSection}>
        <span className={styles.fieldLabel}>기본 월 예산</span>
        <AmountField value={budget} onChange={setBudget} label="기본 월 예산" placeholder="예산 없음" />
        <span className={styles.periodText}>달마다 다른 예산은 설정의 재정 목표에서 정할 수 있어요.</span>
      </div>
      <div className={styles.dialogSection}>
        <span className={styles.fieldLabel}>소속 분류</span>
        <div className={styles.card} role="group" aria-label="소속 분류">
          {sources.length === 0 && newNames.length === 0 && (
            <SettingsRow title="등록된 분류가 없어요" subtitle="아래 새 분류 추가로 만들 수 있어요." muted />
          )}
          {sources.map((source) => {
            const checked = members.has(source.id)
            const current = liveGroupIdOf(source, groups)
            const fromOther = current && current !== groupId ? groupName(current) : null
            let subtitle: string | undefined
            if (fromOther) subtitle = checked ? `${fromOther}에서 옮겨와요` : `지금 ${fromOther} 그룹`
            else if (initialMembers.has(source.id) && !checked) subtitle = '그룹에서 빠져요'
            return (
              <button
                key={source.id}
                type="button"
                role="checkbox"
                aria-checked={checked}
                className={styles.row}
                onClick={() => toggle(source.id)}
              >
                <span className={styles.dot} style={{ background: source.colorHex }} aria-hidden="true" />
                <span className={styles.rowText}>
                  <span className={styles.rowTitle}>{source.name}</span>
                  {subtitle && <span className={styles.rowSubtitle}>{subtitle}</span>}
                </span>
                <span className={styles.checkCircle} aria-hidden="true">
                  {checked && <Check size={14} strokeWidth={3.2} />}
                </span>
              </button>
            )
          })}
          {newNames.map((sourceName) => (
            <button
              key={`new:${sourceName}`}
              type="button"
              role="checkbox"
              aria-checked
              className={styles.row}
              onClick={() => setNewNames((names) => names.filter((n) => n !== sourceName))}
              aria-label={`${sourceName}, 새 분류, 누르면 빼요`}
            >
              <span className={styles.dot} style={{ background: 'var(--faded)' }} aria-hidden="true" />
              <span className={styles.rowText}>
                <span className={styles.rowTitle}>{sourceName}</span>
                <span className={styles.rowSubtitle}>새 분류 · 저장하면 만들어져요</span>
              </span>
              <span className={styles.checkCircle} aria-hidden="true">
                <Check size={14} strokeWidth={3.2} />
              </span>
            </button>
          ))}
        </div>
        {addingSource ? (
          <div className={styles.newRow}>
            <input
              className={styles.input}
              value={newName}
              maxLength={20}
              placeholder="새 분류 이름 (예: 공용 카드)"
              aria-label="새 분류 이름"
              autoFocus
              onChange={(e) => setNewName(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault()
                  addNewName()
                }
              }}
            />
            <button type="button" className={styles.smallButton} onClick={addNewName} disabled={!newName.trim()}>
              추가
            </button>
          </div>
        ) : (
          <button type="button" className={styles.textButton} style={{ alignSelf: 'flex-start' }} onClick={() => setAddingSource(true)}>
            + 새 분류 추가
          </button>
        )}
        <span className={styles.periodText}>분류는 한 그룹에만 들어가요. 다른 그룹의 분류를 고르면 이 그룹으로 옮겨져요.</span>
      </div>
      {group && (
        <button type="button" className={styles.deleteLink} onClick={() => setConfirmDelete(true)}>
          그룹 삭제
        </button>
      )}
      {confirmDelete && (
        <SettingsConfirm
          title="그룹을 삭제할까요?"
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
