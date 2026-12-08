// Public legal pages served by the SPA itself (vercel.json rewrites every non-API path to index.html).
// main.tsx checks the path before booting the app, so these pages never start auth / sync.

export type LegalRoute = 'privacy' | 'terms'

export const LEGAL_PATHS: Record<LegalRoute, string> = {
  privacy: '/privacy',
  terms: '/terms',
}

/** '/privacy', '/privacy/', '/Terms//' → the legal page; anything else → null (the normal app). */
export function legalRouteFor(pathname: string): LegalRoute | null {
  const path = pathname.replace(/\/+$/, '').toLowerCase()
  if (path === LEGAL_PATHS.privacy) return 'privacy'
  if (path === LEGAL_PATHS.terms) return 'terms'
  return null
}
