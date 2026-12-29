import { performance } from 'node:perf_hooks';
import { validCertificateRequest } from '../cloudflare/certificates.mjs';
import { validQualifyingAttempts } from '../cloudflare/validation.mjs';
import { KNOWLEDGE_ANSWER_KEYS, WriteConflict } from './backend-store.mjs';
import { rosterSorts, rosterStatuses, rosterSteps } from './admin-overview.mjs';
import { buildAdminWorkbook, buildResearchWorkbook, workbookType } from './admin-workbook.mjs';

const base = '/api/cardiosim/v1';
const routes = new Map([
  [base + '/progress', ['GET', 'PUT']],
  [base + '/certificate', ['POST']],
  [base + '/events', ['POST']],
  [base + '/admin/players', ['POST']],
  [base + '/admin/player', ['POST']],
  [base + '/admin/revoke', ['POST']],
]);
const steps = ['pre', 'before', 'lessons', 'cases', 'report', 'post', 'after', 'survey', 'results'];
const cases = ['case-01', 'case-02'];
const record = v => v !== null && typeof v === 'object' && !Array.isArray(v);
const shape = (v, required, optional = []) =>
  record(v) && required.every(k => Object.hasOwn(v, k)) &&
  Object.keys(v).every(k => required.includes(k) || optional.includes(k));
const integer = (v, max, min = 0) => Number.isSafeInteger(v) && v >= min && v <= max;
const slug = (v, max = 128) => typeof v === 'string' && v.length > 0 && v.length <= max &&
  /^[a-zA-Z0-9_.:-]+$/.test(v);
const uniqueArray = (v, max, check) => Array.isArray(v) && v.length <= max &&
  new Set(v).size === v.length && v.every(check);
const ratings = (v, key, check) => record(v) && Object.entries(v).every(([k, n]) => key.test(k) && check(n));
const answers = v => ratings(v, /^(?:[1-9]|10)$/, s => ['ก', 'ข', 'ค', 'ง'].includes(s));
const confidence = v => ratings(v, /^(?:[1-9]|1[0-7])$/, n => integer(n, 10));
const version = v => typeof v === 'string' && /^[a-zA-Z0-9_.:/|+,-]{1,128}$/.test(v);
const iso = v => typeof v === 'string' && /^[1-9]\d{3}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/.test(v) &&
  Number.isFinite(Date.parse(v)) && new Date(v).toISOString() === v;

function caseSummary(c) {
  return shape(c, ['caseId', 'durationMs', 'attempts', 'mistakes', 'hints', 'score'], ['completedAt']) &&
    cases.includes(c.caseId) && Number.isFinite(c.durationMs) && c.durationMs >= 0 && c.durationMs <= 31_536_000_000 &&
    [c.attempts, c.mistakes, c.hints].every(n => integer(n, 1_000_000)) &&
    (c.score === null || (Number.isFinite(c.score) && c.score >= 0 && c.score <= 100)) &&
    (c.completedAt === undefined || iso(c.completedAt));
}

