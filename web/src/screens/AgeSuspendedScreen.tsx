// App phase 'ageSuspended': an existing account answered "만 14세 미만" without a valid guardian invite code,
// so the 가계부 is suspended for 7 days (docs/AGE_SUSPENSION_PLAN.md §2-3). Full screen, cannot be dismissed.
// "잘못 눌렀어요, 만 14세 이상이에요" → confirm_age_14_plus (lifts the suspension, bootstrap loads the 가계부);
// "보호자 초대 코드 넣기" → the code (child-claim without deleteIfInvalid; in a 가계부 the move is confirmed
// first); "로그아웃".

import { useEffect, useState } from 'react'
import { signOutDeletedAccount } from '../data/accountCleanup'
import {
  accountDeletedNotice,
  ageGate,
  CHILD_CODE_LENGTH,
  CHILD_GUIDE_TEXT,
  CLAIM_MOVE_LABEL,
  CLAIM_MOVE_TITLE,
  claimMoveMessage,
  isChildCodeComplete,
  suspendedMembership,
  normalizeChildCode,
  soleMemberOf,
  SUSPENDED_ADULT_LABEL,
  SUSPENDED_CODE_LABEL,
  SUSPENDED_LOGOUT_LABEL,
  SUSPENDED_MESSAGE,
  SUSPENDED_TITLE,
  suspensionDaysLabel,
  useAgeGate,
  type AgeGateAction,
  type Membership,
} from '../data/ageGate'
import { actions } from '../data/appStore'
import { signOut } from '../data/auth'
import { myHousehold } from '../data/household'
import { ConfirmDialog } from '../components/ConfirmDialog'
import styles from './AuthScreens.module.css'
import { Brand } from './landing/Brand'

type Step = 'main' | 'code' | 'move'

export function AgeSuspendedScreen() {
  const daysLeft = useAgeGate((s) => s.suspension?.daysLeft ?? null)
  const prefill = useAgeGate((s) => s.prefill)
  // A code answered at login (refused) opens the code input with it.
  const [step, setStep] = useState<Step>(prefill?.code ? 'code' : 'main')
  const [code, setCode] = useState(prefill?.code ?? '')
  const [error, setError] = useState<string | null>(prefill?.error ?? null)
  const [busy, setBusy] = useState(false)
  const [membership, setMembership] = useState<Membership>('loading')
  const soleMember = soleMemberOf(membership)

  useEffect(() => {
    let alive = true
    void suspendedMembership(myHousehold).then((next) => {
      if (alive) setMembership(next)
    })
    return () => {
      alive = false
    }
  }, [])

  const finish = async (result: AgeGateAction) => {
    if (result.ok) return // ageGate phase → ready; bootstrap loads the 가계부
    if ('deleted' in result) {
      await signOutDeletedAccount(accountDeletedNotice(result.deleted))
      return
    }
    setError(result.message)
    setBusy(false)
  }

  const confirmAdult = async () => {
    if (busy) return
    setBusy(true)
    setError(null)
    await finish(await ageGate.confirmAdult())
  }

  const claim = async () => {
    setStep('code')
    setBusy(true)
    setError(null)
    await finish(await ageGate.claimCode(code))
  }

  const submitCode = async () => {
    if (busy || !isChildCodeComplete(code)) return
    // In a 가계부 (or not known): the claim moves me to the guardian's 가계부, so confirm first.
    let current = membership
    if (current === 'loading' || current === 'unknown') {
      setBusy(true)
      current = await suspendedMembership(myHousehold)
      setMembership(current)
      setBusy(false)
    }
    if (current === 'none') {
      await claim()
      return
    }
    setStep('move')
  }

  const logout = async () => {
    try {
      await signOut()
    } catch (err) {
      actions().showToast(err instanceof Error ? err.message : String(err), 'error')
    }
  }

  return (
    <div className={styles.center}>
      <div className={styles.card}>
        <Brand />
        <h1 className={styles.heading}>{SUSPENDED_TITLE}</h1>
        <p className={styles.lead}>{SUSPENDED_MESSAGE}</p>

        {daysLeft != null && (
          <div className={styles.notice} role="status">
            <strong>{suspensionDaysLabel(daysLeft)}</strong>
          </div>
        )}

        {step === 'main' ? (
          <>
            {error && (
              <p className={styles.error} role="alert">
                {error}
              </p>
            )}
            <button type="button" className={styles.primary} onClick={() => void confirmAdult()} disabled={busy}>
              {busy ? '확인 중…' : SUSPENDED_ADULT_LABEL}
            </button>
            <button
              type="button"
              className={styles.secondary}
              onClick={() => {
                setError(null)
                setStep('code')
              }}
              disabled={busy}
            >
              {SUSPENDED_CODE_LABEL}
            </button>
          </>
        ) : (
          <>
            <div className={`${styles.notice} ${styles.guide}`}>
              <strong>{SUSPENDED_CODE_LABEL}</strong>
              <p>{CHILD_GUIDE_TEXT}</p>
              <input
                className={`${styles.input} ${styles.code}`}
                style={{ width: '100%', boxSizing: 'border-box' }}
                value={code}
                placeholder={`자녀 초대 코드 ${CHILD_CODE_LENGTH}자리`}
                aria-label="자녀 초대 코드"
                inputMode="text"
                autoCapitalize="characters"
                autoComplete="off"
                spellCheck={false}
                disabled={busy}
                onChange={(e) => {
                  setCode(normalizeChildCode(e.target.value))
                  setError(null)
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') void submitCode()
                }}
              />
            </div>
            {error && (
              <p className={styles.error} role="alert">
                {error}
              </p>
            )}
            <button
              type="button"
              className={styles.primary}
              onClick={() => void submitCode()}
              disabled={busy || !isChildCodeComplete(code)}
            >
              {busy ? '확인 중…' : '계속하기'}
            </button>
            <button
              type="button"
              className={styles.secondary}
              onClick={() => {
                setError(null)
                setStep('main')
              }}
              disabled={busy}
            >
              취소
            </button>
          </>
        )}

        <button type="button" className={styles.textButton} onClick={() => void logout()} disabled={busy}>
          {SUSPENDED_LOGOUT_LABEL}
        </button>
      </div>

      {step === 'move' && (
        <ConfirmDialog
          title={CLAIM_MOVE_TITLE}
          message={claimMoveMessage(soleMember)}
          confirmLabel={CLAIM_MOVE_LABEL}
          destructive={soleMember !== false}
          onConfirm={() => void claim()}
          onCancel={() => setStep('code')}
        />
      )}
    </div>
  )
}
