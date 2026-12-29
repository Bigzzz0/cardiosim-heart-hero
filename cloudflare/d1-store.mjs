// Async Cloudflare D1 storage adapter for CardioSim Heart Hero (Phase 5E).
// Cleanly separated from Node/SQLite (server/backend-store.mjs) and from HTTP routing.
// Uses only standard Cloudflare D1 bindings: db.prepare().bind().first()/all()/run() and db.batch().
import { deepEqual, hasResearchIntegrityViolation, reconcileCaseScore } from './validation.mjs';
import { certificateStore } from './certificates.mjs';
import { sha256Hex } from './web-crypto.mjs';
import { choicesSql, idleAfterMs, listedPage, listedSql, listedTotal } from '../server/admin-overview.mjs';

export class D1WriteConflict extends Error {}

const day = "date(first_seen_at,'+7 hours')";
const dateRange = query => [query.from ?? '0001-01-01', query.to ?? '9999-12-31'];
const mistakes = "kind IN ('wrong_target','wrong_confirmation')";
const matchingPoint = '(? IS NULL OR case_id=?) AND (? IS NULL OR stage_id=?)';

const activeRounds = `
  , eligible AS (
    SELECT o.*, o.rowid AS receipt, ${day} AS day FROM round_order o JOIN accounts a ON a.id=o.player_id
    WHERE ${day} BETWEEN ? AND ?
  ), scope AS (SELECT * FROM accounts WHERE id IN (SELECT player_id FROM eligible))
  , chosen AS (
    SELECT e.* FROM report_events e JOIN eligible o
      ON o.player_id=e.player_id AND e.round_id=+o.round_id`;

const rosterCte = `
  WITH RECURSIVE accounts AS (
    SELECT id, email, account_type AS accountType FROM players
    WHERE (?='' OR INSTR(LOWER(email), ?) > 0) AND (? IS NULL OR account_type=?)
  )${activeRounds})`;

const singleCte = `
  WITH RECURSIVE accounts AS (
    SELECT id, email, account_type AS accountType FROM players WHERE id=?
  )${activeRounds}
    WHERE (? IS NULL OR e.round_id=?)
  )`;

const roundStats = `
  SELECT o.player_id, COUNT(*) AS roundCount, MAX(COALESCE(r.updated_at, o.first_seen_at)) AS lastRound
  FROM eligible o
  LEFT JOIN rounds r ON r.player_id=o.player_id AND r.round_id=o.round_id
  GROUP BY o.player_id`;

const totalsSql = `
  , eu AS (
    SELECT player_id, COUNT(*) AS eventCount, MAX(received_at) AS lastEvent,
      SUM(CASE WHEN ${mistakes} AND ${matchingPoint} THEN 1 ELSE 0 END) AS mistakeCount
    FROM chosen GROUP BY player_id
  ), ru AS (${roundStats}), summary AS (
    SELECT p.*, COALESCE(ru.roundCount, 0) AS roundCount, COALESCE(eu.eventCount, 0) AS eventCount,
      COALESCE(eu.mistakeCount, 0) AS mistakeCount,
      NULLIF(MAX(COALESCE(ru.lastRound, ''), COALESCE(eu.lastEvent, '')), '') AS updatedAt
    FROM scope p LEFT JOIN ru ON ru.player_id=p.id LEFT JOIN eu ON eu.player_id=p.id
  )`;

const savedSql = `
  , saved AS (
    SELECT o.player_id, o.round_id, o.day, o.receipt, r.payload,
      json_extract(payload, '$.preScore') AS pre,
      json_extract(payload, '$.postScore') AS post
    FROM eligible o JOIN rounds r USING(player_id, round_id)
  ), marked AS (
    SELECT *, pre BETWEEN 0 AND 10 AND post BETWEEN 0 AND 10 AND
      (SELECT COUNT(DISTINCT value) FROM json_each(payload, '$.sent')
       WHERE value IN ('pre', 'post'))=2 AS paired
    FROM saved
  )`;

const scoreStatsSql = `
  SELECT COUNT(*) AS savedRounds,
    COUNT(*) FILTER (WHERE json_extract(payload, '$.step')='results') AS finished,
    COUNT(*) FILTER (WHERE paired) AS paired,
    AVG(pre) FILTER (WHERE paired) AS preMean,
    AVG(post) FILTER (WHERE paired) AS postMean
  FROM marked`;

const ratingSql = (step, key, count) => `
  CASE WHEN EXISTS (SELECT 1 FROM json_each(payload, '$.sent') WHERE value='${step}')
  THEN (SELECT CASE WHEN COUNT(value)=${count} THEN AVG(value) END FROM json_each(payload, '$.${key}')) END`;

const scalesSql = includeRounds => rosterCte + savedSql + `
  , rated AS MATERIALIZED (
    SELECT ${includeRounds ? 'player_id, receipt, day, payload,' : ''}
      ${ratingSql('before', 'confidenceBefore', 17)} AS beforeMean,
      ${ratingSql('after', 'confidenceAfter', 17)} AS afterMean,
      ${ratingSql('survey', 'surveyScores', 10)} AS satisfaction
    FROM saved
  )`;

