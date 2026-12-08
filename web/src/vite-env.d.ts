/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_SUPABASE_URL?: string
  readonly VITE_SUPABASE_ANON_KEY?: string
  /** '1' shows "Apple로 계속하기" on the login screen. */
  readonly VITE_APPLE_SIGN_IN?: string
  /** '1' shows 설정 → 요금제 and the AI-limit upgrade notice (docs/SUBSCRIPTION_PLAN.md §1-5). */
  readonly VITE_PAYMENTS_ENABLED?: string
}

interface ImportMeta {
  readonly env: ImportMetaEnv
}
