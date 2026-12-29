import { closeSync, constants, fstatSync, lstatSync, openSync, realpathSync } from 'node:fs';
import { dirname, isAbsolute, normalize } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { certificateSchema, certificateStore, earnedPassSchema } from '../cloudflare/certificates.mjs';
import { isDeepStrictEqual } from 'node:util';
import { choicesSql, idleAfterMs, listedPage, listedSql, listedTotal, progressSql } from './admin-overview.mjs';

export class WriteConflict extends Error {}

// Authoritative server-side answer keys for knowledge test editions.
// Kept in sync with src/data/preTestData.ts, postTestData.ts and knowledgeVersions.ts (verified by unit tests).
export const KNOWLEDGE_ANSWER_KEYS = Object.freeze({
  'final-1': Object.freeze({
    pre: Object.freeze({ 1: 'ง', 2: 'ค', 3: 'ค', 4: 'ข', 5: 'ค', 6: 'ข', 7: 'ก', 8: 'ก', 9: 'ข', 10: 'ก' }),
    post: Object.freeze({ 1: 'ก', 2: 'ข', 3: 'ข', 4: 'ง', 5: 'ค', 6: 'ง', 7: 'ข', 8: 'ค', 9: 'ก', 10: 'ง' }),
  }),
  'reflection-2026-12-20': Object.freeze({
    pre: Object.freeze({ 1: 'ง', 2: 'ก', 3: 'ค', 4: 'ข', 5: 'ค', 6: 'ข', 7: 'ก', 8: 'ก', 9: 'ข', 10: 'ก' }),
    post: Object.freeze({ 1: 'ก', 2: 'ข', 3: 'ข', 4: 'ง', 5: 'ค', 6: 'ง', 7: 'ข', 8: 'ค', 9: 'ก', 10: 'ง' }),
  }),
});

// Classify and recompute what can be verified on the server vs what is client-reported.
// Never mutates the stored snapshot; flags discrepancies, incomplete submissions, and editions.
export function verifyRoundDataQuality(data) {
  const sent = new Set(Array.isArray(data?.sent) ? data.sent : []);
  const knowledgeVersion = typeof data?.version === 'string' ? data.version : null;
  const keySet = knowledgeVersion ? KNOWLEDGE_ANSWER_KEYS[knowledgeVersion] : undefined;
  const issues = [];

  function checkQuiz(step, answerKey, scoreKey) {
    const submitted = sent.has(step);
    const answers = data?.[answerKey] ?? {};
    const keys = Array.from({ length: 10 }, (_, i) => String(i + 1));
    const answeredCount = keys.filter(k => ['ก', 'ข', 'ค', 'ง'].includes(answers[k])).length;
    const complete = answeredCount === 10;
    const clientScore = Number.isSafeInteger(data?.[scoreKey]) ? data[scoreKey] : null;
    const serverScore = keySet && complete
      ? keys.reduce((sum, k) => sum + (answers[k] === keySet[step][k] ? 1 : 0), 0)
      : null;
    const matchesClient = serverScore !== null && clientScore !== null ? serverScore === clientScore : null;
    if (submitted && !complete) issues.push(`${step}_incomplete_submission`);
    if (submitted && complete && !keySet) issues.push('unknown_knowledge_version');
    if (submitted && matchesClient === false) issues.push(`${step}_score_mismatch`);
    return { submitted, answeredCount, expectedCount: 10, complete, clientScore, serverScore, matchesClient };
  }

  function checkScale(step, field, count, min, max, prefix = '') {
    const submitted = sent.has(step);
    const values = data?.[field] ?? {};
    const valid = [];
    for (let i = 1; i <= count; i++) {
      const v = values[prefix + i];
      if (Number.isSafeInteger(v) && v >= min && v <= max) valid.push(v);
    }
    const complete = valid.length === count;
    const serverMean = complete ? valid.reduce((a, b) => a + b, 0) / count : null;
    if (submitted && !complete) issues.push(`${step}_incomplete_submission`);
    return { submitted, answeredCount: valid.length, expectedCount: count, complete, serverMean };
  }

  const versions = {
    knowledge: knowledgeVersion,
    confidence: data?.instrumentVersions?.confidence ?? null,
    satisfaction: data?.instrumentVersions?.satisfaction ?? null,
  };
  if (!data?.instrumentVersions) issues.push('missing_instrument_versions');

  return {
    versions,
    serverVerifiable: {
      pre: checkQuiz('pre', 'preAnswers', 'preScore'),
      post: checkQuiz('post', 'postAnswers', 'postScore'),
      confidenceBefore: checkScale('before', 'confidenceBefore', 17, 0, 10),
      confidenceAfter: checkScale('after', 'confidenceAfter', 17, 0, 10),
      satisfaction: checkScale('survey', 'surveyScores', 10, 1, 5, 'q'),
    },
    clientReportedOnly: (Array.isArray(data?.cases) ? data.cases : []).map(c => ({
      caseId: c.caseId,
      score: c.score,
      attempts: c.attempts,
      mistakes: c.mistakes,
      hints: c.hints,
      durationMs: c.durationMs,
    })),
    issues: [...new Set(issues)],
  };
}

