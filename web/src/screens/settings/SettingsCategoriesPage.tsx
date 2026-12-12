// 카테고리 관리: custom categories per kind (add / edit / delete / reorder) + read-only built-ins.

import { useMemo, useState } from 'react'
import { Pencil, Plus } from 'lucide-react'
import { CategoryIcon } from '../../components/CategoryIcon'
import { CATEGORY_ICON_CHOICES, iconForSymbol } from '../../components/icons'
import { textOnFill } from '../../components/fillText'
import {
  CATEGORY_KINDS,
  EXPENSE_BUILT_INS,
  INCOME_BUILT_INS,
  nextPaletteColor,
  resolveBuiltIn,
  resolveCustom,
  sortedCustomCategories,
  type CategoryDef,
  type CategoryKind,
} from '../../domain'
import { actions, useApp } from '../../data/appStore'
import {
  SettingsColorPicker,
  SettingsConfirm,
  SettingsDialog,
  SettingsEditorActions,
  SettingsGroup,
  SettingsPageHeader,
  SettingsReorder,
  SettingsRow,
  SettingsSegmented,
} from './SettingsUI'
import { reorderUpdates } from './settingsUtil'
import styles from './Settings.module.css'

type Editing = { mode: 'add'; kind: CategoryKind } | { mode: 'edit'; category: CategoryDef }

export function SettingsCategoriesPage({ onBack }: { onBack: () => void }) {
  const [kind, setKind] = useState<CategoryKind>('지출')
  const [editing, setEditing] = useState<Editing | null>(null)
  const all = useApp((s) => s.categories)
  const theme = useApp((s) => s.prefs.theme)
  const sorted = useMemo(() => sortedCustomCategories(all), [all])
  const list = useMemo(() => sorted.filter((c) => c.kind === kind), [sorted, kind])
  const builtIns = (kind === '수입' ? INCOME_BUILT_INS : EXPENSE_BUILT_INS).map((c) => resolveBuiltIn(c, theme))

  const move = (index: number, delta: -1 | 1) => {
    for (const update of reorderUpdates(list, index, delta)) {
      void actions().updateCategory(update.id, { sortOrder: update.sortOrder })
    }
  }

  return (
    <>
      <SettingsPageHeader
        title="카테고리 관리"
        onBack={onBack}
        action={
          <button type="button" className={styles.headerAction} onClick={() => setEditing({ mode: 'add', kind })} aria-label="카테고리 추가">
            <Plus size={20} strokeWidth={2.4} aria-hidden="true" />
            추가
          </button>
        }
      />
      <SettingsSegmented options={CATEGORY_KINDS} value={kind} onChange={setKind} label="카테고리 종류" />

      <SettingsGroup
        title="내 카테고리"
        footer="화살표로 순서를 바꿀 수 있어요. 삭제한 카테고리를 쓰던 내역은 '기타'로 표시돼요."
      >
        {list.length === 0 ? (
          <SettingsRow title="추가한 카테고리가 없어요" subtitle="오른쪽 위 + 추가 버튼으로 만들어 보세요." muted />
        ) : (
          <ul className={styles.list}>
            {list.map((category, index) => (
              <li key={category.id} className={styles.itemRow}>
                <SettingsRow
                  leading={
<CategoryIcon iconName={category.iconName} color={resolveCustom(category, theme).color} size={34} />
                  }
                  title={category.name}
                  trailing={<Pencil size={16} style={{ color: 'var(--text-secondary)', flexShrink: 0 }} aria-hidden="true" />}
                  chevron={false}
                  onClick={() => setEditing({ mode: 'edit', category })}
                  ariaLabel={`${category.name} 편집`}
                />
                <SettingsReorder name={category.name} canUp={index > 0} canDown={index < list.length - 1} onMove={(d) => move(index, d)} />
              </li>
            ))}
          </ul>
        )}
      </SettingsGroup>

      <section className={styles.group} aria-label="기본 카테고리">
        <h4 className={styles.groupTitle}>기본 카테고리</h4>
        <div className={styles.builtIns}>
          {builtIns.map((c) => {
            const Icon = iconForSymbol(c.iconName)
            return (
              <span key={c.key} className={styles.builtIn}>
                <Icon size={22} style={{ color: c.color }} aria-hidden="true" />
                {c.name}
              </span>
            )
          })}
        </div>
        <p className={styles.footer}>기본 카테고리는 바꾸거나 지울 수 없어요.</p>
      </section>

      {editing && (
        <CategoryEditor
          key={editing.mode === 'edit' ? editing.category.id : 'new'}
          editing={editing}
          paletteIndex={editing.mode === 'edit' ? Math.max(0, sorted.indexOf(editing.category)) : sorted.length}
          onClose={() => setEditing(null)}
        />
      )}
    </>
  )
}

