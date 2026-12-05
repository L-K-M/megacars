// Opt-in CORS for the public API, for native builds pointed at this server
// with VITE_SERVER_ORIGIN: the desktop app's pages come from app://megacars
// and the Android app's from https://localhost, so their /api requests are
// cross-origin. CORS_ORIGINS lists the origins to allow, comma separated.
// Unset (the default), the server sends no CORS headers at all: the web game
// is same-origin and needs none.

/** CORS_ORIGINS ("app://megacars, https://localhost") as a set of origins. */
export function parseCorsOrigins(value: string | undefined): ReadonlySet<string> {
  return new Set((value ?? '').split(',').map((s) => s.trim().replace(/\/+$/, '')).filter(Boolean));
}

/**
 * The CORS response headers for a request, or null when it gets none. Only
 * an allowed origin, only the public /api/ endpoints (not /api/stats, which
 * takes the admin token), and only GET, HEAD and POST with a content-type
 * header: deleting tracks (DELETE with a token) stays same-origin.
 */
export function corsHeaders(
  allowed: ReadonlySet<string>,
  origin: string | undefined,
  pathname: string,
): Record<string, string> | null {
  if (!origin || !allowed.has(origin)) return null;
  if (!pathname.startsWith('/api/')) return null;
  if (pathname === '/api/stats' || pathname.startsWith('/api/stats/')) return null;
  return {
    'access-control-allow-origin': origin,
    'access-control-allow-methods': 'GET, HEAD, POST',
    'access-control-allow-headers': 'content-type',
    'access-control-max-age': '600',
    vary: 'origin',
  };
}
