import { actions } from '../data/appStore'

/** Opens the group management page of the settings sheet (GROUPS_PLAN §3). */
export function openGroupSettings(): void {
  actions().openSheet({ kind: 'settings', page: 'groups' })
}

/** Opens the 예산 관리 page of the settings sheet (group budgets are set there). */
export function openBudgetSettings(): void {
  actions().openSheet({ kind: 'settings', page: 'budget' })
}
