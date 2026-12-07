import type { Session } from '@supabase/supabase-js'
import { getSupabase } from './supabase'

export type { Session }

/** Starts Google sign-in (PKCE). The browser navigates away; the session arrives via onSessionChange. */
export async function signInWithGoogle(): Promise<void> {
  const { error } = await getSupabase().auth.signInWithOAuth({
    provider: 'google',
    // Trailing slash: Supabase's redirect allow-list matches patterns like http://localhost:5173/**.
    options: { redirectTo: `${window.location.origin}/` },
  })
  if (error) throw new Error(`로그인을 시작하지 못했어요: ${error.message}`)
}

/**
 * 이 브라우저에서만 로그아웃합니다.
 * 기본값(scope: 'global')은 이 계정의 모든 기기 로그인을 서버에서 취소해서, 다른 PC·휴대폰·홈 화면 앱이
 * 다음 토큰 갱신(최대 1시간 뒤) 때 로그인 화면으로 돌아가는 문제가 있었습니다.
 */
export async function signOut(): Promise<void> {
  const { error } = await getSupabase().auth.signOut({ scope: 'local' })
  if (error) throw new Error(`로그아웃하지 못했어요: ${error.message}`)
}

export async function currentSession(): Promise<Session | null> {
  const { data } = await getSupabase().auth.getSession()
  return data.session
}

/**
 * Subscribes to session changes (initial session included). Returns an unsubscribe function.
 * The callback runs outside the auth lock (deferred) so it may call other supabase APIs.
 */
export function onSessionChange(callback: (session: Session | null) => void): () => void {
  const { data } = getSupabase().auth.onAuthStateChange((_event, session) => {
    setTimeout(() => callback(session), 0)
  })
  return () => data.subscription.unsubscribe()
}