// This is a learning-progress snapshot, not an official grade, privileged
// claim, certificate or general-purpose backup of browser storage.
function validProgress(body) {
  if (!shape(body, ['roundId', 'revision', 'data']) || !slug(body.roundId) ||
      !integer(body.revision, Number.MAX_SAFE_INTEGER - 1)) return false;
  const d = body.data;
  return shape(d,
    ['step', 'cursor', 'reviewed', 'selectedLesson', 'version', 'sent', 'preAnswers', 'postAnswers', 'cases'],
    ['preScore', 'postScore', 'confidenceBefore', 'confidenceAfter', 'surveyScores',
      'createdAt', 'completedAt', 'sentAt', 'totalTimeSeconds', 'instrumentVersions', 'qualifyingAttempts']) &&
    (d.qualifyingAttempts === undefined || validQualifyingAttempts(d.qualifyingAttempts)) &&
    steps.includes(d.step) && integer(d.cursor, ['before', 'after'].includes(d.step) ? 16 : 9) &&
    uniqueArray(d.reviewed, 6, v => integer(v, 6, 1)) && integer(d.selectedLesson, 6, 1) &&
    version(d.version) &&
    uniqueArray(d.sent, steps.length, s => steps.includes(s)) &&
    answers(d.preAnswers) && answers(d.postAnswers) &&
    [d.preScore, d.postScore].every(v => v === undefined || integer(v, 10)) &&
    [d.confidenceBefore, d.confidenceAfter].every(v => v === undefined || confidence(v)) &&
    (d.surveyScores === undefined || ratings(d.surveyScores, /^q(?:[1-9]|10)$/, n => integer(n, 5, 1))) &&
    [d.createdAt, d.completedAt].every(v => v === undefined || iso(v)) &&
    (d.sentAt === undefined || (record(d.sentAt) &&
      Object.entries(d.sentAt).every(([step, timestamp]) => d.sent.includes(step) && iso(timestamp)))) &&
    (d.totalTimeSeconds === undefined || (Number.isFinite(d.totalTimeSeconds) &&
      d.totalTimeSeconds >= 0 && d.totalTimeSeconds <= 31_536_000)) &&
    (d.instrumentVersions === undefined || (shape(d.instrumentVersions, ['knowledge', 'confidence', 'satisfaction']) &&
      Object.values(d.instrumentVersions).every(version) && d.instrumentVersions.knowledge === d.version)) &&
    Array.isArray(d.cases) && d.cases.length <= cases.length && d.cases.every(caseSummary) &&
    new Set(d.cases.map(c => c.caseId)).size === d.cases.length;
}

// Recompute knowledge test scores authoritatively on the server for known editions
// so client-tampered preScore/postScore values can never be stored.
function authoritativeProgressData(d) {
  const keySet = KNOWLEDGE_ANSWER_KEYS[d.version];
  if (!keySet) return d;
  const next = { ...d };
  for (const [step, answerField, scoreField] of [['pre', 'preAnswers', 'preScore'], ['post', 'postAnswers', 'postScore']]) {
    const submitted = d.sent.includes(step);
    const hasScore = d[scoreField] !== undefined;
    if (!submitted && !hasScore) continue;
    const map = d[answerField];
    let score = 0;
    for (let i = 1; i <= 10; i++) {
      const answer = map[String(i)];
      if (!['ก', 'ข', 'ค', 'ง'].includes(answer)) return null;
      if (answer === keySet[step][String(i)]) score++;
    }
    next[scoreField] = score;
  }
  return next;
}

function validEvent(e) {
  return shape(e, ['eventId', 'roundId', 'caseId', 'stageId', 'kind', 'atMs'], ['attemptId', 'itemId', 'targetId', 'reason']) &&
    slug(e.eventId) && slug(e.roundId) && (e.attemptId === undefined || slug(e.attemptId)) &&
    cases.includes(e.caseId) && slug(e.stageId) &&
    ['wrong_target', 'wrong_confirmation', 'step_success'].includes(e.kind) &&
    (e.reason === undefined || (e.kind === 'wrong_target' &&
      ['out_of_order', 'wrong_tool', 'wrong_target'].includes(e.reason))) &&
    [e.itemId, e.targetId].every(v => v == null || slug(v, 256)) &&
    integer(e.atMs, 8_640_000_000_000_000, 1);
}

