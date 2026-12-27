// Zero-cost Cloudflare D1 encrypted backup & isolated restore verification CLI.
// Exports D1 via `wrangler d1 export --remote`, optionally encrypts with AES-256-GCM
// (when `keyHex` / `CARDIOSIM_BACKUP_KEY` is provided), replays SQL into a fresh isolated
// test SQLite database to verify integrity, foreign keys, table counts, AND research score
// checksums, writes a private SHA-256 sidecar, and optionally prunes local backup files.
// Never modifies D1 research data and never prints emails, answers, or secrets.
import { execFileSync } from 'node:child_process';
import { createCipheriv, createDecipheriv, createHash, randomBytes } from 'node:crypto';
import { chmodSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, statSync, unlinkSync, writeFileSync } from 'node:fs';
import { basename, join, resolve } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { fileURLToPath } from 'node:url';
import { createSecurityAlerter } from '../cloudflare/security-alerts.mjs';

const ENC_MAGIC = Buffer.from('CSBK1'); // 5-byte magic header for AES-256-GCM backups

function stamp(date = new Date()) {
  return date.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}Z$/, 'Z');
}

function sha256File(file) {
  return createHash('sha256').update(readFileSync(file)).digest('hex');
}

function parseKeyHex(keyHex) {
  if (typeof keyHex !== 'string' || !/^[0-9a-f]{64}$/i.test(keyHex.trim())) {
    throw new Error('Backup encryption key must be a 64-hex (256-bit) string');
  }
  return Buffer.from(keyHex.trim(), 'hex');
}

export function encryptBackupBuffer(plaintextBuf, keyHex) {
  const key = parseKeyHex(keyHex);
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', key, iv);
  const ciphertext = Buffer.concat([cipher.update(plaintextBuf), cipher.final()]);
  const tag = cipher.getAuthTag();
  return Buffer.concat([ENC_MAGIC, iv, tag, ciphertext]);
}

export function decryptBackupBuffer(encryptedBuf, keyHex) {
  const key = parseKeyHex(keyHex);
  if (!Buffer.isBuffer(encryptedBuf) || encryptedBuf.byteLength < ENC_MAGIC.length + 12 + 16 ||
      !encryptedBuf.subarray(0, ENC_MAGIC.length).equals(ENC_MAGIC)) {
    throw new Error('Invalid encrypted backup header');
  }
  const ivStart = ENC_MAGIC.length;
  const tagStart = ivStart + 12;
  const bodyStart = tagStart + 16;
  const iv = encryptedBuf.subarray(ivStart, tagStart);
  const tag = encryptedBuf.subarray(tagStart, bodyStart);
  const ciphertext = encryptedBuf.subarray(bodyStart);
  const decipher = createDecipheriv('aes-256-gcm', key, iv);
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(ciphertext), decipher.final()]);
}