const issueSql = `
  , bad AS (
    SELECT player_id, event_id, case_id, stage_id, kind, reason,
      CASE WHEN item_id IS NULL OR item_id='' THEN '' ELSE item_id || ':' END AS items,
      CASE WHEN target_id IS NULL OR target_id='' THEN '' ELSE target_id || ':' END AS targets,
      CASE WHEN INSTR(COALESCE(target_id, ''), ':')=0 THEN target_id END AS single_target
    FROM chosen WHERE ${mistakes} AND ${matchingPoint}
  ), parts(player_id, event_id, case_id, stage_id, kind, reason, item_id, target_id, items, targets, single_target, depth) AS (
    SELECT player_id, event_id, case_id, stage_id, kind, reason, NULL, NULL, items, targets, single_target, 0 FROM bad
    UNION ALL
    SELECT player_id, event_id, case_id, stage_id, kind, reason,
      NULLIF(SUBSTR(items, 1, INSTR(items, ':') - 1), ''),
      CASE WHEN targets='' THEN single_target ELSE NULLIF(SUBSTR(targets, 1, INSTR(targets, ':') - 1), '') END,
      SUBSTR(items, INSTR(items, ':') + 1), SUBSTR(targets, INSTR(targets, ':') + 1), single_target, depth + 1
    FROM parts WHERE items<>'' OR targets<>'' OR depth=0
  ), distinct_points AS (
    SELECT DISTINCT player_id, event_id, case_id, stage_id, kind, reason, item_id, target_id FROM parts WHERE depth>0
  ), issues AS (
    SELECT case_id AS caseId, stage_id AS stageId, kind, reason, item_id AS itemId, target_id AS targetId, COUNT(*) AS count
    FROM distinct_points GROUP BY case_id, stage_id, kind, reason, item_id, target_id
  )`;

const allOrdered = `
  SELECT * FROM (
    SELECT o.player_id, o.round_id, o.first_seen_at, ROW_NUMBER() OVER (ORDER BY o.rowid) AS roundNumber
    FROM round_order o WHERE o.player_id=?
  ) WHERE ${day} BETWEEN ? AND ?`;

function unpack({ payload, ...fields }) {
  return { ...fields, data: JSON.parse(payload) };
}

function unpackAdminRound(row) {
  const round = unpack(row);
  if (round.data && !Array.isArray(round.data.sent)) round.data.sent = [];
  if (round.data?.surveyScores) {
    round.data.surveyScores = Object.fromEntries(
      Object.entries(round.data.surveyScores).sort(([a], [b]) => Number(a.slice(1)) - Number(b.slice(1))),
    );
  }
  return round;
}

function normalizeSubject(subjectOrUserId) {
  if (typeof subjectOrUserId !== 'string') return null;
  const trimmed = subjectOrUserId.trim();
  const subject = trimmed.startsWith('google:') ? trimmed.slice('google:'.length) : trimmed;
  return /^[A-Za-z0-9._-]{1,255}$/.test(subject) ? subject : null;
}

const allowedAuditReports = new Set(['player', 'players', 'player_xlsx', 'players_xlsx', 'research_xlsx', 'admin_revoke']);