function liveDirectoryOwner(file) {
  if (typeof process.geteuid !== 'function' || !isAbsolute(file) || normalize(file) !== file) {
    throw new Error('Live SQLite requires a normalized absolute path on POSIX');
  }
  const owner = process.geteuid();
  const directory = dirname(file);
  if (realpathSync(directory) !== directory) throw new Error('Live SQLite directory must not use symlinks');
  const parent = lstatSync(directory);
  if (!parent.isDirectory() || parent.uid !== owner || (parent.mode & 0o777) !== 0o700) {
    throw new Error('Live SQLite directory must be owned by the service user and mode 0700');
  }
  // Trust the service owner and system administrators, not writable shared
  // directories. Sticky system parents (such as /tmp) are safe with the
  // service-owned private child and trusted ancestor ownership.
  for (let path = dirname(directory); ; path = dirname(path)) {
    const ancestor = lstatSync(path);
    if (!ancestor.isDirectory() || (ancestor.uid !== 0 && ancestor.uid !== owner) ||
        ((ancestor.mode & 0o022) !== 0 && (ancestor.mode & 0o1000) === 0)) {
      throw new Error('Live SQLite needs trusted ancestor directories');
    }
    if (path === dirname(path)) break;
  }
  return owner;
}

function privateFile(info, owner) {
  if (!info.isFile() || info.nlink !== 1 || info.uid !== owner || (info.mode & 0o077) !== 0) {
    throw new Error('Live SQLite database and sidecars must be private, service-owned regular files (mode 0600 recommended)');
  }
}

function checkLiveFiles(file, owner) {
  for (const suffix of ['', '-wal', '-shm', '-journal']) {
    const info = lstatSync(file + suffix, { throwIfNoEntry: false });
    if (info) privateFile(info, owner);
  }
}

// A wrong file path must never expose real records via the fixture login.
// Reserve separate application IDs for CardioSim Demo v1 and Live v1.
function openScoped(file, scope) {
  const marker = scope === 'demo' ? 0x43534431 : scope === 'live' ? 0x43534c31 : 0;
  if (!marker) throw new TypeError('Unknown CardioSim store scope');
  if (typeof file !== 'string' || !file) throw new TypeError('A SQLite path is required');
  let empty = true;
  if (file !== ':memory:') {
    const liveOwner = scope === 'live' ? liveDirectoryOwner(file) : undefined;
    if (liveOwner !== undefined) checkLiveFiles(file, liveOwner);
    const fd = openSync(file, constants.O_RDWR | constants.O_CREAT | (constants.O_NOFOLLOW ?? 0), 0o600);
    try {
      const info = fstatSync(fd);
      if (!info.isFile()) throw new Error('Not a regular SQLite file');
      if (liveOwner !== undefined) privateFile(info, liveOwner);
      empty = info.size === 0;
    } finally {
      closeSync(fd);
    }
  }
  const db = new DatabaseSync(file);
  try {
    db.exec('PRAGMA busy_timeout=5000; PRAGMA foreign_keys=ON; BEGIN IMMEDIATE');
    const id = db.prepare('PRAGMA application_id').get().application_id;
    if (id !== marker) {
      if (id !== 0 || !empty || db.prepare('SELECT 1 FROM sqlite_schema LIMIT 1').get()) {
        throw new Error('Unrecognized database or wrong CardioSim store scope');
      }
      db.exec('PRAGMA application_id=' + marker);
    }
    // Keep the initialization transaction open through the schema-version check
    // and migration. Do not persist a new journal mode before accepting this file.
    return db;
  } catch (error) {
    db.close();
    throw error;
  }
}

