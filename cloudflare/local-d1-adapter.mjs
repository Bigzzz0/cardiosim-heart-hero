// Local Cloudflare D1 binding emulator backed by Node 24's node:sqlite.
// Implements D1's prepare/bind/first/all/run/batch API with atomic batch transactions
// AND tracks D1 quota metrics (queries, batches, rows_read, rows_written) for Phase 5E tests.
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';

const schemaSql = readFileSync(new URL('./schema.sql', import.meta.url), 'utf8');

export function createLocalD1Database(file = ':memory:') {
  const sqlite = new DatabaseSync(file);
  sqlite.exec('PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 5000;');
  sqlite.exec(schemaSql);
  if (file !== ':memory:') {
    sqlite.exec('PRAGMA journal_mode = WAL; PRAGMA synchronous = NORMAL;');
  }

  const metrics = {
    queries: 0,
    batches: 0,
    rowsRead: 0,
    rowsWritten: 0,
  };

  function estimateRowsRead(sql, returnedCount) {
    const trimmed = sql.trimStart().toUpperCase();
    // Write-only statements still inspect PK/index rows; count at least 1 read when lookup/conflict applies.
    if (trimmed.startsWith('INSERT') || trimmed.startsWith('UPDATE') || trimmed.startsWith('DELETE')) {
      return Math.max(1, returnedCount);
    }
    // For aggregate/report CTE queries, D1 bills every table row scanned.
    // Estimate conservatively when query scans tables (players/rounds/play_events/round_order).
    if (trimmed.startsWith('WITH ') || trimmed.includes('FROM ROUNDS') || trimmed.includes('FROM PLAY_EVENTS')) {
      const scanTables = [];
      const lower = sql.toLowerCase();
      if (lower.includes('players')) scanTables.push('players');
      if (lower.includes('rounds')) scanTables.push('rounds');
      if (lower.includes('play_events') || lower.includes('report_events')) scanTables.push('play_events');
      if (lower.includes('round_order')) scanTables.push('round_order');
      if (scanTables.length > 0 && !lower.includes('where player_id=? and round_id=?') && !lower.includes('where player_id=? and event_id in')) {
        let scanned = 0;
        for (const t of scanTables) {
          scanned += sqlite.prepare(`SELECT COUNT(*) AS n FROM ${t}`).get().n;
        }
        return Math.max(returnedCount, scanned);
      }
    }
    return Math.max(1, returnedCount);
  }

  function executeStatement(sql, params, mode) {
    // Enforce Cloudflare D1's real 100 bound SQL parameter limit locally so regressions are caught early.
    if (params.length > 100) {
      throw new Error(`D1_ERROR: too many SQL variables (${params.length} > 100)`);
    }
    metrics.queries++;
    const prepared = sqlite.prepare(sql);
    const trimmed = sql.trimStart().toUpperCase();
    const returnsRows = trimmed.startsWith('SELECT') || trimmed.startsWith('WITH') || trimmed.includes('RETURNING');

    if (mode === 'run' && !returnsRows) {
      const info = prepared.run(...params);
      const changes = Number(info.changes ?? 0);
      metrics.rowsWritten += changes;
      metrics.rowsRead += estimateRowsRead(sql, 0);
      return { success: true, meta: { changes, rows_written: changes } };
    }

    const rows = prepared.all(...params);
    const changes = trimmed.startsWith('INSERT') || trimmed.startsWith('UPDATE') || trimmed.startsWith('DELETE')
      ? rows.length
      : 0;
    metrics.rowsWritten += changes;
    const read = estimateRowsRead(sql, rows.length);
    metrics.rowsRead += read;

    if (mode === 'first') return rows[0] ?? null;
    return {
      success: true,
      results: rows,
      meta: { changes, rows_read: read, rows_written: changes },
    };
  }

  function makeStatement(sql, params = []) {
    return {
      _sql: sql,
      _params: params,
      bind(...nextParams) {
        return makeStatement(sql, nextParams);
      },
      async first() {
        return executeStatement(sql, params, 'first');
      },
      async all() {
        return executeStatement(sql, params, 'all');
      },
      async run() {
        return executeStatement(sql, params, 'run');
      },
    };
  }

  return {
    prepare(sql) {
      return makeStatement(sql);
    },
    async batch(statements) {
      metrics.batches++;
      sqlite.exec('BEGIN IMMEDIATE');
      try {
        const out = [];
        for (const s of statements) {
          const trimmed = s._sql.trimStart().toUpperCase();
          const mode = trimmed.startsWith('SELECT') || trimmed.startsWith('WITH') || trimmed.includes('RETURNING') ? 'all' : 'run';
          out.push(executeStatement(s._sql, s._params, mode));
        }
        sqlite.exec('COMMIT');
        return out;
      } catch (error) {
        sqlite.exec('ROLLBACK');
        throw error;
      }
    },
    getMetrics() {
      return { ...metrics };
    },
    resetMetrics() {
      metrics.queries = 0;
      metrics.batches = 0;
      metrics.rowsRead = 0;
      metrics.rowsWritten = 0;
    },
    rawSqlite: sqlite,
    close() {
      sqlite.close();
    },
  };
}
