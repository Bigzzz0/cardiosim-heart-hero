// Standalone Cloudflare Worker entry (for Workers + Static Assets binding `ASSETS` + D1 `DB`).
import { createD1Store } from './d1-store.mjs';
import { createCloudflareApp } from './worker-app.mjs';

const securityHeaders = {
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'no-referrer',
  'X-Frame-Options': 'DENY',
  'Content-Security-Policy': "frame-ancestors 'none'; object-src 'none'; base-uri 'none'",
  'Permissions-Policy': 'camera=(), microphone=(), geolocation=()',
  'Strict-Transport-Security': 'max-age=31536000',
};

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    if (url.pathname.startsWith('/api/cardiosim/v1/')) {
      const store = createD1Store(env.DB);
      const app = createCloudflareApp({ store, env });
      return (await app.handle(request, ctx)) ?? new Response('Not Found', { status: 404 });
    }
    if (!['GET', 'HEAD'].includes(request.method)) {
      return new Response(null, { status: 405, headers: securityHeaders });
    }
    if (url.searchParams.has('research')) {
      return new Response(null, { status: 404, headers: { ...securityHeaders, 'Cache-Control': 'no-store' } });
    }
    if (url.pathname === '/' && !url.searchParams.has('backend') && !url.searchParams.has('backend-admin') && !url.searchParams.has('stage')) {
      return new Response(null, { status: 303, headers: { ...securityHeaders, Location: '/?backend=1', 'Cache-Control': 'no-store' } });
    }
    if (!env.ASSETS) return new Response('Static assets binding missing', { status: 503 });
    const assetResponse = await env.ASSETS.fetch(request);
    const headers = new Headers(assetResponse.headers);
    for (const [k, v] of Object.entries(securityHeaders)) headers.set(k, v);
    if (url.pathname.startsWith('/assets/')) {
      const immutable = /-[A-Za-z0-9_-]{8,}\.(?:js|css|woff2|png|jpe?g|webp|avif|svg)$/.test(url.pathname);
      headers.set('Cache-Control', immutable ? 'public, max-age=31536000, immutable' : 'public, max-age=3600');
    } else {
      headers.set('Cache-Control', 'no-store');
    }
    return new Response(assetResponse.body, { status: assetResponse.status, statusText: assetResponse.statusText, headers });
  },
  async scheduled(_controller, env, ctx) {
    if (!env?.DB) return;
    const store = createD1Store(env.DB);
    ctx.waitUntil(store.pruneExpiredAuthState(Date.now()));
  },
};
