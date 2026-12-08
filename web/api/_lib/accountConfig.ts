// Account deletion policy (user decision, see DECISIONS.md): the leaver alone is removed; a shared
// household is kept for the remaining family (ownership moves on); the last member's deletion removes
// the household and everything in it. Passed to mc_delete_account_data (supabase/migrations/0004).

/** true would delete the whole household when its owner leaves, even with other members left. */
export const OWNER_DELETES_HOUSEHOLD = false

/** true would also delete rows the leaver created in a household that is kept. */
export const DELETE_CREATED_ROWS = false

/** The text the user types to confirm (compared after trim). */
export const DELETE_CONFIRM_PHRASE = '계정 삭제'
