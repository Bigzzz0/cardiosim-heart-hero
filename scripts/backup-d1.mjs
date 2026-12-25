// Zero-cost Cloudflare D1 backup & SQL restore verification CLI (Phase 5E).
// Exports D1 via `wrangler d1 export --remote` (or verifies an existing SQL dump file),
// replays the SQL into a fresh temporary SQLite database to verify integrity & counts,
// writes a private SHA-256 sidecar, and prunes old backups (--keep N).
// Never prints player emails, answers, or secrets.
import { execFileSync } from 'node:child_process';
import { createHash, randomBytes } from 'node:crypto';
import { chmodSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, statSync, unlinkSync, writeFileSync } from 'node:fs';
import { basename, join, resolve } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { fileURLToPath } from 'node:url';

function stamp(date = new Date()) {
  return date.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}Z$/, 'Z');
}

function sha256File(file) {
  return createHash('sha256').update(readFileSync(file)).digest('hex');
}

export function verifyD1SqlBackup(sqlFile) {
  const sql = readFileSync(sqlFile, 'utf8');
  if (!sql.trim()) throw new Error('Backup SQL dump is empty');
  const db = new DatabaseSync(':memory:');
  try {
    db.exec('PRAGMA foreign_keys = ON;');
    db.exec(sql);
    const integrity = db.prepare('PRAGMA integrity_check').get().integrity_check;
    if (integrity !== 'ok') throw new Error(`Restored D1 SQL integrity_check failed: ${integrity}`);
    const fk = db.prepare('PRAGMA foreign_key_check').all();
    if (fk.length !== 0) throw new Error(`Restored D1 SQL foreign_key_check failed (${fk.length} rows)`);
    const count = table => db.prepare(`SELECT COUNT(*) AS n FROM ${table}`).get().n;
    return {
      integrity: 'ok',
      counts: {
        players: count('players'),
        rounds: count('rounds'),
        play_events: count('play_events'),
        round_order: count('round_order'),
        revoked_admins: count('revoked_admins'),
        admin_audit_logs: count('admin_audit_logs'),
      },
    };
  } finally {
    db.close();
  }
}

export function backupD1Database({
  databaseName,
  destDir,
  prefix = 'cardiosim-d1-backup',
  keep = 30,
  now = () => new Date(),
  exporter,
}) {
  if (!databaseName || !destDir) throw new Error('--db <d1-name> and --dest-dir <dir> are required');
  if (!/^[a-zA-Z0-9._-]{1,64}$/.test(databaseName)) throw new Error('Invalid D1 database name');
  if (!/^[a-zA-Z0-9._-]{1,64}$/.test(prefix)) throw new Error('Invalid backup prefix');
  if (!Number.isInteger(keep) || keep < 1 || keep > 3650) throw new Error('Invalid --keep count (1..3650)');

  const outDir = resolve(destDir);
  mkdirSync(outDir, { recursive: true, mode: 0o700 });
  const id = `${prefix}-${stamp(now())}-${randomBytes(3).toString('hex')}`;
  const tempFile = join(outDir, `.${id}.tmp.sql`);
  const finalFile = join(outDir, `${id}.sql`);
  const sidecarFile = finalFile + '.sha256';

  try {
    if (exporter) {
      exporter(tempFile);
    } else {
      const npx = process.platform === 'win32' ? 'npx.cmd' : 'npx';
      execFileSync(npx, ['--no-install', 'wrangler', 'd1', 'export', databaseName, '--remote', '--output', tempFile], {
        stdio: 'pipe',
      });
    }
    const verified = verifyD1SqlBackup(tempFile);
    if (typeof process.geteuid === 'function') chmodSync(tempFile, 0o600);
    renameSync(tempFile, finalFile);
    const sha256 = sha256File(finalFile);
    writeFileSync(sidecarFile, `${sha256}  ${basename(finalFile)}\n`, { mode: 0o600 });
    const bytes = statSync(finalFile).size;

    const pattern = new RegExp(`^${prefix.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}-\\d{8}T\\d{6}Z-[0-9a-f]{6}\\.sql$`);
    const existing = readdirSync(outDir).filter(name => pattern.test(name)).sort();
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
      ...verified,
      pruned,
    };
  } catch (error) {
    rmSync(tempFile, { force: true });
    throw error;
  }
}

if (resolve(process.argv[1] ?? '') === fileURLToPath(import.meta.url)) {
  const args = {};
  const argv = process.argv.slice(2);
  for (let i = 0; i < argv.length; i++) {
    if (['--db', '--dest-dir', '--keep', '--prefix'].includes(argv[i])) {
      args[argv[i].slice(2)] = argv[++i];
    }
  }
  if (!args.db || !args['dest-dir']) {
    console.error('Usage: node scripts/backup-d1.mjs --db <cardiosim-staging-db> --dest-dir <dir> [--keep 30]');
    process.exit(2);
  }
  try {
    console.log(JSON.stringify(backupD1Database({
      databaseName: args.db,
      destDir: args['dest-dir'],
      prefix: args.prefix ?? 'cardiosim-d1-backup',
      keep: args.keep ? Number(args.keep) : 30,
    }), null, 2));
  } catch (error) {
    console.error(error.message);
    process.exit(1);
  }
}
