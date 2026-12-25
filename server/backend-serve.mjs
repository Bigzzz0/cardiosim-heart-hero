// Production-shaped wiring; intentionally refuses to start without an explicit opt-in.
import { createServer } from 'node:http';
import { createHmac } from 'node:crypto';
import { createReadStream, write } from 'node:fs';
import { realpath, stat } from 'node:fs/promises';
import { pipeline } from 'node:stream/promises';
import { basename, dirname, extname, isAbsolute, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createAuthStartLimiter, createBackendAuth, createClientIpResolver } from './backend-auth.mjs';
import { kkuDomainsFromList } from './backend-auth-config.mjs';
import { createBackendStore } from './backend-store.mjs';
import { createAdminReportLimiter, createLearnerApiLimiter, handleBackendRequest } from './backend-api.mjs';
import { createAdminAuditWriter } from './backend-audit-writer.mjs';

const {
  CARDIOSIM_ENABLE_REAL_ACCOUNTS: enabled, CARDIOSIM_ORIGIN: origin, CARDIOSIM_DATABASE: dbPath,
  CARDIOSIM_GOOGLE_CLIENT_ID: clientId, CARDIOSIM_GOOGLE_CLIENT_SECRET: clientSecret,
  CARDIOSIM_KKU_DOMAINS: domainList, CARDIOSIM_ADMIN_SUBJECTS: adminList = '',
  CARDIOSIM_AUDIT_KEY: auditKey, CARDIOSIM_PORT = '4180',
  CARDIOSIM_TRUSTED_IP_HEADER = 'x-forwarded-for',
} = process.env;
if (enabled !== '1' || !origin?.startsWith('https://') || !dbPath || !isAbsolute(dbPath) ||
    !clientId || !clientSecret || !/^[0-9a-f]{64}$/i.test(auditKey ?? '')) {
  throw new Error('Backend is disabled until HTTPS origin, private SQLite path, Google credentials, audit key and explicit enablement are configured');
}
// A blank config field is not the explicit ephemeral port "0" used in rehearsals.
const port = Number(CARDIOSIM_PORT);
if (!/^[0-9]+$/.test(CARDIOSIM_PORT) || port > 65535) {
  throw new Error('Invalid CARDIOSIM_PORT: use a decimal port from 1 to 65535, omit for 4180, or use 0 for a temporary port');
}
const dist = await realpath(fileURLToPath(new URL('../dist/', import.meta.url)));
const fullDbPath = await realpath(dbPath).catch(async error => {
  if (error.code !== 'ENOENT') throw error;
  return resolve(await realpath(dirname(dbPath)), basename(dbPath));
});
if (fullDbPath === dist || fullDbPath.startsWith(dist + sep)) throw new Error('The database cannot be inside public assets');
process.umask(0o077);
const getClientIp = createClientIpResolver(CARDIOSIM_TRUSTED_IP_HEADER);
// Keep the lexical path for the store's live permissions/symlink checks.
const store = createBackendStore(dbPath, { scope: 'live' });
const limitAuthStart = createAuthStartLimiter();
const auth = createBackendAuth({
  origin, google: { clientId, clientSecret, kkuDomains: kkuDomainsFromList(domainList),
    adminSubjects: adminList.split(',').map(s => s.trim()).filter(Boolean) },
  limitAuthStart,
  getClientIp,
  isAdminRevoked: subject => store.isAdminRevoked(subject),
});
const auditActorId = id => createHmac('sha256', Buffer.from(auditKey, 'hex')).update('cardiosim:admin:' + id).digest('hex');
const auditAdminAccess = createAdminAuditWriter((line, done) => write(2, line, done));
const limitAdminReport = createAdminReportLimiter();
const limitLearnerApi = createLearnerApiLimiter();
const host = new URL(origin).host;
const mimes = {
  '.html': 'text/html; charset=utf-8', '.js': 'application/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg',
  '.webp': 'image/webp', '.avif': 'image/avif', '.ico': 'image/x-icon', '.woff2': 'font/woff2',
  '.wav': 'audio/wav', '.mp3': 'audio/mpeg', '.ogg': 'audio/ogg', '.mp4': 'video/mp4', '.webm': 'video/webm', '.pdf': 'application/pdf',
};
const server = createServer({ requestTimeout: 30000 }, async (req, res) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'no-referrer');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Content-Security-Policy', "frame-ancestors 'none'; object-src 'none'; base-uri 'none'");
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
  res.setHeader('Strict-Transport-Security', 'max-age=31536000');
  res.setHeader('Cache-Control', 'no-store');
  if (req.headers.host !== host || !req.url?.startsWith('/') || req.url.startsWith('//')) {
    res.writeHead(421).end(); return;
  }
  try {
    if (req.url.startsWith('/api/cardiosim/v1/')) {
      if (await auth.handleAuthRequest(req, res)) return;
      if (await handleBackendRequest(req, res, { store, origin, authenticate: auth.authenticate, auditActorId, auditAdminAccess, limitAdminReport, limitLearnerApi, onRevokeAdmin: auth.demoteAdminSessions })) return;
      res.writeHead(404).end(); return;
    }
    if (!['GET', 'HEAD'].includes(req.method)) { res.writeHead(405).end(); return; }
    const url = new URL(req.url, origin);
    if (url.pathname === '/' && !url.searchParams.has('backend') && !url.searchParams.has('backend-admin') && !url.searchParams.has('stage')) {
      res.writeHead(303, { Location: '/?backend=1' }).end(); return;
    }
    if (url.searchParams.has('research')) { res.writeHead(404).end(); return; }
    const parts = decodeURIComponent(url.pathname).slice(1).split('/');
    if (parts.some(part => part.startsWith('.') || /[\x00-\x1f\\]/.test(part))) { res.writeHead(404).end(); return; }
    const filename = await realpath(resolve(dist, parts[0] ? parts.join('/') : 'index.html')).catch(() => null);
    if (!filename || !filename.startsWith(dist + sep) || !mimes[extname(filename)]) { res.writeHead(404).end(); return; }
    const file = await stat(filename);
    if (!file.isFile()) { res.writeHead(404).end(); return; }
    let start = 0, end = file.size - 1;
    // A HEAD describes the whole representation. We do not issue validators,
    // so an If-Range request must restart from the full current representation.
    const range = req.method === 'GET' && req.headers['if-range'] === undefined && req.headers.range;
    if (range) {
      const match = /^bytes=(?:(\d+)-(\d*)|-(\d+))$/i.exec(range);
      if (match?.[3] !== undefined) {
        start = file.size - Math.min(Number(match[3]), file.size);
      } else if (match) {
        start = Number(match[1]);
        if (match[2]) end = Math.min(Number(match[2]), end);
      }
      if (!match || !Number.isSafeInteger(start) || start > end) {
        res.writeHead(416, { 'Content-Range': 'bytes */' + file.size }).end(); return;
      }
      res.setHeader('Content-Range', 'bytes ' + start + '-' + end + '/' + file.size);
    }
    const relPath = parts.join('/');
    if (relPath.startsWith('assets/')) {
      const immutableAsset = /-[A-Za-z0-9_-]{8,}\.(?:js|css|woff2|png|jpe?g|webp|avif|svg)$/.test(relPath);
      res.setHeader('Cache-Control', immutableAsset ? 'public, max-age=31536000, immutable' : 'public, max-age=3600');
    }
    res.setHeader('Accept-Ranges', 'bytes');
    res.setHeader('Content-Type', mimes[extname(filename)]);
    res.setHeader('Content-Length', Math.max(0, end - start + 1));
    res.writeHead(range ? 206 : 200);
    if (req.method === 'HEAD' || file.size === 0) res.end();
    else await pipeline(createReadStream(filename, { start, end }), res);
  } catch {
    if (!res.headersSent) res.writeHead(500).end(); else res.destroy();
  }
});
server.listen(port, '127.0.0.1');
for (const signal of ['SIGINT', 'SIGTERM']) {
  process.once(signal, () => server.close(() => store.close()));
}
