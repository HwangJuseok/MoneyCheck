// 설정 > 첫 화면 구성 (iOS HomeLayoutSettingsView; design comps README "첫 화면 구성 2차" + 끌어서 순서 바꾸기).
// Top to bottom: live preview → layout cards → block order (drag the handle, or the arrow buttons) → visible items
// (간단 / 보통 / 자세히 + eight switches) → 처음 상태로 되돌리기. Device-local, applied at once, never synced.

import { useEffect, useId, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react'
import { CheckCircle2, ChevronDown, ChevronUp, GripVertical } from 'lucide-react'
import { useApp } from '../../data/appStore'
import {
  basePreset,
  differenceCount,
  HOME_BLOCK_DETAILS,
  HOME_BLOCK_TITLES,
  HOME_LAYOUT_CAPTIONS,
  HOME_LAYOUT_LABELS,
  HOME_LAYOUT_TEMPLATES,
  HOME_PRESET_LABELS,
  HOME_PRESETS,
  homeLayoutSummary,
  matchingPreset,
  moveBlock,
  PRESET_VISIBILITY,
  presetWithParticle,
  sameOrder,
  summaryCount,
  type HomeBlock,
  type HomeLayout,
  type HomePreset,
  type HomeVisibility,
} from '../../data/homeLayout'
import { homeVisibility, resolveHomeOrder, type Prefs } from '../../data/prefs'
import { HomeScreenPreview } from './HomeScreenPreview'
import { applyHomeVisibility, chooseHomeLayout, chooseHomePreset, reorderHomeBlocks, resetHomeLayout } from './homeLayoutSettings'
import { SettingsGroup, SettingsPageHeader, SettingsRow, SettingsSegmented, SettingsToggle } from './SettingsUI'
import styles from './Settings.module.css'

interface PageProps {
  onBack: () => void
}

// ---------------------------------------------------------------------------
// Layout cards

/** Small drawing of a layout card (decorative): panel lines, calendar dots, a list card. */
function LayoutSchematic({ layout }: { layout: HomeLayout }) {
  const summary = (
    <span className={styles.schemeSummary}>
      <i style={{ width: '90%' }} />
      <i style={{ width: '60%' }} />
    </span>
  )
  const dots = (rows: number) => (
    <span className={styles.schemeDots}>
      {Array.from({ length: rows * 7 }, (_, i) => (
        <i key={i} data-on={(Math.floor(i / 7) + (i % 7)) % 3 === 0 || undefined} />
      ))}
    </span>
  )
  const list = (lines: number) => (
    <span className={styles.schemeList}>
      {Array.from({ length: lines }, (_, i) => (
        <i key={i} style={{ width: i % 2 === 0 ? 30 : 22 }} />
      ))}
    </span>
  )
  return (
    <span className={styles.scheme} aria-hidden="true">
      {layout === 'calendarFirst' ? (
        <>
          <span className={styles.schemeSummary}>
            <i style={{ width: '50%' }} />
          </span>
          {dots(3)}
          {summary}
          {list(1)}
        </>
      ) : layout === 'weekly' ? (
        <>
          {summary}
          {dots(1)}
          {list(3)}
        </>
      ) : (
        <>
          {summary}
          {dots(3)}
          {list(1)}
        </>
      )}
    </span>
  )
}

function LayoutCards({ layout }: { layout: HomeLayout }) {
  const buttons = useRef<(HTMLButtonElement | null)[]>([])
  const templates = HOME_LAYOUT_TEMPLATES
  // 직접 배치: no card is checked; the first card takes the tab stop.
  const focusIndex = Math.max(0, templates.indexOf(layout as (typeof templates)[number]))

  const choose = (index: number, focus = false) => {
    chooseHomeLayout(templates[index])
    if (focus) buttons.current[index]?.focus()
  }

  // Radio group keys: arrows move and select (wrapping), Home / End jump to the ends.
  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    const index = templates.indexOf(layout as (typeof templates)[number])
    const last = templates.length - 1
    let next: number | null = null
    if (e.key === 'ArrowRight' || e.key === 'ArrowDown') next = index < 0 || index >= last ? 0 : index + 1
    else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') next = index <= 0 ? last : index - 1
    else if (e.key === 'Home') next = 0
    else if (e.key === 'End') next = last
    if (next == null) return
    e.preventDefault()
    choose(next, true)
  }

  return (
    <div className={styles.layoutCards} role="radiogroup" aria-label="화면 배치" onKeyDown={onKeyDown}>
      {templates.map((template, i) => {
        const selected = template === layout
        return (
          <button
            key={template}
            ref={(el) => {
              buttons.current[i] = el
            }}
            type="button"
            role="radio"
            aria-checked={selected}
            tabIndex={i === focusIndex ? 0 : -1}
            className={styles.layoutCard}
            onClick={() => choose(i)}
          >
            <LayoutSchematic layout={template} />
            <span className={styles.layoutCardName}>{HOME_LAYOUT_LABELS[template]}</span>
            <span className={styles.layoutCardCaption}>{HOME_LAYOUT_CAPTIONS[template]}</span>
            {selected && <CheckCircle2 className={styles.layoutCardCheck} size={20} strokeWidth={2.4} aria-hidden="true" />}
          </button>
        )
      })}
    </div>
  )
}

