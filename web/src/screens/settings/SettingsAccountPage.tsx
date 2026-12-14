// 계정 및 가족 공유: signed-in user, household + members, invite code, join another household,
// leave, sign out, delete account. Demo mode shows everything disabled.

import { useEffect, useState } from 'react'
import { Baby, Copy, DoorOpen, House, LogOut, Ticket, TriangleAlert, UserCheck, UserX } from 'lucide-react'
import {
  ACCOUNT_DELETE_CONFIRM,
  ACCOUNT_DELETED_MESSAGE,
  AccountDeleteError,
  APPLE_MANUAL_UNLINK_MESSAGE,
  appleReturnUrl,
  browserSessionStorage,
  clearPendingDelete,
  isReopenRequested,
  currentAppleRefreshToken,
  forgetAppleRefreshToken,
  isAppleUser,
  isDeleteConfirmText,
  needsManualAppleUnlink,
  requestAccountDelete,
  startPendingDelete,
} from '../../data/accountDelete'
import { signOutDeletedAccount } from '../../data/accountCleanup'
import { ageGate, useAgeGate, useIsChild } from '../../data/ageGate'
import { actions, useApp } from '../../data/appStore'
import { currentSession, signInWithApple, signOut } from '../../data/auth'
import { aiConsent } from '../../data/consent'
import type { HouseholdMember } from '../../data/household'
import { loginScreenView, onboardingScreenView } from '../lazyScreens'
import { copyText } from './settingsDom'
import { SettingsConfirm, SettingsDialog, SettingsGroup, SettingsPageHeader, SettingsRow } from './SettingsUI'
import { formatInviteExpiry, isInviteExpired } from './settingsUtil'
import styles from './Settings.module.css'

const DEMO_NOTICE = '데모 모드에서는 사용할 수 없어요'
const CODE_LENGTH = 8

type Confirming = 'join' | 'leave' | 'logout' | 'graduate' | null

// The server deletes a household once its last member leaves it (or moves to another household).
const SOLE_MEMBER_LEAVE_WARNING = '혼자 남은 가계부라 나가면 가계부와 모든 내역이 서버에서 삭제되고 되돌릴 수 없어요.'
const SOLE_MEMBER_MOVE_WARNING = '지금 가계부에 혼자라 옮기면 이 가계부와 모든 내역이 서버에서 삭제되고 되돌릴 수 없어요.'
const DATA_STAYS_NOTE = '가계부와 내역은 남은 가족에게 그대로 남아요.'
const BACKUP_HINT = "필요하면 먼저 '데이터 백업'으로 내역을 저장해 두세요."
/** Shown instead of the normal confirm text when I am the only member. */
const SOLE_MEMBER_LEAVE_MESSAGE = `${SOLE_MEMBER_LEAVE_WARNING} ${BACKUP_HINT}`
const SOLE_MEMBER_MOVE_MESSAGE = `${SOLE_MEMBER_MOVE_WARNING} ${BACKUP_HINT}`
const SOLE_MEMBER_LEAVE_LABEL = '그래도 나가기'

/**
 * Deleting the account: explains what happens, asks for the typed confirmation and calls the server.
 * Apple users first re-authenticate with Apple (the page leaves and comes back with `?account-delete=1`,
 * see hooks/useAccountDeleteReturn.ts); `appleReturned` is true once that round trip is done.
 */
