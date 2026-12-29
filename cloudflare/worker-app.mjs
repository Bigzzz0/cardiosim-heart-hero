// Fetch-standard Cloudflare Worker / Pages Functions backend for CardioSim Heart Hero (Phase 5E).
// Runtime-agnostic Web APIs (Request/Response/crypto.subtle) + separated D1 storage adapter.
// Preserves all security, grading, revocation, rate-limiting, audit, and SPSS export guarantees.
import { buildAdminWorkbook, buildResearchWorkbook, workbookType } from '../server/admin-workbook.mjs';
import { googleCallbackForOrigin, googleCallbackPath, kkuDomainsFromList,
  googleLoginChoice, googleAccountMismatch } from '../server/backend-auth-config.mjs';
import { D1WriteConflict } from './d1-store.mjs';
import { validCertificateRequest } from './certificates.mjs';
import { createSecurityAlerter } from './security-alerts.mjs';
import { apiSecurityHeaders } from './security-headers.mjs';
import {
  authoritativeProgressData, decodeProgressCursor, encodeProgressCursor,
  integer, record, reportQuery, shape, slug, validCaseScore, validEvent, validProgress,
} from './validation.mjs';
import {
  createWebGoogleVerifier, fromHex, hmacSha256Base64Url, hmacSha256Hex,
  importHmacKey, randomToken, sha256Base64Url, sha256Hex, timingSafeEqualStrings, validAdminEmail, validSubject,
} from './web-crypto.mjs';

const base = '/api/cardiosim/v1';
const maxBytes = 256 * 1024;
const maxReportBytes = 4 * 1024;
const progressPageSize = 50;
const flowTTLSec = 600;
const adminSessionTTLSec = 3600;
const playerSessionTTLSec = 28800;
const isolatePruneState = { lastMs: -Infinity };

function securityHeaders(extra = {}) {
  return apiSecurityHeaders(extra);
}

function jsonResponse(status, body, extraHeaders = {}) {
  return new Response(JSON.stringify(body), {
    status,
    headers: securityHeaders({
      'Content-Type': 'application/json; charset=utf-8',
      ...extraHeaders,
    }),
  });
}

function parseCookies(headerValue) {
  const map = new Map();
  if (!headerValue) return map;
  for (const part of headerValue.split(';')) {
    const idx = part.indexOf('=');
    if (idx <= 0) continue;
    const name = part.slice(0, idx).trim();
    const val = part.slice(idx + 1).trim();
    if (!map.has(name)) map.set(name, []);
    map.get(name).push(val);
  }
  return map;
}

async function readBoundedJson(request, limit) {
  const contentType = request.headers.get('content-type')?.split(';')[0].trim().toLowerCase();
  if (contentType !== 'application/json' || request.headers.get('content-encoding')) {
    return { errorStatus: 415 };
  }
  const declaredLen = Number(request.headers.get('content-length'));
  if (Number.isFinite(declaredLen) && declaredLen > limit) return { errorStatus: 413 };
  const raw = new Uint8Array(await request.arrayBuffer());
  if (raw.byteLength > limit) return { errorStatus: 413 };
  try {
    const text = new TextDecoder('utf-8', { fatal: true }).decode(raw);
    return { value: JSON.parse(text) };
  } catch {
    return { errorStatus: 400 };
  }
}

function clientIpFromRequest(request) {
  const cfIp = request.headers.get('cf-connecting-ip')?.trim();
  if (cfIp && cfIp.length <= 64 && /^[0-9a-fA-F:.]+$/.test(cfIp)) return cfIp;
  const xff = request.headers.get('x-forwarded-for');
  if (xff) {
    const parts = xff.split(',');
    for (let i = parts.length - 1; i >= 0; i--) {
      const candidate = parts[i].trim();
      if (candidate && candidate.length <= 64 && /^[0-9a-fA-F:.]+$/.test(candidate)) return candidate;
    }
  }
  return null;
}