export function createD1Store(db, { now = () => new Date() } = {}) {
  if (!db || typeof db.prepare !== 'function' || typeof db.batch !== 'function') {
    throw new TypeError('A valid Cloudflare D1 binding is required');
  }

  const stmt = (sql, ...params) => db.prepare(sql).bind(...params);

  async function reportIssues(cte, scopeParams, { caseId = null, stageId = null, issueLimit, issueOffset }) {
    const pointParams = [caseId, caseId, stageId, stageId];
    const issueArgs = [...scopeParams, ...pointParams];
    const frequent = cte + `, grouped AS (
      SELECT case_id AS caseId, stage_id AS stageId, COUNT(*) AS count
      FROM chosen WHERE ${mistakes} GROUP BY case_id, stage_id
    )`;
    // Collapse 5 full play_events scans into 2: window total on issues + one grouped scan for frequent/case totals.
    const [issuesRes, groupedRes] = await db.batch([
      stmt(cte + issueSql + ' SELECT *, COUNT(*) OVER () AS _total FROM issues ORDER BY count DESC, caseId, stageId, kind, reason, itemId, targetId LIMIT ? OFFSET ?', ...issueArgs, issueLimit, issueOffset),
      stmt(frequent + ' SELECT caseId, stageId, count FROM grouped ORDER BY count DESC, caseId, stageId', ...scopeParams),
    ]);
    const issueRows = issuesRes.results ?? [];
    let issueTotal = issueRows[0]?._total ?? 0;
    if (issueRows.length === 0 && issueOffset > 0) {
      const totalRow = await stmt(cte + issueSql + ' SELECT COUNT(*) AS n FROM issues', ...issueArgs).first();
      issueTotal = totalRow?.n ?? 0;
    }
    const groupedRows = groupedRes.results ?? [];
    const byCase = new Map();
    for (const row of groupedRows) {
      byCase.set(row.caseId, (byCase.get(row.caseId) ?? 0) + Number(row.count ?? 0));
    }
    const caseTotals = [...byCase.entries()]
      .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
      .map(([caseId, count]) => ({ caseId, count }));
    return {
      issues: issueRows.map(({ _total, reason, ...r }) => (reason ? { ...r, reason } : r)),
      issueTotal,
      issueLimit,
      issueOffset,
      frequentMistakes: groupedRows.slice(0, 100),
      frequentMistakeTotal: groupedRows.length,
      caseTotals,
    };
  }

  async function caseVisits(playerId, rounds) {
    if (!rounds.length) return [];
    const res = await stmt(`
      SELECT e.round_id AS roundId, e.case_id AS caseId,
        COUNT(DISTINCT e.attempt_id) AS identifiedVisits,
        COUNT(*) FILTER (WHERE e.attempt_id IS NULL) AS unidentifiedEvents
      FROM json_each(?) r CROSS JOIN report_events e
      WHERE e.player_id=? AND e.round_id=+r.value
      GROUP BY e.round_id, e.case_id ORDER BY e.round_id, e.case_id`,
      JSON.stringify(rounds.map(r => r.roundId)), playerId).all();
    return res.results ?? [];
  }

  return {
    // --- Persistent Admin Revocation ---
    ...certificateStore(async (sql, ...args) => (await stmt(sql, ...args).all()).results ?? [],
      (sql, ...args) => stmt(sql, ...args).run(), now),
    async isAdminRevoked(subjectOrUserId) {
      const subject = normalizeSubject(subjectOrUserId);
      if (!subject) return false;
      const row = await stmt('SELECT 1 AS found FROM revoked_admins WHERE subject=?', subject).first();
      return Boolean(row);
    },
    async listRevokedAdmins() {
      const res = await stmt('SELECT subject, revoked_at AS revokedAt FROM revoked_admins ORDER BY revoked_at DESC, subject').all();
      return res.results ?? [];
    },
    async revokeAdminSubject(subjectOrUserId) {
      const subject = normalizeSubject(subjectOrUserId);
      if (!subject) throw new TypeError('Invalid admin subject');
      const existing = await stmt('SELECT subject, revoked_at AS revokedAt FROM revoked_admins WHERE subject=?', subject).first();
      if (existing) return { ...existing, alreadyRevoked: true };
      const revokedAt = now().toISOString();
      await db.batch([
        stmt('INSERT OR IGNORE INTO revoked_admins(subject, revoked_at) VALUES(?, ?)', subject, revokedAt),
        stmt("UPDATE sessions SET role='player' WHERE (user_id=? OR user_id=?) AND role='admin'", subject, 'google:' + subject),
      ]);
      return { subject, revokedAt, alreadyRevoked: false };
    },
    async restoreAdminSubject(subjectOrUserId) {
      const subject = normalizeSubject(subjectOrUserId);
      if (!subject) throw new TypeError('Invalid admin subject');
      const res = await stmt('DELETE FROM revoked_admins WHERE subject=?', subject).run();
      return { subject, restored: (res.meta?.changes ?? 0) > 0 };
    },

    // --- Stateless Worker Sessions & OAuth Flows ---
    async createSession(tokenHash, user, expiresAtMs, previousTokenHash = null) {
      const ops = [];
      if (previousTokenHash) {
        ops.push(stmt('DELETE FROM sessions WHERE token_hash=?', previousTokenHash));
      }
      ops.push(stmt(
        'INSERT INTO sessions(token_hash, user_id, email, account_type, role, expires_at_ms) VALUES(?, ?, ?, ?, ?, ?)',
        tokenHash, user.id, user.email, user.accountType, user.role, expiresAtMs,
      ));
      await db.batch(ops);
    },
    async getSession(tokenHash, nowMs) {
      const row = await stmt(
        'SELECT token_hash AS tokenHash, user_id AS id, email, account_type AS accountType, role, expires_at_ms AS expiresAtMs FROM sessions WHERE token_hash=?',
        tokenHash,
      ).first();
      if (!row) return null;
      if (row.expiresAtMs <= nowMs) {
        await stmt('DELETE FROM sessions WHERE token_hash=?', tokenHash).run();
        return null;
      }
      if (row.role === 'admin') {
        const subject = normalizeSubject(row.id);
        if (subject && await this.isAdminRevoked(subject)) {
          await stmt("UPDATE sessions SET role='player' WHERE token_hash=?", tokenHash).run();
          row.role = 'player';
        }
      }
      return {
        user: Object.freeze({ id: row.id, email: row.email, accountType: row.accountType, role: row.role }),
        expiresAtMs: row.expiresAtMs,
      };
    },
    async deleteSession(tokenHash) {
      await stmt('DELETE FROM sessions WHERE token_hash=?', tokenHash).run();
    },
    async revokeUserSessions(userId) {
      const res = await stmt('DELETE FROM sessions WHERE user_id=?', userId).run();
      return res.meta?.changes ?? 0;
    },
    async createOAuthFlow(tokenHash, { state, nonce, verifier, expiresAtMs }, previousTokenHash = null) {
      const ops = [];
      if (previousTokenHash) ops.push(stmt('DELETE FROM oauth_flows WHERE token_hash=?', previousTokenHash));
      ops.push(stmt(
        'INSERT INTO oauth_flows(token_hash, state, nonce, verifier, expires_at_ms) VALUES(?, ?, ?, ?, ?)',
        tokenHash, state, nonce, verifier, expiresAtMs,
      ));
      await db.batch(ops);
    },
    async consumeOAuthFlow(tokenHash, expectedState, nowMs) {
      const row = await stmt(
        'DELETE FROM oauth_flows WHERE token_hash=? AND state=? AND expires_at_ms > ? RETURNING state, nonce, verifier, expires_at_ms AS expiresAtMs',
        tokenHash, expectedState, nowMs,
      ).first();
      return row ?? null;
    },
    async deleteOAuthFlow(tokenHash) {
      await stmt('DELETE FROM oauth_flows WHERE token_hash=?', tokenHash).run();
    },

    // --- Classroom-Safe Fixed-Window Rate Limiter (1 atomic D1 write per check) ---
    async consumeRateLimit(bucketKey, limit, windowMs, nowMs) {
      const row = await stmt(`
        INSERT INTO rate_limits(bucket_key, window_start_ms, count) VALUES(?, ?, 1)
        ON CONFLICT(bucket_key) DO UPDATE SET
          window_start_ms = CASE WHEN excluded.window_start_ms - rate_limits.window_start_ms >= ? THEN excluded.window_start_ms ELSE rate_limits.window_start_ms END,
          count = CASE WHEN excluded.window_start_ms - rate_limits.window_start_ms >= ? THEN 1 ELSE rate_limits.count + 1 END
        RETURNING window_start_ms AS windowStartMs, count`,
        bucketKey, nowMs, windowMs, windowMs,
      ).first();
      if (!row || row.count <= limit) return 0;
      return Math.max(1, Math.ceil((row.windowStartMs + windowMs - nowMs) / 1000));
    },

    // --- Bounded Cleanup of Expired Sessions, OAuth Flows, and Stale Rate-Limit Windows ---
    async pruneExpiredAuthState(nowMs, { rateLimitWindowMs = 60_000 } = {}) {
      const rateCutoff = nowMs - rateLimitWindowMs * 2;
      const [sessRes, flowRes, rateRes] = await db.batch([
        stmt('DELETE FROM sessions WHERE expires_at_ms <= ?', nowMs),
        stmt('DELETE FROM oauth_flows WHERE expires_at_ms <= ?', nowMs),
        stmt('DELETE FROM rate_limits WHERE window_start_ms <= ?', rateCutoff),
      ]);
      return {
        sessionsDeleted: sessRes.meta?.changes ?? 0,
        flowsDeleted: flowRes.meta?.changes ?? 0,
        rateLimitsDeleted: rateRes.meta?.changes ?? 0,
      };
    },

    // --- Durable Fail-Closed Admin Audit Log ---
    async writeAdminAudit({ actor, report, status, at }) {
      if ((actor !== null && (typeof actor !== 'string' || !/^[0-9a-f]{64}$/.test(actor))) ||
          !allowedAuditReports.has(report) || !Number.isInteger(status) || status < 100 || status > 599 ||
          typeof at !== 'string' || at.length !== 24 || !Number.isFinite(Date.parse(at))) {
        throw new Error('Invalid admin audit record');
      }
      await stmt(
        'INSERT INTO admin_audit_logs(actor, report, status, at) VALUES(?, ?, ?, ?)',
        actor, report, status, at,
      ).run();
    },
    async listAdminAuditLogs(limit = 100) {
      const res = await stmt('SELECT actor, report, status, at FROM admin_audit_logs ORDER BY id DESC LIMIT ?', limit).all();
      return res.results ?? [];
    },

    // --- Learner Progress & Events ---
    async roundPage(userId, after = null, limit = 50) {
      if (!Number.isInteger(limit) || limit < 1 || limit > 100 ||
          (after !== null && (typeof after !== 'string' || !/^[a-zA-Z0-9_.:-]{1,128}$/.test(after)))) {
        throw new TypeError('Invalid progress pagination');
      }
      const res = after === null
        ? await stmt('SELECT round_id AS roundId, revision, updated_at AS updatedAt, payload FROM rounds WHERE player_id=? ORDER BY round_id LIMIT ?', userId, limit + 1).all()
        : await stmt('SELECT round_id AS roundId, revision, updated_at AS updatedAt, payload FROM rounds WHERE player_id=? AND round_id>? ORDER BY round_id LIMIT ?', userId, after, limit + 1).all();
      const page = [...(res.results ?? [])];
      const hasMore = page.length > limit;
      if (hasMore) page.pop();
      return { rounds: page.map(unpack), nextCursor: hasMore ? page.at(-1).roundId : null };
    },

    async listCaseVerifications(playerId, roundId = null) {
      const res = roundId === null
        ? await stmt(
            `SELECT round_id AS roundId, case_id AS caseId, revision, status, reported_score AS reportedScore,
              reported_mistakes AS reportedMistakes, reported_hints AS reportedHints,
              server_mistakes AS serverMistakes, server_successes AS serverSuccesses,
              event_count AS eventCount, reasons, verified_at AS verifiedAt
            FROM case_verifications WHERE player_id=? ORDER BY round_id, case_id`,
            playerId,
          ).all()
        : await stmt(
            `SELECT round_id AS roundId, case_id AS caseId, revision, status, reported_score AS reportedScore,
              reported_mistakes AS reportedMistakes, reported_hints AS reportedHints,
              server_mistakes AS serverMistakes, server_successes AS serverSuccesses,
              event_count AS eventCount, reasons, verified_at AS verifiedAt
            FROM case_verifications WHERE player_id=? AND round_id=? ORDER BY case_id`,
            playerId, roundId,
          ).all();
      return (res.results ?? []).map(row => ({ ...row, reasons: JSON.parse(row.reasons) }));
    },

    async reconcileRoundCases(playerId, roundId, revision, casesList, verifiedAt = now().toISOString()) {
      if (!Array.isArray(casesList) || casesList.length === 0) return [];
      const evRes = await stmt(
        'SELECT case_id AS caseId, attempt_id AS attemptId, kind, at_ms AS atMs FROM report_events WHERE player_id=? AND round_id=?',
        playerId, roundId,
      ).all();
      const events = evRes.results ?? [];
      const results = casesList.map(c => reconcileCaseScore(c, events));
      const ops = results.map(r => stmt(
        `INSERT INTO case_verifications(
          player_id, round_id, case_id, revision, status, reported_score, reported_mistakes, reported_hints,
          server_mistakes, server_successes, event_count, reasons, verified_at
        ) VALUES(?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(player_id, round_id, case_id) DO UPDATE SET
          revision=excluded.revision, status=excluded.status, reported_score=excluded.reported_score,
          reported_mistakes=excluded.reported_mistakes, reported_hints=excluded.reported_hints,
          server_mistakes=excluded.server_mistakes, server_successes=excluded.server_successes,
          event_count=excluded.event_count, reasons=excluded.reasons, verified_at=excluded.verified_at`,
        playerId, roundId, r.caseId, revision, r.status, r.reportedScore, r.reportedMistakes, r.reportedHints,
        r.serverMistakes, r.serverSuccesses, r.eventCount, JSON.stringify(r.reasons), verifiedAt,
      ));
      if (ops.length > 0) await db.batch(ops);
      return results;
    },

    async listRoundRevisions(playerId, roundId) {
      const res = await stmt(
        `SELECT revision, payload_sha256 AS payloadSha256, step, pre_score AS preScore,
          post_score AS postScore, case1_score AS case1Score, case2_score AS case2Score,
          recorded_at AS recordedAt
        FROM round_revisions WHERE player_id=? AND round_id=? ORDER BY revision`,
        playerId, roundId,
      ).all();
      return res.results ?? [];
    },

    async putRound(user, { roundId, revision, data }) {
      const updatedAt = now().toISOString();
      const serialized = JSON.stringify(data);
      const payloadSha256 = await sha256Hex(serialized);
      const caseScoreOf = id => data.cases?.find(c => c.caseId === id)?.score ?? null;
      const preScoreVal = data.sent?.includes('pre') ? (data.preScore ?? null) : null;
      const postScoreVal = data.sent?.includes('post') ? (data.postScore ?? null) : null;
      const case1ScoreVal = caseScoreOf('case-01');
      const case2ScoreVal = caseScoreOf('case-02');
      const recordRevisionSql = targetRev => stmt(
        `INSERT OR IGNORE INTO round_revisions(
          player_id, round_id, revision, payload_sha256, step, pre_score, post_score, case1_score, case2_score, recorded_at
        ) SELECT ?, ?, ?, ?, ?, ?, ?, ?, ?, ?
        WHERE EXISTS (SELECT 1 FROM rounds WHERE player_id=? AND round_id=? AND revision=? AND payload=?)`,
        user.id, roundId, targetRev, payloadSha256, data.step, preScoreVal, postScoreVal, case1ScoreVal, case2ScoreVal, updatedAt,
        user.id, roundId, targetRev, serialized,
      );
      const profileSql = stmt(`
        INSERT INTO players(id, email, account_type) VALUES(?, ?, ?)
        ON CONFLICT(id) DO UPDATE SET email=excluded.email, account_type=excluded.account_type
        WHERE email<>excluded.email OR account_type<>excluded.account_type`,
        user.id, user.email, user.accountType);

      if (revision === 0) {
        const [, insertRes] = await db.batch([
          profileSql,
          stmt('INSERT OR IGNORE INTO rounds(player_id, round_id, revision, payload, updated_at) VALUES(?, ?, 1, ?, ?)',
            user.id, roundId, serialized, updatedAt),
          stmt('INSERT OR IGNORE INTO round_order(player_id, round_id, first_seen_at) VALUES(?, ?, ?)',
            user.id, roundId, updatedAt),
          recordRevisionSql(1),
        ]);
        if ((insertRes.meta?.changes ?? 0) === 1) {
          if (data.cases?.length) {
            await this.reconcileRoundCases(user.id, roundId, 1, data.cases, updatedAt);
          }
          return { roundId, revision: 1, data, updatedAt };
        }
        const existing = await stmt(
          'SELECT round_id AS roundId, revision, updated_at AS updatedAt, payload FROM rounds WHERE player_id=? AND round_id=?',
          user.id, roundId,
        ).first();
        if (existing && existing.revision === 1 && deepEqual(JSON.parse(existing.payload), data)) {
          return unpack(existing);
        }
        throw new D1WriteConflict('revision_conflict');
      }

      const existing = await stmt(
        'SELECT round_id AS roundId, revision, updated_at AS updatedAt, payload FROM rounds WHERE player_id=? AND round_id=?',
        user.id, roundId,
      ).first();
      if (!existing) throw new D1WriteConflict('revision_conflict');
      const existingData = JSON.parse(existing.payload);
      if (existing.revision === revision + 1 && deepEqual(existingData, data)) {
        return unpack(existing);
      }
      if (existing.revision !== revision) {
        throw new D1WriteConflict('revision_conflict');
      }
      if (hasResearchIntegrityViolation(existingData, data)) {
        throw new D1WriteConflict('research_integrity_violation');
      }

      const [updateRes] = await db.batch([
        stmt(
          'UPDATE rounds SET revision=?, payload=?, updated_at=? WHERE player_id=? AND round_id=? AND revision=?',
          revision + 1, serialized, updatedAt, user.id, roundId, revision,
        ),
        recordRevisionSql(revision + 1),
      ]);
      if ((updateRes.meta?.changes ?? 0) === 1) {
        if (data.cases?.length) {
          await this.reconcileRoundCases(user.id, roundId, revision + 1, data.cases, updatedAt);
        }
        return { roundId, revision: revision + 1, data, updatedAt };
      }

      // Concurrent write won the race: re-read for idempotent retry or conflict.
      const raced = await stmt(
        'SELECT round_id AS roundId, revision, updated_at AS updatedAt, payload FROM rounds WHERE player_id=? AND round_id=?',
        user.id, roundId,
      ).first();
      if (raced && raced.revision === revision + 1 && deepEqual(JSON.parse(raced.payload), data)) {
        return unpack(raced);
      }
      throw new D1WriteConflict('revision_conflict');
    },

    async addEvents(user, events) {
      const receivedAt = now().toISOString();
      const deduped = new Map();
      for (const event of events) {
        if (deduped.has(event.eventId)) {
          if (!deepEqual(deduped.get(event.eventId), event)) {
            throw new D1WriteConflict('event_conflict');
          }
          continue;
        }
        deduped.set(event.eventId, event);
      }
      const uniqueIds = [...deduped.keys()];
      const idsJson = JSON.stringify(uniqueIds);
      const isUniqueConflict = error => {
        const msg = `${error?.message ?? ''} ${error?.cause?.message ?? ''}`;
        return /UNIQUE constraint failed|SQLITE_CONSTRAINT/i.test(msg);
      };

      const maxAttempts = 8;
      for (let attempt = 0; attempt < maxAttempts; attempt++) {
        // Always uses 2 bound SQL parameters regardless of batch size (1..200).
        const existingRes = await stmt(
          'SELECT event_id AS eventId, payload FROM play_events WHERE player_id=? AND event_id IN (SELECT value FROM json_each(?))',
          user.id, idsJson,
        ).all();
        const existingMap = new Map((existingRes.results ?? []).map(r => [r.eventId, JSON.parse(r.payload)]));

        const toInsert = [];
        const roundIds = new Set();
        for (const [eventId, event] of deduped) {
          if (existingMap.has(eventId)) {
            if (!deepEqual(existingMap.get(eventId), event)) {
              throw new D1WriteConflict('event_conflict');
            }
            continue;
          }
          toInsert.push(event);
          roundIds.add(event.roundId);
        }

        if (toInsert.length === 0) return uniqueIds;

        const ops = [
          stmt(`
            INSERT INTO players(id, email, account_type) VALUES(?, ?, ?)
            ON CONFLICT(id) DO UPDATE SET email=excluded.email, account_type=excluded.account_type
            WHERE email<>excluded.email OR account_type<>excluded.account_type`,
            user.id, user.email, user.accountType),
        ];
        for (const event of toInsert) {
          ops.push(stmt(
            'INSERT INTO play_events(player_id, event_id, payload, received_at) VALUES(?, ?, ?, ?)',
            user.id, event.eventId, JSON.stringify(event), receivedAt,
          ));
        }
        for (const roundId of roundIds) {
          ops.push(stmt(
            'INSERT OR IGNORE INTO round_order(player_id, round_id, first_seen_at) VALUES(?, ?, ?)',
            user.id, roundId, receivedAt,
          ));
        }
        try {
          await db.batch(ops);
          // If gameplay events arrived after a round already recorded case summaries,
          // re-reconcile non-destructively so INCOMPLETE can upgrade to VERIFIED or REVIEW_REQUIRED.
          for (const roundId of roundIds) {
            const savedRound = await stmt(
              'SELECT revision, payload FROM rounds WHERE player_id=? AND round_id=?',
              user.id, roundId,
            ).first();
            if (!savedRound) continue;
            const parsedRound = JSON.parse(savedRound.payload);
            if (Array.isArray(parsedRound.cases) && parsedRound.cases.length > 0) {
              await this.reconcileRoundCases(user.id, roundId, savedRound.revision, parsedRound.cases, receivedAt);
            }
          }
          return uniqueIds;
        } catch (error) {
          // A concurrent request from the same player inserted an overlapping eventId:
          // D1 rolled back this entire batch atomically. Re-read and either reconcile
          // identical/partial overlaps or surface 409 event_conflict with zero partial writes.
          if (isUniqueConflict(error) && attempt + 1 < maxAttempts) continue;
          throw error;
        }
      }
      throw new Error('Failed to settle concurrent event batch');
    },

    // --- Admin Reports & Research Export ---
    async players(query = {}) {
      const options = { limit: 25, offset: 0, issueLimit: 25, issueOffset: 0, ...query };
      const { q = '', accountType = null, caseId = null, stageId = null, status = null, step = null, sort, dir, limit, offset } = options;
      const search = q.trim().toLowerCase();
      const scopeParams = [search, search, accountType, accountType, ...dateRange(query)];
      const stats = rosterCte + totalsSql;
      const countArgs = [...scopeParams, caseId, caseId, stageId, stageId];

      if (options.researchRows) {
        const countRow = await stmt(rosterCte + savedSql + ' SELECT COUNT(*) AS total FROM saved', ...scopeParams).first();
        const total = countRow?.total ?? 0;
        if (total > limit || total === 0) return { total, rows: [] };
        const rowsRes = await stmt(scalesSql(true) + `
          SELECT DENSE_RANK() OVER (ORDER BY player_id) AS participant,
            ROW_NUMBER() OVER (PARTITION BY player_id ORDER BY receipt) AS sequence,
            day, payload, beforeMean, afterMean, satisfaction
          FROM rated ORDER BY player_id, receipt`, ...scopeParams).all();
        return { total, rows: rowsRes.results ?? [] };
      }

      const listed = stats + listedSql;
      const listedArgs = [...countArgs, new Date(now().getTime() - idleAfterMs).toISOString()];
      const picked = [status, status, step, step];
      const narrowed = Boolean(status || step);
      const pagedSql = listedPage(sort, dir).replace(' SELECT * FROM listed', ' SELECT *, COUNT(*) OVER () AS _total FROM listed');

      if (options.exportRows) {
        const playersRes = await stmt(listed + pagedSql, ...listedArgs, ...picked, limit, offset).all();
        const rawPlayers = playersRes.results ?? [];
        let total = rawPlayers[0]?._total ?? 0;
        if (rawPlayers.length === 0 && offset > 0) {
          const totalRow = await stmt(listed + listedTotal, ...listedArgs, ...picked).first();
          total = totalRow?.total ?? 0;
        }
        return { players: rawPlayers.map(({ _total, ...row }) => row), total };
      }

      // Combine overall totals + progress breakdown into one query over `listed` (1 full scan saved).
      const progressTotalsSql = `
        SELECT step, status, COUNT(*) AS players,
          COALESCE(SUM(roundCount), 0) AS roundCount,
          COALESCE(SUM(eventCount), 0) AS eventCount,
          COALESCE(SUM(mistakeCount), 0) AS mistakeCount
        FROM listed GROUP BY step, status ORDER BY step, status`;

      const [playersRes, progressTotalsRes, learningRes, casesRes, dailyRes, evalRes, choicesRes] = await db.batch([
        stmt(listed + pagedSql, ...listedArgs, ...picked, limit, offset),
        stmt(listed + progressTotalsSql, ...listedArgs),
        stmt(rosterCte + savedSql + scoreStatsSql, ...scopeParams),
        stmt(rosterCte + `
          SELECT json_extract(c.value, '$.caseId') AS caseId, COUNT(*) AS attempts,
            COUNT(json_extract(c.value, '$.score')) AS scored,
            AVG(json_extract(c.value, '$.score')) AS mean
          FROM eligible o JOIN rounds USING(player_id, round_id), json_each(rounds.payload, '$.cases') c
          GROUP BY caseId ORDER BY caseId`, ...scopeParams),
        stmt(rosterCte + ' SELECT day, COUNT(DISTINCT player_id) AS players, COUNT(*) AS rounds FROM eligible GROUP BY day ORDER BY day DESC LIMIT 14', ...scopeParams),
        stmt(scalesSql(false) + `
          SELECT COUNT(*) FILTER (WHERE beforeMean IS NOT NULL AND afterMean IS NOT NULL) AS pairs,
            AVG(beforeMean) FILTER (WHERE afterMean IS NOT NULL) AS beforeMean,
            AVG(afterMean) FILTER (WHERE beforeMean IS NOT NULL) AS afterMean,
            COUNT(satisfaction) AS surveys, AVG(satisfaction) AS satisfaction
          FROM rated`, ...scopeParams),
        stmt(rosterCte + choicesSql, ...scopeParams),
      ]);
      const rawPlayers = playersRes.results ?? [];
      const players = rawPlayers.map(({ _total, ...row }) => row);
      const progressRows = progressTotalsRes.results ?? [];
      let accounts = 0, roundCount = 0, eventCount = 0, mistakeCount = 0;
      const progress = [];
      for (const row of progressRows) {
        const count = Number(row.players ?? 0);
        accounts += count;
        roundCount += Number(row.roundCount ?? 0);
        eventCount += Number(row.eventCount ?? 0);
        mistakeCount += Number(row.mistakeCount ?? 0);
        progress.push({ step: row.step, status: row.status, players: count });
      }
      const totals = { roundCount, eventCount, mistakeCount };
      let total = narrowed ? (rawPlayers[0]?._total ?? 0) : accounts;
      if (narrowed && rawPlayers.length === 0 && offset > 0) {
        const totalRow = await stmt(listed + listedTotal, ...listedArgs, ...picked).first();
        total = totalRow?.total ?? 0;
      }
      const issueData = await reportIssues(rosterCte, scopeParams, options);
      return {
        players,
        total,
        accounts,
        totals,
        limit,
        offset,
        learning: { ...(learningRes.results?.[0] ?? {}), cases: casesRes.results ?? [] },
        daily: dailyRes.results ?? [],
        progress,
        choices: choicesRes.results ?? [],
        evaluation: evalRes.results?.[0] ?? { pairs: 0, beforeMean: null, afterMean: null, surveys: 0, satisfaction: null },
        ...issueData,
      };
    },

    async player(query) {
      const options = { eventLimit: 25, eventOffset: 0, issueLimit: 25, issueOffset: 0, roundLimit: 25, roundOffset: 0, ...query };
      const { playerId, roundId = null, caseId = null, stageId = null, eventLimit, eventOffset, roundLimit, roundOffset } = options;
      const orderedParams = [playerId, ...dateRange(query)];
      const scopeParams = [...orderedParams, roundId, roundId];

      if (options.exportRows) {
        const account = await stmt('SELECT id, email, account_type AS accountType FROM players WHERE id=?', playerId).first();
        if (!account) return null;
        const roundsRes = await stmt(`
          WITH ordered AS (${allOrdered}), selected AS MATERIALIZED (
            SELECT * FROM ordered WHERE (? IS NULL OR round_id=?) ORDER BY roundNumber LIMIT ?
          ), activity AS (
            SELECT o.roundNumber, COUNT(*) AS eventCount, COUNT(*) FILTER (WHERE ${mistakes}) AS mistakeCount,
              MAX(e.received_at) AS lastEvent FROM selected o
            CROSS JOIN report_events e WHERE e.player_id=o.player_id AND e.round_id=+o.round_id
            GROUP BY o.roundNumber
          )
          SELECT o.round_id AS roundId, o.roundNumber, r.revision, r.payload,
            MAX(COALESCE(r.updated_at, o.first_seen_at), COALESCE(a.lastEvent, o.first_seen_at)) AS lastActivityAt,
            COALESCE(a.eventCount, 0) AS eventCount, COALESCE(a.mistakeCount, 0) AS mistakeCount
          FROM selected o LEFT JOIN activity a ON a.roundNumber=o.roundNumber
          LEFT JOIN rounds r ON r.player_id=o.player_id AND r.round_id=o.round_id ORDER BY o.roundNumber`,
          ...scopeParams, roundLimit).all();
        const rounds = (roundsRes.results ?? []).map(unpackAdminRound);
        return { player: { ...account, rounds, caseVisits: await caseVisits(playerId, rounds) } };
      }

      const summary = await stmt(singleCte + totalsSql + ' SELECT * FROM summary',
        ...scopeParams, caseId, caseId, stageId, stageId).first();
      if (!summary) return null;
      const { id, email, accountType, roundCount, eventCount, mistakeCount } = summary;
      const batchOps = [
        stmt(`
          WITH ordered AS (${allOrdered})
          SELECT o.round_id AS roundId, o.roundNumber, r.revision, r.payload, COALESCE(r.updated_at, o.first_seen_at) AS updatedAt
          FROM ordered o LEFT JOIN rounds r ON r.player_id=? AND r.round_id=o.round_id
          WHERE (? IS NULL OR o.round_id=?)
          ORDER BY o.roundNumber LIMIT ? OFFSET ?`,
          ...orderedParams, id, roundId, roundId, roundLimit, roundOffset),
        stmt(`
          WITH ordered AS (${allOrdered}), attempts AS (
            SELECT round_id, case_id, attempt_id,
              ROW_NUMBER() OVER (PARTITION BY round_id, case_id ORDER BY MIN(seq)) AS attemptNumber
            FROM report_events WHERE player_id=? AND attempt_id IS NOT NULL AND (? IS NULL OR round_id=?)
            GROUP BY round_id, case_id, attempt_id
          )
          SELECT e.payload, o.roundNumber, a.attemptNumber FROM report_events e
          JOIN ordered o ON o.round_id=e.round_id
          LEFT JOIN attempts a ON a.round_id=e.round_id AND a.case_id=e.case_id AND a.attempt_id=e.attempt_id
          WHERE e.player_id=? AND (? IS NULL OR e.round_id=?)
          ORDER BY e.at_ms, e.seq LIMIT ? OFFSET ?`,
          ...orderedParams, id, roundId, roundId, id, roundId, roundId, eventLimit, eventOffset),
      ];
      if (!roundId) batchOps.push(stmt(singleCte + savedSql + scoreStatsSql, ...scopeParams));

      const batchResults = await db.batch(batchOps);
      const rounds = (batchResults[0].results ?? []).map(unpackAdminRound);
      const events = (batchResults[1].results ?? []).map(({ payload, roundNumber, attemptNumber }) => ({
        ...JSON.parse(payload), roundNumber, ...(attemptNumber == null ? {} : { attemptNumber }),
      }));
      const issueData = await reportIssues(singleCte, scopeParams, options);
      const caseVerifications = await this.listCaseVerifications(id, roundId);
      return {
        player: { id, email, accountType, rounds, events, caseVisits: await caseVisits(id, rounds), caseVerifications },
        totals: { roundCount, eventCount, mistakeCount },
        ...(!roundId && { scores: batchResults[2].results?.[0] }),
        eventLimit,
        eventOffset,
        roundLimit,
        roundOffset,
        ...issueData,
      };
    },
  };
}
