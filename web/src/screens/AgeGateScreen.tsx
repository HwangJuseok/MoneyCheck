// App phase 'ageGate': an existing user (no age record yet) answers "만 14세 이상인가요?" once.
// 14+ → confirm_age_14_plus; under 14 → the guardian invite code (POST /api/child-claim; in a 가계부 the
// move to the guardian's 가계부 is confirmed first); "코드가 없어요" → two confirmations → the server deletes
// the account (confirmDelete:true) → login screen with the notice.

import { useEffect, useState } from 'react'
import { signOutDeletedAccount } from '../data/accountCleanup'
import {
  ageGate,
  CHILD_SIGNUP_BLOCKED_MESSAGE,
  CLAIM_MOVE_LABEL,
  CLAIM_MOVE_TITLE,
  claimMoveMessage,
  isChildCodeComplete,
  NO_CODE_DELETE_LABEL,
  NO_CODE_LABEL,
  noCodeConfirmMessage,
  useAgeGate,
  type AgeAnswer,
  type AgeGateAction,
} from '../data/ageGate'
import { actions, useApp } from '../data/appStore'
import { signOut } from '../data/auth'
import { myHousehold } from '../data/household'
import { ConfirmDialog } from '../components/ConfirmDialog'
import { AgeQuestion } from './AgeQuestion'
import styles from './AuthScreens.module.css'

type Step = 'question' | 'move' | 'confirm1' | 'confirm2'

/** The user's 가계부: loading / none / the only member / others remain / lookup failed. */
type Membership = 'loading' | 'none' | 'sole' | 'shared' | 'unknown'

async function loadMembership(): Promise<Membership> {
  try {
    const household = await myHousehold()
    if (household == null) return 'none'
    return household.members.length <= 1 ? 'sole' : 'shared'
  } catch {
    return 'unknown'
  }
}

/** true = sole member, false = others remain, null = not known. */
const soleMemberOf = (m: Membership): boolean | null => (m === 'sole' ? true : m === 'shared' ? false : null)

export function AgeGateScreen() {
  const email = useApp((s) => s.session?.user.email ?? null)
  const prefill = useAgeGate((s) => s.prefill)
  const [answer, setAnswer] = useState<AgeAnswer | null>(prefill?.answer ?? null)
  const [code, setCode] = useState(prefill?.code ?? '')
  const [error, setError] = useState<string | null>(prefill?.error ?? null)
  const [busy, setBusy] = useState(false)
  const [step, setStep] = useState<Step>('question')
  // The 가계부 I am in decides the confirm texts (sole member: deleting / moving deletes it too).
  const [membership, setMembership] = useState<Membership>('loading')
  const soleMember = soleMemberOf(membership)

  useEffect(() => {
    let alive = true
    void loadMembership().then((next) => {
      if (alive) setMembership(next)
    })
    return () => {
      alive = false
    }
  }, [])

  const finish = async (result: AgeGateAction) => {
    if (result.ok) return // ageGate phase → ready; bootstrap loads the 가계부
    if ('deleted' in result) {
      await signOutDeletedAccount([CHILD_SIGNUP_BLOCKED_MESSAGE])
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
      current = await loadMembership()
      setMembership(current)
      setBusy(false)
    }
    if (current === 'none') {
      await claim()
      return
    }
    setStep('move')
  }

  const deleteAccount = async () => {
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
        <h1 className={styles.heading}>나이 확인</h1>
        <p className={styles.lead}>
          {email ? `${email} 계정으로 로그인했어요. ` : ''}처음 한 번만 물어봐요. 만 14세 미만은 보호자의 허락이 있어야 쓸 수 있어요.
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
          <button type="button" className={styles.textButton} onClick={() => setStep('confirm1')} disabled={busy}>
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
      {step === 'confirm1' && (
        <ConfirmDialog
          title="내 계정을 지울까요?"
          message={noCodeConfirmMessage(soleMember, membership !== 'none')}
          confirmLabel={NO_CODE_DELETE_LABEL}
          onConfirm={() => setStep('confirm2')}
          onCancel={() => setStep('question')}
        />
      )}
      {step === 'confirm2' && (
        <ConfirmDialog
          title="한 번 더 확인할게요"
          message="지운 계정은 되돌릴 수 없어요. 보호자에게 초대 코드를 받으면 다시 가입할 수 있어요."
          confirmLabel={NO_CODE_DELETE_LABEL}
          onConfirm={() => void deleteAccount()}
          onCancel={() => setStep('question')}
        />
      )}
    </div>
  )
}
