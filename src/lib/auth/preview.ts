/** Server-only OAuth preview configuration. Never import from browser code. */
export const PREVIEW_CLIENT_ID = "grok_preview";

// Inject a rotated preview credential into the server process. There is no
// hardcoded fallback; federation stays unconfigured when this value is absent.
export const PREVIEW_CLIENT_SECRET =
  process.env.GROK_PREVIEW_CLIENT_SECRET?.trim() || undefined;

/** The public broker issuer and permitted preview callback hosts. */
export const GROK_ISSUER_DEFAULT = "https://auth.grok.me";
export const PREVIEW_ALLOWED_HOSTS = ["*.grok-sandbox.com"] as const;
