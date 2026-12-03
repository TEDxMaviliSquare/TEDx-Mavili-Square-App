/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_SUPABASE_URL?: string;
  readonly VITE_SUPABASE_ANON_KEY?: string;
  readonly VITE_EVENT_DATE?: string;
  readonly VITE_ENABLE_PUSH?: string;
  readonly VITE_TICKETS_LIVE?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}

