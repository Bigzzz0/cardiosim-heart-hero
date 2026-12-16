import { createHash, randomBytes } from 'node:crypto';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { existsSync, mkdirSync, readFileSync, writeFileSync, appendFileSync } from 'node:fs';

const folder = join(homedir(), '.cardiosim');
const file = join(folder, 'research.key');
mkdirSync(folder, { recursive: true, mode: 0o700 });
if (!existsSync(file)) writeFileSync(file, randomBytes(32), { flag: 'wx', mode: 0o600 });
const hash = createHash('sha256').update(readFileSync(file)).digest('hex');
const env = '.env.local';
const current = existsSync(env) ? readFileSync(env, 'utf8') : '';
const old = current.match(/^VITE_CARDIOSIM_ADMIN_HASH=(.*)$/m)?.[1];
if (old && old.trim() !== hash)
  throw Error('Existing verifier belongs to another key. Restore the original key before continuing.');
if (!old) appendFileSync(env, '\nVITE_CARDIOSIM_ADMIN_HASH=' + hash + '\n');
console.log('Research key stored outside the website at', file);