// ---------------------------------------------------------------------------
// Block order (drag the handle with a pointer, or use the arrow buttons)

interface DragState {
  block: HomeBlock
  pointerId: number
  startY: number
  dy: number
  /** Vertical centers and heights of the rows at the start (in `order`). */
  centers: number[]
  heights: number[]
}

/** Index the dragged row would take: how many of the other rows have their center above its center. */
function dragTarget(drag: DragState, from: number): number {
  const center = drag.centers[from] + drag.dy
  return drag.centers.filter((c, i) => i !== from && c < center).length
}

function OrderList({ order, layout }: { order: HomeBlock[]; layout: HomeLayout }) {
  const [drag, setDrag] = useState<DragState | null>(null)
  const [announcement, setAnnouncement] = useState('')
  const rows = useRef(new Map<HomeBlock, HTMLLIElement>())
  const arrows = useRef(new Map<string, HTMLButtonElement>())
  const pendingFocus = useRef<{ block: HomeBlock; delta: -1 | 1 } | null>(null)

  const commit = (next: HomeBlock[], block: HomeBlock) => {
    if (sameOrder(next, order)) return
    reorderHomeBlocks(next, layout)
    setAnnouncement(`${HOME_BLOCK_TITLES[block]}, ${next.indexOf(block) + 1}번째로 옮겼어요`)
  }

  // Arrow buttons: the moved row changes place in the DOM, so focus follows it to the same arrow (or the other
  // one at the ends).
  useEffect(() => {
    const pending = pendingFocus.current
    if (!pending) return
    pendingFocus.current = null
    const same = arrows.current.get(`${pending.block}${pending.delta}`)
    const other = arrows.current.get(`${pending.block}${-pending.delta}`)
    ;(same && !same.disabled ? same : other)?.focus()
  }, [order])

  const moveBy = (block: HomeBlock, delta: -1 | 1) => {
    const index = order.indexOf(block)
    pendingFocus.current = { block, delta }
    commit(moveBlock(order, index, index + delta), block)
  }

  const onPointerDown = (block: HomeBlock, e: PointerEvent<HTMLSpanElement>) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return
    e.preventDefault()
    const rects = order.map((b) => rows.current.get(b)?.getBoundingClientRect())
    if (rects.some((r) => !r)) return
    e.currentTarget.setPointerCapture?.(e.pointerId)
    setDrag({
      block,
      pointerId: e.pointerId,
      startY: e.clientY,
      dy: 0,
      centers: rects.map((r) => r!.top + r!.height / 2),
      heights: rects.map((r) => r!.height),
    })
  }

  const onPointerMove = (e: PointerEvent<HTMLSpanElement>) => {
    if (!drag || e.pointerId !== drag.pointerId) return
    setDrag({ ...drag, dy: e.clientY - drag.startY })
  }

  const onPointerUp = (e: PointerEvent<HTMLSpanElement>) => {
    if (!drag || e.pointerId !== drag.pointerId) return
    const from = order.indexOf(drag.block)
    const to = dragTarget({ ...drag, dy: e.clientY - drag.startY }, from)
    setDrag(null)
    commit(moveBlock(order, from, to), drag.block)
  }

  // While dragging the rows stay in place in the DOM (pointer capture survives); only transforms move them.
  const from = drag ? order.indexOf(drag.block) : -1
  const to = drag ? dragTarget(drag, from) : -1
  const offset = (index: number): number => {
    if (!drag) return 0
    if (index === from) return drag.dy
    const shift = drag.heights[from]
    if (from < to && index > from && index <= to) return -shift
    if (to < from && index >= to && index < from) return shift
    return 0
  }

  return (
    <>
      <ul className={styles.list} data-dragging={drag ? true : undefined}>
        {order.map((block, index) => (
          <li
            key={block}
            ref={(el) => {
              if (el) rows.current.set(block, el)
              else rows.current.delete(block)
            }}
            className={styles.orderRow}
            data-dragged={drag?.block === block || undefined}
            style={drag ? { transform: `translateY(${offset(index)}px)` } : undefined}
          >
            <span className={styles.orderIndex} aria-hidden="true">
              {index + 1}
            </span>
            <span className={styles.rowText}>
              <span className={styles.rowTitle}>{HOME_BLOCK_TITLES[block]}</span>
              <span className={styles.rowSubtitle}>{HOME_BLOCK_DETAILS[block]}</span>
            </span>
            <span className={styles.reorder}>
              {([-1, 1] as const).map((delta) => {
                const disabled = delta < 0 ? index === 0 : index === order.length - 1
                const Icon = delta < 0 ? ChevronUp : ChevronDown
                return (
                  <button
                    key={delta}
                    ref={(el) => {
                      const key = `${block}${delta}`
                      if (el) arrows.current.set(key, el)
                      else arrows.current.delete(key)
                    }}
                    type="button"
                    className={styles.iconButton}
                    disabled={disabled}
                    onClick={() => moveBy(block, delta)}
                    aria-label={`${index + 1}번째 ${HOME_BLOCK_TITLES[block]}, ${delta < 0 ? '위로' : '아래로'} 옮기기`}
                  >
                    <Icon size={18} strokeWidth={2.4} aria-hidden="true" />
                  </button>
                )
              })}
            </span>
            <span
              className={styles.dragHandle}
              aria-hidden="true"
              title="끌어서 순서 바꾸기"
              onPointerDown={(e) => onPointerDown(block, e)}
              onPointerMove={onPointerMove}
              onPointerUp={onPointerUp}
              onPointerCancel={() => setDrag(null)}
            >
              <GripVertical size={20} strokeWidth={2.2} />
            </span>
          </li>
        ))}
      </ul>
      <span className="visually-hidden" role="status" aria-live="polite">
        {announcement}
      </span>
    </>
  )
}