function AccountDeleteDialog({
  soleMember,
  hasHousehold,
  appleUser,
  appleReturned,
  userId,
  onClose,
}: {
  soleMember: boolean
  hasHousehold: boolean
  appleUser: boolean
  appleReturned: boolean
  userId: string | null
  onClose: () => void
}) {
  const [text, setText] = useState(appleReturned ? ACCOUNT_DELETE_CONFIRM : '')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  // Apple re-authentication could not start: allow deleting without the Apple token.
  const [appleSkipped, setAppleSkipped] = useState(false)
  const appleToken = appleReturned ? currentAppleRefreshToken() : null
  const needsAppleStep = appleUser && !appleReturned && !appleSkipped
  const canSubmit = isDeleteConfirmText(text) && !busy

  const close = () => {
    if (busy) return
    forgetAppleRefreshToken()
    onClose()
  }

  const startApple = async () => {
    if (!userId) return
    setBusy(true)
    setError(null)
    const storage = browserSessionStorage()
    startPendingDelete(storage, userId, Date.now())
    try {
      await signInWithApple(appleReturnUrl(window.location.origin))
      // The browser navigates to Apple; keep the dialog busy until then.
    } catch {
      clearPendingDelete(storage)
      setBusy(false)
      setAppleSkipped(true)
      setError(`Apple 확인을 시작하지 못했어요. 그래도 삭제할 수 있어요. ${APPLE_MANUAL_UNLINK_MESSAGE}`)
    }
  }

  const remove = async () => {
    setBusy(true)
    setError(null)
    try {
      const token = (await currentSession())?.access_token ?? null
      if (!token) throw new AccountDeleteError('로그인이 만료됐어요. 다시 로그인한 뒤 시도해 주세요.', 401, 'unauthorized')
      const result = await requestAccountDelete(token, appleUser ? appleToken : null)
      forgetAppleRefreshToken()
      clearPendingDelete(browserSessionStorage())
      const lines = [ACCOUNT_DELETED_MESSAGE]
      if (needsManualAppleUnlink(appleUser, result)) lines.push(APPLE_MANUAL_UNLINK_MESSAGE)
      // Same cleanup as logging out: this browser's 가계부 data goes, then the local session.
      // Even if supabase signOut fails, the stored session is removed so we are not left signed in.
      // The login screen shows ACCOUNT_DELETED_MESSAGE (+ the Apple unlink line).
      await signOutDeletedAccount(lines)
    } catch (err) {
      setBusy(false)
      setError(err instanceof AccountDeleteError ? err.message : '계정을 삭제하지 못했어요. 잠시 후 다시 시도해 주세요.')
    }
  }

  return (
    <SettingsDialog
      alert
      title="계정을 삭제할까요?"
      onClose={close}
      actions={
        <>
          <button type="button" className={styles.cancelButton} onClick={close} disabled={busy} data-autofocus>
            취소
          </button>
          {needsAppleStep ? (
            <button type="button" className={styles.destructiveButton} onClick={() => void startApple()} disabled={!canSubmit}>
              {busy ? '이동 중…' : 'Apple로 확인'}
            </button>
          ) : (
            <button type="button" className={styles.destructiveButton} onClick={() => void remove()} disabled={!canSubmit}>
              {busy ? '삭제 중…' : '계정 삭제'}
            </button>
          )}
        </>
      }
    >
      <ul className={styles.deleteList}>
        <li>내 계정과 로그인 정보가 지워져요.</li>
        {hasHousehold &&
          (soleMember ? (
            <li>이 가계부의 마지막 구성원이라 가계부와 모든 내역이 함께 지워져요.</li>
          ) : (
            <li>가계부와 내역은 남은 가족을 위해 그대로 남아요.</li>
          ))}
        <li>영수증 사진은 서버에 저장하지 않아요. 기기에 있는 사진은 그대로 남아요.</li>
        <li>삭제하면 되돌릴 수 없어요.</li>
      </ul>
      {needsAppleStep && <p className={styles.deleteNote}>Apple로 로그인한 계정이라 삭제하기 전에 Apple에서 한 번 더 확인해요.</p>}
      {appleUser && appleReturned && !appleToken && (
        <p className={styles.deleteNote}>Apple 확인을 마치지 못했어요. 그래도 삭제할 수 있어요. {APPLE_MANUAL_UNLINK_MESSAGE}</p>
      )}
      <label className={styles.deleteLabel}>
        계속하려면 &lsquo;{ACCOUNT_DELETE_CONFIRM}&rsquo;를 입력해 주세요.
        <input
          className={styles.input}
          value={text}
          placeholder={ACCOUNT_DELETE_CONFIRM}
          autoComplete="off"
          spellCheck={false}
          disabled={busy}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && canSubmit) void (needsAppleStep ? startApple() : remove())
          }}
        />
      </label>
      {error && (
        <p className={styles.deleteError} role="alert">
          {error}
        </p>
      )}
    </SettingsDialog>
  )
}

function initial(text: string): string {
  return text.trim().charAt(0).toUpperCase() || '?'
}

