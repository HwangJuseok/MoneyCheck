/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_SUPABASE_URL?: string
  readonly VITE_SUPABASE_ANON_KEY?: string
  /** '1' shows "Apple로 계속하기" on the login screen. */
  readonly VITE_APPLE_SIGN_IN?: string
}

interface ImportMeta {
  readonly env: ImportMetaEnv
}
