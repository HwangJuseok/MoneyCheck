// 자녀 계정 → 자녀 추가: the guardian consent screen (docs/CHILD_CONSENT_PLAN.md §3-5). Purposes, items,
// retention, the right to refuse, the child's birth year-month, two required checks and the optional AI
// check → POST /api/child-consent {action:'request'} → a confirmation e-mail to the guardian's address.

import { useState } from 'react'
import { currentSession } from '../../data/auth'
import {
  BIRTH_YM_MESSAGES,
  birthYearOptions,
  birthYmCheck,
  ChildConsentError,
  childErrorMessage,
  makeBirthYm,
  notificationMessage,
  requestChildConsent,
} from '../../data/children'
import { AI_CONSENT_POINTS } from '../../legal/consentText'
import {
  GUARDIAN_AI_NOTE,
  GUARDIAN_BIRTH_LABEL,
  GUARDIAN_CHECK_AI,
  GUARDIAN_CHECK_IS_GUARDIAN,
  GUARDIAN_CHECK_PRIVACY,
  GUARDIAN_CONSENT_EMAIL_NOTE,
  GUARDIAN_CONSENT_INTRO,
  GUARDIAN_CONSENT_REFUSAL,
  GUARDIAN_CONSENT_SECTIONS,
  GUARDIAN_CONSENT_SUBMIT,
  GUARDIAN_CONSENT_TITLE,
  GUARDIAN_OPTIONAL_TAG,
  GUARDIAN_REQUIRED_TAG,
} from '../../legal/guardianConsentText'
import { SettingsGroup, SettingsPageHeader } from './SettingsUI'
import styles from './Settings.module.css'

const MONTHS = Array.from({ length: 12 }, (_, i) => i + 1)

function CheckLine({
  checked,
  onChange,
  label,
  tag,
  disabled,
}: {
  checked: boolean
  onChange: (value: boolean) => void
  label: string
  tag: string
  disabled?: boolean
}) {
  return (
    <label className={styles.checkLine}>
      <input type="checkbox" checked={checked} disabled={disabled} onChange={(e) => onChange(e.target.checked)} />
      <span>
        {label} <span className={styles.checkTag}>{tag}</span>
      </span>
    </label>
  )
}

export function SettingsChildConsentForm({
  guardianEmail,
  onBack,
  onDone,
}: {
  guardianEmail: string | null
  onBack: () => void
  /** Sent (or queued): the message to show on the 자녀 계정 page. */
  onDone: (message: string) => void
}) {
  const [today] = useState(() => new Date())
  const [year, setYear] = useState<number | ''>('')
  const [month, setMonth] = useState<number | ''>('')
  const [isGuardian, setIsGuardian] = useState(false)
  const [privacy, setPrivacy] = useState(false)
  const [ai, setAi] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const birthYm = year !== '' && month !== '' ? makeBirthYm(year, month) : null
  const birthCheck = birthYm ? birthYmCheck(birthYm, today) : 'invalid'
  const birthError = birthYm && birthCheck !== 'ok' ? BIRTH_YM_MESSAGES[birthCheck] : null
  const canSubmit = !busy && birthCheck === 'ok' && isGuardian && privacy

  const submit = async () => {
    if (!canSubmit || !birthYm) return
    setBusy(true)
    setError(null)
    try {
      const token = (await currentSession())?.access_token ?? null
      if (!token) throw new ChildConsentError(childErrorMessage('unauthorized'), 401, 'unauthorized')
      const result = await requestChildConsent(token, { birthYm, aiConsent: ai })
      onDone(notificationMessage(result.notification, guardianEmail))
    } catch (err) {
      setBusy(false)
      setError(err instanceof ChildConsentError ? err.message : childErrorMessage(null))
    }
  }

  return (
    <>
      <SettingsPageHeader title={GUARDIAN_CONSENT_TITLE} onBack={onBack} backLabel="자녀 계정" />
      <p className={styles.consentText} style={{ margin: '0 4px' }}>
        {GUARDIAN_CONSENT_INTRO}
      </p>

      {GUARDIAN_CONSENT_SECTIONS.map((section) => (
        <SettingsGroup key={section.heading} title={section.heading} padded>
          <ul className={styles.consentList} style={{ background: 'transparent', padding: '0 0 0 18px' }}>
            {section.bullets.map((text) => (
              <li key={text}>{text}</li>
            ))}
          </ul>
        </SettingsGroup>
      ))}

      <SettingsGroup title="동의를 거부할 권리" padded>
        <p className={styles.consentText}>{GUARDIAN_CONSENT_REFUSAL}</p>
      </SettingsGroup>

      <SettingsGroup title={GUARDIAN_BIRTH_LABEL} padded footer={birthError ?? undefined}>
        <div className={styles.selectRow}>
          <select
            className={styles.input}
            aria-label="태어난 해"
            value={year}
            disabled={busy}
            onChange={(e) => setYear(e.target.value ? Number(e.target.value) : '')}
          >
            <option value="">년</option>
            {birthYearOptions(today).map((y) => (
              <option key={y} value={y}>
                {y}년
              </option>
            ))}
          </select>
          <select
            className={styles.input}
            aria-label="태어난 달"
            value={month}
            disabled={busy}
            onChange={(e) => setMonth(e.target.value ? Number(e.target.value) : '')}
          >
            <option value="">월</option>
            {MONTHS.map((m) => (
              <option key={m} value={m}>
                {m}월
              </option>
            ))}
          </select>
        </div>
      </SettingsGroup>

      <SettingsGroup title="동의" padded footer={GUARDIAN_CONSENT_EMAIL_NOTE}>
        <CheckLine checked={isGuardian} onChange={setIsGuardian} label={GUARDIAN_CHECK_IS_GUARDIAN} tag={GUARDIAN_REQUIRED_TAG} disabled={busy} />
        <CheckLine checked={privacy} onChange={setPrivacy} label={GUARDIAN_CHECK_PRIVACY} tag={GUARDIAN_REQUIRED_TAG} disabled={busy} />
        <CheckLine checked={ai} onChange={setAi} label={GUARDIAN_CHECK_AI} tag={GUARDIAN_OPTIONAL_TAG} disabled={busy} />
        <ul className={styles.consentList}>
          {AI_CONSENT_POINTS.slice(0, 3).map((point) => (
            <li key={point}>{point}</li>
          ))}
          <li>{GUARDIAN_AI_NOTE}</li>
        </ul>
        {error && (
          <p className={styles.deleteError} role="alert">
            {error}
          </p>
        )}
        <button type="button" className={styles.primaryButton} onClick={() => void submit()} disabled={!canSubmit}>
          {busy ? '보내는 중…' : GUARDIAN_CONSENT_SUBMIT}
        </button>
      </SettingsGroup>
    </>
  )
}