export function verifyD1SqlText(sql) {
  if (typeof sql !== 'string' || !sql.trim()) throw new Error('Backup SQL dump is empty');
  const db = new DatabaseSync(':memory:');
  try {
    // A D1 dump may load child tables before their parents. Check all FKs after replay.
    db.exec('PRAGMA foreign_keys = OFF;');
    db.exec(sql);
    const integrity = db.prepare('PRAGMA integrity_check').get().integrity_check;
    if (integrity !== 'ok') throw new Error(`Restored D1 SQL integrity_check failed: ${integrity}`);
    const fk = db.prepare('PRAGMA foreign_key_check').all();
    if (fk.length !== 0) throw new Error(`Restored D1 SQL foreign_key_check failed (${fk.length} rows)`);
    const count = table => db.prepare(`SELECT COUNT(*) AS n FROM ${table}`).get().n;
    const hasTable = name => Boolean(db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name=?").get(name));
    const scoreSums = db.prepare(`
      SELECT
        COUNT(*) AS roundsWithPayload,
        COALESCE(SUM(CAST(json_extract(payload, '$.preScore') AS REAL)), 0) AS preScoreSum,
        COALESCE(SUM(CAST(json_extract(payload, '$.postScore') AS REAL)), 0) AS postScoreSum,
        COALESCE(SUM(CAST((SELECT json_extract(value, '$.score') FROM json_each(payload, '$.cases')
          WHERE json_extract(value, '$.caseId')='case-01' LIMIT 1) AS REAL)), 0) AS case1ScoreSum,
        COALESCE(SUM(CAST((SELECT json_extract(value, '$.score') FROM json_each(payload, '$.cases')
          WHERE json_extract(value, '$.caseId')='case-02' LIMIT 1) AS REAL)), 0) AS case2ScoreSum
      FROM rounds
    `).get();
    // Deterministic per-table digests cover every restored column, including answers and events.
    // Keep them internal to the verifier so the public job log contains no research data.
    const rowDigests = {};
    const tables = db.prepare("SELECT name FROM sqlite_schema WHERE type='table' ORDER BY name").all();
    for (const { name } of tables) {
      const quote = value => '"' + value.replaceAll('"', '""') + '"';
      const keys = db.prepare('SELECT name FROM pragma_table_info(?) WHERE pk > 0 ORDER BY pk').all(name);
      const order = keys.length ? keys.map(k => quote(k.name)).join(',') : 'rowid';
      const rows = db.prepare(`SELECT * FROM ${quote(name)} ORDER BY ${order}`);
      rows.setReadBigInts(true);
      const hash = createHash('sha256');
      for (const row of rows.iterate()) {
        hash.update(JSON.stringify(row, (_, v) => typeof v === 'bigint' ? { integer: v.toString() } : v) + '\n');
      }
      rowDigests[name] = hash.digest('hex');
    }
    return {
      rowDigests,
      integrity: 'ok',
      counts: {
        players: count('players'),
        rounds: count('rounds'),
        play_events: count('play_events'),
        round_order: count('round_order'),
        ...(hasTable('round_revisions') ? { round_revisions: count('round_revisions') } : {}),
        ...(hasTable('case_verifications') ? { case_verifications: count('case_verifications') } : {}),
        revoked_admins: count('revoked_admins'),
        admin_audit_logs: count('admin_audit_logs'),
      },
      scoreChecksums: {
        roundsWithPayload: Number(scoreSums.roundsWithPayload ?? 0),
        preScoreSum: Number(scoreSums.preScoreSum ?? 0),
        postScoreSum: Number(scoreSums.postScoreSum ?? 0),
        case1ScoreSum: Number(scoreSums.case1ScoreSum ?? 0),
        case2ScoreSum: Number(scoreSums.case2ScoreSum ?? 0),
      },
    };
  } finally {
    db.close();
  }
}

export function verifyD1SqlBackup(sqlFile) {
  return verifyD1SqlText(readFileSync(sqlFile, 'utf8'));
}

export function verifyD1BackupSidecar(backupFile, sidecarFile = backupFile + '.sha256', { keyHex = '' } = {}) {
  const line = readFileSync(sidecarFile, 'utf8').trim();
  const [expectedHash, expectedName] = line.split(/\s+/);
  if (!expectedHash || !/^[0-9a-f]{64}$/i.test(expectedHash)) {
    throw new Error('Malformed SHA-256 sidecar file');
  }
  const actualHash = sha256File(backupFile);
  if (actualHash !== expectedHash.toLowerCase()) {
    throw new Error('Backup SHA-256 mismatch (file corrupted or modified)');
  }
  if (expectedName && expectedName !== basename(backupFile)) {
    throw new Error('Backup filename does not match sidecar');
  }
  const raw = readFileSync(backupFile);
  const sqlText = keyHex ? decryptBackupBuffer(raw, keyHex).toString('utf8') : raw.toString('utf8');
  return { ok: true, encrypted: Boolean(keyHex), sha256: actualHash, ...verifyD1SqlText(sqlText) };
}

export function backupD1Database({
  databaseName,
  destDir,
  prefix = 'cardiosim-d1-backup',
  keep = null,
  keyHex = '',
  now = () => new Date(),
  exporter,
}) {
  if (!databaseName || !destDir) throw new Error('--db <d1-name> and --dest-dir <dir> are required');
  if (!/^[a-zA-Z0-9._-]{1,64}$/.test(databaseName)) throw new Error('Invalid D1 database name');
  if (!/^[a-zA-Z0-9._-]{1,64}$/.test(prefix)) throw new Error('Invalid backup prefix');
  if (keep !== null && (!Number.isInteger(keep) || keep < 1 || keep > 3650)) throw new Error('Invalid --keep count (1..3650)');
  const encrypted = Boolean(keyHex);
  if (encrypted) parseKeyHex(keyHex);

  const outDir = resolve(destDir);
  mkdirSync(outDir, { recursive: true, mode: 0o700 });
  const id = `${prefix}-${stamp(now())}-${randomBytes(3).toString('hex')}`;
  const ext = encrypted ? '.sql.enc' : '.sql';
  const tempSqlFile = join(outDir, `.${id}.tmp.sql`);
  const tempOutFile = join(outDir, `.${id}.tmp${ext}`);
  const finalFile = join(outDir, `${id}${ext}`);
  const sidecarFile = finalFile + '.sha256';

  try {
    if (exporter) {
      exporter(tempSqlFile);
    } else {
      const localWrangler = resolve('node_modules/wrangler/bin/wrangler.js');
      execFileSync(process.execPath, [localWrangler, 'd1', 'export', databaseName, '--remote', '--output', tempSqlFile], {
        stdio: 'pipe',
        env: { ...process.env, CARDIOSIM_BACKUP_KEY: '', CARDIOSIM_ALERT_WEBHOOK_URL: '' },
      });
    }

    const sqlBuf = readFileSync(tempSqlFile);
    const beforeVerify = verifyD1SqlText(sqlBuf.toString('utf8'));
    if (encrypted) {
      const encBuf = encryptBackupBuffer(sqlBuf, keyHex);
      writeFileSync(tempOutFile, encBuf, { mode: 0o600 });
      rmSync(tempSqlFile, { force: true });
    } else {
      renameSync(tempSqlFile, tempOutFile);
    }
    if (typeof process.geteuid === 'function') chmodSync(tempOutFile, 0o600);
    renameSync(tempOutFile, finalFile);
    const sha256 = sha256File(finalFile);
    writeFileSync(sidecarFile, `${sha256}  ${basename(finalFile)}\n`, { mode: 0o600 });

    // Round-trip isolated restore verification (decrypt if encrypted -> replay into fresh test DB -> compare counts & scores)
    const restoredVerify = verifyD1BackupSidecar(finalFile, sidecarFile, { keyHex });
    if (JSON.stringify(restoredVerify.rowDigests) !== JSON.stringify(beforeVerify.rowDigests) ||
        JSON.stringify(restoredVerify.counts) !== JSON.stringify(beforeVerify.counts) ||
        JSON.stringify(restoredVerify.scoreChecksums) !== JSON.stringify(beforeVerify.scoreChecksums)) {
      throw new Error('Restored rows, counts or score checksums did not match source dump');
    }

    const bytes = statSync(finalFile).size;
    const pattern = new RegExp(`^${prefix.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}-\\d{8}T\\d{6}Z-[0-9a-f]{6}\\.sql(?:\\.enc)?$`);
    const existing = readdirSync(outDir).filter(name => pattern.test(name)).sort();
    const pruned = [];
    while (keep !== null && existing.length > keep) {
      const oldest = existing.shift();
      unlinkSync(join(outDir, oldest));
      rmSync(join(outDir, oldest + '.sha256'), { force: true });
      pruned.push(oldest);
    }
    return {
      ok: true,
      encrypted,
      backupFile: finalFile,
      sidecarFile,
      sha256,
      bytes,
      integrity: restoredVerify.integrity,
      counts: restoredVerify.counts,
      scoreChecksums: restoredVerify.scoreChecksums,
      pruned,
    };
  } catch (error) {
    rmSync(tempSqlFile, { force: true });
    rmSync(tempOutFile, { force: true });
    throw error;
  }
}

if (resolve(process.argv[1] ?? '') === fileURLToPath(import.meta.url)) {
  const args = { encrypt: false };
  const argv = process.argv.slice(2);
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === '--encrypt') args.encrypt = true;
    else if (['--db', '--dest-dir', '--keep', '--prefix', '--verify-file'].includes(argv[i])) {
      args[argv[i].slice(2)] = argv[++i];
    }
  }
  const keyHex = process.env.CARDIOSIM_BACKUP_KEY ?? '';
  if (args.encrypt && !/^[0-9a-f]{64}$/i.test(keyHex.trim())) {
    console.error('Provide CARDIOSIM_BACKUP_KEY (64 hex characters) before encrypted backup or verification.');
    process.exit(2);
  }
  if (process.env.GITHUB_ACTIONS === 'true' && !args.encrypt) {
    console.error('Only encrypted backups are allowed in Actions.');
    process.exit(2);
  }
  if (args['verify-file']) {
    try {
      const target = resolve(args['verify-file']);
      const verified = verifyD1BackupSidecar(target, target + '.sha256', { keyHex });
      console.log(JSON.stringify({ ok: verified.ok, encrypted: verified.encrypted, integrity: verified.integrity }));
      process.exit(0);
    } catch (error) {
      console.error('Backup verification failed.');
      process.exit(1);
    }
  }
  if (!args.db || !args['dest-dir']) {
    console.error('Usage: node scripts/backup-d1.mjs --db <d1-name> --dest-dir <dir> [--keep 30] [--encrypt]');
    process.exit(2);
  }
  try {
    const result = backupD1Database({
      databaseName: args.db,
      destDir: args['dest-dir'],
      prefix: args.prefix ?? 'cardiosim-d1-backup',
      keep: args.keep ? Number(args.keep) : null,
      keyHex,
    });
    console.log(JSON.stringify(process.env.GITHUB_ACTIONS === 'true'
      ? { ok: result.ok, encrypted: result.encrypted, integrity: result.integrity }
      : result, null, 2));
  } catch (error) {
    const alerter = createSecurityAlerter({ webhookUrl: process.env.CARDIOSIM_ALERT_WEBHOOK_URL ?? '' });
    const pending = [];
    alerter.observe('backup_failed', { stage: 'export_or_restore' }, { waitUntil: task => pending.push(task) });
    await Promise.allSettled(pending);
    console.error('D1 backup failed. Check export access, database name, schema and restore integrity.');
    process.exit(1);
  }
}
