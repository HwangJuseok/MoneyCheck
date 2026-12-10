// App phase 'ageGate': an existing user (no age record yet) answers "만 14세 이상인가요?" once.
// 14+ → confirm_age_14_plus; under 14 → the guardian invite code (POST /api/child-claim; in a 가계부 the
// move to the guardian's 가계부 is confirmed first); "코드가 없어요" → one confirmation → the server
// suspends an existing account for 7 days (→ App phase 'ageSuspended') or deletes a brand-new one
// (→ login screen with the notice). See docs/AGE_SUSPENSION_PLAN.md §2-3.

import { useEffect, useState } from 'react'
import { signOutDeletedAccount } from '../data/accountCleanup'
import {
  accountDeletedNotice,
  AGE_EXISTING_USER_INTRO,
  ageGate,
  CLAIM_MOVE_LABEL,
  CLAIM_MOVE_TITLE,
  claimMoveMessage,
  isChildCodeComplete,
  loadMembership,
  NO_CODE_CONFIRM_LABEL,
  NO_CODE_CONFIRM_MESSAGE,
  NO_CODE_CONFIRM_TITLE,
  NO_CODE_LABEL,
  soleMemberOf,
  useAgeGate,
  type AgeAnswer,
  type AgeGateAction,
  type Membership,
} from '../data/ageGate'
import { actions, useApp } from '../data/appStore'
import { signOut } from '../data/auth'
import { myHousehold } from '../data/household'
import { ConfirmDialog } from '../components/ConfirmDialog'
import { AgeQuestion } from './AgeQuestion'
import { Brand } from './landing/Brand'
import styles from './AuthScreens.module.css'

type Step = 'question' | 'move' | 'noCode'

export function AgeGateScreen() {
  const email = useApp((s) => s.session?.user.email ?? null)
  const prefill = useAgeGate((s) => s.prefill)
  const [answer, setAnswer] = useState<AgeAnswer | null>(prefill?.answer ?? null)
  const [code, setCode] = useState(prefill?.code ?? '')
  const [error, setError] = useState<string | null>(prefill?.error ?? null)
  const [busy, setBusy] = useState(false)
  const [step, setStep] = useState<Step>('question')
  // The 가계부 I am in decides the move confirm text (sole member: moving deletes it).
  const [membership, setMembership] = useState<Membership>('loading')
  const soleMember = soleMemberOf(membership)

  useEffect(() => {
    let alive = true
    void loadMembership(myHousehold).then((next) => {
      if (alive) setMembership(next)
    })
    return () => {
      alive = false
    }
  }, [])

  const finish = async (result: AgeGateAction) => {
    if (result.ok) return // ageGate phase → ready (bootstrap loads the 가계부) or suspended
    if ('deleted' in result) {
      await signOutDeletedAccount(accountDeletedNotice(result.deleted))
      return
    }
    setError(result.message)
    setBusy(false)
  }

  const claim = async () => {
    setStep('question')
    setBusy(true)
    setError(null)
    await finish(await ageGate.claimCode(code))
  }

  const submit = async () => {
    if (busy || !answer) return
    if (answer === 'child' && !isChildCodeComplete(code)) return
    if (answer === 'adult') {
      setBusy(true)
      setError(null)
      await finish(await ageGate.confirmAdult())
      return
    }
    // In a 가계부 (or not known): the claim moves me to the guardian's 가계부, so confirm first.
    let current = membership
    if (current === 'loading' || current === 'unknown') {
      setBusy(true)
      current = await loadMembership(myHousehold)
      setMembership(current)
      setBusy(false)
    }
    if (current === 'none') {
      await claim()
      return
    }
    setStep('move')
  }

  const continueWithoutCode = async () => {
    setStep('question')
    setBusy(true)
    setError(null)
    await finish(await ageGate.deleteWithoutCode())
  }

  const logout = async () => {
    try {
      await signOut()
    } catch (err) {
      actions().showToast(err instanceof Error ? err.message : String(err), 'error')
    }
  }

  const canSubmit = !busy && (answer === 'adult' || (answer === 'child' && isChildCodeComplete(code)))

  return (
    <div className={styles.center}>
      <div className={styles.card}>
        <Brand />
        <h1 className={styles.heading}>나이 확인</h1>
        <p className={styles.lead}>
          {email ? `${email} 계정으로 로그인했어요. ` : ''}
          {AGE_EXISTING_USER_INTRO}
        </p>

        <AgeQuestion
          answer={answer}
          onAnswer={(next) => {
            setAnswer(next)
            setError(null)
          }}
          code={code}
          onCode={(next) => {
            setCode(next)
            setError(null)
          }}
          error={error}
          disabled={busy}
          onSubmitCode={() => void submit()}
        />

        <button type="button" className={styles.primary} onClick={() => void submit()} disabled={!canSubmit}>
          {busy ? '확인 중…' : '계속하기'}
        </button>
        {answer === 'child' && (
          <button type="button" className={styles.textButton} onClick={() => setStep('noCode')} disabled={busy}>
            {NO_CODE_LABEL}
          </button>
        )}
        <button type="button" className={styles.textButton} onClick={() => void logout()} disabled={busy}>
          로그아웃
        </button>
      </div>

      {step === 'move' && (
        <ConfirmDialog
          title={CLAIM_MOVE_TITLE}
          message={claimMoveMessage(soleMember)}
          confirmLabel={CLAIM_MOVE_LABEL}
          destructive={soleMember !== false}
          onConfirm={() => void claim()}
          onCancel={() => setStep('question')}
        />
      )}
      {step === 'noCode' && (
        <ConfirmDialog
          title={NO_CODE_CONFIRM_TITLE}
          message={NO_CODE_CONFIRM_MESSAGE}
          confirmLabel={NO_CODE_CONFIRM_LABEL}
          onConfirm={() => void continueWithoutCode()}
          onCancel={() => setStep('question')}
        />
      )}
    </div>
  )
}
