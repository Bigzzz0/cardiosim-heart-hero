// Cloudflare Pages Function guarding `/game` (and `/game.html` after Pages pretty-URL redirect).
// Prevents pasting a direct patient-room URL into an unauthenticated browser or incognito tab.
import { createD1Store } from '../cloudflare/d1-store.mjs';
import { createCloudflareApp } from '../cloudflare/worker-app.mjs';

const baseHeaders = {
  'Cache-Control': 'no-store',
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'no-referrer',
  'X-Frame-Options': 'DENY',
};

function redirectToSignIn() {
  return new Response(null, {
    status: 303,
    headers: { ...baseHeaders, Location: '/' },
  });
}

export async function onRequest(context) {
  const { request, env } = context;
  if (!['GET', 'HEAD'].includes(request.method)) {
    return new Response(null, { status: 405, headers: baseHeaders });
  }
  const url = new URL(request.url);
  // Direct pasted links without the course handoff parameter always return to sign-in.
  if (url.searchParams.get('from') !== 'web') {
    return redirectToSignIn();
  }
  // Every deployed room launch must carry a valid, active HttpOnly session cookie in D1.
  if (!env?.DB) return redirectToSignIn();
  try {
    const store = createD1Store(env.DB);
    const app = createCloudflareApp({ store, env });
    const live = await app.authenticate(request);
    if (!live) return redirectToSignIn();
  } catch {
    return redirectToSignIn();
  }
  // Strip legacy/tampered URL flags (`backend`, `debug`) on authenticated room launches.
  if (url.searchParams.has('backend') || url.searchParams.has('debug')) {
    const clean = new URLSearchParams();
    const caseId = url.searchParams.get('case');
    if (caseId) clean.set('case', caseId);
    clean.set('from', 'web');
    return new Response(null, {
      status: 303,
      headers: { ...baseHeaders, Location: `${url.pathname}?${clean.toString()}` },
    });
  }
  return context.next();
}
