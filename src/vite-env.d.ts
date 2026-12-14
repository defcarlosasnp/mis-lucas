/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** URL del proyecto de Supabase (opcional: sin ella la app funciona solo en local). */
  readonly VITE_SUPABASE_URL?: string;
  /** Clave pública (anon / publishable) del proyecto de Supabase. */
  readonly VITE_SUPABASE_ANON_KEY?: string;
}
interface ImportMeta {
  readonly env: ImportMetaEnv;
}
