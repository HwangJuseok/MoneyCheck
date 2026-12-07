import { actions } from '../data/appStore'

/** Opens the group management page of the settings sheet (GROUPS_PLAN §3). */
export function openGroupSettings(): void {
  actions().openSheet({ kind: 'settings', page: 'groups' })
}
