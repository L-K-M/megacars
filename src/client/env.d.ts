// Vite statically replaces VITE_-prefixed env variables at build time.

interface ImportMetaEnv {
  /** '1' in native builds (`npm run build:native`). */
  readonly VITE_NATIVE?: string;
  /** Game server origin for native builds, e.g. 'https://example.org'. */
  readonly VITE_SERVER_ORIGIN?: string;
}
