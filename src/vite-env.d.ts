/// <reference types="vite/client" />

interface ImportMetaEnv {
    readonly VITE_SUPABASE_URL: string
    readonly VITE_SUPABASE_PUBLISHABLE_KEY: string
    readonly VITE_TMDB_IMAGE_BASE_URL: string
    readonly VITE_ADMIN_EMAIL: string
}

interface ImportMeta {
    readonly env: ImportMetaEnv
}

/** Replaced at build time: see `define` in vite.config.ts. */
declare const __BUILD__: { commit: string; runId: string; repository: string; builtAt: string }
