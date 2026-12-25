import { createHash, createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import { isIP } from 'node:net';
import { performance } from 'node:perf_hooks';
import { createRemoteJWKSet, customFetch, jwtVerify } from 'jose';
import { defaultKkuDomains, googleCallbackForOrigin, googleCallbackPath as callback, googleWorkspaceDomains,
  googleLoginChoice, googleAccountMismatch } from './backend-auth-config.mjs';

const prefix = '/api/cardiosim/v1';
const methods = new Map([
  [`${prefix}/session`, 'GET'],
  [`${prefix}/auth/demo`, 'POST'],
  [`${prefix}/auth/logout`, 'POST'],
  [`${prefix}/auth/google`, 'GET'],
  [callback, 'GET'],
]);
const localHosts = new Set(['127.0.0.1', '[::1]', 'localhost']);
const localPeers = new Set(['127.0.0.1', '::1', '::ffff:127.0.0.1']);
const randomId = () => randomBytes(32).toString('base64url');
const flowTTL = 600;
const maxTokenResponseBytes = 32 * 1024;
const maxSigningKeysBytes = 64 * 1024;
const accounts = new Map([
  ['kku',   { id: 'demo:kku', email: 'kku@example.invalid', accountType: 'kku', role: 'player' }],
  ['gmail', { id: 'demo:gmail', email: 'gmail@example.invalid', accountType: 'gmail', role: 'player' }],
  ['admin', { id: 'demo:admin', email: 'admin@example.invalid', accountType: 'kku', role: 'admin' }],
]);

async function readProviderText(response, limit) {
  const body = response.body;
  if (response.status !== 200 || !body || Number(response.headers.get('content-length')) > limit) {
    if (body) void body.cancel().catch(() => {});
    throw new Error('Invalid identity provider response');
  }
  const reader = body.getReader();
  const chunks = [];
  let bytes = 0;
  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      bytes += value.byteLength;
      // Count actual decoded bytes even without a length header or with
      // transport compression. Apply the cap before parsing either payload.
      if (bytes > limit) {
        void reader.cancel().catch(() => {});
        throw new Error('Identity provider response too large');
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }
  return new TextDecoder('utf-8', { fatal: true }).decode(Buffer.concat(chunks, bytes));
}

async function readTokenResponse(response) {
  const parsed = JSON.parse(await readProviderText(response, maxTokenResponseBytes));
  const token = parsed?.id_token;
  if (typeof token !== 'string' || !token) throw new Error('Token exchange did not return an identity');
  return token;
}

// Only request an identity and email. No Google mail, profile, or offline access.
// https://developers.google.com/identity/openid-connect/openid-connect
function googleVerifier(config, request, now, admins, isAdminRevoked) {
  const { clientId, clientSecret, kkuDomains = defaultKkuDomains } = config;
  if (![clientId, clientSecret].every(s => typeof s === 'string' && s.trim())) {
    throw new Error('Invalid Google sign-in configuration');
  }
  const domains = new Set(googleWorkspaceDomains(kkuDomains));
  const keys = createRemoteJWKSet(new URL('https://www.googleapis.com/oauth2/v3/certs'), {
    // Keep JOSE's cancellation, redirect policy, key validation and caching.
    // Give its JSON reader only a bounded, complete response.
    [customFetch]: async (url, options) => {
      const response = await request(url, options);
      return new Response(await readProviderText(response, maxSigningKeysBytes), {
        headers: { 'Content-Type': 'application/jwk-set+json' },
      });
    },
  });
  return async ({ code, redirectUri, verifier, nonce }) => {
    const exchange = await request('https://oauth2.googleapis.com/token', {
      method: 'POST', redirect: 'error', signal: AbortSignal.timeout(10_000),
      body: new URLSearchParams({
        code, client_id: clientId, client_secret: clientSecret, code_verifier: verifier,
        grant_type: 'authorization_code', redirect_uri: redirectUri,
      }),
    });
    const id_token = await readTokenResponse(exchange);
    const { payload: claims } = await jwtVerify(id_token, keys, {
      algorithms: ['RS256'], issuer: ['https://accounts.google.com', 'accounts.google.com'],
      audience: clientId, currentDate: new Date(now()),
      requiredClaims: ['exp', 'iat', 'sub', 'nonce', 'email', 'email_verified'],
      maxTokenAge: flowTTL,
    });
    if (claims.aud !== clientId || (claims.azp !== undefined && claims.azp !== clientId) ||
        claims.nonce !== nonce || !validSubject(claims.sub)) {
      throw new Error('Unexpected Google identity');
    }
    if (claims.email_verified !== true || typeof claims.email !== 'string' ||
        claims.email.length > 254 || !/^[^@\s\p{C}]+@[^@\s\p{C}]+$/u.test(claims.email)) return null;
    const email = claims.email.toLowerCase();
    const domain = email.split('@')[1];
    const isGmail = domain === 'gmail.com' && claims.hd === undefined;
    const isKku = domains.has(domain) && typeof claims.hd === 'string' && claims.hd.toLowerCase() === domain;
    if (!isGmail && !isKku) return null;
    return {
      id: `google:${claims.sub}`, email, accountType: isKku ? 'kku' : 'gmail',
      role: admins.has(claims.sub) && !isAdminRevoked?.(claims.sub) ? 'admin' : 'player',
    };
  };
}

async function readDemoAccount(req) {
  if (req.headers['content-type']?.split(';')[0].trim().toLowerCase() !== 'application/json') return;
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    if ((size += chunk.length) > 512) return;
    chunks.push(chunk);
  }
  const data = JSON.parse(Buffer.concat(chunks).toString('utf8'));
  return data && Object.keys(data).length === 1 ? accounts.get(data.account) : undefined;
}

