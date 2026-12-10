// Household RPC wrappers (contract §3). Writes to households / household_members go through RPC only.

import { getSupabase } from './supabase'

export interface HouseholdMember {
  userId: string
  displayName: string | null
  email: string | null
  role: 'owner' | 'member'
}

export interface Household {
  id: string
  name: string
  role: 'owner' | 'member'
  inviteCode: string | null
  /** Display only (contract §5: plain JSON date string). */
  inviteExpiresAt: string | null
  members: HouseholdMember[]
}

const ERROR_MESSAGES: Record<string, string> = {
  invalid_code: '초대 코드가 올바르지 않아요. 코드를 다시 확인해 주세요.',
  expired_code: '초대 코드가 만료되었어요. 가족에게 새 코드를 받아 주세요.',
  already_member: '이미 가계부에 참여하고 있어요.',
  not_member: '가계부에 참여한 뒤에 할 수 있어요.',
  not_authenticated: '로그인이 필요해요.',
  guardian_has_children:
    '자녀 계정이 연결되어 있어서 할 수 없어요. 먼저 설정 → 계정 및 가족 공유 → 자녀 계정에서 동의를 철회해 주세요.',
  child_not_allowed: '자녀 계정에서는 할 수 없어요. 보호자에게 물어봐 주세요.',
  age_check_required: '나이 확인이 필요해요. 앱을 다시 열어 만 14세 이상인지 확인해 주세요.',
  // 0008: the 7-day age suspension refuses 가계부 RPCs.
  age_suspended: '나이 확인이 끝날 때까지 가계부를 쓸 수 없어요. 앱을 다시 열어 확인해 주세요.',
}

/** Maps an RPC error (Postgres `raise exception '<code>'`) to a Korean message. */
export function householdErrorMessage(error: unknown): string {
  const text =
    error && typeof error === 'object' && 'message' in error ? String((error as { message: unknown }).message) : String(error)
  for (const [code, message] of Object.entries(ERROR_MESSAGES)) {
    if (text.includes(code)) return message
  }
  return `요청을 처리하지 못했어요. 잠시 후 다시 시도해 주세요. (${text})`
}

export class HouseholdError extends Error {
  constructor(cause: unknown) {
    super(householdErrorMessage(cause))
    this.name = 'HouseholdError'
  }
}

function str(value: unknown): string | null {
  return typeof value === 'string' && value.length > 0 ? value : null
}

function role(value: unknown): 'owner' | 'member' {
  return value === 'owner' ? 'owner' : 'member'
}

/** Parses the my_household() JSON shape. Returns null for null / malformed input. */
export function parseHousehold(json: unknown): Household | null {
  if (!json || typeof json !== 'object') return null
  const o = json as Record<string, unknown>
  const id = str(o.id)
  if (!id) return null
  const members = Array.isArray(o.members) ? o.members : []
  return {
    id: id.toLowerCase(),
    name: str(o.name) ?? '우리 가계부',
    role: role(o.role),
    inviteCode: str(o.invite_code),
    inviteExpiresAt: str(o.invite_expires_at),
    members: members
      .filter((m): m is Record<string, unknown> => !!m && typeof m === 'object')
      .map((m) => ({
        userId: (str(m.user_id) ?? '').toLowerCase(),
        displayName: str(m.display_name),
        email: str(m.email),
        role: role(m.role),
      })),
  }
}

async function call<T>(fn: string, args?: Record<string, unknown>): Promise<T> {
  const { data, error } = await getSupabase().rpc(fn, args)
  if (error) throw new HouseholdError(error)
  return data as T
}

export async function myHousehold(): Promise<Household | null> {
  return parseHousehold(await call<unknown>('my_household'))
}

export async function createHousehold(name: string): Promise<Household> {
  const household = parseHousehold(await call<unknown>('create_household', { p_name: name }))
  if (!household) throw new HouseholdError('empty_response')
  return household
}

export async function createInviteCode(): Promise<string> {
  return call<string>('create_invite_code')
}

export async function joinHousehold(code: string): Promise<Household> {
  const household = parseHousehold(await call<unknown>('join_household', { p_code: code.trim().toUpperCase() }))
  if (!household) throw new HouseholdError('empty_response')
  return household
}

export async function leaveHousehold(): Promise<void> {
  await call<null>('leave_household')
}
