/* Content-Security-Policy. Scripts only from this origin with the per-request nonce ('strict-dynamic' lets Next's
   nonced loader pull its chunks). Supabase is the only other origin: API calls, Realtime (wss) and signed photo URLs.
   Development needs 'unsafe-eval' (React debugging) and inline styles (hot reload); production does not. */
export function buildCsp(o: { nonce: string; dev: boolean; https: boolean; supabaseUrl?: string | undefined }): string {
  let supa = '';
  let supaWs = '';
  try {
    if (o.supabaseUrl) {
      const u = new URL(o.supabaseUrl);
      if (u.protocol === 'https:' || u.protocol === 'http:') { supa = u.origin; supaWs = `${u.protocol === 'https:' ? 'wss' : 'ws'}://${u.host}`; }
    }
  } catch { /* not configured */ }
  const directives: Record<string, string[]> = {
    'default-src': ["'self'"],
    'script-src': ["'self'", `'nonce-${o.nonce}'`, "'strict-dynamic'", ...(o.dev ? ["'unsafe-eval'"] : [])],
    'style-src': o.dev ? ["'self'", "'unsafe-inline'"] : ["'self'", `'nonce-${o.nonce}'`],
    'img-src': ["'self'", 'data:', 'blob:', supa].filter(Boolean),
    'media-src': ["'self'", 'blob:', supa].filter(Boolean),
    'font-src': ["'self'"],
    'connect-src': ["'self'", supa, supaWs, ...(o.dev ? ['ws:'] : [])].filter(Boolean),
    'manifest-src': ["'self'"],
    'worker-src': ["'self'", 'blob:'],
    'object-src': ["'none'"],
    'base-uri': ["'self'"],
    'form-action': ["'self'"],
    'frame-ancestors': ["'none'"],
  };
  const parts = Object.entries(directives).map(([k, v]) => `${k} ${v.join(' ')}`);
  if (o.https) parts.push('upgrade-insecure-requests');
  return parts.join('; ');
}