function validSubject(s) {
  return typeof s === 'string' && /^[A-Za-z0-9._-]{1,255}$/.test(s);
}

const allowedIpHeaders = new Set(['none', 'x-forwarded-for', 'x-real-ip', 'cf-connecting-ip']);

function normalizeIp(value) {
  if (typeof value !== 'string') return null;
  let ip = value.trim();
  if (!ip || ip.length > 64) return null;
  if (ip.toLowerCase().startsWith('::ffff:')) {
    const mapped = ip.slice(7);
    if (isIP(mapped) === 4) ip = mapped;
  }
  return isIP(ip) ? ip : null;
}

// Extract the client IP written by the immediate trusted reverse proxy.
// For x-forwarded-for, uses the rightmost valid hop (proxy-appended) rather than
// the client-spoofable leftmost value. Returns null when header is absent or 'none'.
export function createClientIpResolver(headerName = 'x-forwarded-for') {
  const mode = typeof headerName === 'string' ? headerName.trim().toLowerCase() : '';
  if (!allowedIpHeaders.has(mode)) {
    throw new Error('Invalid CARDIOSIM_TRUSTED_IP_HEADER: use x-forwarded-for, x-real-ip, cf-connecting-ip, or none');
  }
  if (mode === 'none') return () => null;
  return req => {
    const raw = req.headers?.[mode];
    const text = Array.isArray(raw) ? raw.at(-1) : raw;
    if (typeof text !== 'string' || !text.trim() || text.length > 2048) return null;
    if (mode === 'x-forwarded-for') {
      const parts = text.split(',');
      for (let i = parts.length - 1; i >= 0; i--) {
        const ip = normalizeIp(parts[i]);
        if (ip) return ip;
      }
      return null;
    }
    return normalizeIp(text);
  };
}

