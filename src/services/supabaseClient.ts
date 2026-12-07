import { createClient, type SupabaseClient } from '@supabase/supabase-js';

type EnvRecord = Record<string, string | undefined>;

function readEnv(): EnvRecord {
  try {
    const meta = import.meta as unknown as { env?: EnvRecord };
    return meta?.env ?? {};
  } catch {
    return {};
  }
}

export function parseAllowedEmailDomains(raw: string | undefined): string[] {
  if (!raw) return [];
  return raw
    .split(',')
    .map((part) => part.trim().toLowerCase().replace(/^@+/, ''))
    .filter(Boolean);
}

/**
 * Checks whether an email address is allowed by the configured domain allowlist.
 * Returns true when no domains are configured (open access during initial rollout).
 */
export function isEmailAllowed(
  email: string | null | undefined,
  allowedDomainsOverride?: string[],
): boolean {
  const allowedDomains =
    allowedDomainsOverride ?? parseAllowedEmailDomains(readEnv().VITE_ALLOWED_EMAIL_DOMAINS);
  if (allowedDomains.length === 0) return true;
  if (!email) return false;

  const trimmed = email.trim().toLowerCase();
  const atIndex = trimmed.lastIndexOf('@');
  if (atIndex <= 0 || atIndex === trimmed.length - 1) return false;

  const domain = trimmed.slice(atIndex + 1);
  return allowedDomains.some((allowed) => domain === allowed);
}

export function getAllowedEmailDomains(): string[] {
  return parseAllowedEmailDomains(readEnv().VITE_ALLOWED_EMAIL_DOMAINS);
}

export function isSupabaseConfigured(): boolean {
  const env = readEnv();
  return Boolean(env.VITE_SUPABASE_URL?.trim() && env.VITE_SUPABASE_ANON_KEY?.trim());
}

let cachedClient: SupabaseClient | null | undefined;

export function getSupabaseClient(): SupabaseClient | null {
  if (cachedClient !== undefined) return cachedClient;

  const env = readEnv();
  const url = env.VITE_SUPABASE_URL?.trim();
  const anonKey = env.VITE_SUPABASE_ANON_KEY?.trim();

  if (!url || !anonKey) {
    cachedClient = null;
    return null;
  }

  cachedClient = createClient(url, anonKey, {
    auth: {
      persistSession: true,
      autoRefreshToken: true,
      detectSessionInUrl: true,
      storageKey: 'cardiosim.supabase.auth.v1',
    },
  });
  return cachedClient;
}
