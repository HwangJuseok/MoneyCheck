// Settings sheet ({kind: 'settings', page?}): hub + internal page stack with a back button.
// `page` deep-links straight to a page (see SETTINGS_PAGES); back always returns to the hub.

import { useLayoutEffect, useRef, useState } from 'react'
import { paymentsEnabled } from '../../data/payments'
import type { SheetProps } from '../../sheets/types'
import { SettingsAccountPage } from './SettingsAccountPage'
import { SettingsCalendarPage, SettingsFontPage, SettingsThemePage } from './SettingsGeneralPages'
import { SettingsBudgetPage } from './SettingsBudgetPage'
import { SettingsCategoriesPage } from './SettingsCategoriesPage'
import { SettingsChildrenPage } from './SettingsChildrenPage'
import { SettingsGroupsPage } from './SettingsGroupsPage'
import { SettingsHomeLayoutPage } from './SettingsHomeLayoutPage'
import { SettingsHub } from './SettingsHub'
import { SettingsPaymentSourcesPage } from './SettingsPaymentSourcesPage'
import { SettingsPlanPage } from './SettingsPlanPage'
import { SettingsRecurringPage } from './SettingsRecurringPage'
import { SettingsSavingsPage } from './SettingsSavingsPage'
import { parseSettingsPage, type SettingsPage } from './settingsUtil'
import styles from './Settings.module.css'

export function SettingsSheet({ sheet }: SheetProps<'settings'>) {
  const [page, setPage] = useState<SettingsPage | null>(() => parseSettingsPage(sheet.page))
  const rootRef = useRef<HTMLDivElement>(null)
  const hubScroll = useRef(0)

  // The sheet body is the scroll container: pages start at the top, the hub comes back where it was.
  useLayoutEffect(() => {
    const scroller = rootRef.current?.parentElement
    if (scroller) scroller.scrollTop = page ? 0 : hubScroll.current
  }, [page])

  const open = (next: SettingsPage) => {
    hubScroll.current = rootRef.current?.parentElement?.scrollTop ?? 0
    setPage(next)
  }
  const back = () => setPage(null)

  return (
    <div ref={rootRef} className={styles.root}>
      {(page === null || (page === 'plan' && !paymentsEnabled())) && <SettingsHub onOpen={open} />}
      {page === 'theme' && <SettingsThemePage onBack={back} />}
      {page === 'font' && <SettingsFontPage onBack={back} />}
      {page === 'homeLayout' && <SettingsHomeLayoutPage onBack={back} />}
      {page === 'calendar' && <SettingsCalendarPage onBack={back} />}
      {page === 'categories' && <SettingsCategoriesPage onBack={back} />}
      {page === 'groups' && <SettingsGroupsPage onBack={back} />}
      {page === 'paymentSources' && <SettingsPaymentSourcesPage onBack={back} />}
      {page === 'recurring' && <SettingsRecurringPage onBack={back} />}
      {page === 'savings' && <SettingsSavingsPage onBack={back} />}
      {page === 'budget' && <SettingsBudgetPage onBack={back} />}
      {page === 'account' && <SettingsAccountPage onBack={back} onOpenChildren={() => open('children')} />}
      {page === 'children' && <SettingsChildrenPage onBack={() => setPage('account')} />}
      {page === 'plan' && paymentsEnabled() && <SettingsPlanPage onBack={back} />}
    </div>
  )
}
