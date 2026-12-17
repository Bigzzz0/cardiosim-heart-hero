import { createHash, randomBytes } from 'node:crypto';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { parseEnv } from 'node:util';
import { appendFileSync, existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';

const folder = join(homedir(), '.cardiosim');
const file = join(folder, 'research.key');
const env = '.env.local';
const current = existsSync(env) ? readFileSync(env, 'utf8') : '';
const field = 'VITE_CARDIOSIM_ADMIN_HASH';
const verifier = parseEnv(current)[field];
const restore = 'Restore the original research key and matching verifier from your backup.';

let key;
if (existsSync(file)) {
  const info = statSync(file);
  if (!info.isFile() || info.size !== 32) throw Error('Incomplete research key. ' + restore);
  key = readFileSync(file);
  if (key.length !== 32) throw Error('Incomplete research key. ' + restore);
} else {
  // A verifier marks an existing installation, even when its value is blank.
  // Do not put a new, unrelated key in the missing original's place.
  if (verifier !== undefined) throw Error('Research key missing from this installation. ' + restore);
  mkdirSync(folder, { recursive: true, mode: 0o700 });
  key = randomBytes(32);
  writeFileSync(file, key, { flag: 'wx', mode: 0o600 });
}
const hash = createHash('sha256').update(key).digest('hex');
if (verifier !== undefined && verifier !== hash)
  throw Error('Existing verifier does not match the research key. ' + restore);
if (verifier === undefined) appendFileSync(env, '\n' + field + '=' + hash + '\n', { mode: 0o600 });
console.log('Research key stored outside the website at', file);
