// Pure Web Standard Crypto + Google OIDC RS256 JWKS verification for Cloudflare Workers.
// Zero Node-only built-ins; runs natively on Cloudflare Workers and Node 24.
import { defaultKkuDomains, googleWorkspaceDomains } from '../server/backend-auth-config.mjs';

const encoder = new TextEncoder();
const decoder = new TextDecoder('utf-8', { fatal: true });
const maxTokenResponseBytes = 32 * 1024;
const maxSigningKeysBytes = 64 * 1024;
const flowTTL = 600;

export function toBase64Url(bytes) {
  let binary = '';
  for (let i = 0; i < bytes.length; i++) binary += String.fromCharCode(bytes[i]);
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export function fromBase64Url(str) {
  if (typeof str !== 'string' || !/^[A-Za-z0-9_-]+$/.test(str)) {
    throw new Error('Invalid base64url');
  }
  const padded = str.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - (str.length % 4)) % 4);
  const binary = atob(padded);
  const out = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) out[i] = binary.charCodeAt(i);
  return out;
}

export function toHex(bytes) {
  let out = '';
  for (let i = 0; i < bytes.length; i++) out += bytes[i].toString(16).padStart(2, '0');
  return out;
}

export function fromHex(hex) {
  if (typeof hex !== 'string' || hex.length % 2 !== 0 || !/^[0-9a-f]+$/i.test(hex)) {
    throw new Error('Invalid hex string');
  }
  const out = new Uint8Array(hex.length / 2);
  for (let i = 0; i < out.length; i++) out[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  return out;
}

export function randomToken(byteLength = 32) {
  const bytes = new Uint8Array(byteLength);
  crypto.getRandomValues(bytes);
  return toBase64Url(bytes);
}

export async function sha256Bytes(input) {
  const data = typeof input === 'string' ? encoder.encode(input) : input;
  return new Uint8Array(await crypto.subtle.digest('SHA-256', data));
}

export async function sha256Hex(input) {
  return toHex(await sha256Bytes(input));
}

export async function sha256Base64Url(input) {
  return toBase64Url(await sha256Bytes(input));
}

export async function importHmacKey(rawKeyBytes) {
  return crypto.subtle.importKey('raw', rawKeyBytes, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
}

export async function hmacSha256Hex(cryptoKey, text) {
  const sig = await crypto.subtle.sign('HMAC', cryptoKey, encoder.encode(text));
  return toHex(new Uint8Array(sig));
}

export async function hmacSha256Base64Url(cryptoKey, text) {
  const sig = await crypto.subtle.sign('HMAC', cryptoKey, encoder.encode(text));
  return toBase64Url(new Uint8Array(sig));
}

export function timingSafeEqualStrings(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string' || a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

export function validSubject(s) {
  return typeof s === 'string' && /^[A-Za-z0-9._-]{1,255}$/.test(s);
}

async function readBoundedText(response, limit) {
  // With redirect: 'manual', reject every redirect here without following it.
  // The staging workerd compatibility date does not support redirect: 'error'.
  const body = response.body;
  if (response.status !== 200 || !body || Number(response.headers.get('content-length')) > limit) {
    if (body) void body.cancel().catch(() => {});
    throw new Error('Invalid identity provider response');
  }
  const reader = body.getReader();
  const chunks = [];
  let total = 0;
  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > limit) {
        void reader.cancel().catch(() => {});
        throw new Error('Identity provider response too large');
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }
  const merged = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    merged.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return decoder.decode(merged);
}

export function validAdminEmail(email) {
  return typeof email === 'string' && email.length > 0 && email.length <= 254 &&
    /^[^@\s\p{C}]+@[^@\s\p{C}]+$/u.test(email);
}

// Pure Web Crypto Google OIDC verifier (RS256 + JWKS caching + bounded responses).
export function createWebGoogleVerifier({
  clientId,
  clientSecret,
  adminSubjects = [],
  adminEmails = [],
  kkuDomains = defaultKkuDomains,
  isAdminRevoked,
  fetcher = fetch,
  now = Date.now,
}) {
  if (![clientId, clientSecret].every(s => typeof s === 'string' && s.trim()) ||
      !Array.isArray(adminSubjects) || !adminSubjects.every(validSubject) ||
      !Array.isArray(adminEmails) || !adminEmails.every(validAdminEmail)) {
    throw new Error('Invalid Google sign-in configuration');
  }
  const configuredAdmins = new Set(adminSubjects);
  const configuredAdminEmails = new Set(adminEmails.map(email => email.toLowerCase()));
  const domains = new Set(googleWorkspaceDomains(kkuDomains));
  let jwksCache = { keys: new Map(), expiresAt: 0 };

  async function loadPublicKey(kid, forceRefresh = false) {
    const current = now();
    if (!forceRefresh && jwksCache.expiresAt > current && jwksCache.keys.has(kid)) {
      return jwksCache.keys.get(kid);
    }
    const res = await fetcher('https://www.googleapis.com/oauth2/v3/certs', {
      method: 'GET',
      redirect: 'manual',
      signal: AbortSignal.timeout(10_000),
    });
    const text = await readBoundedText(res, maxSigningKeysBytes);
    const parsed = JSON.parse(text);
    if (!parsed || !Array.isArray(parsed.keys)) throw new Error('Invalid Google JWKS');
    const cacheHeader = res.headers.get('cache-control') ?? '';
    const maxAgeMatch = /max-age=(\d+)/i.exec(cacheHeader);
    const ttlMs = Math.min(3600, Math.max(60, Number(maxAgeMatch?.[1] ?? 300))) * 1000;
    const imported = new Map();
    for (const jwk of parsed.keys) {
      if (jwk?.kty === 'RSA' && typeof jwk.kid === 'string' && (!jwk.alg || jwk.alg === 'RS256')) {
        const key = await crypto.subtle.importKey(
          'jwk',
          jwk,
          { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' },
          false,
          ['verify'],
        );
        imported.set(jwk.kid, key);
      }
    }
    jwksCache = { keys: imported, expiresAt: current + ttlMs };
    return imported.get(kid) ?? null;
  }

  return async ({ code, redirectUri, verifier, nonce }) => {
    const exchange = await fetcher('https://oauth2.googleapis.com/token', {
      method: 'POST',
      redirect: 'manual',
      signal: AbortSignal.timeout(10_000),
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        code,
        client_id: clientId,
        client_secret: clientSecret,
        code_verifier: verifier,
        grant_type: 'authorization_code',
        redirect_uri: redirectUri,
      }),
    });
    const tokenPayload = JSON.parse(await readBoundedText(exchange, maxTokenResponseBytes));
    const idToken = tokenPayload?.id_token;
    if (typeof idToken !== 'string' || !idToken) throw new Error('Token exchange did not return an identity');

    const parts = idToken.split('.');
    if (parts.length !== 3) throw new Error('Malformed JWT');
    const [headB64, payloadB64, sigB64] = parts;
    const header = JSON.parse(decoder.decode(fromBase64Url(headB64)));
    if (header?.alg !== 'RS256' || typeof header?.kid !== 'string' || !header.kid) {
      throw new Error('Unsupported JWT algorithm or key id');
    }
    let publicKey = await loadPublicKey(header.kid, false);
    if (!publicKey) publicKey = await loadPublicKey(header.kid, true);
    if (!publicKey) throw new Error('Unknown Google signing key');

    const signatureValid = await crypto.subtle.verify(
      'RSASSA-PKCS1-v1_5',
      publicKey,
      fromBase64Url(sigB64),
      encoder.encode(`${headB64}.${payloadB64}`),
    );
    if (!signatureValid) throw new Error('Invalid JWT signature');

    const claims = JSON.parse(decoder.decode(fromBase64Url(payloadB64)));
    const nowSec = Math.floor(now() / 1000);
    if (!['https://accounts.google.com', 'accounts.google.com'].includes(claims?.iss) ||
        claims.aud !== clientId ||
        (claims.azp !== undefined && claims.azp !== clientId) ||
        typeof claims.exp !== 'number' || claims.exp <= nowSec ||
        typeof claims.iat !== 'number' || claims.iat > nowSec + 60 || (nowSec - claims.iat) > flowTTL ||
        claims.nonce !== nonce || !validSubject(claims.sub)) {
      throw new Error('Unexpected Google identity');
    }
    if (claims.email_verified !== true || typeof claims.email !== 'string' ||
        claims.email.length > 254 || !/^[^@\s\p{C}]+@[^@\s\p{C}]+$/u.test(claims.email)) {
      return null;
    }
    const email = claims.email.toLowerCase();
    const domain = email.split('@')[1];
    const isGmail = domain === 'gmail.com' && claims.hd === undefined;
    const isKku = domains.has(domain) && typeof claims.hd === 'string' && claims.hd.toLowerCase() === domain;
    if (!isGmail && !isKku) return null;

    const revoked = isAdminRevoked ? await isAdminRevoked(claims.sub) : false;
    const isAdmin = (configuredAdmins.has(claims.sub) || configuredAdminEmails.has(email)) && !revoked;
    return {
      id: `google:${claims.sub}`,
      email,
      accountType: isKku ? 'kku' : 'gmail',
      role: isAdmin ? 'admin' : 'player',
    };
  };
}