function memberName(member: HouseholdMember): string {
  return member.displayName ?? member.email ?? '이름 없음'
}

export function SettingsAccountPage({ onBack, onOpenChildren }: { onBack: () => void; onOpenChildren?: () => void }) {
  const demo = useApp((s) => s.mode === 'demo')
  // Child accounts (만 14세 미만) cannot invite, join another 가계부 or leave (docs/CHILD_CONSENT_PLAN.md N10).
  const child = useIsChild()
  // A child past the month they turned 14 may switch to a normal account (confirm_age_14_plus).
  const canSelfConfirm = useAgeGate((s) => s.status === 'child' && s.canSelfConfirm)
  const session = useApp((s) => s.session)
  const household = useApp((s) => s.household)
  const [code, setCode] = useState<string | null>(null)
  const [issuing, setIssuing] = useState(false)
  const [joinCode, setJoinCode] = useState('')
  const [confirming, setConfirming] = useState<Confirming>(null)
  const [busy, setBusy] = useState(false)
  const [openedAt] = useState(() => Date.now())
  // Back from Apple re-authentication (useAccountDeleteReturn): open the deletion confirm right away.
  const [deleting, setDeleting] = useState<'closed' | 'open' | 'appleReturned'>(() => (isReopenRequested() ? 'appleReturned' : 'closed'))

  // Keep the age status current while this page is open (canSelfConfirm changes on the 1st of a month).
  useEffect(() => {
    if (!demo) void ageGate.refresh()
  }, [demo])

  // Logging out / deleting the account leads to the login screen, leaving the 가계부 to the setup screen: both
  // are in their own chunk (screens/lazyScreens.ts), loaded while the confirm is up so the switch has no gap.
  useEffect(() => {
    if (confirming === 'logout' || deleting !== 'closed') void loginScreenView.preload()
    if (confirming === 'leave') void onboardingScreenView.preload()
  }, [confirming, deleting])

  const userId = session?.user.id?.toLowerCase() ?? null
  // Leaving (or joining another household, which also leaves this one) as the last member strands it.
  const soleMember = household != null && household.members.length <= 1
  const me = household?.members.find((m) => m.userId === userId)
  const meta = (session?.user.user_metadata ?? {}) as Record<string, unknown>
  const userName = demo
    ? '데모 사용자'
    : (typeof meta.full_name === 'string' && meta.full_name) || (typeof meta.name === 'string' && meta.name) || me?.displayName || '이름 없음'
  const userEmail = demo ? '로그인하지 않고 둘러보는 중' : (session?.user.email ?? me?.email ?? '')

  // Show the freshly issued code, or the household's current one while it is still valid.
  const expiresAt = household?.inviteExpiresAt ?? null
  const shownCode = code ?? (household?.inviteCode && !isInviteExpired(expiresAt, openedAt) ? household.inviteCode : null)
  const expiry = formatInviteExpiry(expiresAt)

  const issue = async () => {
    setIssuing(true)
    const next = await actions().createInviteCode()
    setIssuing(false)
    if (next) setCode(next)
  }

  const copy = async () => {
    if (!shownCode) return
    const ok = await copyText(shownCode)
    actions().showToast(ok ? '초대 코드를 복사했어요' : '복사하지 못했어요. 코드를 직접 적어 주세요.', ok ? 'info' : 'error')
  }

  const run = async (what: Exclude<Confirming, null>) => {
    setBusy(true)
    try {
      if (what === 'join') {
        const ok = await actions().joinHousehold(joinCode)
        if (ok) {
          setJoinCode('')
          setCode(null)
          actions().showToast('새 가계부에 참여했어요')
        }
      } else if (what === 'leave') {
        await actions().leaveHousehold()
      } else if (what === 'graduate') {
        const result = await ageGate.confirmAdult()
        if (!result.ok) throw new Error('message' in result ? result.message : '지금은 확인할 수 없어요. 잠시 후 다시 시도해 주세요.')
        await Promise.all([ageGate.refresh(), aiConsent.refresh()])
        actions().showToast('일반 계정으로 바뀌었어요')
      } else {
        await signOut()
      }
    } catch (error) {
      actions().showToast(error instanceof Error ? error.message : String(error), 'error')
    } finally {
      setBusy(false)
      setConfirming(null)
    }
  }

  return (
    <>
      <SettingsPageHeader title="계정 및 가족 공유" onBack={onBack} />
      {demo && (
        <p className={styles.notice} role="note">
          <TriangleAlert size={16} aria-hidden="true" />
          {DEMO_NOTICE}
        </p>
      )}

      <SettingsGroup title="내 계정">
        <SettingsRow leading={<span className={styles.avatar}>{initial(userName)}</span>} title={userName} subtitle={userEmail} />
      </SettingsGroup>

      {household && (
        <SettingsGroup title="가계부" footer="같은 가계부의 가족은 내역을 함께 보고 고칠 수 있어요.">
          <SettingsRow icon={House} title={household.name} value={household.role === 'owner' ? '소유자' : '구성원'} />
          <ul className={styles.list} aria-label="구성원">
            {household.members.map((m) => (
              <li key={m.userId || memberName(m)}>
                <SettingsRow
                  leading={<span className={`${styles.avatar} ${styles.avatarMuted}`}>{initial(memberName(m))}</span>}
                  title={`${memberName(m)}${m.userId && m.userId === userId ? ' (나)' : ''}`}
                  subtitle={m.email ?? undefined}
                  trailing={
                    <span className={`${styles.roleChip} ${m.role === 'owner' ? styles.roleOwner : ''}`}>
                      {m.role === 'owner' ? '소유자' : '구성원'}
                    </span>
                  }
                />
              </li>
            ))}
          </ul>
        </SettingsGroup>
      )}

      {child && canSelfConfirm && !demo && (
        <SettingsGroup footer="만 14세가 지나면 보호자 동의 없이 직접 쓸 수 있어요.">
          <SettingsRow
            icon={UserCheck}
            title="만 14세가 됐어요"
            subtitle="직접 확인하면 일반 계정으로 바뀌어요."
            onClick={() => setConfirming('graduate')}
          />
        </SettingsGroup>
      )}

      {!child && !demo && household && onOpenChildren && (
        <SettingsGroup footer="만 14세 미만 자녀는 보호자가 동의한 뒤 자녀 초대 코드로 가입해요.">
          <SettingsRow icon={Baby} title="자녀 계정" onClick={onOpenChildren} />
        </SettingsGroup>
      )}

      {!child && (
      <SettingsGroup
        title="가족 초대"
        padded
        footer={demo ? DEMO_NOTICE : '초대 코드를 가족에게 보내 주세요. 코드는 7일 동안 쓸 수 있고, 새로 발급하면 이전 코드는 쓸 수 없어요.'}
      >
        {shownCode && (
          <>
            <div className={styles.code} aria-label={`초대 코드 ${shownCode.split('').join(' ')}`}>
              {shownCode}
            </div>
            {expiry && <span className={styles.periodText} style={{ textAlign: 'center' }}>{expiry}</span>}
          </>
        )}
        <div className={styles.buttonRow}>
          {shownCode && (
            <button type="button" className={styles.smallButton} style={{ minHeight: 44 }} onClick={copy} disabled={demo}>
              <Copy size={15} style={{ verticalAlign: '-2px', marginRight: 4 }} aria-hidden="true" />
              복사
            </button>
          )}
          <button type="button" className={styles.primaryButton} onClick={issue} disabled={demo || issuing}>
            <Ticket size={17} style={{ verticalAlign: '-3px', marginRight: 6 }} aria-hidden="true" />
            {issuing ? '발급 중…' : shownCode ? '새 코드 발급' : '초대 코드 발급'}
          </button>
        </div>
      </SettingsGroup>
      )}

      {!child && (
      <SettingsGroup
        title="초대 코드로 다른 가계부에 참여"
        padded
        footer={
          demo
            ? DEMO_NOTICE
            : household == null
              ? '참여하면 지금 가계부를 떠나 다른 가계부로 옮겨요.'
              : `참여하면 지금 가계부를 떠나 다른 가계부로 옮겨요. ${soleMember ? SOLE_MEMBER_MOVE_WARNING : DATA_STAYS_NOTE}`
        }
      >
        <div className={styles.inputRow}>
          <input
            className={`${styles.input} ${styles.codeInput}`}
            value={joinCode}
            placeholder="초대 코드 8자리"
            aria-label="초대 코드"
            autoComplete="off"
            autoCapitalize="characters"
            spellCheck={false}
            disabled={demo}
            onChange={(e) => setJoinCode(e.target.value.toUpperCase().replace(/[^0-9A-Z]/g, '').slice(0, CODE_LENGTH))}
          />
          <button
            type="button"
            className={styles.smallButton}
            style={{ minHeight: 44 }}
            disabled={demo || joinCode.length !== CODE_LENGTH}
            onClick={() => setConfirming('join')}
          >
            참여
          </button>
        </div>
      </SettingsGroup>
      )}

      <SettingsGroup footer={demo ? DEMO_NOTICE : undefined}>
        {!child && (
          <SettingsRow icon={DoorOpen} title="가계부 나가기" danger chevron={false} disabled={demo} onClick={() => setConfirming('leave')} />
        )}
        <SettingsRow icon={LogOut} title="로그아웃" chevron={false} disabled={demo} onClick={() => setConfirming('logout')} />
      </SettingsGroup>

      <SettingsGroup footer={demo ? DEMO_NOTICE : '계정과 로그인 정보를 지워요. 마지막 구성원이면 가계부도 함께 지워져요.'}>
        <SettingsRow icon={UserX} title="계정 삭제" danger chevron={false} disabled={demo || !session} onClick={() => setDeleting('open')} />
      </SettingsGroup>

      {confirming === 'join' && (
        <SettingsConfirm
          title="다른 가계부에 참여할까요?"
          message={soleMember ? SOLE_MEMBER_MOVE_MESSAGE : `이 가계부를 떠나 다른 가계부로 옮겨요. ${DATA_STAYS_NOTE}`}
          confirmLabel={busy ? '참여 중…' : soleMember ? SOLE_MEMBER_LEAVE_LABEL : '참여'}
          destructive={soleMember}
          busy={busy}
          onConfirm={() => void run('join')}
          onCancel={() => !busy && setConfirming(null)}
        />
      )}
      {confirming === 'leave' && (
        <SettingsConfirm
          title="가계부에서 나갈까요?"
          message={
            soleMember
              ? SOLE_MEMBER_LEAVE_MESSAGE
              : `나가면 이 가계부의 내역을 볼 수 없어요. ${DATA_STAYS_NOTE} 다시 함께 쓰려면 가족에게 초대 코드를 받아야 해요.`
          }
          confirmLabel={busy ? '나가는 중…' : soleMember ? SOLE_MEMBER_LEAVE_LABEL : '나가기'}
          destructive
          busy={busy}
          onConfirm={() => void run('leave')}
          onCancel={() => !busy && setConfirming(null)}
        />
      )}
      {deleting !== 'closed' && !demo && (
        <AccountDeleteDialog
          soleMember={soleMember}
          hasHousehold={household != null}
          appleUser={isAppleUser(session)}
          appleReturned={deleting === 'appleReturned'}
          userId={userId}
          onClose={() => setDeleting('closed')}
        />
      )}
      {confirming === 'graduate' && (
        <SettingsConfirm
          title="일반 계정으로 바꿀까요?"
          message="만 14세 이상이 맞으면 확인을 눌러 주세요. 바꾸면 보호자의 자녀 계정 목록에서 빠지고, 가계부와 내역은 그대로 남아요. 되돌릴 수 없어요."
          confirmLabel={busy ? '확인 중…' : '만 14세 이상이에요'}
          destructive={false}
          busy={busy}
          onConfirm={() => void run('graduate')}
          onCancel={() => !busy && setConfirming(null)}
        />
      )}
      {confirming === 'logout' && (
        <SettingsConfirm
          title="로그아웃할까요?"
          message="이 브라우저에 저장된 가계부 내역도 지워져요. 서버에는 그대로 남아 있어요."
          confirmLabel={busy ? '로그아웃 중…' : '로그아웃'}
          busy={busy}
          onConfirm={() => void run('logout')}
          onCancel={() => !busy && setConfirming(null)}
        />
      )}
    </>
  )
}