function validDay(day) {
  if (typeof day !== 'string' || !/^[1-9]\d{3}-\d{2}-\d{2}$/.test(day)) return false;
  const parsed = new Date(day + 'T00:00:00Z');
  return Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0, 10) === day;
}
function reportQuery(body, detail) {
  const allowed = ['from', 'to', 'caseId', 'stageId', 'issueLimit', 'issueOffset',
    ...(detail ? ['roundId', 'roundLimit', 'roundOffset', 'eventLimit', 'eventOffset']
      : ['q', 'accountType', 'status', 'step', 'sort', 'dir', 'limit', 'offset'])];
  if (!shape(body, detail ? ['playerId'] : [], allowed)) return null;
  const v = { ...body };
  if ((v.from !== undefined && !validDay(v.from)) || (v.to !== undefined && !validDay(v.to)) ||
      (v.from && v.to && v.from > v.to)) return null;
  if (v.accountType === '') delete v.accountType;
  if (v.status === '') delete v.status;
  if (v.step === '') delete v.step;
  if (v.caseId === '') delete v.caseId;
  if (v.stageId === '') delete v.stageId;
  if (v.roundId === '') delete v.roundId;
  if ((v.q !== undefined && (typeof v.q !== 'string' || v.q.length > 254 || /[\p{C}]/u.test(v.q))) ||
      (v.accountType !== undefined && !['kku', 'gmail'].includes(v.accountType)) ||
      (v.status !== undefined && !rosterStatuses.includes(v.status)) || (v.step !== undefined && !rosterSteps.includes(v.step)) ||
      (v.sort !== undefined && !rosterSorts.includes(v.sort)) || (v.dir !== undefined && !['asc', 'desc'].includes(v.dir)) ||
      (detail && !slug(v.playerId, 262)) || (v.roundId !== undefined && !slug(v.roundId)) ||
      (v.caseId !== undefined && !cases.includes(v.caseId)) || (v.stageId !== undefined && !slug(v.stageId))) return null;
  const paging = detail ? ['round', 'event', 'issue'] : ['', 'issue'];
  for (const section of paging) {
    const limit = section ? section + 'Limit' : 'limit';
    const offset = section ? section + 'Offset' : 'offset';
    for (const key of [limit, offset]) {
      if (v[key] === undefined) v[key] = key === limit ? 25 : 0;
      else if (!integer(v[key], key === limit ? 100 : Number.MAX_SAFE_INTEGER, key === limit ? 1 : 0)) return null;
    }
  }
  return v;
}

const maxBytes = 256 * 1024;
const maxReportBytes = 4 * 1024;
const progressPageSize = 50;
const defaultAuditTimeoutMs = 1_500;

function encodeProgressCursor(roundId) {
  return Buffer.from(roundId, 'utf8').toString('base64url');
}
function decodeProgressCursor(cursor) {
  if (typeof cursor !== 'string' || !/^[A-Za-z0-9_-]{1,171}$/.test(cursor)) return null;
  const value = Buffer.from(cursor, 'base64url').toString('utf8');
  return slug(value) && encodeProgressCursor(value) === cursor ? value : null;
}

// Live servers share one budget across report views, exports and all actors.
// Only authorized, valid requests admitted to the store consume the budget.
export function createAdminReportLimiter({
  limit = 60, globalLimit = 240, windowMs = 60_000, maxActors = 256,
  now = () => performance.now(),
} = {}) {
  if (![limit, globalLimit, windowMs, maxActors].every(n => Number.isSafeInteger(n) && n > 0)) {
    throw new TypeError('Invalid admin report limits');
  }
  const actors = new Map();
  let global = { used: 0, until: -Infinity };
  return actor => {
    const time = now();
    if (global.until <= time) global = { used: 0, until: time + windowMs };
    let entry = actors.get(actor);
    if (entry && entry.until <= time) {
      actors.delete(actor);
      entry = undefined;
    }
    let availableAt = global.used >= globalLimit ? global.until : time;
    if (entry && entry.used >= limit) availableAt = Math.max(availableAt, entry.until);
    if (!entry && actors.size >= maxActors) {
      let next = Infinity;
      for (const [id, state] of actors) {
        if (state.until <= time) actors.delete(id);
        else next = Math.min(next, state.until);
      }
      if (actors.size >= maxActors) availableAt = Math.max(availableAt, next);
    }
    if (availableAt > time) return Math.ceil((availableAt - time) / 1000);
    if (!entry) actors.set(actor, entry = { used: 0, until: time + windowMs });
    global.used++;
    entry.used++;
    return 0;
  };
}

// Verified-account rate limiter for learner save/load endpoints (/progress, /events).
// Keyed by verified account ID (never IP) so 100+ students sharing one classroom
// Wi-Fi NAT IP receive independent quotas while single-account loops remain bounded.
export function createLearnerApiLimiter({
  limit = 120, globalLimit = 6_000, windowMs = 60_000, maxActors = 2_000,
  now = () => performance.now(),
} = {}) {
  if (![limit, globalLimit, windowMs, maxActors].every(n => Number.isSafeInteger(n) && n > 0)) {
    throw new TypeError('Invalid learner API limits');
  }
  return createAdminReportLimiter({ limit, globalLimit, windowMs, maxActors, now });
}

