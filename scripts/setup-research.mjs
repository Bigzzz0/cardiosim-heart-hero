import { createHash, randomBytes } from 'node:crypto';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { parseEnv } from 'node:util';
import {
  appendFileSync, closeSync, constants, existsSync, fstatSync, lstatSync,
  mkdirSync, openSync, readFileSync, writeFileSync,
} from 'node:fs';

const folder = join(homedir(), '.cardiosim');
const file = join(folder, 'research.key');
const env = '.env.local';
const current = existsSync(env) ? readFileSync(env, 'utf8') : '';
const field = 'VITE_CARDIOSIM_ADMIN_HASH';
const verifier = parseEnv(current)[field];
const restore = 'Restore the original research key and matching verifier from your backup.';

// Restoring a backup can change its permissions. Check rather than silently
// modifying the operator's files. Windows ACLs need to be checked separately.
const owner = process.geteuid?.();
const ownerOnly = info => owner === undefined || (info.uid === owner && (info.mode & 0o077) === 0);
const missing = 'Research key missing from this installation. ' + restore;
let directory = lstatSync(folder, { throwIfNoEntry: false });
if (!directory) {
  if (verifier !== undefined) throw Error(missing);
  mkdirSync(folder, { recursive: true, mode: 0o700 });
  directory = lstatSync(folder);
}
if (!directory.isDirectory() || !ownerOnly(directory))
  throw Error('Use a private research key directory owned by your account (0700 on POSIX).');

let key;
const entry = lstatSync(file, { throwIfNoEntry: false });
if (entry) {
  const privateKey = 'Use a private, regular research key file owned by your account (0600 on POSIX).';
  if (!entry.isFile() || !ownerOnly(entry)) throw Error(privateKey);
  const fd = openSync(file, constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0) | (constants.O_NONBLOCK ?? 0));
  try {
    const info = fstatSync(fd);
    if (!info.isFile() || !ownerOnly(info)) throw Error(privateKey);
    if (info.size !== 32) throw Error('Incomplete research key. ' + restore);
    key = readFileSync(fd);
    if (key.length !== 32) throw Error('Incomplete research key. ' + restore);
  } finally { closeSync(fd); }
} else {
  // A verifier marks an existing installation, even when its value is blank.
  // Do not put a new, unrelated key in the missing original's place.
  if (verifier !== undefined) throw Error(missing);
  key = randomBytes(32);
  writeFileSync(file, key, { flag: 'wx', mode: 0o600 });
}
const hash = createHash('sha256').update(key).digest('hex');
if (verifier !== undefined && verifier !== hash)
  throw Error('Existing verifier does not match the research key. ' + restore);
if (verifier === undefined) appendFileSync(env, '\n' + field + '=' + hash + '\n', { mode: 0o600 });
console.log('Research key stored outside the website at', file);
