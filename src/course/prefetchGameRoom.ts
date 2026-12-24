// Low-priority prefetch of Vite-hashed patient room chunks when the learner reaches
// case selection. Respects Save-Data / slow links, never executes JS, and never prefetches HTML/API.
let started = false;

interface NetworkInfo {
  saveData?: boolean;
  effectiveType?: string;
}

const SAFE_ASSET_RE = /^\/assets\/[A-Za-z0-9._-]+\.(?:js|css)$/;

export function shouldPrefetchGameRoom(): boolean {
  if (typeof document === 'undefined' || typeof navigator === 'undefined') return false;
  if (navigator.onLine === false) return false;
  const conn = (navigator as Navigator & { connection?: NetworkInfo }).connection;
  if (conn?.saveData) return false;
  if (conn?.effectiveType === 'slow-2g' || conn?.effectiveType === '2g') return false;
  return true;
}

export function prefetchGameRoomChunks(): boolean {
  if (started || !shouldPrefetchGameRoom()) return false;
  const meta = document.querySelector('meta[name="cardiosim-game-prefetch"]');
  const raw = meta?.getAttribute('content') ?? '';
  if (!raw) return false;
  const urls = raw.split(',').map(u => u.trim()).filter(u => SAFE_ASSET_RE.test(u));
  if (!urls.length) return false;
  started = true;
  for (const href of urls) {
    if (document.head.querySelector(`link[rel="prefetch"][href="${href}"]`)) continue;
    const link = document.createElement('link');
    link.rel = 'prefetch';
    link.href = href;
    link.as = href.endsWith('.css') ? 'style' : 'script';
    link.crossOrigin = 'anonymous';
    document.head.appendChild(link);
  }
  return true;
}
