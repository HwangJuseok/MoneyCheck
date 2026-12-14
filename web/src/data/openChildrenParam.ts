// ?open=children (the iOS app links guardians to https://mnck.vercel.app/?open=children).
// Kept apart from ./children so the main screen (hooks/useOpenChildrenParam.ts) does not load the children API.

export const OPEN_PARAM = 'open'
export const OPEN_CHILDREN_VALUE = 'children'

export function hasOpenChildrenParam(search: string): boolean {
  return new URLSearchParams(search).get(OPEN_PARAM) === OPEN_CHILDREN_VALUE
}

/** Same URL without `open` (other query params and the hash are kept). */
export function stripOpenParam(href: string): string {
  const url = new URL(href)
  url.searchParams.delete(OPEN_PARAM)
  return url.toString()
}