// Shared-Wi-Fi-safe rate limiter for sign-in initiation.
// Avoids relying solely on IP so 100+ students behind one university NAT gateway
// can sign in concurrently while single-browser loops or global floods are bounded.
export function createAuthStartLimiter({
  browserLimit = 20, ipLimit = 300, globalLimit = 400, windowMs = 60_000, maxKeys = 2_048,
  now = () => performance.now(),
} = {}) {
  if (![browserLimit, ipLimit, globalLimit, windowMs, maxKeys].every(n => Number.isSafeInteger(n) && n > 0)) {
    throw new TypeError('Invalid auth start limits');
  }
  const browsers = new Map();
  const ips = new Map();
  let global = { used: 0, until: -Infinity };
  function inspect(map, key, limit, time) {
    if (!key) return { entry: undefined, availableAt: time };
    let entry = map.get(key);
    if (entry && entry.until <= time) {
      map.delete(key);
      entry = undefined;
    }
    let availableAt = entry && entry.used >= limit ? entry.until : time;
    if (!entry && map.size >= maxKeys) {
      let next = Infinity;
      for (const [id, state] of map) {
        if (state.until <= time) map.delete(id);
        else next = Math.min(next, state.until);
      }
      if (map.size >= maxKeys) availableAt = Math.max(availableAt, next);
    }
    return { entry, availableAt };
  }
  return ({ browserKey = null, clientIp = null } = {}) => {
    const time = now();
    if (global.until <= time) global = { used: 0, until: time + windowMs };
    let availableAt = global.used >= globalLimit ? global.until : time;
    const browserState = inspect(browsers, browserKey, browserLimit, time);
    const ipState = inspect(ips, clientIp, ipLimit, time);
    availableAt = Math.max(availableAt, browserState.availableAt, ipState.availableAt);
    if (availableAt > time) return Math.ceil((availableAt - time) / 1000);
    global.used++;
    if (browserKey) {
      const entry = browserState.entry ?? { used: 0, until: time + windowMs };
      entry.used++;
      browsers.set(browserKey, entry);
    }
    if (clientIp) {
      const entry = ipState.entry ?? { used: 0, until: time + windowMs };
      entry.used++;
      ips.set(clientIp, entry);
    }
    return 0;
  };
}

/**
 * Single-process prototype. Only opaque, signed, HttpOnly cookies go to browsers.
 * Restart revokes all sessions and pending login requests. Never enable demo on
 * a listener or database shared with real accounts. Origin is a trusted constant,
 * not derived from a request's Host or forwarded headers.
 */
