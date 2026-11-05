/**
 * Shared HTTP policy for every response the Worker returns.
 *
 * One place sets security headers so Next-rendered pages, the D1 JSON API and
 * static assets from the assets binding all carry the same policy. CSP lives
 * here as a real header because `frame-ancestors` is ignored in a <meta> tag.
 */

// Next.js inlines bootstrap/flight scripts and some styles, so 'unsafe-inline'
// is required for script-src and style-src until nonce plumbing is added.
// 'unsafe-eval' is deliberately absent: the production bundle does not need it.
export const CSP = [
  "default-src 'self'",
  "base-uri 'none'",
  "object-src 'none'",
  "form-action 'self'",
  "frame-ancestors 'none'",
  "script-src 'self' 'unsafe-inline'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob:",
  "font-src 'self'",
  "connect-src 'self'",
  "manifest-src 'self'",
  "worker-src 'self' blob:",
].join('; ');

export function applyCommonSecurityHeaders(headers) {
  headers.set('X-Content-Type-Options', 'nosniff');
  headers.set('X-Frame-Options', 'DENY');
  headers.set('Referrer-Policy', 'no-referrer');
  headers.set(
    'Permissions-Policy',
    'camera=(), microphone=(), geolocation=(), payment=(), usb=()',
  );
  headers.set('Cross-Origin-Opener-Policy', 'same-origin');
  headers.set('Cross-Origin-Resource-Policy', 'same-origin');
  headers.set(
    'Strict-Transport-Security',
    'max-age=31536000; includeSubDomains; preload',
  );
  headers.set('Content-Security-Policy', CSP);
}

/**
 * Re-wrap a response with the common headers.
 * `noIndex` is set for note pages, which must never be indexed.
 */
export function secureResponse(response, { noIndex = false } = {}) {
  const headers = new Headers(response.headers);
  applyCommonSecurityHeaders(headers);
  if (noIndex) {
    headers.set('X-Robots-Tag', 'noindex, nofollow, noarchive, nosnippet');
  }
  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers,
  });
}

export function redirect(location, status) {
  const headers = new Headers({ Location: location });
  applyCommonSecurityHeaders(headers);
  return new Response(null, { status, headers });
}
