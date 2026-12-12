import {
  Banknote,
  Bell,
  CalendarDays,
  CreditCard,
  Hash,
  Info,
  Layers,
  LayoutDashboard,
  LayoutGrid,
  Palette,
  Repeat,
  Smartphone,
  Type,
  Users,
} from 'lucide-react'
import { won } from '../../domain'
import { useApp } from '../../data/appStore'
import { paymentsEnabled } from '../../data/payments'
import { homeLayoutSummary } from '../../data/homeLayout'
import { NUMBER_FONT_LABELS } from '../../data/numberFont'
import { FONT_STYLE_LABELS, homeVisibility, THEME_LABELS } from '../../data/prefs'
import packageJson from '../../../package.json?raw'
import { SettingsBackupGroup } from './SettingsBackupGroup'
import { SettingsBudgetCard } from './SettingsBudgetCard'
import { SettingsHeaderColorCard } from './SettingsHeaderColorCard'
import { SettingsPlanRow } from './SettingsPlanPage'
import { SettingsPrivacyGroup } from './SettingsPrivacyGroup'
import { SettingsGroup, SettingsRow } from './SettingsUI'
import type { SettingsPage } from './settingsUtil'
import styles from './Settings.module.css'

const APP_VERSION: string = (() => {
  try {
    const version = (JSON.parse(packageJson) as { version?: unknown }).version
    return typeof version === 'string' ? version : '-'
  } catch {
    return '-'
  }
})()

interface SettingsHubProps {
  onOpen: (page: SettingsPage) => void
}

export function SettingsHub({ onOpen }: SettingsHubProps) {
  const theme = useApp((s) => s.prefs.theme)
  const fontStyle = useApp((s) => s.prefs.fontStyle)
  const numberFont = useApp((s) => s.prefs.numberFont)
  const startWeekday = useApp((s) => s.prefs.calendarStartWeekday)
  const prefs = useApp((s) => s.prefs)
  const categoryCount = useApp((s) => s.categories.filter((c) => !c.deleted).length)
  const sourceCount = useApp((s) => s.paymentSources.filter((p) => !p.deleted).length)
  const groupCount = useApp((s) => s.paymentGroups.filter((g) => !g.deleted).length)
  const recurringCount = useApp((s) => s.transactions.filter((t) => t.isRecurring && !t.isAppliedRecurring && !t.deleted).length)
  const savingsTotal = useApp((s) => s.savingsAccounts.reduce((sum, a) => (a.deleted ? sum : sum + a.amount), 0))
  const householdName = useApp((s) => s.household?.name ?? '')

  return (
    <>
      <SettingsGroup title="일반">
        <SettingsRow icon={Palette} title="테마 설정" value={THEME_LABELS[theme]} onClick={() => onOpen('theme')} />
        <SettingsRow icon={Type} title="글자 스타일" value={FONT_STYLE_LABELS[fontStyle]} onClick={() => onOpen('font')} />
        <SettingsRow icon={Hash} title="숫자 글꼴" value={NUMBER_FONT_LABELS[numberFont]} onClick={() => onOpen('numberFont')} />
      </SettingsGroup>

      <SettingsHeaderColorCard />

      {/* 첫 화면 구성: under 테마·글자 스타일·숫자 글꼴·상단 색상, like iOS. Device-local, not synced. */}
      <SettingsGroup label="첫 화면 구성">
        <SettingsRow
          icon={LayoutDashboard}
          title="첫 화면 구성"
          value={homeLayoutSummary(prefs.homeLayout, homeVisibility(prefs))}
          onClick={() => onOpen('homeLayout')}
        />
      </SettingsGroup>

      <SettingsGroup label="달력과 알림">
        <SettingsRow
          icon={CalendarDays}
          title="캘린더 설정"
          value={startWeekday === 2 ? '월요일 시작' : '일요일 시작'}
          onClick={() => onOpen('calendar')}
        />
        <SettingsRow icon={Bell} title="알림" subtitle="알림은 아이폰 앱에서 설정할 수 있어요" muted />
      </SettingsGroup>

      <SettingsGroup title="관리">
        <SettingsRow
          icon={LayoutGrid}
          title="카테고리 관리"
          value={categoryCount ? `${categoryCount}개` : undefined}
          onClick={() => onOpen('categories')}
        />
        <SettingsRow
          icon={Layers}
          title="그룹 관리"
          value={groupCount ? `${groupCount}개` : undefined}
          onClick={() => onOpen('groups')}
        />
        <SettingsRow
          icon={CreditCard}
          title="분류 관리"
          value={sourceCount ? `${sourceCount}개` : undefined}
          onClick={() => onOpen('paymentSources')}
        />
        <SettingsRow
          icon={Repeat}
          title="반복 관리"
          value={recurringCount ? `${recurringCount}개` : undefined}
          onClick={() => onOpen('recurring')}
        />
        <SettingsRow icon={Banknote} title="저축 관리" value={won(savingsTotal)} onClick={() => onOpen('savings')} />
      </SettingsGroup>

      <SettingsBudgetCard />

      <SettingsGroup title="계정">
        <SettingsRow icon={Users} title="계정 및 가족 공유" value={householdName} onClick={() => onOpen('account')} />
        {paymentsEnabled() && <SettingsPlanRow onOpen={() => onOpen('plan')} />}
      </SettingsGroup>

      <SettingsBackupGroup />

      <SettingsPrivacyGroup />

      <SettingsGroup title="앱 정보">
        <SettingsRow icon={Info} title="버전" value={APP_VERSION} />
        <SettingsRow icon={Smartphone} title="아이폰 앱과 같은 가계부를 함께 써요" subtitle="웹과 아이폰에서 같은 가족 가계부가 바로 동기화돼요" />
      </SettingsGroup>
      <p className={styles.about}>MoneyCheck 웹</p>
    </>
  )
}
