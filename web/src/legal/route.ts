// Public legal / help pages served by the SPA itself (vercel.json rewrites every path except /api/, /fonts/ and /assets/ to index.html).
// main.tsx checks the path before booting the app, so these pages never start auth / sync.

export type LegalRoute = 'privacy' | 'terms' | 'support'

export const LEGAL_PATHS: Record<LegalRoute, string> = {
  privacy: '/privacy',
  terms: '/terms',
  support: '/support',
}

/** '/privacy', '/privacy/', '/Terms//', '/support' → that page; anything else → null (the normal app). */
export function legalRouteFor(pathname: string): LegalRoute | null {
  const path = pathname.replace(/\/+$/, '').toLowerCase()
  if (path === LEGAL_PATHS.privacy) return 'privacy'
  if (path === LEGAL_PATHS.terms) return 'terms'
  if (path === LEGAL_PATHS.support) return 'support'
  return null
}

/** Public page opened from the guardian consent e-mail (`?token=…`); also rendered without the app. */
export const GUARDIAN_CONFIRM_PATH = '/guardian-confirm'

/** '/guardian-confirm', '/guardian-confirm/', '/Guardian-Confirm' → true; anything else → false. */
export function isGuardianConfirmPath(pathname: string): boolean {
  return pathname.replace(/\/+$/, '').toLowerCase() === GUARDIAN_CONFIRM_PATH
}