// ---------------------------------------------------------------------------
// Visible items

function ToggleRow({
  title,
  detail,
  checked,
  disabled,
  onChange,
}: {
  title: string
  detail?: string
  checked: boolean
  disabled?: boolean
  onChange: (value: boolean) => void
}) {
  return (
    <SettingsRow
      title={title}
      subtitle={detail}
      trailing={<SettingsToggle label={title} checked={checked} disabled={disabled} onChange={onChange} />}
    />
  )
}

function PresetNote({ visibility, lastPreset }: { visibility: HomeVisibility; lastPreset: HomePreset | null }) {
  const base = basePreset(visibility, lastPreset)
  const changed = differenceCount(visibility, PRESET_VISIBILITY[base])
  return (
    <div className={styles.customNote}>
      <span>
        직접 구성: {HOME_PRESET_LABELS[base]}에서 {changed}개를 바꿨어요
      </span>
      <button type="button" className={styles.customNoteButton} onClick={() => chooseHomePreset(base)}>
        {presetWithParticle(base)} 되돌리기
      </button>
    </div>
  )
}

// ---------------------------------------------------------------------------
// Page

export function SettingsHomeLayoutPage({ onBack }: PageProps) {
  const prefs = useApp((s) => s.prefs)
  return <SettingsHomeLayoutView prefs={prefs} onBack={onBack} />
}

