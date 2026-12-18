// Offline: no account data, secrets, files, environment, sockets or provider requests.
import { googleCallbackForOrigin, kkuDomainsFromList } from '../server/backend-auth-config.mjs';

const fields = ['--origin', '--registered-callback', '--kku-domains', '--audience'];
const usage = 'Usage: node scripts/check-google-registration.mjs --origin HTTPS_ORIGIN --registered-callback EXACT_GOOGLE_REDIRECT_URI --kku-domains APPROVED_DOMAIN[,DOMAIN] --audience external';
const args = process.argv.slice(2);
if (args.length === 1 && args[0] === '--help') {
  console.log(usage + '\nPublic metadata only. Do not supply secrets, account IDs, email addresses or tokens.');
} else {
  try {
    const values = new Map();
    if (args.length !== fields.length * 2) throw new Error(usage);
    for (let i = 0; i < args.length; i += 2) {
      if (!fields.includes(args[i]) || values.has(args[i]) || !args[i + 1] || args[i + 1].startsWith('--')) {
        throw new Error(usage);
      }
      values.set(args[i], args[i + 1]);
    }
    const expected = googleCallbackForOrigin(values.get('--origin'));
    if (values.get('--registered-callback') !== expected) {
      throw new Error('Redirect URI mismatch. Expected the exact origin plus /api/cardiosim/v1/auth/google/callback, with no trailing slash.');
    }
    const domains = kkuDomainsFromList(values.get('--kku-domains'));
    if (values.get('--audience') !== 'external') throw new Error('Personal Gmail requires External audience; this setup cannot be Internal-only.');
    console.log('PASS: public registration values agree locally; NOT a live Google, Workspace or HTTPS test.');
    console.log('Callback:', expected);
    console.log('KKU Workspace:', domains.join(', '), '| Personal Gmail: separate verified-account policy | OAuth scopes: openid email');
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
