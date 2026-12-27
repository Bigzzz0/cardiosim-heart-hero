// Shared strict security response headers for Cloudflare Pages Functions and Worker API routes.
// Guarantees consistent defense-in-depth headers on every direct 200/303/401/403/404/405/429/503 response.
export const BASE_SECURITY_HEADERS = Object.freeze({
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'no-referrer',
  'X-Frame-Options': 'DENY',
  'Strict-Transport-Security': 'max-age=31536000',
  'Permissions-Policy': 'camera=(), microphone=(), geolocation=()',
  'Cross-Origin-Resource-Policy': 'same-origin',
  'Content-Security-Policy': "default-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'",
});

export function functionSecurityHeaders(extra = {}) {
  return {
    ...BASE_SECURITY_HEADERS,
    'Cache-Control': 'no-store',
    ...extra,
  };
}

export function apiSecurityHeaders(extra = {}) {
  return {
    ...BASE_SECURITY_HEADERS,
    'Cache-Control': 'private, no-store',
    'Vary': 'Origin',
    ...extra,
  };
}
