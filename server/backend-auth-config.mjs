// Public settings only: shared by the live Google handler and the offline operator check.
export const googleCallbackPath = '/api/cardiosim/v1/auth/google/callback';
export const defaultKkuDomains = Object.freeze(['kkumail.com']);

// Bind the choice to the random state already stored and checked by both backends.
// Legacy links without an account parameter still accept either verified type.
export function googleLoginChoice(params, randomState, domains = defaultKkuDomains) {
  const values = params.getAll('account');
  if (!values.length) return { state: randomState };
  const [account] = values;
  if (values.length !== 1 || !['kku', 'gmail'].includes(account)) return null;
  const state = account + '.' + randomState;
  if (account === 'gmail') return { state };
  const allowed = googleWorkspaceDomains(domains);
  return { state, hd: allowed.length === 1 ? allowed[0] : '*' };
}

// Only call with state from a validated flow. Google's hd request is a hint.
export function googleAccountMismatch(state, accountType) {
  if (state.startsWith('kku.') && accountType !== 'kku') return 'kku_required';
  if (state.startsWith('gmail.') && accountType !== 'gmail') return 'gmail_required';
  return null;
}

export function googleCallbackForOrigin(origin) {
  let site;
  try { site = new URL(origin); } catch { /* Uniform, value-free diagnostic. */ }
  if (!site || site.protocol !== 'https:' || site.origin !== origin) {
    throw new Error('Use a canonical HTTPS origin only (no path or trailing slash)');
  }
  return site.origin + googleCallbackPath;
}

export function googleWorkspaceDomains(domains) {
  const label = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/i;
  if (!Array.isArray(domains) || domains.length === 0 || domains.some(domain => {
    if (typeof domain !== 'string' || domain.length > 253 || domain.toLowerCase() === 'gmail.com') return true;
    const labels = domain.split('.');
    return labels.length < 2 || !labels.every(part => label.test(part));
  })) {
    throw new Error('Provide at least one valid, institution-approved KKU Workspace domain; do not add gmail.com to this list');
  }
  return [...new Set(domains.map(domain => domain.toLowerCase()))];
}

export function kkuDomainsFromList(list = defaultKkuDomains.join(',')) {
  if (typeof list !== 'string') throw new Error('KKU Workspace domain list must be comma-separated text');
  return googleWorkspaceDomains(list.split(',').map(domain => domain.trim()));
}
