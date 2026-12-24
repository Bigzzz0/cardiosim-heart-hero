// Host operator CLI for persistent admin privilege revocation (Phase 5A).
// Writes directly to SQLite (WAL), so a running backend-serve.mjs process enforces
// the revocation on the very next request AND across process restarts.
// Never prints player emails, answers, or secrets.
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createBackendStore } from '../server/backend-store.mjs';

export function manageAdmins({ action, dbPath, scope = 'live', subject }) {
  if (!dbPath) throw new Error('--db <path> is required');
  if (!['list', 'revoke', 'restore'].includes(action)) {
    throw new Error('Action must be one of: list, revoke, restore');
  }
  const store = createBackendStore(resolve(dbPath), { scope });
  try {
    if (action === 'list') {
      return { action, scope, revokedAdmins: store.listRevokedAdmins() };
    }
    if (!subject) throw new Error('--subject <google-sub> is required for ' + action);
    if (action === 'revoke') {
      return { action, scope, ...store.revokeAdminSubject(subject) };
    }
    return { action, scope, ...store.restoreAdminSubject(subject) };
  } finally {
    store.close();
  }
}

function parseArgs(argv) {
  const [action, ...rest] = argv;
  const args = { action };
  for (let i = 0; i < rest.length; i++) {
    const flag = rest[i];
    if (flag === '--db' || flag === '--scope' || flag === '--subject') {
      args[flag.slice(2)] = rest[++i];
    } else {
      throw new Error('Unknown argument: ' + flag);
    }
  }
  return args;
}

if (resolve(process.argv[1] ?? '') === fileURLToPath(import.meta.url)) {
  try {
    const args = parseArgs(process.argv.slice(2));
    if (!args.action || !args.db) {
      console.error('Usage: node scripts/manage-admins.mjs <list|revoke|restore> --db <db.sqlite> [--scope live|demo] [--subject <google-sub>]');
      process.exit(2);
    }
    const result = manageAdmins({
      action: args.action,
      dbPath: args.db,
      scope: args.scope ?? 'live',
      subject: args.subject,
    });
    console.log(JSON.stringify(result, null, 2));
  } catch (error) {
    console.error(error.message);
    process.exit(1);
  }
}