// The caller supplies a private location outside the web root, or explicitly
// chooses :memory: for tests. A live store must be explicitly requested.
export function createBackendStore(file, { scope = 'demo', now = () => new Date() } = {}) {
  const db = openScoped(file, scope);
  try {
    const { user_version } = db.prepare('PRAGMA user_version').get();
    if (user_version !== 0 && user_version !== 1) throw new Error('Unsupported CardioSim database version');
    db.exec(`
    CREATE TABLE IF NOT EXISTS players (
      id TEXT PRIMARY KEY,
      email TEXT NOT NULL,
      account_type TEXT NOT NULL CHECK(account_type IN ('kku','gmail'))
    ) STRICT;
    CREATE TABLE IF NOT EXISTS rounds (
      player_id TEXT NOT NULL REFERENCES players(id) ON DELETE CASCADE,
      round_id TEXT NOT NULL,
      revision INTEGER NOT NULL,
      payload TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      PRIMARY KEY (player_id,round_id)
    ) STRICT;
    -- Events may arrive before their round when a device reconnects.
    CREATE TABLE IF NOT EXISTS play_events (
      player_id TEXT NOT NULL REFERENCES players(id) ON DELETE CASCADE,
      event_id TEXT NOT NULL,
      payload TEXT NOT NULL,
      received_at TEXT NOT NULL,
      PRIMARY KEY (player_id,event_id)
    ) STRICT;
    CREATE TABLE IF NOT EXISTS round_order (
      player_id TEXT NOT NULL REFERENCES players(id) ON DELETE CASCADE,
      round_id TEXT NOT NULL,
      first_seen_at TEXT NOT NULL,
      PRIMARY KEY (player_id,round_id)
    ) STRICT;
    ${certificateSchema}
    ${earnedPassSchema}
    CREATE TABLE IF NOT EXISTS revoked_admins (
      subject TEXT PRIMARY KEY,
      revoked_at TEXT NOT NULL
    ) STRICT;
    CREATE INDEX IF NOT EXISTS events_round_idx ON play_events(player_id,json_extract(payload, '$.roundId'));
    CREATE INDEX IF NOT EXISTS events_timeline_idx ON play_events(player_id,json_extract(payload, '$.atMs'));
    CREATE VIEW IF NOT EXISTS report_events AS
      SELECT rowid AS seq,player_id,event_id,received_at,payload,
        json_extract(payload, '$.roundId') AS round_id,
        json_extract(payload, '$.attemptId') AS attempt_id,
        json_extract(payload, '$.caseId') AS case_id,
        json_extract(payload, '$.stageId') AS stage_id,
        json_extract(payload, '$.kind') AS kind,
        json_extract(payload, '$.itemId') AS item_id,
        json_extract(payload, '$.targetId') AS target_id,
        json_extract(payload, '$.reason') AS reason,
        json_extract(payload, '$.atMs') AS at_ms
      FROM play_events;
    `);
    // Populate round order for an existing prototype db once, before accepting
    // writes. For old records preserve the former snapshot insertion order,
    // then append those known by events only. New rounds use first receipt order.
    if (user_version === 0) {
      db.exec(`
        INSERT OR IGNORE INTO round_order(player_id,round_id,first_seen_at)
          SELECT player_id,round_id,updated_at FROM rounds ORDER BY rowid;
        INSERT OR IGNORE INTO round_order(player_id,round_id,first_seen_at)
          SELECT player_id,round_id,MIN(received_at) FROM report_events GROUP BY player_id,round_id ORDER BY MIN(seq);
        PRAGMA user_version=1;
      `);
    }
    db.exec('COMMIT; PRAGMA journal_mode=WAL; PRAGMA synchronous=NORMAL; PRAGMA temp_store=MEMORY');
    if (scope === 'live' && file !== ':memory:') checkLiveFiles(file, process.geteuid());
  } catch (error) {
    db.close();
    throw error;
  }

  const profile = db.prepare(`
    INSERT INTO players(id,email,account_type) VALUES(?,?,?)
    ON CONFLICT(id) DO UPDATE SET email=excluded.email, account_type=excluded.account_type
    WHERE email<>excluded.email OR account_type<>excluded.account_type`);
  const roundQuery = `
    SELECT round_id AS roundId,revision,updated_at AS updatedAt,payload
    FROM rounds WHERE player_id=?`;
  const listRounds = db.prepare(roundQuery + ' ORDER BY updated_at DESC,round_id');
  const firstRoundPage = db.prepare(roundQuery + ' ORDER BY round_id LIMIT ?');
  const nextRoundPage = db.prepare(roundQuery + ' AND round_id>? ORDER BY round_id LIMIT ?');
  const findRound = db.prepare(`
    SELECT round_id AS roundId,revision,updated_at AS updatedAt,payload
    FROM rounds WHERE player_id=? AND round_id=?`);
  const saveRound = db.prepare(`
    INSERT INTO rounds(player_id,round_id,revision,payload,updated_at) VALUES(?,?,?,?,?)
    ON CONFLICT(player_id,round_id) DO UPDATE SET
      revision=excluded.revision, payload=excluded.payload, updated_at=excluded.updated_at`);
  const addRoundOrder = db.prepare('INSERT OR IGNORE INTO round_order(player_id,round_id,first_seen_at) VALUES(?,?,?)');
  const findEvent = db.prepare('SELECT payload FROM play_events WHERE player_id=? AND event_id=?');
  const saveEvent = db.prepare('INSERT INTO play_events(player_id,event_id,payload,received_at) VALUES(?,?,?,?)');
  const findRevokedAdmin = db.prepare('SELECT subject,revoked_at AS revokedAt FROM revoked_admins WHERE subject=?');
  const insertRevokedAdmin = db.prepare('INSERT OR IGNORE INTO revoked_admins(subject,revoked_at) VALUES(?,?)');
  const deleteRevokedAdmin = db.prepare('DELETE FROM revoked_admins WHERE subject=?');
  const selectRevokedAdmins = db.prepare('SELECT subject,revoked_at AS revokedAt FROM revoked_admins ORDER BY revoked_at DESC,subject');
  function normalizeSubject(subjectOrUserId) {
    if (typeof subjectOrUserId !== 'string') return null;
    const trimmed = subjectOrUserId.trim();
    const subject = trimmed.startsWith('google:') ? trimmed.slice('google:'.length) : trimmed;
    return /^[A-Za-z0-9._-]{1,255}$/.test(subject) ? subject : null;
  }
  const unpack = ({ payload, ...fields }) => ({ ...fields, data: JSON.parse(payload) });
  const rounds = (id) => listRounds.all(id).map(unpack);
  function roundPage(id, after = null, limit = 50) {
    if (!Number.isInteger(limit) || limit < 1 || limit > 100 ||
        (after !== null && (typeof after !== 'string' || !/^[a-zA-Z0-9_.:-]{1,128}$/.test(after)))) {
      throw new TypeError('Invalid progress pagination');
    }
    // Primary key (player_id, round_id) bounds the scan. Use the immutable ID,
    // never updated_at or an offset, so changed and newly inserted rounds
    // cannot repeat records that a client has already visited.
    const page = after === null ? firstRoundPage.all(id, limit + 1) : nextRoundPage.all(id, after, limit + 1);
    const hasMore = page.length > limit;
    if (hasMore) page.pop();
    return { rounds: page.map(unpack), nextCursor: hasMore ? page.at(-1).roundId : null };
  }

  // The first server receipt is stable even when a later save replaces the snapshot.
  const day = "date(first_seen_at,'+7 hours')";
  const dateRange = query => [query.from ?? '0001-01-01', query.to ?? '9999-12-31'];
  const activeRounds = `
    , eligible AS (
      SELECT o.*,o.rowid AS receipt, ${day} AS day FROM round_order o JOIN accounts a ON a.id=o.player_id
      WHERE ${day} BETWEEN ? AND ?
    ), scope AS (SELECT * FROM accounts WHERE id IN (SELECT player_id FROM eligible))
    , chosen AS (
      SELECT e.* FROM report_events e JOIN eligible o
        ON o.player_id=e.player_id AND e.round_id=+o.round_id`;
  const roster = `
    WITH RECURSIVE accounts AS (
      SELECT id,email,account_type AS accountType FROM players
      WHERE (?='' OR INSTR(LOWER(email), ?) > 0) AND (? IS NULL OR account_type=?)
    )${activeRounds})`;
  const single = `
    WITH RECURSIVE accounts AS (
      SELECT id,email,account_type AS accountType FROM players WHERE id=?
    )${activeRounds}
      WHERE (? IS NULL OR e.round_id=?)
    )`;
  const roundStats = `
    SELECT o.player_id,COUNT(*) AS roundCount,MAX(COALESCE(r.updated_at,o.first_seen_at)) AS lastRound
    FROM eligible o
    LEFT JOIN rounds r ON r.player_id=o.player_id AND r.round_id=o.round_id
    GROUP BY o.player_id`;
  const matchingPoint = '(? IS NULL OR case_id=?) AND (? IS NULL OR stage_id=?)';
  const mistakes = "kind IN ('wrong_target','wrong_confirmation')";
  const totalsSql = `
    , eu AS (
      SELECT player_id, COUNT(*) AS eventCount, MAX(received_at) AS lastEvent,
        SUM(CASE WHEN ${mistakes} AND ${matchingPoint} THEN 1 ELSE 0 END) AS mistakeCount
      FROM chosen GROUP BY player_id
    ), ru AS (${roundStats}), summary AS (
      SELECT p.*, COALESCE(ru.roundCount,0) AS roundCount, COALESCE(eu.eventCount,0) AS eventCount,
        COALESCE(eu.mistakeCount,0) AS mistakeCount,
        NULLIF(MAX(COALESCE(ru.lastRound,''), COALESCE(eu.lastEvent,'')),'') AS updatedAt
      FROM scope p LEFT JOIN ru ON ru.player_id=p.id LEFT JOIN eu ON eu.player_id=p.id
    )`;
  const totalsResult = `
    SELECT COUNT(*) AS total,COALESCE(SUM(roundCount),0) AS roundCount,
      COALESCE(SUM(eventCount),0) AS eventCount,COALESCE(SUM(mistakeCount),0) AS mistakeCount
    FROM summary`;

  // Use the roster scope, not its current page. Events can precede the first
  // course save, so don't count an event-only round as a recorded course step.
  const daily = db.prepare(roster + `
    SELECT day,COUNT(DISTINCT player_id) AS players,COUNT(*) AS rounds
    FROM eligible GROUP BY day ORDER BY day DESC LIMIT 14`);
  const savedSql = `
    , saved AS (
      SELECT o.player_id,o.round_id,o.day,o.receipt,r.payload, json_extract(payload,'$.preScore') AS pre,
        json_extract(payload,'$.postScore') AS post
      FROM eligible o JOIN rounds r USING(player_id,round_id)
    ), marked AS (
      SELECT *, pre BETWEEN 0 AND 10 AND post BETWEEN 0 AND 10 AND
        (SELECT COUNT(DISTINCT value) FROM json_each(payload,'$.sent')
         WHERE value IN ('pre','post'))=2 AS paired
      FROM saved
    )`;
  const scoreStats = `
    SELECT COUNT(*) AS savedRounds,
      COUNT(*) FILTER (WHERE json_extract(payload,'$.step')='results') AS finished,
      COUNT(*) FILTER (WHERE paired) AS paired,
      AVG(pre) FILTER (WHERE paired) AS preMean,
      AVG(post) FILTER (WHERE paired) AS postMean
    FROM marked`;
  const learningSummary = db.prepare(roster + savedSql + scoreStats);
  const choices = db.prepare(roster + choicesSql);
  const personalScores = db.prepare(single + savedSql + scoreStats);
  // Only submitted, complete scales have a mean. Use the same rule for exports.
  const rating = (step, key, count) => `
    CASE WHEN EXISTS (SELECT 1 FROM json_each(payload,'$.sent') WHERE value='${step}')
    THEN (SELECT CASE WHEN COUNT(value)=${count} THEN AVG(value) END FROM json_each(payload,'$.${key}')) END`;
  const scales = includeRounds => roster + savedSql + `
    , rated AS MATERIALIZED (
      SELECT ${includeRounds ? 'player_id,receipt,day,payload,' : ''}
        ${rating('before','confidenceBefore',17)} AS beforeMean,
        ${rating('after','confidenceAfter',17)} AS afterMean,
        ${rating('survey','surveyScores',10)} AS satisfaction
      FROM saved
    )`;
  const evaluation = db.prepare(scales(false) + `
    SELECT COUNT(*) FILTER (WHERE beforeMean IS NOT NULL AND afterMean IS NOT NULL) AS pairs,
      AVG(beforeMean) FILTER (WHERE afterMean IS NOT NULL) AS beforeMean,
      AVG(afterMean) FILTER (WHERE beforeMean IS NOT NULL) AS afterMean,
      COUNT(satisfaction) AS surveys, AVG(satisfaction) AS satisfaction
    FROM rated`);
  const researchRows = db.prepare(scales(true) + `
    SELECT DENSE_RANK() OVER (ORDER BY player_id) AS participant,
      ROW_NUMBER() OVER (PARTITION BY player_id ORDER BY receipt) AS sequence,
      day,payload,beforeMean,afterMean,satisfaction
    FROM rated ORDER BY player_id,receipt`);
  const savedCount = db.prepare(roster + savedSql + ' SELECT COUNT(*) AS total FROM saved');
  const caseSummary = db.prepare(roster + `
    SELECT json_extract(c.value,'$.caseId') AS caseId, COUNT(*) AS attempts,
      COUNT(json_extract(c.value,'$.score')) AS scored,
      AVG(json_extract(c.value,'$.score')) AS mean
    FROM eligible o JOIN rounds USING(player_id,round_id), json_each(rounds.payload,'$.cases') c
    GROUP BY caseId ORDER BY caseId`);

  // Split the engine's colon-joined confirmation pairs before aggregation.
  // One committed confirmation can identify several wrong points, but counts
  // once in the event totals and at most once for any given pair.
  const issueSql = `
    , bad AS (
      SELECT player_id,event_id,case_id,stage_id,kind,reason,
        CASE WHEN item_id IS NULL OR item_id='' THEN '' ELSE item_id || ':' END AS items,
        CASE WHEN target_id IS NULL OR target_id='' THEN '' ELSE target_id || ':' END AS targets,
        CASE WHEN INSTR(COALESCE(target_id,''),':')=0 THEN target_id END AS single_target
      FROM chosen WHERE ${mistakes} AND ${matchingPoint}
    ), parts(player_id,event_id,case_id,stage_id,kind,reason,item_id,target_id,items,targets,single_target,depth) AS (
      SELECT player_id,event_id,case_id,stage_id,kind,reason,NULL,NULL,items,targets,single_target,0 FROM bad
      UNION ALL
      SELECT player_id,event_id,case_id,stage_id,kind,reason,
        NULLIF(SUBSTR(items,1,INSTR(items,':')-1),''),
        CASE WHEN targets='' THEN single_target ELSE NULLIF(SUBSTR(targets,1,INSTR(targets,':')-1),'') END,
        SUBSTR(items,INSTR(items,':')+1), SUBSTR(targets,INSTR(targets,':')+1),single_target,depth+1
      FROM parts WHERE items<>'' OR targets<>'' OR depth=0
    ), distinct_points AS (
      SELECT DISTINCT player_id,event_id,case_id,stage_id,kind,reason,item_id,target_id FROM parts WHERE depth>0
    ), issues AS (
      SELECT case_id AS caseId,stage_id AS stageId,kind,reason,item_id AS itemId,target_id AS targetId,COUNT(*) AS count
      FROM distinct_points GROUP BY case_id,stage_id,kind,reason,item_id,target_id
    )`;

  function reportIssues(cte, scopeParams, { caseId = null, stageId = null, issueLimit, issueOffset }) {
    const pointParams = [caseId, caseId, stageId, stageId];
    const issueArgs = [...scopeParams, ...pointParams];
    const issueTotal = db.prepare(cte + issueSql + ' SELECT COUNT(*) AS n FROM issues').get(...issueArgs).n;
    const issues = db.prepare(cte + issueSql + `
      SELECT * FROM issues ORDER BY count DESC,caseId,stageId,kind,reason,itemId,targetId LIMIT ? OFFSET ?`)
      .all(...issueArgs, issueLimit, issueOffset).map(({ reason, ...r }) => reason ? { ...r, reason } : r);
    const frequent = cte + `, grouped AS (
      SELECT case_id AS caseId,stage_id AS stageId,COUNT(*) AS count
      FROM chosen WHERE ${mistakes} GROUP BY case_id,stage_id
    )`;
    const frequentMistakes = db.prepare(frequent + ' SELECT * FROM grouped ORDER BY count DESC,caseId,stageId LIMIT 100')
      .all(...scopeParams);
    const frequentMistakeTotal = db.prepare(frequent + ' SELECT COUNT(*) AS n FROM grouped').get(...scopeParams).n;
    const caseTotals = db.prepare(frequent + ' SELECT caseId,SUM(count) AS count FROM grouped GROUP BY caseId ORDER BY caseId')
      .all(...scopeParams);
    return { issues, issueTotal, issueLimit, issueOffset, frequentMistakes, frequentMistakeTotal, caseTotals };
  }

  const allOrdered = `
    SELECT * FROM (
      SELECT o.player_id,o.round_id,o.first_seen_at,ROW_NUMBER() OVER (ORDER BY o.rowid) AS roundNumber
      FROM round_order o WHERE o.player_id=?
    ) WHERE ${day} BETWEEN ? AND ?`;
  const listAdminRounds = db.prepare(`
    WITH ordered AS (${allOrdered})
    SELECT o.round_id AS roundId,o.roundNumber,r.revision,r.payload,COALESCE(r.updated_at,o.first_seen_at) AS updatedAt
    FROM ordered o LEFT JOIN rounds r ON r.player_id=? AND r.round_id=o.round_id
    WHERE (? IS NULL OR o.round_id=?)
    ORDER BY o.roundNumber LIMIT ? OFFSET ?`);
  // Bound the selected rounds before aggregating their actual received events.
  // Count original events, not split mistake points or penalties on a scored case.
  // Keep selected rounds on the outside of the lookup. Unary + removes TEXT
  // affinity (not the value) so SQLite can use both keys of events_round_idx
  // on the JSON expression, instead of rescanning every event for the player.
  const exportAdminRounds = db.prepare(`
    WITH ordered AS (${allOrdered}), selected AS MATERIALIZED (
      SELECT * FROM ordered WHERE (? IS NULL OR round_id=?) ORDER BY roundNumber LIMIT ?
    ), activity AS (
      SELECT o.roundNumber,COUNT(*) AS eventCount,COUNT(*) FILTER (WHERE ${mistakes}) AS mistakeCount,
        MAX(e.received_at) AS lastEvent FROM selected o
      CROSS JOIN report_events e WHERE e.player_id=o.player_id AND e.round_id=+o.round_id
      GROUP BY o.roundNumber
    )
    SELECT o.round_id AS roundId,o.roundNumber,r.revision,r.payload,
      MAX(COALESCE(r.updated_at,o.first_seen_at),COALESCE(a.lastEvent,o.first_seen_at)) AS lastActivityAt,
      COALESCE(a.eventCount,0) AS eventCount,COALESCE(a.mistakeCount,0) AS mistakeCount
    FROM selected o LEFT JOIN activity a ON a.roundNumber=o.roundNumber
    LEFT JOIN rounds r ON r.player_id=o.player_id AND r.round_id=o.round_id ORDER BY o.roundNumber`);
  // q1…q10 are string keys, so unlike the numbered quiz answers they retain
  // the learner's click order. Order only the report copy, not the saved round.
  function unpackAdminRound(row) {
    const round = unpack(row);
    // Live writes require sent[], but older stored records are read as-is.
    // Missing history is not evidence of submission, even with complete answers.
    if (round.data && !Array.isArray(round.data.sent)) round.data.sent = [];
    if (round.data?.surveyScores) {
      round.data.surveyScores = Object.fromEntries(Object.entries(round.data.surveyScores)
        .sort(([a], [b]) => Number(a.slice(1)) - Number(b.slice(1))));
    }
    return round;
  }
  // Count identified case entries across *all* synced actions for just the requested rounds.
  // No per-event identifiers or unselected rounds leave the store. Older actions without an
  // attempt id cannot be converted to visits: keep their event count separately.
  const countCaseVisits = db.prepare(`
    SELECT e.round_id AS roundId,e.case_id AS caseId,COUNT(DISTINCT e.attempt_id) AS identifiedVisits,
      COUNT(*) FILTER (WHERE e.attempt_id IS NULL) AS unidentifiedEvents
    FROM json_each(?) r CROSS JOIN report_events e
    WHERE e.player_id=? AND e.round_id=+r.value
    GROUP BY e.round_id,e.case_id ORDER BY e.round_id,e.case_id`);
  const caseVisits = (id, rounds) => rounds.length
    ? countCaseVisits.all(JSON.stringify(rounds.map(r => r.roundId)), id) : [];
  const listAdminEvents = db.prepare(`
    WITH ordered AS (${allOrdered}), attempts AS (
      SELECT round_id,case_id,attempt_id,
        ROW_NUMBER() OVER (PARTITION BY round_id,case_id ORDER BY MIN(seq)) AS attemptNumber
      FROM report_events WHERE player_id=? AND attempt_id IS NOT NULL AND (? IS NULL OR round_id=?)
      GROUP BY round_id,case_id,attempt_id
    )
    SELECT e.payload,o.roundNumber,a.attemptNumber FROM report_events e
    JOIN ordered o ON o.round_id=e.round_id
    LEFT JOIN attempts a ON a.round_id=e.round_id AND a.case_id=e.case_id AND a.attempt_id=e.attempt_id
    WHERE e.player_id=? AND (? IS NULL OR e.round_id=?)
    ORDER BY e.at_ms,e.seq LIMIT ? OFFSET ?`);

  function read(fn) {
    db.exec('BEGIN');
    try { return fn(); }
    finally { db.exec('ROLLBACK'); }
  }

  // Serialize compare-and-swap across separate SQLite connections. No
  // network operations, async callbacks or read-then-write gaps inside.
  function write(user, fn) {
    db.exec('BEGIN IMMEDIATE');
    try {
      profile.run(user.id, user.email, user.accountType);
      const result = fn(now().toISOString());
      db.exec('COMMIT');
      return result;
    } catch (error) {
      db.exec('ROLLBACK');
      throw error;
    }
  }

  return {
    close: () => db.close(),
    isAdminRevoked(subjectOrUserId) {
      const subject = normalizeSubject(subjectOrUserId);
      return subject ? Boolean(findRevokedAdmin.get(subject)) : false;
    },
    listRevokedAdmins() {
      return selectRevokedAdmins.all();
    },
    revokeAdminSubject(subjectOrUserId) {
      const subject = normalizeSubject(subjectOrUserId);
      if (!subject) throw new TypeError('Invalid admin subject');
      db.exec('BEGIN IMMEDIATE');
      try {
        const existing = findRevokedAdmin.get(subject);
        if (existing) {
          db.exec('COMMIT');
          return { ...existing, alreadyRevoked: true };
        }
        const revokedAt = now().toISOString();
        insertRevokedAdmin.run(subject, revokedAt);
        db.exec('COMMIT');
        return { subject, revokedAt, alreadyRevoked: false };
      } catch (error) {
        db.exec('ROLLBACK');
        throw error;
      }
    },
    restoreAdminSubject(subjectOrUserId) {
      const subject = normalizeSubject(subjectOrUserId);
      if (!subject) throw new TypeError('Invalid admin subject');
      db.exec('BEGIN IMMEDIATE');
      try {
        const result = deleteRevokedAdmin.run(subject);
        db.exec('COMMIT');
        return { subject, restored: result.changes > 0 };
      } catch (error) {
        db.exec('ROLLBACK');
        throw error;
      }
    },
    rounds,
    roundPage,
    ...certificateStore((sql, ...args) => db.prepare(sql).all(...args),
      (sql, ...args) => db.prepare(sql).run(...args), now),
    putRound(user, { roundId, revision, data }) {
      return write(user, updatedAt => {
        const existing = findRound.get(user.id, roundId);
        if ((existing?.revision ?? 0) !== revision) {
          // A lost HTTP response must not cause an extra revision. A stale
          // device may not overwrite data that changed on another device.
          if (existing?.revision === revision + 1 && isDeepStrictEqual(JSON.parse(existing.payload), data)) {
            return unpack(existing);
          }
          throw new WriteConflict('revision_conflict');
        }
        saveRound.run(user.id, roundId, revision + 1, JSON.stringify(data), updatedAt);
        addRoundOrder.run(user.id, roundId, updatedAt);
        return { roundId, revision: revision + 1, data, updatedAt };
      });
    },
    addEvents(user, events) {
      return write(user, receivedAt => {
        const accepted = new Set();
        for (const event of events) {
          const existing = findEvent.get(user.id, event.eventId);
          if (!existing) {
            saveEvent.run(user.id, event.eventId, JSON.stringify(event), receivedAt);
            addRoundOrder.run(user.id, event.roundId, receivedAt);
          }
          else if (!isDeepStrictEqual(JSON.parse(existing.payload), event)) {
            throw new WriteConflict('event_conflict');
          }
          accepted.add(event.eventId);
        }
        return [...accepted];
      });
    },
    players(query = {}) {
      const options = { limit: 25, offset: 0, issueLimit: 25, issueOffset: 0, ...query };
      const { q = '', accountType = null, caseId = null, stageId = null, status = null, step = null, sort, dir, limit, offset } = options;
      const search = q.trim().toLowerCase();
      const scopeParams = [search, search, accountType, accountType, ...dateRange(query)];
      const stats = roster + totalsSql;
      const countArgs = [...scopeParams, caseId, caseId, stageId, stageId];
      return read(() => {
        if (options.researchRows) {
          const { total } = savedCount.get(...scopeParams);
          return { total, rows: total > limit ? [] : researchRows.all(...scopeParams) };
        }
        const { total: accounts, ...totals } = db.prepare(stats + totalsResult).get(...countArgs);
        const listed = stats + listedSql;
        const listedArgs = [...countArgs, new Date(now().getTime() - idleAfterMs).toISOString()];
        const picked = [status, status, step, step];
        const { total } = status || step ? db.prepare(listed + listedTotal).get(...listedArgs, ...picked) : { total: accounts };
        const players = db.prepare(listed + listedPage(sort, dir)).all(...listedArgs, ...picked, limit, offset);
        if (options.exportRows) return { players, total };
        const learning = { ...learningSummary.get(...scopeParams), cases: caseSummary.all(...scopeParams) };
        return { players, total, accounts, totals, limit, offset, learning,
          progress: db.prepare(listed + progressSql).all(...listedArgs), choices: choices.all(...scopeParams), daily: daily.all(...scopeParams),
          evaluation: evaluation.get(...scopeParams),
          ...reportIssues(roster, scopeParams, options) };
      });
    },
    player(query) {
      const options = { eventLimit: 25, eventOffset: 0, issueLimit: 25, issueOffset: 0, roundLimit: 25, roundOffset: 0, ...query };
      const { playerId, roundId = null, caseId = null, stageId = null, eventLimit, eventOffset, roundLimit, roundOffset } = options;
      const orderedParams = [playerId, ...dateRange(query)];
      const scopeParams = [...orderedParams, roundId, roundId];
      return read(() => {
        if (options.exportRows) {
          const account = db.prepare('SELECT id,email,account_type AS accountType FROM players WHERE id=?').get(playerId);
          if (!account) return null;
          const rounds = exportAdminRounds.all(...scopeParams, roundLimit).map(unpackAdminRound);
          return { player: { ...account, rounds, caseVisits: caseVisits(playerId, rounds) } };
        }
        const summary = db.prepare(single + totalsSql + ' SELECT * FROM summary')
          .get(...scopeParams, caseId, caseId, stageId, stageId);
        if (!summary) return null;
        const { id, email, accountType, roundCount, eventCount, mistakeCount } = summary;
        // Apply the selected round after numbering the complete history.
        // A scoped report must not materialize unrelated response payloads.
        const rounds = listAdminRounds.all(...orderedParams, id, roundId, roundId, roundLimit, roundOffset).map(unpackAdminRound);
        const events = listAdminEvents.all(...orderedParams, id, roundId, roundId, id, roundId, roundId, eventLimit, eventOffset)
          .map(({ payload, roundNumber, attemptNumber }) => ({
            ...JSON.parse(payload), roundNumber, ...(attemptNumber == null ? {} : { attemptNumber }),
          }));
        return { player: { id, email, accountType, rounds, events, caseVisits: caseVisits(id, rounds) }, totals: { roundCount, eventCount, mistakeCount },
          ...(!roundId && { scores: personalScores.get(...scopeParams) }),
          eventLimit, eventOffset, roundLimit, roundOffset, ...reportIssues(single, scopeParams, options) };
      });
    },
    auditDataQuality() {
      return read(() => {
        const playersCount = db.prepare('SELECT COUNT(*) AS n FROM players').get().n;
        const roundOrderCount = db.prepare('SELECT COUNT(*) AS n FROM round_order').get().n;
        const eventsCount = db.prepare('SELECT COUNT(*) AS n FROM play_events').get().n;
        const rows = db.prepare('SELECT payload FROM rounds').all();
        const editions = { knowledge: {}, confidence: {}, satisfaction: {} };
        const issueCounts = {};
        let preVerified = 0, preMismatches = 0, postVerified = 0, postMismatches = 0;
        let pairedVerified = 0, clientCaseSummaries = 0;
        for (const row of rows) {
          const check = verifyRoundDataQuality(JSON.parse(row.payload));
          for (const key of ['knowledge', 'confidence', 'satisfaction']) {
            const label = check.versions[key] ?? '(unrecorded)';
            editions[key][label] = (editions[key][label] ?? 0) + 1;
          }
          for (const code of check.issues) issueCounts[code] = (issueCounts[code] ?? 0) + 1;
          if (check.serverVerifiable.pre.submitted && check.serverVerifiable.pre.serverScore !== null) {
            preVerified++;
            if (check.serverVerifiable.pre.matchesClient === false) preMismatches++;
          }
          if (check.serverVerifiable.post.submitted && check.serverVerifiable.post.serverScore !== null) {
            postVerified++;
            if (check.serverVerifiable.post.matchesClient === false) postMismatches++;
          }
          if (check.serverVerifiable.pre.submitted && check.serverVerifiable.pre.serverScore !== null &&
              check.serverVerifiable.post.submitted && check.serverVerifiable.post.serverScore !== null) {
            pairedVerified++;
          }
          clientCaseSummaries += check.clientReportedOnly.length;
        }
        return {
          counts: {
            players: playersCount,
            totalRounds: roundOrderCount,
            savedRounds: rows.length,
            eventOnlyRounds: Math.max(0, roundOrderCount - rows.length),
            events: eventsCount,
            clientCaseSummaries,
          },
          scoreVerification: { preVerified, preMismatches, postVerified, postMismatches, pairedVerified },
          editions,
          issueCounts,
        };
      });
    },
  };
}
