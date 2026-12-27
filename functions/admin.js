// Cloudflare Pages Function guarding `/admin` (backed by built `admin.html` with full `_headers`).
// Strips any query parameters so `/admin` has a single canonical URL without flag tampering.
const baseHeaders = {
  'Cache-Control': 'no-store',
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'no-referrer',
  'X-Frame-Options': 'DENY',
};

export async function onRequest(context) {
  const url = new URL(context.request.url);
  if (!['GET', 'HEAD'].includes(context.request.method)) {
    return new Response(null, { status: 405, headers: baseHeaders });
  }
  if (url.search) {
    return new Response(null, {
      status: 303,
      headers: { ...baseHeaders, Location: '/admin' },
    });
  }
  return context.next();
}
