// Dev-only style preview, served by the Vite dev server at /style-preview.html?screen=<name>.
// Not part of the production build: `vite build` bundles only index.html (no extra rollup inputs), and nothing in
// the app imports this file.
//
// Renders real components that are hard to reach in the demo: the screens that need a signed-in session
// (age check, suspension, 가계부 연결, splash error) and a few overlays, with the store state stubbed here
// (the components themselves are untouched). Used by scripts/shots-redesign.mjs (SHOTS_SET=auth / overlays / ocr).
//
// Nothing here signs in or calls the server on purpose. AgeGateScreen / AgeSuspendedScreen still look up the
// 가계부 on mount (my_household); with the server configured that request goes out and fails without a session
// (the screenshot script blocks every non-localhost request anyway). Buttons are not meant to be pressed.

import { StrictMode, useEffect, type ReactNode } from 'react'
import { createRoot } from 'react-dom/client'
import '../index.css'
import { setDeletedNotice } from '../data/accountDelete'
import { accountDeletedNotice, ageGate, CODE_MISMATCH_MESSAGE } from '../data/ageGate'
import { actions, appStore } from '../data/appStore'
import type { Session } from '../data/auth'
import { ConfirmDialog } from '../components/ConfirmDialog'
import { Toasts } from '../components/Toasts'
import { useThemeEffect } from '../hooks/useThemeEffect'
import { AgeGateScreen } from '../screens/AgeGateScreen'
import { AgeSuspendedScreen } from '../screens/AgeSuspendedScreen'
import { AiConsentDialog } from '../screens/AiConsentDialog'
import { LoginScreen } from '../screens/LoginScreen'
import { Onboarding } from '../screens/Onboarding'
import { Splash } from '../screens/Splash'

const SAMPLE_EMAIL = 'user@example.com'

function signedInAs(email: string): void {
  appStore.setState({ auth: 'signedIn', session: { user: { email } } as unknown as Session })
}

/** Splash error state: first 가계부 lookup failed (useStartupFailed); retries do nothing here. */
function startupFailed(status: 'error' | 'offline'): void {
  signedInAs(SAMPLE_EMAIL)
  appStore.setState({
    householdChecked: false,
    household: null,
    status,
    error: status === 'error' ? 'Failed to fetch' : null,
    loadHousehold: async () => {},
  })
}

const noop = () => {}

interface PreviewScreen {
  title: string
  /** Store stubs, run once before the first render. */
  setup?: () => void
  render: () => ReactNode
}

const SCREENS: Record<string, PreviewScreen> = {
  'login-deleted': {
    title: '로그인 블록 + 계정 삭제 안내',
    setup: () => setDeletedNotice(accountDeletedNotice('blocked')),
    render: () => <LoginScreen />,
  },
  'login-deleted-expired': {
    title: '로그인 블록 + 7일 경과 삭제 안내',
    setup: () => setDeletedNotice(accountDeletedNotice('expired')),
    render: () => <LoginScreen />,
  },
  'age-gate': {
    title: '나이 확인 (AgeGateScreen)',
    setup: () => signedInAs(SAMPLE_EMAIL),
    render: () => <AgeGateScreen />,
  },
  'age-gate-child': {
    title: '나이 확인 — 만 14세 미만 + 코드 오류',
    setup: () => {
      signedInAs(SAMPLE_EMAIL)
      ageGate.store.setState({ prefill: { answer: 'child', code: 'ABCD123456', error: CODE_MISMATCH_MESSAGE } })
    },
    render: () => <AgeGateScreen />,
  },
  'age-suspended': {
    title: '정지 화면 (AgeSuspendedScreen)',
    setup: () => {
      signedInAs(SAMPLE_EMAIL)
      ageGate.store.setState({ suspension: { deleteAfter: null, daysLeft: 6 } })
    },
    render: () => <AgeSuspendedScreen />,
  },
  'age-suspended-code': {
    title: '정지 화면 — 보호자 초대 코드 입력',
    setup: () => {
      signedInAs(SAMPLE_EMAIL)
      ageGate.store.setState({
        suspension: { deleteAfter: null, daysLeft: 6 },
        prefill: { answer: 'child', code: 'ABCD123456', error: CODE_MISMATCH_MESSAGE },
      })
    },
    render: () => <AgeSuspendedScreen />,
  },
  onboarding: {
    title: '가계부 연결 (Onboarding)',
    setup: () => signedInAs(SAMPLE_EMAIL),
    render: () => <Onboarding />,
  },
  'onboarding-child': {
    title: '가계부 연결 — 자녀 계정',
    setup: () => {
      signedInAs(SAMPLE_EMAIL)
      ageGate.store.setState({ status: 'child' })
    },
    render: () => <Onboarding />,
  },
  'splash-error': {
    title: '시작 화면 — 불러오기 실패',
    setup: () => startupFailed('error'),
    render: () => <Splash />,
  },
  'splash-offline': {
    title: '시작 화면 — 오프라인',
    setup: () => startupFailed('offline'),
    render: () => <Splash />,
  },
  confirm: {
    title: '확인 대화상자 (삭제)',
    render: () => (
      <ConfirmDialog title="이 내역을 삭제할까요?" message="삭제한 내역은 되돌릴 수 없어요." onConfirm={noop} onCancel={noop} />
    ),
  },
  'confirm-primary': {
    title: '확인 대화상자 (일반)',
    render: () => (
      <ConfirmDialog
        title="데이터를 복원할까요?"
        message="백업 파일의 내역을 현재 가계부에 합쳐요(지금 있는 내역은 지우지 않아요)."
        confirmLabel="합치기"
        destructive={false}
        onConfirm={noop}
        onCancel={noop}
      />
    ),
  },
  'ai-consent': {
    title: 'AI 영수증 인식 동의 (AiConsentDialog)',
    render: () => <AiConsentDialog onChoose={noop} />,
  },
  toast: {
    title: '토스트 (안내 + 오류)',
    setup: () => {
      actions().showToast('3건을 추가했어요.', 'info')
      actions().showToast('저장하지 못했어요. 네트워크를 확인해 주세요.', 'error')
    },
    render: () => null,
  },
}

export function PreviewIndex() {
  return (
    <main style={{ padding: 24, maxWidth: 560 }}>
      <h1 style={{ fontSize: 20 }}>Style preview (dev only)</h1>
      <ul>
        {Object.entries(SCREENS).map(([key, screen]) => (
          <li key={key}>
            <a href={`?screen=${key}`}>{key}</a> — {screen.title}
          </li>
        ))}
      </ul>
    </main>
  )
}

export function Preview({ name }: { name: string | null }) {
  useThemeEffect()
  useEffect(() => {
    document.documentElement.dataset.previewReady = name ?? 'index'
  }, [name])
  const screen = name ? SCREENS[name] : undefined
  if (name && !screen) return <p role="alert">Unknown screen: {name}</p>
  return (
    <>
      {screen ? screen.render() : <PreviewIndex />}
      <Toasts />
    </>
  )
}

const name = new URLSearchParams(window.location.search).get('screen')
SCREENS[name ?? '']?.setup?.()
document.title = `Style preview — ${name ?? 'index'}`

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <Preview name={name} />
  </StrictMode>,
)
