// Cloudflare Pages Function scoped ONLY to `/` so static `/assets/*` never invoke a Worker.
// Enforces the exact same entry redirect (`/?backend=1`) and legacy `/?research=1` block as server/backend-serve.mjs.
export async function onRequest(context) {
  const url = new URL(context.request.url);
  if (!['GET', 'HEAD'].includes(context.request.method)) {
    return new Response(null, { status: 405, headers: { 'Cache-Control': 'no-store' } });
  }
  if (url.searchParams.has('research')) {
    return new Response(null, { status: 404, headers: { 'Cache-Control': 'no-store' } });
  }
  if (!url.searchParams.has('backend') && !url.searchParams.has('backend-admin') && !url.searchParams.has('stage')) {
    return new Response(null, {
      status: 303,
      headers: { Location: '/?backend=1', 'Cache-Control': 'no-store' },
    });
  }
  return context.next();
}
