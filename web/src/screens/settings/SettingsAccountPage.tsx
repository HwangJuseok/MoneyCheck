// 계정 및 가족 공유: signed-in user, household + members, invite code, join another household,
// leave, sign out. Demo mode shows everything disabled.

import { useState } from 'react'
import { Copy, DoorOpen, House, LogOut, Ticket, TriangleAlert } from 'lucide-react'
import { actions, useApp } from '../../data/appStore'
import { signOut } from '../../data/auth'
import type { HouseholdMember } from '../../data/household'
import { copyText } from './settingsDom'
import { SettingsConfirm, SettingsGroup, SettingsPageHeader, SettingsRow } from './SettingsUI'
import { formatInviteExpiry, isInviteExpired } from './settingsUtil'
import styles from './Settings.module.css'

const DEMO_NOTICE = '데모 모드에서는 사용할 수 없어요'
const CODE_LENGTH = 8

type Confirming = 'join' | 'leave' | 'logout' | null

/** Shown instead of the normal confirm text when I am the only member (nobody can invite me back). */
const SOLE_MEMBER_LEAVE_MESSAGE =
  "가계부에 다른 구성원이 없어요. 나가면 이 가계부에 다시 들어올 방법이 없어요. 필요하면 먼저 '데이터 백업'으로 내역을 저장해 두세요."
const SOLE_MEMBER_LEAVE_LABEL = '그래도 나가기'

function initial(text: string): string {
  return text.trim().charAt(0).toUpperCase() || '?'
}

function memberName(member: HouseholdMember): string {
  return member.displayName ?? member.email ?? '이름 없음'
}

export function SettingsAccountPage({ onBack }: { onBack: () => void }) {
  const demo = useApp((s) => s.mode === 'demo')
  const session = useApp((s) => s.session)
  const household = useApp((s) => s.household)
  const [code, setCode] = useState<string | null>(null)
  const [issuing, setIssuing] = useState(false)
  const [joinCode, setJoinCode] = useState('')
  const [confirming, setConfirming] = useState<Confirming>(null)
  const [busy, setBusy] = useState(false)
  const [openedAt] = useState(() => Date.now())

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

      <SettingsGroup
        title="초대 코드로 다른 가계부에 참여"
        padded
        footer={demo ? DEMO_NOTICE : '참여하면 지금 가계부를 떠나 다른 가계부로 옮겨요. 이 가계부의 내역은 그대로 남아요.'}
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

      <SettingsGroup footer={demo ? DEMO_NOTICE : undefined}>
        <SettingsRow icon={DoorOpen} title="가계부 나가기" danger chevron={false} disabled={demo} onClick={() => setConfirming('leave')} />
        <SettingsRow icon={LogOut} title="로그아웃" chevron={false} disabled={demo} onClick={() => setConfirming('logout')} />
      </SettingsGroup>

      {confirming === 'join' && (
        <SettingsConfirm
          title="다른 가계부에 참여할까요?"
          message={soleMember ? SOLE_MEMBER_LEAVE_MESSAGE : '이 가계부를 떠나 다른 가계부로 옮겨요.'}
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
              : '나가면 이 가계부의 내역을 볼 수 없어요. 다시 함께 쓰려면 가족에게 초대 코드를 받아야 해요.'
          }
          confirmLabel={busy ? '나가는 중…' : soleMember ? SOLE_MEMBER_LEAVE_LABEL : '나가기'}
          destructive
          busy={busy}
          onConfirm={() => void run('leave')}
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
