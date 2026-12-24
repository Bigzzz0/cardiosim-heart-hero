// Cloudflare Pages Function scoped ONLY to `/` so static `/assets/*` never invoke a Worker.
// Enforces the entry redirect (`/?backend=1`) and legacy `/?research=1` block so unauthenticated
// deep links like `/?stage=SCENARIO_SELECT` cannot bypass the sign-in screen.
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
  if (!url.searchParams.has('backend') && !url.searchParams.has('backend-admin')) {
    return new Response(null, {
      status: 303,
      headers: { ...baseHeaders, Location: '/?backend=1' },
    });
  }
  return context.next();
}