async function waitForAudit(write, timeoutMs) {
  let timer;
  try {
    await Promise.race([
      write,
      new Promise((_resolve, reject) => {
        timer = setTimeout(() => reject(new Error('Admin audit deadline exceeded')), timeoutMs);
      }),
    ]);
  } finally {
    clearTimeout(timer);
  }
}
class BodyError extends Error {
  constructor(status) {
    super('invalid_request_body');
    this.status = status;
  }
}
async function readJson(req, limit = maxBytes) {
  if (req.headers['content-type']?.split(';')[0].trim().toLowerCase() !== 'application/json' ||
      req.headers['content-encoding']) throw new BodyError(415);
  if (Number(req.headers['content-length']) > limit) throw new BodyError(413);
  const chunks = [];
  let size = 0;
  for await (const chunk of req.iterator({ destroyOnReturn: false })) {
    size += chunk.length;
    if (size > limit) throw new BodyError(413);
    chunks.push(chunk);
  }
  try {
    return JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(Buffer.concat(chunks)));
  } catch {
    throw new BodyError(400);
  }
}

// Only the verified server session selects the owner and grants admin access.
// The owner header is an additional guard against account changes between tabs.
export async function handleBackendRequest(req, res, {
  store, authenticate, origin, auditAdminAccess, auditActorId,
  auditTimeoutMs = defaultAuditTimeoutMs, limitAdminReport, limitLearnerApi, onRevokeAdmin,
}) {
  const split = req.url.indexOf('?');
  const path = split < 0 ? req.url : req.url.slice(0, split);
  const methods = routes.get(path);
  if (!methods) return false;
  const admin = path.startsWith(base + '/admin/');
  const detail = path === base + '/admin/player';
  const revoke = path === base + '/admin/revoke';
  const expected = req.headers['x-cardiosim-owner'];
  let auditUser = null;
  let exportWorkbook = false;
  let research = false;
  async function writeAudit(status) {
    const actor = auditUser ? auditActorId(auditUser.id) : null;
    // Never include the path URL, filter values, returned rows or raw subject.
    if (auditUser && (typeof actor !== 'string' || !/^[0-9a-f]{64}$/.test(actor))) {
      throw new Error('Missing audit pseudonym');
    }
    const report = revoke ? 'admin_revoke' : research ? 'research_xlsx' : exportWorkbook ? (detail ? 'player_xlsx' : 'players_xlsx') : (detail ? 'player' : 'players');
    await auditAdminAccess({ actor, report, status, at: new Date().toISOString() });
  }
  function respond(status, body, audit = true) {
    if (admin && audit && auditAdminAccess) {
      // A denial or non-report error does not wait for log transport.
      void writeAudit(status).catch(() => {});
    }
    if (!req.readableEnded) {
      const incomingBody = req.headers['transfer-encoding'] || Number(req.headers['content-length']) > 0;
      if (incomingBody && !req.complete) {
        // An early rejection can leave the upload unfinished. Do not keep
        // that connection open to consume the rest after rejecting the body.
        res.setHeader('Connection', 'close');
      } else {
        req.resume();
      }
    }
    res.writeHead(status, {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'private, no-store',
      'X-Content-Type-Options': 'nosniff',
      'Cross-Origin-Resource-Policy': 'same-origin',
    });
    res.end(JSON.stringify(body));
    return true;
  }
  async function sessionUser() {
    const user = await authenticate(req);
    return user && slug(user.id, 262) && ['kku', 'gmail'].includes(user.accountType) &&
      ['player', 'admin'].includes(user.role) && typeof user.email === 'string' && user.email ? user : null;
  }
  try {
    if (!methods.includes(req.method)) {
      res.setHeader('Allow', methods.join(', '));
      return respond(405, { error: 'method_not_allowed' });
    }
    if (!origin || req.headers.host !== new URL(origin).host ||
        ((req.method !== 'GET' || req.headers.origin) && req.headers.origin !== origin) ||
        (req.headers['sec-fetch-site'] && req.headers['sec-fetch-site'] !== 'same-origin')) {
      return respond(403, { error: 'origin_denied' });
    }
    const user = await sessionUser();
    if (admin) auditUser = user;
    if (!user) return respond(401, { error: 'authentication_required' });
    if ((!admin || expected !== undefined) && expected !== user.id) {
      return respond(403, { error: 'owner_mismatch' });
    }
    if (admin && user.role !== 'admin') return respond(403, { error: 'admin_required' });
    if (!admin && limitLearnerApi) {
      const retryAfter = limitLearnerApi(user.id);
      if (retryAfter > 0) {
        res.setHeader('Retry-After', String(retryAfter));
        return respond(429, { error: 'rate_limited' });
      }
    }
    if (req.method === 'GET') {
      // Cursors are only ordering hints; ownership comes from the signed session.
      // Keep the cursor outside the URL and use the stable, immutable round ID.
      const cursor = req.headers['x-cardiosim-after'];
      const after = cursor === undefined ? null : decodeProgressCursor(cursor);
      if (cursor !== undefined && after === null) return respond(400, { error: 'invalid_progress_cursor' });
      const { rounds, nextCursor } = store.roundPage(user.id, after, progressPageSize);
      const certificates = await store.certificatePage(user.id, rounds.map(r => r.roundId));
      const earned = await store.earnedPassPage(user.id, rounds.map(r => r.roundId));
      const withCertificates = rounds.map(r => {
        const certificate = certificates.find(c => c.roundId === r.roundId);
        const earnedPasses = earned.filter(p => p.roundId === r.roundId).map(({ roundId, ...p }) => p);
        return { ...r, ...(certificate && { certificate }), ...(earnedPasses.length && { earnedPasses }) };
      });
      return respond(200, { rounds: withCertificates, nextCursor: nextCursor === null ? null : encodeProgressCursor(nextCursor) });
    }
    if (admin && split >= 0) return respond(400, { error: 'invalid_report_query' });
    const body = await readJson(req, admin ? maxReportBytes : maxBytes);
    // Reading a request body yields to logout, expiry, or a different tab's
    // sign-in. Recheck before touching the store, without another await.
    const current = await sessionUser();
    if (!current) return respond(401, { error: 'authentication_required' });
    if (current.id !== user.id) return respond(403, { error: 'owner_mismatch' });
    if (admin) {
      if (current.role !== 'admin') return respond(403, { error: 'admin_required' });
      if (revoke) {
        if (expected !== current.id) return respond(403, { error: 'owner_mismatch' });
        if (!shape(body, ['subject']) || typeof body.subject !== 'string' ||
            !/^(?:google:)?[A-Za-z0-9._-]{1,255}$/.test(body.subject.trim())) {
          return respond(400, { error: 'invalid_revoke_request' });
        }
        const retryAfter = limitAdminReport?.(current.id);
        if (retryAfter > 0) {
          res.setHeader('Retry-After', String(retryAfter));
          return respond(429, { error: 'report_rate_limited' });
        }
        if (auditAdminAccess) {
          try {
            await waitForAudit(writeAudit(200), auditTimeoutMs);
          } catch {
            return respond(503, { error: 'audit_unavailable' }, false);
          }
          const final = await sessionUser();
          if (!final) return respond(401, { error: 'authentication_required' });
          if (final.id !== current.id) return respond(403, { error: 'owner_mismatch' });
          if (final.role !== 'admin') return respond(403, { error: 'admin_required' });
        }
        const result = store.revokeAdminSubject(body.subject);
        onRevokeAdmin?.(result.subject);
        return respond(200, { revoked: true, ...result }, false);
      }
      research = !detail && record(body) && body.format === 'research_xlsx';
      exportWorkbook = research || (record(body) && body.format === 'xlsx');
      if (exportWorkbook && (!shape(body, detail ? ['format', 'playerId'] : ['format'],
          ['from', 'to', ...(detail ? ['roundId'] : ['q', 'accountType', ...(research ? [] : ['status', 'step', 'sort', 'dir'])])]) || expected !== current.id)) {
        return respond(expected !== current.id ? 403 : 400, { error: 'invalid_export_request' });
      }
      const query = reportQuery(exportWorkbook ? Object.fromEntries(Object.entries(body).filter(([key]) => key !== 'format')) : body, detail);
      if (!query) return respond(400, { error: 'invalid_report_query' });
      const retryAfter = limitAdminReport?.(current.id);
      if (retryAfter > 0) {
        res.setHeader('Retry-After', String(retryAfter));
        return respond(429, { error: 'report_rate_limited' });
      }
      // One bounded, consistent report snapshot; never silently emit a truncated file.
      const maxPlayers = 1_000, maxRounds = 500;
      if (research) Object.assign(query, { limit: maxRounds, researchRows: true });
      else if (exportWorkbook) Object.assign(query, detail
        ? { roundLimit: query.roundId ? 1 : maxRounds + 1, exportRows: true }
        : { limit: maxPlayers, exportRows: true });
      const report = detail ? store.player(query) : store.players(query);
      if (!report) return respond(404, { error: 'player_not_found' });
      if (exportWorkbook && (detail ? report.player.rounds.length > maxRounds : report.total > (research ? maxRounds : maxPlayers))) {
        return respond(413, { error: 'export_too_large' });
      }
      if (exportWorkbook && (detail ? !report.player.rounds.length : !report.total)) {
        return respond(404, { error: 'export_no_rows' });
      }
      const bytes = research ? buildResearchWorkbook(report.rows) : exportWorkbook ? buildAdminWorkbook(report, detail) : undefined;
      if (auditAdminAccess) {
        try {
          await waitForAudit(writeAudit(200), auditTimeoutMs);
        } catch {
          // No protected rows without acknowledgement from the configured sink.
          return respond(503, { error: 'audit_unavailable' }, false);
        }
        const final = await sessionUser();
        if (!final) return respond(401, { error: 'authentication_required' });
        if (final.id !== current.id) return respond(403, { error: 'owner_mismatch' });
        if (final.role !== 'admin') return respond(403, { error: 'admin_required' });
      }
      if (bytes) {
        const name = research ? 'research' : detail ? 'rounds' : 'players';
        res.writeHead(200, {
          'Content-Type': workbookType,
          'Content-Disposition': `attachment; filename="cardiosim-${name}.xlsx"`,
          'Content-Length': bytes.byteLength,
          'Cache-Control': 'private, no-store',
          'X-Content-Type-Options': 'nosniff',
          'Cross-Origin-Resource-Policy': 'same-origin',
        });
        res.end(bytes);
        return true;
      }
      return respond(200, report, false);
    }
    if (path === base + '/certificate') {
      if (!validCertificateRequest(body)) return respond(400, { error: 'invalid_certificate' });
      const certificate = await store.issueCertificate(current, body);
      return certificate ? respond(200, { certificate }) : respond(409, { error: 'certificate_not_eligible' });
    }
    if (req.method === 'PUT') {
      if (!validProgress(body)) return respond(400, { error: 'invalid_progress' });
      const data = authoritativeProgressData(body.data);
      if (!data) return respond(400, { error: 'invalid_progress' });
      await store.earnedPassPage(current.id, [body.roundId]);
      const final = await sessionUser();
      if (!final) return respond(401, { error: 'authentication_required' });
      if (final.id !== current.id) return respond(403, { error: 'owner_mismatch' });
      const saved = store.putRound(final, { ...body, data });
      await store.earnedPassPage(current.id, [body.roundId]);
      return respond(200, saved);
    }
    if (!shape(body, ['events']) || !Array.isArray(body.events) ||
        !integer(body.events.length, 200, 1) || !body.events.every(validEvent)) {
      return respond(400, { error: 'invalid_events' });
    }
    return respond(200, { accepted: store.addEvents(current, body.events) });
  } catch (error) {
    if (error instanceof BodyError) return respond(error.status, { error: error.message });
    if (error instanceof WriteConflict) return respond(409, { error: error.message });
    return respond(500, { error: 'backend_error' });
  }
}