export function createBackendAuth({
  origin, demo = false, google, now = Date.now, elapsedNow = () => performance.now(),
  request = fetch, sessionLimit = 10_000, limitAuthStart, getClientIp, isAdminRevoked,
}) {
  const site = new URL(origin);
  const secure = site.protocol === 'https:';
  if (site.origin !== origin || (!secure && (site.protocol !== 'http:' || !localHosts.has(site.hostname)))) {
    throw new Error('Use a canonical HTTPS origin (HTTP only on loopback)');
  }
  if (demo && (demo !== true || process.env.NODE_ENV === 'production' ||
               !localHosts.has(site.hostname) || google)) {
    throw new Error('Synthetic login requires a separate local development server');
  }
  const redirectUri = google ? googleCallbackForOrigin(origin) : undefined;
  if (!Number.isSafeInteger(sessionLimit) || sessionLimit < 1 || sessionLimit > 10_000) {
    throw new Error('Invalid session limit');
  }
  if (google && (google.adminSubjects !== undefined &&
      (!Array.isArray(google.adminSubjects) || !google.adminSubjects.every(validSubject)))) {
    throw new Error('Invalid Google sign-in configuration');
  }
  const configuredAdmins = new Set(google?.adminSubjects ?? []);
  const memoryRevokedAdmins = new Set();
  const isRevokedSubject = subject => memoryRevokedAdmins.has(subject) || Boolean(isAdminRevoked?.(subject));
  const verify = google && googleVerifier(google, request, now, configuredAdmins, isRevokedSubject);
  const cookieName = secure ? '__Host-cardiosim' : `cardiosim-local-${site.port || '80'}`;
  const flowName = cookieName + '-flow';
  const signingKey = randomBytes(32);
  const sessions = new Map();
  const flows = new Map();

  function trustedHost(req) {
    return req.headers.host === site.host && (!demo || (localPeers.has(req.socket?.remoteAddress) &&
      !req.headers.forwarded && !req.headers['x-forwarded-for']));
  }
  function mac(name, key) {
    return createHmac('sha256', signingKey).update(name + ':' + key).digest('base64url');
  }
  function signedKey(req, name) {
    const pairs = (req.headers.cookie ?? '').split(';').map(s => s.trim()).filter(s => s.startsWith(name + '='));
    if (pairs.length !== 1) return;
    const value = pairs[0].slice(name.length + 1);
    if (!/^[\w-]{43}\.[\w-]{43}$/.test(value)) return;
    const [key, signature] = value.split('.');
    if (timingSafeEqual(Buffer.from(signature), Buffer.from(mac(name, key)))) return key;
  }
  function cookie(res, name, key, ttl) {
    const value = key ? key + '.' + mac(name, key) : '';
    res.appendHeader('Set-Cookie', `${name}=${value}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${ttl}${secure ? '; Secure' : ''}`);
  }
  // In-memory lifetimes use elapsed time. System clock corrections should
  // not change how long a local session or OAuth challenge is accepted.
  function fresh(map, key, elapsed = elapsedNow()) {
    const entry = map.get(key);
    if (entry && entry.deadline > elapsed) return entry;
    map.delete(key);
  }
  function capacity(map, limit, replacing) {
    if (map.size < limit) return true;
    const elapsed = elapsedNow();
    if (fresh(map, replacing, elapsed)) return true;
    for (const key of map.keys()) fresh(map, key, elapsed);
    return map.size < limit;
  }
  function session(req, elapsed) {
    if (!trustedHost(req)) return null;
    const key = signedKey(req, cookieName);
    const entry = fresh(sessions, key, elapsed);
    if (!entry) return null;
    if (entry.user.role === 'admin') {
      const subject = entry.user.id.startsWith('google:') ? entry.user.id.slice('google:'.length) : entry.user.id;
      if (isRevokedSubject(subject)) {
        const demoted = { ...entry, user: Object.freeze({ ...entry.user, role: 'player' }) };
        sessions.set(key, demoted);
        return demoted;
      }
    }
    return entry;
  }
  function authenticate(req) {
    return session(req)?.user ?? null;
  }
  function login(req, res, user) {
    const ttl = user.role === 'admin' ? 3600 : 28800;
    const previous = signedKey(req, cookieName);
    if (!capacity(sessions, sessionLimit, previous)) return false;
    sessions.delete(previous);
    const key = randomId();
    sessions.set(key, { user: Object.freeze(user), deadline: elapsedNow() + ttl * 1000 });
    cookie(res, cookieName, key, ttl);
    return true;
  }

  async function handleAuthRequest(req, res) {
    const url = new URL(req.url, origin);
    const method = methods.get(url.pathname);
    if (!method) return false;
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('Referrer-Policy', 'no-referrer');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    function json(status, data) {
      res.writeHead(status, {
        'Content-Type': 'application/json; charset=utf-8',
        'Cross-Origin-Resource-Policy': 'same-origin',
      });
      res.end(JSON.stringify(data));
      return true;
    }
    function redirect(to) {
      res.writeHead(303, { Location: to });
      res.end();
      return true;
    }
    const error = (reason = 'google') => redirect('/?backend=1&authError=' + reason);
    if (!trustedHost(req) || url.origin !== origin) return json(403, { error: 'origin' });
    if (req.method !== method) return json(405, { error: 'method' });
    if (method === 'POST' && req.headers.origin !== origin) return json(403, { error: 'origin' });
    if (url.pathname === prefix + '/session') {
      const source = req.headers['sec-fetch-site'];
      if ((req.headers.origin !== undefined && req.headers.origin !== origin) ||
          (source !== undefined && source !== 'same-origin' && source !== 'none')) {
        return json(403, { error: 'origin' });
      }
      const elapsed = elapsedNow();
      const current = session(req, elapsed);
      const expiresAt = current ? Math.ceil(now() + current.deadline - elapsed) : null;
      return json(200, { user: current?.user ?? null, expiresAt, demo, google: Boolean(verify) });
    }
    if (url.pathname === prefix + '/auth/logout') {
      const current = session(req);
      const owner = req.headers['x-cardiosim-owner'];
      if (current && owner !== undefined && current.user.id !== owner) {
        return json(403, { error: 'owner_mismatch' });
      }
      sessions.delete(signedKey(req, cookieName));
      flows.delete(signedKey(req, flowName));
      // The scoped request invalidates the keys it received. A late cookie
      // deletion response could also clear a different tab's newer login.
      if (owner === undefined) {
        cookie(res, cookieName, null, 0);
        cookie(res, flowName, null, 0);
      }
      return json(200, { user: null });
    }
    if (url.pathname === prefix + '/auth/demo') {
      if (!demo) return json(404, { error: 'disabled' });
      const user = await readDemoAccount(req).catch(() => null);
      if (!user) return json(400, { error: 'invalid_account' });
      if (!login(req, res, user)) return json(503, { error: 'busy' });
      return json(200, { user });
    }
    if (!verify) return error('unavailable');
    if (url.pathname === prefix + '/auth/google') {
      const source = req.headers['sec-fetch-site'];
      if (source && source !== 'same-origin' && source !== 'none') return json(403, { error: 'origin' });
      const existingFlow = signedKey(req, flowName);
      const existingSession = signedKey(req, cookieName);
      const browserKey = existingFlow ? 'flow:' + existingFlow : existingSession ? 'session:' + existingSession : null;
      const clientIp = typeof getClientIp === 'function' ? getClientIp(req) : null;
      const retryAfter = limitAuthStart?.({ browserKey, clientIp });
      if (retryAfter > 0) {
        res.setHeader('Retry-After', String(retryAfter));
        if (req.headers['sec-fetch-mode'] === 'navigate') return error('busy');
        return json(429, { error: 'rate_limited' });
      }
      const choice = googleLoginChoice(url.searchParams, randomId(), google.kkuDomains);
      if (!choice) return json(400, { error: 'invalid_account_type' });
      flows.delete(existingFlow);
      if (!capacity(flows, 512)) return json(503, { error: 'busy' });
      const key = randomId(), nonce = randomId(), verifier = randomId();
      flows.set(key, { state: choice.state, nonce, verifier, deadline: elapsedNow() + flowTTL * 1000 });
      cookie(res, flowName, key, flowTTL);
      const params = new URLSearchParams({
        client_id: google.clientId, redirect_uri: redirectUri, response_type: 'code',
        scope: 'openid email', prompt: 'select_account', ...choice, nonce,
        code_challenge_method: 'S256', code_challenge: createHash('sha256').update(verifier).digest('base64url'),
      });
      return redirect('https://accounts.google.com/o/oauth2/v2/auth?' + params);
    }
    const key = signedKey(req, flowName);
    const flow = fresh(flows, key);
    const params = url.searchParams;
    if (!flow || flow.used || params.getAll('state').length !== 1 || params.get('state') !== flow.state) return error();
    flow.used = true;
    cookie(res, flowName, null, 0);
    try {
      if (params.has('error')) return error('cancelled');
      const code = params.get('code');
      if (!code || code.length > 4096 || params.getAll('code').length !== 1) return error();
      const user = await verify({ code, redirectUri, verifier: flow.verifier, nonce: flow.nonce });
      if (!user) return error('blocked');
      const mismatch = googleAccountMismatch(flow.state, user.accountType);
      if (mismatch) return error(mismatch);
      if (!fresh(flows, key) || !login(req, res, user)) return error();
      return redirect('/?backend=1&signedIn=1');
    } catch {
      // Never echo the code, token, provider response or configuration.
      return error();
    } finally {
      flows.delete(key);
    }
  }
  function revokeUser(userId) {
    if (typeof userId !== 'string' || !userId) return 0;
    let revoked = 0;
    for (const [key, entry] of sessions) {
      if (entry.user.id === userId) {
        sessions.delete(key);
        revoked++;
      }
    }
    return revoked;
  }
  function demoteAdminSessions(userId) {
    if (typeof userId !== 'string' || !userId) return 0;
    const subject = userId.startsWith('google:') ? userId.slice('google:'.length) : userId;
    let demoted = 0;
    for (const [key, entry] of sessions) {
      if ((entry.user.id === userId || entry.user.id === 'google:' + subject) && entry.user.role === 'admin') {
        sessions.set(key, { ...entry, user: Object.freeze({ ...entry.user, role: 'player' }) });
        demoted++;
      }
    }
    return demoted;
  }
  function revokeAdmin(userId) {
    if (typeof userId !== 'string' || !userId) return 0;
    const subject = userId.startsWith('google:') ? userId.slice('google:'.length) : userId;
    memoryRevokedAdmins.add(subject);
    return demoteAdminSessions(userId);
  }
  function restoreAdmin(userId) {
    if (typeof userId !== 'string' || !userId) return false;
    const subject = userId.startsWith('google:') ? userId.slice('google:'.length) : userId;
    return memoryRevokedAdmins.delete(subject);
  }
  function revokeAll() {
    const count = sessions.size;
    sessions.clear();
    flows.clear();
    return count;
  }
  function activeSessionCount() {
    const elapsed = elapsedNow();
    for (const key of sessions.keys()) fresh(sessions, key, elapsed);
    return sessions.size;
  }
  return { authenticate, handleAuthRequest, revokeUser, demoteAdminSessions, revokeAdmin, restoreAdmin, revokeAll, activeSessionCount };
}