export function createCloudflareApp({
  store,
  env,
  fetcher = fetch,
  now = Date.now,
  limits = {},
  onSecurityEvent,
  onAlert,
  alertThresholds = {},
}) {
  const enabled = env.CARDIOSIM_ENABLE_REAL_ACCOUNTS;
  const origin = env.CARDIOSIM_ORIGIN;
  const clientId = env.CARDIOSIM_GOOGLE_CLIENT_ID;
  const clientSecret = env.CARDIOSIM_GOOGLE_CLIENT_SECRET;
  const auditKeyHex = env.CARDIOSIM_AUDIT_KEY ?? '';
  const cookieSecretHex = env.CARDIOSIM_COOKIE_SECRET ?? '';
  const adminSubjects = (env.CARDIOSIM_ADMIN_SUBJECTS ?? '').split(',').map(s => s.trim()).filter(Boolean);
  const adminEmails = (env.CARDIOSIM_ADMIN_EMAILS ?? '').split(',').map(s => s.trim().toLowerCase()).filter(Boolean);
  const kkuDomains = kkuDomainsFromList(env.CARDIOSIM_KKU_DOMAINS);

  if (enabled !== '1' || !origin?.startsWith('https://') || !clientId || !clientSecret ||
      !/^[0-9a-f]{64}$/i.test(auditKeyHex) || !/^[0-9a-f]{64}$/i.test(cookieSecretHex)) {
    throw new Error('Cloudflare backend is disabled until HTTPS origin, Google credentials, 64-hex audit key, 64-hex cookie secret, and explicit enablement are configured');
  }
  if (!adminSubjects.every(validSubject)) {
    throw new Error('Invalid CARDIOSIM_ADMIN_SUBJECTS');
  }
  if (!adminEmails.every(validAdminEmail)) {
    throw new Error('Invalid CARDIOSIM_ADMIN_EMAILS');
  }
  const site = new URL(origin);
  if (site.origin !== origin) throw new Error('Use a canonical HTTPS origin');
  const redirectUri = googleCallbackForOrigin(origin);
  const cookieName = '__Host-cardiosim';
  const flowName = cookieName + '-flow';

  const rateConfig = {
    authBrowserPerMin: limits.authBrowserPerMin ?? 20,
    authIpPerMin: limits.authIpPerMin ?? 300,
    authGlobalPerMin: limits.authGlobalPerMin ?? 400,
    learnerPerMin: limits.learnerPerMin ?? 120,
    learnerGlobalPerMin: limits.learnerGlobalPerMin ?? 6_000,
    adminPerMin: limits.adminPerMin ?? 60,
    adminGlobalPerMin: limits.adminGlobalPerMin ?? 240,
    windowMs: limits.windowMs ?? 60_000,
    pruneIntervalMs: limits.pruneIntervalMs ?? 600_000,
  };
  const pruneState = now === Date.now ? isolatePruneState : { lastMs: -Infinity };
  const localRateWindows = new Map();

  function consumeLocalRateWindow(key, limit, windowMs, ts) {
    if (localRateWindows.size > 1000) {
      for (const [k, entry] of localRateWindows) {
        if (ts - entry.windowStartMs >= windowMs) localRateWindows.delete(k);
      }
    }
    const existing = localRateWindows.get(key);
    if (!existing || ts - existing.windowStartMs >= windowMs) {
      const next = { windowStartMs: ts, count: 1 };
      localRateWindows.set(key, next);
      return next;
    }
    existing.count += 1;
    return existing;
  }

  function maybeSchedulePrune(ctx) {
    if (typeof store.pruneExpiredAuthState !== 'function') return;
    const ts = now();
    if (ts - pruneState.lastMs < rateConfig.pruneIntervalMs) return;
    pruneState.lastMs = ts;
    const task = store.pruneExpiredAuthState(ts, { rateLimitWindowMs: rateConfig.windowMs }).catch(() => {});
    if (typeof ctx?.waitUntil === 'function') ctx.waitUntil(task);
  }

  let cookieCryptoKeyPromise;
  let auditCryptoKeyPromise;
  const cookieKey = () => (cookieCryptoKeyPromise ??= importHmacKey(fromHex(cookieSecretHex)));
  const auditKey = () => (auditCryptoKeyPromise ??= importHmacKey(fromHex(auditKeyHex)));

  const verifyGoogle = createWebGoogleVerifier({
    clientId,
    clientSecret,
    adminSubjects,
    adminEmails,
    kkuDomains,
    isAdminRevoked: subject => store.isAdminRevoked(subject),
    fetcher,
    now,
  });

  async function signCookieValue(name, key) {
    const mac = await hmacSha256Base64Url(await cookieKey(), `${name}:${key}`);
    return `${key}.${mac}`;
  }

  async function verifySignedCookie(request, name) {
    const all = parseCookies(request.headers.get('cookie')).get(name) ?? [];
    if (all.length !== 1) return null;
    const raw = all[0];
    if (!/^[\w-]{43}\.[\w-]{43}$/.test(raw)) return null;
    const [key, sig] = raw.split('.');
    const expected = await hmacSha256Base64Url(await cookieKey(), `${name}:${key}`);
    return timingSafeEqualStrings(sig, expected) ? key : null;
  }

  async function makeSetCookie(name, key, ttlSec) {
    const value = key ? await signCookieValue(name, key) : '';
    return `${name}=${value}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${ttlSec}; Secure`;
  }

  async function auditActorId(userId) {
    return hmacSha256Hex(await auditKey(), 'cardiosim:admin:' + userId);
  }

  async function authenticate(request) {
    const key = await verifySignedCookie(request, cookieName);
    if (!key) return null;
    const hash = await sha256Hex(key);
    const live = await store.getSession(hash, now());
    if (!live) return null;
    return { ...live, tokenHash: hash };
  }

  async function checkAuthRateLimits(request, existingFlowKey, existingSessionKey) {
    const ts = now();
    const checks = [
      ['auth:global', rateConfig.authGlobalPerMin],
    ];
    const ip = clientIpFromRequest(request);
    if (ip) checks.push([`auth:ip:${ip}`, rateConfig.authIpPerMin]);
    if (existingFlowKey) checks.push([`auth:browser:${await sha256Hex('f:' + existingFlowKey)}`, rateConfig.authBrowserPerMin]);
    else if (existingSessionKey) checks.push([`auth:browser:${await sha256Hex('s:' + existingSessionKey)}`, rateConfig.authBrowserPerMin]);

    let retryAfter = 0;
    for (const [bucket, limit] of checks) {
      const wait = await store.consumeRateLimit(bucket, limit, rateConfig.windowMs, ts);
      if (wait > retryAfter) retryAfter = wait;
    }
    return retryAfter;
  }

  async function checkActorRateLimits(prefix, userId, actorLimit, globalLimit) {
    const ts = now();
    // Keep D1 authoritative for admin endpoints and bursty traffic while sparing D1 write quota
    // on ordinary classroom learner syncs (well below 50% of the per-minute limit).
    if (prefix === 'learner') {
      const userEntry = consumeLocalRateWindow(`${prefix}:u:${userId}`, actorLimit, rateConfig.windowMs, ts);
      if (userEntry.count > actorLimit) {
        return Math.max(1, Math.ceil((userEntry.windowStartMs + rateConfig.windowMs - ts) / 1000));
      }
      const globalEntry = consumeLocalRateWindow(`${prefix}:global`, globalLimit, rateConfig.windowMs, ts);
      if (globalEntry.count > globalLimit) {
        return Math.max(1, Math.ceil((globalEntry.windowStartMs + rateConfig.windowMs - ts) / 1000));
      }
      if (userEntry.count <= Math.floor(actorLimit / 2) && globalEntry.count <= Math.floor(globalLimit / 2)) {
        return 0;
      }
    }
    const actorWait = await store.consumeRateLimit(`${prefix}:u:${userId}`, actorLimit, rateConfig.windowMs, ts);
    if (actorWait > 0) return actorWait;
    return store.consumeRateLimit(`${prefix}:global`, globalLimit, rateConfig.windowMs, ts);
  }

  const alerter = createSecurityAlerter({
    webhookUrl: env.CARDIOSIM_ALERT_WEBHOOK_URL ?? '',
    fetcher,
    now,
    onAlert,
    thresholds: alertThresholds,
  });

  function emitSecurityEvent(event, detail = {}, ctx) {
    // Strictly PII-free structured monitoring event (0 D1 cost, safe for Workers Logs / Logpush).
    const payload = {
      type: 'cardiosim_security',
      event,
      at: new Date(now()).toISOString(),
      ...detail,
    };
    if (typeof onSecurityEvent === 'function') {
      try { onSecurityEvent(payload); } catch { /* monitoring hook never disrupts responses */ }
    } else {
      try { console.warn(JSON.stringify(payload)); } catch { /* ignore */ }
    }
    alerter.observe(event, detail, ctx);
  }

  function redirectResponse(location, extraHeaders = {}, cookies = []) {
    const headers = new Headers(securityHeaders({ Location: location, ...extraHeaders }));
    for (const c of cookies) headers.append('Set-Cookie', c);
    return new Response(null, { status: 303, headers });
  }

  async function handle(request, ctx) {
    const reqUrl = new URL(request.url);
    const path = reqUrl.pathname;
    if (!path.startsWith(base + '/')) return null;

    const reqHost = request.headers.get('host') || reqUrl.host;
    if (reqHost !== site.host) {
      emitSecurityEvent('origin_denied', { path, reason: 'host_mismatch' });
      return jsonResponse(403, { error: 'origin_denied' });
    }
    // Strict same-origin policy: reject all CORS preflight OPTIONS requests without emitting
    // any Access-Control-Allow-* headers.
    if (request.method === 'OPTIONS') {
      emitSecurityEvent('cors_denied', { path, hasOrigin: request.headers.has('origin') });
      return jsonResponse(403, { error: 'cors_disabled' });
    }
    maybeSchedulePrune(ctx);

    // --- Auth Routes ---
    if (path === base + '/session') {
      if (request.method !== 'GET') return jsonResponse(405, { error: 'method' }, { Allow: 'GET' });
      const reqOrigin = request.headers.get('origin');
      const secFetch = request.headers.get('sec-fetch-site');
      if ((reqOrigin !== null && reqOrigin !== origin) ||
          (secFetch !== null && secFetch !== 'same-origin' && secFetch !== 'none')) {
        emitSecurityEvent('origin_denied', { path });
        return jsonResponse(403, { error: 'origin' });
      }
      const live = await authenticate(request);
      return jsonResponse(200, {
        user: live?.user ?? null,
        expiresAt: live ? live.expiresAtMs : null,
        demo: false,
        google: true,
      });
    }

    if (path === base + '/auth/demo') {
      if (request.method !== 'POST') return jsonResponse(405, { error: 'method' }, { Allow: 'POST' });
      const secFetch = request.headers.get('sec-fetch-site');
      if (request.headers.get('origin') !== origin ||
          (secFetch !== null && secFetch !== 'same-origin' && secFetch !== 'none')) {
        emitSecurityEvent('origin_denied', { path });
        return jsonResponse(403, { error: 'origin' });
      }
      return jsonResponse(404, { error: 'disabled' });
    }

    if (path === base + '/auth/logout') {
      if (request.method !== 'POST') return jsonResponse(405, { error: 'method' }, { Allow: 'POST' });
      const secFetch = request.headers.get('sec-fetch-site');
      if (request.headers.get('origin') !== origin ||
          (secFetch !== null && secFetch !== 'same-origin' && secFetch !== 'none')) {
        emitSecurityEvent('origin_denied', { path });
        return jsonResponse(403, { error: 'origin' });
      }
      const live = await authenticate(request);
      const owner = request.headers.get('x-cardiosim-owner');
      if (live && owner !== null && live.user.id !== owner) {
        return jsonResponse(403, { error: 'owner_mismatch' });
      }
      const sessKey = await verifySignedCookie(request, cookieName);
      const flKey = await verifySignedCookie(request, flowName);
      if (sessKey) await store.deleteSession(await sha256Hex(sessKey));
      if (flKey) await store.deleteOAuthFlow(await sha256Hex(flKey));
      const headers = new Headers(securityHeaders({ 'Content-Type': 'application/json; charset=utf-8' }));
      if (owner === null) {
        headers.append('Set-Cookie', await makeSetCookie(cookieName, null, 0));
        headers.append('Set-Cookie', await makeSetCookie(flowName, null, 0));
      }
      return new Response(JSON.stringify({ user: null }), { status: 200, headers });
    }

    if (path === base + '/auth/google') {
      if (request.method !== 'GET') return jsonResponse(405, { error: 'method' }, { Allow: 'GET' });
      const secFetch = request.headers.get('sec-fetch-site');
      if (secFetch && secFetch !== 'same-origin' && secFetch !== 'none') {
        return jsonResponse(403, { error: 'origin' });
      }
      const existingFlow = await verifySignedCookie(request, flowName);
      const existingSess = await verifySignedCookie(request, cookieName);
      const retryAfter = await checkAuthRateLimits(request, existingFlow, existingSess);
      if (retryAfter > 0) {
        emitSecurityEvent('auth_rate_limited', { path, retryAfter });
        if (request.headers.get('sec-fetch-mode') === 'navigate') {
          return redirectResponse('/?authError=busy', { 'Retry-After': String(retryAfter) });
        }
        return jsonResponse(429, { error: 'rate_limited' }, { 'Retry-After': String(retryAfter) });
      }
      const choice = googleLoginChoice(reqUrl.searchParams, randomToken(), kkuDomains);
      if (!choice) return jsonResponse(400, { error: 'invalid_account_type' });
      const key = randomToken(), nonce = randomToken(), verifier = randomToken();
      const prevHash = existingFlow ? await sha256Hex(existingFlow) : null;
      await store.createOAuthFlow(
        await sha256Hex(key),
        { state: choice.state, nonce, verifier, expiresAtMs: now() + flowTTLSec * 1000 },
        prevHash,
      );
      const challenge = await sha256Base64Url(verifier);
      const params = new URLSearchParams({
        client_id: clientId,
        redirect_uri: redirectUri,
        response_type: 'code',
        scope: 'openid email',
        prompt: 'select_account',
        ...choice,
        nonce,
        code_challenge_method: 'S256',
        code_challenge: challenge,
      });
      const flowCookie = await makeSetCookie(flowName, key, flowTTLSec);
      return redirectResponse('https://accounts.google.com/o/oauth2/v2/auth?' + params, {}, [flowCookie]);
    }

    if (path === googleCallbackPath) {
      if (request.method !== 'GET') return jsonResponse(405, { error: 'method' }, { Allow: 'GET' });
      const clearFlow = await makeSetCookie(flowName, null, 0);
      const errRedirect = (reason = 'google') => redirectResponse('/?authError=' + reason, {}, [clearFlow]);
      const flowKey = await verifySignedCookie(request, flowName);
      const states = reqUrl.searchParams.getAll('state');
      if (!flowKey || states.length !== 1 || !states[0]) return errRedirect();
      const flow = await store.consumeOAuthFlow(await sha256Hex(flowKey), states[0], now());
      if (!flow) return errRedirect();
      try {
        if (reqUrl.searchParams.has('error')) return errRedirect('cancelled');
        const codes = reqUrl.searchParams.getAll('code');
        if (codes.length !== 1 || !codes[0] || codes[0].length > 4096) return errRedirect();
        const user = await verifyGoogle({ code: codes[0], redirectUri, verifier: flow.verifier, nonce: flow.nonce });
        if (!user) {
          emitSecurityEvent('auth_blocked', { path, reason: 'domain_or_unverified' });
          return errRedirect('blocked');
        }
        const mismatch = googleAccountMismatch(flow.state, user.accountType);
        if (mismatch) return errRedirect(mismatch);
        const ttlSec = user.role === 'admin' ? adminSessionTTLSec : playerSessionTTLSec;
        const prevSessKey = await verifySignedCookie(request, cookieName);
        const prevSessHash = prevSessKey ? await sha256Hex(prevSessKey) : null;
        const sessKey = randomToken();
        await store.createSession(await sha256Hex(sessKey), user, now() + ttlSec * 1000, prevSessHash);
        const sessCookie = await makeSetCookie(cookieName, sessKey, ttlSec);
        return redirectResponse('/?signedIn=1', {}, [clearFlow, sessCookie]);
      } catch {
        return errRedirect('google');
      }
    }

    // --- API Routes ---
    const routeMethods = new Map([
      [base + '/progress', ['GET', 'PUT']],
      [base + '/certificate', ['POST']],
      [base + '/events', ['POST']],
      [base + '/admin/players', ['POST']],
      [base + '/admin/player', ['POST']],
      [base + '/admin/revoke', ['POST']],
    ]);
    const allowed = routeMethods.get(path);
    if (!allowed) return jsonResponse(404, { error: 'not_found' });

    const admin = path.startsWith(base + '/admin/');
    const detail = path === base + '/admin/player';
    const revoke = path === base + '/admin/revoke';
    const expectedOwner = request.headers.get('x-cardiosim-owner');
    let auditUser = null;
    let exportWorkbook = false;
    let research = false;

    async function writeAudit(status) {
      const actor = auditUser ? await auditActorId(auditUser.id) : null;
      const report = revoke ? 'admin_revoke'
        : research ? 'research_xlsx'
          : exportWorkbook ? (detail ? 'player_xlsx' : 'players_xlsx')
            : (detail ? 'player' : 'players');
      await store.writeAdminAudit({ actor, report, status, at: new Date(now()).toISOString() });
    }

    async function respond(status, body, audit = true, extraHeaders = {}) {
      if (admin && audit) {
        try { await writeAudit(status); } catch { /* Denial audit failure never leaks data */ }
      }
      return jsonResponse(status, body, extraHeaders);
    }

    if (!allowed.includes(request.method)) {
      return respond(405, { error: 'method_not_allowed' }, true, { Allow: allowed.join(', ') });
    }
    const reqOrigin = request.headers.get('origin');
    const secFetch = request.headers.get('sec-fetch-site');
    if (((request.method !== 'GET' || reqOrigin !== null) && reqOrigin !== origin) ||
        (secFetch && secFetch !== 'same-origin')) {
      emitSecurityEvent('origin_denied', { path, method: request.method });
      return respond(403, { error: 'origin_denied' });
    }

    const session = await authenticate(request);
    const user = session?.user ?? null;
    if (admin) auditUser = user;
    if (!user) {
      emitSecurityEvent('unauthorized_api', { path, method: request.method });
      return respond(401, { error: 'authentication_required' });
    }
    if ((!admin || expectedOwner !== null) && expectedOwner !== user.id) {
      emitSecurityEvent('owner_mismatch', { path, method: request.method });
      return respond(403, { error: 'owner_mismatch' });
    }
    if (admin && user.role !== 'admin') {
      emitSecurityEvent('forbidden_admin', { path, method: request.method }, ctx);
      return respond(403, { error: 'admin_required' });
    }

    if (!admin) {
      const retryAfter = await checkActorRateLimits('learner', user.id, rateConfig.learnerPerMin, rateConfig.learnerGlobalPerMin);
      if (retryAfter > 0) {
        emitSecurityEvent('rate_limited', { path, scope: 'learner', retryAfter });
        return respond(429, { error: 'rate_limited' }, false, { 'Retry-After': String(retryAfter) });
      }
    }

    if (request.method === 'GET') {
      const cursor = request.headers.get('x-cardiosim-after');
      const after = cursor === null ? null : decodeProgressCursor(cursor);
      if (cursor !== null && after === null) return respond(400, { error: 'invalid_progress_cursor' }, false);
      const { rounds, nextCursor } = await store.roundPage(user.id, after, progressPageSize);
      const certificates = await store.certificatePage(user.id, rounds.map(r => r.roundId));
      const earned = await store.earnedPassPage(user.id, rounds.map(r => r.roundId));
      const withCertificates = rounds.map(r => {
        const certificate = certificates.find(c => c.roundId === r.roundId);
        const earnedPasses = earned.filter(p => p.roundId === r.roundId).map(({ roundId, ...p }) => p);
        return { ...r, ...(certificate && { certificate }), ...(earnedPasses.length && { earnedPasses }) };
      });
      return respond(200, { rounds: withCertificates, nextCursor: nextCursor === null ? null : encodeProgressCursor(nextCursor) }, false);
    }

    if (admin && reqUrl.search) return respond(400, { error: 'invalid_report_query' });
    const parsed = await readBoundedJson(request, admin ? maxReportBytes : maxBytes);
    if (parsed.errorStatus) return respond(parsed.errorStatus, { error: 'invalid_request_body' });
    const body = parsed.value;

    // Recheck session after awaiting body read on admin routes (live revocation guard);
    // learner writes already verified the immutable cookie milliseconds earlier.
    const current = admin ? (await authenticate(request))?.user ?? null : user;
    if (!current) return respond(401, { error: 'authentication_required' });
    if (current.id !== user.id) return respond(403, { error: 'owner_mismatch' });

    try {
      if (admin) {
        if (current.role !== 'admin') return respond(403, { error: 'admin_required' });
        if (revoke) {
          if (expectedOwner !== current.id) return respond(403, { error: 'owner_mismatch' });
          if (!shape(body, ['subject']) || typeof body.subject !== 'string' ||
              !/^(?:google:)?[A-Za-z0-9._-]{1,255}$/.test(body.subject.trim())) {
            return respond(400, { error: 'invalid_revoke_request' });
          }
          const retryAfter = await checkActorRateLimits('admin', current.id, rateConfig.adminPerMin, rateConfig.adminGlobalPerMin);
          if (retryAfter > 0) return respond(429, { error: 'report_rate_limited' }, true, { 'Retry-After': String(retryAfter) });
          try {
            await writeAudit(200);
          } catch {
            return respond(503, { error: 'audit_unavailable' }, false);
          }
          const final = (await authenticate(request))?.user ?? null;
          if (!final) return respond(401, { error: 'authentication_required' });
          if (final.id !== current.id) return respond(403, { error: 'owner_mismatch' });
          if (final.role !== 'admin') return respond(403, { error: 'admin_required' });
          const result = await store.revokeAdminSubject(body.subject);
          emitSecurityEvent('admin_revoked', { path, alreadyRevoked: Boolean(result.alreadyRevoked) });
          return respond(200, { revoked: true, ...result }, false);
        }

        research = !detail && record(body) && body.format === 'research_xlsx';
        exportWorkbook = research || (record(body) && body.format === 'xlsx');
        if (exportWorkbook && (!shape(body, detail ? ['format', 'playerId'] : ['format'],
            ['from', 'to', ...(detail ? ['roundId'] : ['q', 'accountType', ...(research ? [] : ['status', 'step', 'sort', 'dir'])])]) || expectedOwner !== current.id)) {
          return respond(expectedOwner !== current.id ? 403 : 400, { error: 'invalid_export_request' });
        }
        const query = reportQuery(
          exportWorkbook ? Object.fromEntries(Object.entries(body).filter(([k]) => k !== 'format')) : body,
          detail,
        );
        if (!query) return respond(400, { error: 'invalid_report_query' });
        const retryAfter = await checkActorRateLimits('admin', current.id, rateConfig.adminPerMin, rateConfig.adminGlobalPerMin);
        if (retryAfter > 0) {
          if (exportWorkbook) emitSecurityEvent('admin_export_blocked', { path, status: 429, retryAfter }, ctx);
          return respond(429, { error: 'report_rate_limited' }, true, { 'Retry-After': String(retryAfter) });
        }

        // Cap per-file XLSX rounds at 250 on Cloudflare Workers Free Plan so ZIP store
        // generation stays safely under the 10 ms JS CPU/request limit (~6.9 ms at 250 rows).
        const maxPlayers = 1_000;
        const maxRounds = Math.min(500, Math.max(1, Number(env.CARDIOSIM_MAX_EXPORT_ROUNDS) || 250));
        if (research) Object.assign(query, { limit: maxRounds, researchRows: true });
        else if (exportWorkbook) Object.assign(query, detail
          ? { roundLimit: query.roundId ? 1 : maxRounds + 1, exportRows: true }
          : { limit: maxPlayers, exportRows: true });

        const report = detail ? await store.player(query) : await store.players(query);
        if (!report) return respond(404, { error: 'player_not_found' });
        if (exportWorkbook && (detail ? report.player.rounds.length > maxRounds : report.total > (research ? maxRounds : maxPlayers))) {
          emitSecurityEvent('admin_export_blocked', { path, status: 413, report: research ? 'research_xlsx' : 'players_xlsx' }, ctx);
          return respond(413, { error: 'export_too_large' });
        }
        if (exportWorkbook && (detail ? !report.player.rounds.length : !report.total)) {
          return respond(404, { error: 'export_no_rows' });
        }
        // Use ZIP store mode (level 0) on Cloudflare Workers to stay well below the
        // Free Plan 10 ms JS CPU limit while producing 100% valid standard .xlsx files.
        const bytes = research ? buildResearchWorkbook(report.rows, { level: 0 })
          : exportWorkbook ? buildAdminWorkbook(report, detail, { level: 0 }) : undefined;

        try {
          await writeAudit(200);
        } catch {
          return respond(503, { error: 'audit_unavailable' }, false);
        }
        const final = (await authenticate(request))?.user ?? null;
        if (!final) return respond(401, { error: 'authentication_required' });
        if (final.id !== current.id) return respond(403, { error: 'owner_mismatch' });
        if (final.role !== 'admin') return respond(403, { error: 'admin_required' });

        if (bytes) {
          const name = research ? 'research' : detail ? 'rounds' : 'players';
          emitSecurityEvent('admin_export', { path, report: research ? 'research_xlsx' : detail ? 'player_xlsx' : 'players_xlsx' }, ctx);
          return new Response(bytes, {
            status: 200,
            headers: securityHeaders({
              'Content-Type': workbookType,
              'Content-Disposition': `attachment; filename="cardiosim-${name}.xlsx"`,
              'Content-Length': String(bytes.byteLength),
            }),
          });
        }
        return respond(200, report, false);
      }

      if (path === base + '/certificate') {
        if (!validCertificateRequest(body)) return respond(400, { error: 'invalid_certificate' });
        const certificate = await store.issueCertificate(current, body);
        return certificate ? respond(200, { certificate }, false) : respond(409, { error: 'certificate_not_eligible' }, false);
      }
      if (request.method === 'PUT') {
        if (!validProgress(body)) {
          const invalidCase = Array.isArray(body?.data?.cases) &&
            body.data.cases.some(c => record(c) && !validCaseScore(c));
          if (invalidCase) emitSecurityEvent('invalid_case_score', { path }, ctx);
          return respond(400, { error: 'invalid_progress' }, false);
        }
        const data = authoritativeProgressData(body.data);
        if (!data) return respond(400, { error: 'invalid_progress' }, false);
        await store.earnedPassPage(current.id, [body.roundId]);
        const final = (await authenticate(request))?.user ?? null;
        if (!final) return respond(401, { error: 'authentication_required' });
        if (final.id !== current.id) return respond(403, { error: 'owner_mismatch' });
        const saved = await store.putRound(final, { ...body, data });
        await store.earnedPassPage(current.id, [body.roundId]);
        if (data.cases?.length && typeof store.listCaseVerifications === 'function') {
          const verifications = await store.listCaseVerifications(current.id, body.roundId);
          for (const v of verifications) {
            if (v.status === 'REVIEW_REQUIRED') {
              emitSecurityEvent('case_review_required', { path, caseId: v.caseId, verificationStatus: v.status }, ctx);
            }
          }
        }
        return respond(200, saved, false);
      }

      if (!shape(body, ['events']) || !Array.isArray(body.events) ||
          !integer(body.events.length, 200, 1) || !body.events.every(validEvent)) {
        return respond(400, { error: 'invalid_events' }, false);
      }
      const accepted = await store.addEvents(current, body.events);
      return respond(200, { accepted }, false);
    } catch (error) {
      if (error instanceof D1WriteConflict) {
        if (error.message === 'research_integrity_violation') {
          emitSecurityEvent('research_integrity_violation', { path }, ctx);
        }
        return respond(409, { error: error.message }, false);
      }
      return respond(500, { error: 'backend_error' });
    }
  }

  return { handle, authenticate };
}