interface CategoryEditorProps {
  editing: Editing
  /** Palette slot used when the category has no saved color (iOS CategoryEditorView). */
  paletteIndex: number
  onClose: () => void
}

function CategoryEditor({ editing, paletteIndex, onClose }: CategoryEditorProps) {
  const existing = editing.mode === 'edit' ? editing.category : null
  const initialKind = existing?.kind ?? (editing.mode === 'add' ? editing.kind : '지출')
  const [name, setName] = useState(existing?.name ?? '')
  const [kind, setKind] = useState<CategoryKind>(initialKind)
  const [icon, setIcon] = useState(existing?.iconName ?? (initialKind === '수입' ? 'wonsign.circle.fill' : 'fork.knife'))
  const [color, setColor] = useState(existing?.colorHex ?? nextPaletteColor(paletteIndex))
  const [confirmDelete, setConfirmDelete] = useState(false)
  const trimmed = name.trim()

  const save = () => {
    if (!trimmed) return
    if (existing) void actions().updateCategory(existing.id, { name: trimmed, iconName: icon, kind, colorHex: color })
    else void actions().addCategory({ name: trimmed, iconName: icon, kind, colorHex: color })
    onClose()
  }

  const remove = () => {
    if (existing) void actions().deleteCategory(existing.id)
    onClose()
  }

  return (
    <SettingsDialog
      title={existing ? '카테고리 수정' : '카테고리 추가'}
      onClose={onClose}
      actions={<SettingsEditorActions onCancel={onClose} onSave={save} canSave={trimmed.length > 0} />}
    >
      <div className={styles.inputRow}>
        <CategoryIcon iconName={icon} color={color} size={44} />
        <input
          className={styles.input}
          value={name}
          maxLength={20}
          placeholder="카테고리 이름"
          aria-label="카테고리 이름"
          data-autofocus
          onChange={(e) => setName(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') save()
          }}
        />
      </div>
      <SettingsSegmented options={CATEGORY_KINDS} value={kind} onChange={setKind} label="종류" />
      <div className={styles.dialogSection}>
        <span className={styles.fieldLabel}>색상</span>
        <SettingsColorPicker value={color} onChange={setColor} />
      </div>
      <div className={styles.dialogSection}>
        <span className={styles.fieldLabel}>아이콘</span>
        <div className={styles.icons} role="radiogroup" aria-label="아이콘">
          {CATEGORY_ICON_CHOICES.map((symbol) => {
            const Icon = iconForSymbol(symbol)
            const selected = icon === symbol
            return (
              <button
                key={symbol}
                type="button"
                role="radio"
                aria-checked={selected}
                aria-label={symbol}
                className={styles.iconChoice}
                style={{
                  color: selected ? textOnFill(color) : color,
                  background: selected ? color : `color-mix(in srgb, ${color} 12%, transparent)`,
                }}
                onClick={() => setIcon(symbol)}
              >
                <Icon size={19} strokeWidth={2.2} aria-hidden="true" />
              </button>
            )
          })}
        </div>
      </div>
      {existing && (
        <button type="button" className={styles.deleteLink} onClick={() => setConfirmDelete(true)}>
          카테고리 삭제
        </button>
      )}
      {confirmDelete && (
        <SettingsConfirm
          title="카테고리를 삭제할까요?"
          message="이 카테고리를 쓰던 내역은 '기타'로 표시돼요."
          confirmLabel="삭제"
          destructive
          onConfirm={remove}
          onCancel={() => setConfirmDelete(false)}
        />
      )}
    </SettingsDialog>
  )
}
