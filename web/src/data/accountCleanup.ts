// Local cleanup after the server deleted this account (account deletion, or a child sign-up without a
// guardian invite): the login-screen notice, this browser's 가계부 data and the stored session go.

import { setDeletedNotice, dropLocalAuthSession } from './accountDelete'
import { ageGate } from './ageGate'
import { actions } from './appStore'
import { signOut } from './auth'
import { aiConsent } from './consent'
import { browserStorage } from './storage'
import { AUTH_STORAGE_KEY } from './supabase'

/** Never throws. Even if supabase signOut fails, the stored session is removed so we are not left signed in. */
export async function signOutDeletedAccount(noticeLines: string[]): Promise<void> {
  setDeletedNotice(noticeLines)
  await dropLocalAuthSession(signOut, browserStorage(), AUTH_STORAGE_KEY)
  const state = actions()
  state.setSession(null)
  state.reset()
  aiConsent.setUser(null)
  ageGate.setUser(null)
}
