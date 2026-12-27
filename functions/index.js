// Cloudflare Pages Function scoped ONLY to `/` so static `/assets/*` never invoke a Worker.
// Serves `/` cleanly with strict auth (via built HTML meta) and blocks/strips legacy or tampered
// query parameters (`?research=1`, `?backend=2`, `?backend-admin=2`, `?debug=true`).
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
  if (url.searchParams.has('research')) {
    return new Response(null, { status: 404, headers: baseHeaders });
  }
  if (url.searchParams.get('backend-admin') === '1' && !url.searchParams.has('backend')) {
    return new Response(null, {
      status: 303,
      headers: { ...baseHeaders, Location: '/admin' },
    });
  }
  if (url.searchParams.has('backend') || url.searchParams.has('backend-admin') || url.searchParams.has('debug')) {
    return new Response(null, {
      status: 303,
      headers: { ...baseHeaders, Location: '/' },
    });
  }
  return context.next();
}
