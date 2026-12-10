/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** API base override (LAN dev); default `/api` via the same-origin proxy. */
  readonly VITE_API_URL?: string
  /** SimpulseID wallet, linked from onboarding ("get a SimpulseID"). */
  readonly VITE_SIMPULSEID_URL?: string
}

interface ImportMeta {
  readonly env: ImportMetaEnv
}
