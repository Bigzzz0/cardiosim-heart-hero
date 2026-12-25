// Cloudflare Pages Functions catch-all API handler: /api/cardiosim/v1/*
// Static dist/ assets are served directly by Cloudflare Pages (unlimited free CDN),
// so ONLY API requests invoke this Worker function and count toward the 100k/day Free quota.
import { createD1Store } from '../../../../cloudflare/d1-store.mjs';
import { createCloudflareApp } from '../../../../cloudflare/worker-app.mjs';

export async function onRequest(context) {
  const { request, env } = context;
  if (!env?.DB) {
    return new Response(JSON.stringify({ error: 'd1_binding_missing' }), {
      status: 503,
      headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' },
    });
  }
  try {
    const store = createD1Store(env.DB);
    const app = createCloudflareApp({ store, env });
    const response = await app.handle(request, context);
    return response ?? new Response(JSON.stringify({ error: 'not_found' }), {
      status: 404,
      headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' },
    });
  } catch {
    return new Response(JSON.stringify({ error: 'backend_misconfigured' }), {
      status: 503,
      headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' },
    });
  }
}