/** The page for given prefs (the page passes the stored ones; tests pass their own). */
export function SettingsHomeLayoutView({ prefs, onBack }: PageProps & { prefs: Prefs }) {
  const layout = prefs.homeLayout
  const order = resolveHomeOrder(prefs)
  const visibility = homeVisibility(prefs)
  const matched = matchingPreset(visibility)
  const lastOne = summaryCount(visibility) <= 1
  const previewTextId = useId()

  const set = (key: keyof HomeVisibility) => (value: boolean) => applyHomeVisibility({ ...visibility, [key]: value })
  const figure = (key: 'income' | 'expense' | 'monthlyTotal' | 'yearlyTotal', title: string) => (
    <ToggleRow title={title} checked={visibility[key]} disabled={lastOne && visibility[key]} onChange={set(key)} />
  )

  return (
    <>
      <SettingsPageHeader title="첫 화면 구성" onBack={onBack} />

      <section className={styles.group} aria-describedby={previewTextId} aria-label="미리보기">
        <div className={`${styles.card} ${styles.homePreviewCard}`}>
          <p id={previewTextId} className={styles.homePreviewText}>
            배치와 보이는 항목을 고르면 미리보기에 바로 보여요.
          </p>
          <HomeScreenPreview label={`첫 화면 미리보기, ${homeLayoutSummary(layout, visibility)}`} />
        </div>
      </section>

      <SettingsGroup title="화면 배치" footer="그룹 고르기는 늘 맨 위 색 판 안에, 결제수단 칩은 늘 달력 바로 위에 있어요." padded>
        {/* Wrapped so the card's row hairlines do not reach the radio cards. */}
        <div className={styles.homeSection}>
          <LayoutCards layout={layout} />
          {layout === 'custom' && (
            <p className={styles.layoutCustomNote}>직접 배치: 아래 순서를 직접 바꿨어요. 카드를 고르면 그 배치로 돌아가요.</p>
          )}
        </div>
      </SettingsGroup>

      <SettingsGroup
        title="순서"
        footer="오른쪽 손잡이를 끌거나 화살표로 순서를 바꿔요. 요약이 맨 위면 색 판 안에 들어가고, 다른 자리면 같은 색 띠로 보여요."
      >
        <OrderList order={order} layout={layout} />
      </SettingsGroup>

      <SettingsGroup
        title="보이는 항목"
        footer="간단: 지출, 남은 예산, 날짜별 금액. 보통: 연간 합계만 빼고 모두. 자세히: 모두 보여요."
        padded
      >
        <div className={styles.homeSection}>
          <SettingsSegmented<HomePreset | 'custom'>
            label="보이는 항목 프리셋"
            options={HOME_PRESETS}
            value={matched ?? 'custom'}
            labels={HOME_PRESET_LABELS}
            onSurface
            onChange={(preset) => {
              if (preset !== 'custom') chooseHomePreset(preset)
            }}
          />
          {matched == null && <PresetNote visibility={visibility} lastPreset={prefs.homeLastPreset} />}
        </div>
      </SettingsGroup>

      <SettingsGroup label="요약 숫자" footer="요약 숫자는 하나 이상 켜 두어야 해요.">
        {figure('income', '수입')}
        {figure('expense', '지출')}
        {figure('monthlyTotal', '월간 합계')}
        {figure('yearlyTotal', '연간 합계')}
      </SettingsGroup>

      <SettingsGroup label="예산">
        <ToggleRow
          title="남은 예산 막대"
          detail="예산을 정하지 않은 달에는 안내 문구만 보여요"
          checked={visibility.budgetBar}
          onChange={set('budgetBar')}
        />
      </SettingsGroup>

      <SettingsGroup label="달력">
        <ToggleRow
          title="결제수단 칩"
          detail="끄면 모든 결제수단을 함께 보여 줘요"
          checked={visibility.sourceChips}
          onChange={set('sourceChips')}
        />
        <ToggleRow title="날짜별 금액" checked={visibility.dayAmounts} onChange={set('dayAmounts')} />
        <ToggleRow title="지출 원" detail="그날 쓴 돈만큼 커지는 원" checked={visibility.spendCircles} onChange={set('spendCircles')} />
      </SettingsGroup>

      <SettingsGroup label="처음 상태로 되돌리기" footer="요약 먼저, 자세히로 돌아가요.">
        <SettingsRow title="처음 상태로 되돌리기" accent chevron={false} onClick={() => resetHomeLayout()} />
      </SettingsGroup>
    </>
  )
}
