// 설정 → 요금제 안내 (docs/SUBSCRIPTION_PLAN.md §1-6). Only with VITE_PAYMENTS_ENABLED=1: the hub row and this
// page do not exist otherwise. Shows the free / plus plans, my status (my_subscription()) and the subscribe /
// cancel buttons, which call POST /api/billing (currently 501 → "결제는 아직 준비 중이에요."). Demo mode,
// child accounts and users without a 가계부 see the plans and status only.

import { useState } from 'react'
import { Sparkles } from 'lucide-react'
import {
  FREE_PLAN_TEXT,
  FREE_SUBSCRIPTION,
  PLAN_LABELS,
  PLAN_PAGE_TITLE,
  PLAN_ROW_TITLE,
  PLUS_PLAN_TEXT,
  planButtons,
  planLabel,
  planNote,
  planStatusText,
  type MySubscription,
  type PlanAction,
  type PlanButton,
} from '../../billing/plans'
import { useIsChild } from '../../data/ageGate'
import { actions, useApp } from '../../data/appStore'
import { currentSession } from '../../data/auth'
import { BillingError, billingErrorMessage, requestBilling, useMySubscription } from '../../data/payments'
import { SettingsGroup, SettingsPageHeader, SettingsRow } from './SettingsUI'
import styles from './Settings.module.css'

const STATUS_LOADING = '확인 중…'
const STATUS_FAILED = '요금제 정보를 불러오지 못했어요.'

interface SettingsPlanViewProps {
  /** null while loading (or when the first load failed). */
  subscription: MySubscription | null
  failed?: boolean
  buttons: PlanButton[]
  /** Shown under the buttons, e.g. how to cancel an App Store subscription (planNote). */
  note?: string | null
  busy?: boolean
  onAction: (request: PlanAction) => void
  onBack: () => void
}

/** Presentational page (tested with renderToStaticMarkup). */
export function SettingsPlanView({ subscription, failed, buttons, note, busy, onAction, onBack }: SettingsPlanViewProps) {
  const status = subscription ? planStatusText(subscription) : failed ? STATUS_FAILED : STATUS_LOADING
  return (
    <>
      <SettingsPageHeader title={PLAN_PAGE_TITLE} onBack={onBack} />

      <SettingsGroup title="내 요금제">
        <SettingsRow icon={Sparkles} title={status} value={subscription ? planLabel(subscription) : undefined} />
      </SettingsGroup>

      <SettingsGroup title={PLAN_LABELS.free} padded>
        <p className={styles.consentText}>{FREE_PLAN_TEXT}</p>
      </SettingsGroup>

      <SettingsGroup title={PLAN_LABELS.plus} padded>
        <p className={styles.consentText}>{PLUS_PLAN_TEXT}</p>
        {buttons.map((button) => (
          <button
            key={button.label}
            type="button"
            className={button.request.action === 'cancel' ? styles.textButton : styles.primaryButton}
            onClick={() => onAction(button.request)}
            disabled={busy}
          >
            {button.label}
          </button>
        ))}
        {note && <p className={styles.consentText}>{note}</p>}
      </SettingsGroup>
    </>
  )
}

export function SettingsPlanPage({ onBack }: { onBack: () => void }) {
  const demo = useApp((s) => s.mode === 'demo')
  const signedIn = useApp((s) => s.auth === 'signedIn')
  const hasHousehold = useApp((s) => s.household != null)
  const child = useIsChild()
  const { subscription, failed, reload } = useMySubscription(!demo && signedIn)
  const [busy, setBusy] = useState(false)
  const shown = demo ? FREE_SUBSCRIPTION : subscription
  const ctx = { demo, child, hasHousehold }
  const buttons = shown ? planButtons(shown, ctx) : []
  const note = shown ? planNote(shown, ctx) : null

  const run = async (request: PlanAction) => {
    if (busy) return
    setBusy(true)
    try {
      const token = (await currentSession())?.access_token ?? null
      if (!token) throw new BillingError(billingErrorMessage('unauthorized', 401), 401, 'unauthorized')
      await requestBilling(token, request)
      // TODO(payments): open the provider's checkout with the returned session once a provider is connected.
      reload()
    } catch (error) {
      const notReady = error instanceof BillingError && error.status === 501
      actions().showToast(error instanceof BillingError ? error.message : billingErrorMessage(null, null), notReady ? 'info' : 'error')
    } finally {
      setBusy(false)
    }
  }

  return (
    <SettingsPlanView subscription={shown} failed={failed} buttons={buttons} note={note} busy={busy} onAction={(r) => void run(r)} onBack={onBack} />
  )
}

/** Hub row "요금제" (값 무료 / 플러스). Rendered only with the flag on. */
export function SettingsPlanRow({ onOpen }: { onOpen: () => void }) {
  const demo = useApp((s) => s.mode === 'demo')
  const signedIn = useApp((s) => s.auth === 'signedIn')
  const { subscription } = useMySubscription(!demo && signedIn)
  const shown = demo ? FREE_SUBSCRIPTION : subscription
  return <SettingsRow icon={Sparkles} title={PLAN_ROW_TITLE} value={shown ? planLabel(shown) : undefined} onClick={onOpen} />
}
