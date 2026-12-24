// Online WAL-safe SQLite backup & verification CLI (Phase 5B).
// Uses Node 24's sqlite backup() API, verifies integrity & foreign keys on the
// written copy, writes a SHA-256 sidecar, and optionally prunes old backups.
// Never prints player emails, answers, or secrets.
import { createHash, randomBytes } from 'node:crypto';
import { chmodSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, statSync, unlinkSync, writeFileSync } from 'node:fs';
import { basename, join, resolve } from 'node:path';
import { backup, DatabaseSync } from 'node:sqlite';
import { fileURLToPath } from 'node:url';

const scopeMarkers = new Map([
  ['live', 0x43534c31],
  ['demo', 0x43534431],
]);

function sha256File(file) {
  return createHash('sha256').update(readFileSync(file)).digest('hex');
}

function stamp(date = new Date()) {
  return date.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}Z$/, 'Z');
}

export async function backupSqliteDatabase({
  source,
  destDir,
  scope = 'live',
  prefix = 'cardiosim-backup',
  keep = 14,
  now = () => new Date(),
}) {
  if (!source || !destDir) throw new Error('Both source and destDir are required');
  const expectedMarker = scopeMarkers.get(scope);
  if (!expectedMarker) throw new Error('Invalid scope: expected live or demo');
  if (!/^[a-zA-Z0-9._-]{1,64}$/.test(prefix)) throw new Error('Invalid backup filename prefix');
  if (!Number.isInteger(keep) || keep < 1 || keep > 3650) throw new Error('Invalid --keep count (1..3650)');

  const sourcePath = resolve(source);
  const outDir = resolve(destDir);
  mkdirSync(outDir, { recursive: true, mode: 0o700 });

  const id = `${prefix}-${stamp(now())}-${randomBytes(3).toString('hex')}`;
  const tempFile = join(outDir, `.${id}.tmp.sqlite`);
  const finalFile = join(outDir, `${id}.sqlite`);
  const sidecarFile = finalFile + '.sha256';

  let schemaVersion;
  let counts;
  const reader = new DatabaseSync(sourcePath, { readOnly: true });
  try {
    const appId = reader.prepare('PRAGMA application_id').get().application_id;
    if (appId !== expectedMarker) {
      throw new Error(`Unexpected SQLite application_id (expected ${scope} scope)`);
    }
    schemaVersion = reader.prepare('PRAGMA user_version').get().user_version;
    if (schemaVersion !== 1) {
      throw new Error(`Unsupported SQLite user_version: ${schemaVersion}`);
    }
    await backup(reader, tempFile);
  } catch (error) {
    rmSync(tempFile, { force: true });
    throw error;
  } finally {
    reader.close();
  }

  try {
    // Verify the written backup independently before promoting it.
    const verify = new DatabaseSync(tempFile, { readOnly: true });
    try {
      const integrity = verify.prepare('PRAGMA integrity_check').get().integrity_check;
      if (integrity !== 'ok') throw new Error(`Backup integrity_check failed: ${integrity}`);
      const fk = verify.prepare('PRAGMA foreign_key_check').all();
      if (fk.length !== 0) throw new Error(`Backup foreign_key_check failed (${fk.length} rows)`);
      counts = {
        players: verify.prepare('SELECT COUNT(*) AS n FROM players').get().n,
        rounds: verify.prepare('SELECT COUNT(*) AS n FROM rounds').get().n,
        play_events: verify.prepare('SELECT COUNT(*) AS n FROM play_events').get().n,
        round_order: verify.prepare('SELECT COUNT(*) AS n FROM round_order').get().n,
      };
    } finally {
      verify.close();
    }

    if (typeof process.geteuid === 'function') chmodSync(tempFile, 0o600);
    renameSync(tempFile, finalFile);
    const sha256 = sha256File(finalFile);
    writeFileSync(sidecarFile, `${sha256}  ${basename(finalFile)}\n`, { mode: 0o600 });
    const bytes = statSync(finalFile).size;

    // Prune oldest backups matching this prefix beyond `keep`.
    const pattern = new RegExp(`^${prefix.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}-\\d{8}T\\d{6}Z-[0-9a-f]{6}\\.sqlite$`);
    const existing = readdirSync(outDir)
      .filter(name => pattern.test(name))
      .sort();
    const pruned = [];
    while (existing.length > keep) {
      const oldest = existing.shift();
      unlinkSync(join(outDir, oldest));
      rmSync(join(outDir, oldest + '.sha256'), { force: true });
      pruned.push(oldest);
    }

    return {
      ok: true,
      backupFile: finalFile,
      sidecarFile,
      sha256,
      bytes,
      scope,
      schemaVersion,
      counts,
      pruned,
    };
  } catch (error) {
    rmSync(tempFile, { force: true });
    throw error;
  }
}

function parseArgs(argv) {
  const args = {};
  for (let i = 0; i < argv.length; i++) {
    const flag = argv[i];
    if (flag === '--source' || flag === '--dest-dir' || flag === '--scope' || flag === '--prefix' || flag === '--keep') {
      args[flag.slice(2)] = argv[++i];
    } else {
      throw new Error(`Unknown argument: ${flag}`);
    }
  }
  return args;
}

if (resolve(process.argv[1] ?? '') === fileURLToPath(import.meta.url)) {
  try {
    const args = parseArgs(process.argv.slice(2));
    if (!args.source || !args['dest-dir']) {
      console.error('Usage: node scripts/backup-sqlite.mjs --source <db.sqlite> --dest-dir <dir> [--scope live|demo] [--keep 14] [--prefix cardiosim-backup]');
      process.exit(2);
    }
    const result = await backupSqliteDatabase({
      source: args.source,
      destDir: args['dest-dir'],
      scope: args.scope ?? 'live',
      prefix: args.prefix ?? 'cardiosim-backup',
      keep: args.keep ? Number(args.keep) : 14,
    });
    console.log(JSON.stringify(result, null, 2));
  } catch (error) {
    console.error(error.message);
    process.exit(1);
  }
}
