// Pure JS validation, cursor encoding, and server-authoritative grading for Cloudflare Workers.
// Mirrors server/backend-api.mjs and server/backend-store.mjs without Node-only imports.
import { rosterSorts, rosterStatuses, rosterSteps } from '../server/admin-overview.mjs';
import { fromBase64Url, toBase64Url } from './web-crypto.mjs';

const encoder = new TextEncoder();
const decoder = new TextDecoder('utf-8', { fatal: true });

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

export const steps = ['pre', 'before', 'lessons', 'cases', 'report', 'post', 'after', 'survey', 'results'];
export const cases = ['case-01', 'case-02'];
export const record = v => v !== null && typeof v === 'object' && !Array.isArray(v);
export const shape = (v, required, optional = []) =>
  record(v) && required.every(k => Object.hasOwn(v, k)) &&
  Object.keys(v).every(k => required.includes(k) || optional.includes(k));
export const integer = (v, max, min = 0) => Number.isSafeInteger(v) && v >= min && v <= max;
export const slug = (v, max = 128) => typeof v === 'string' && v.length > 0 && v.length <= max &&
  /^[a-zA-Z0-9_.:-]+$/.test(v);
const uniqueArray = (v, max, check) => Array.isArray(v) && v.length <= max &&
  new Set(v).size === v.length && v.every(check);
const ratings = (v, key, check) => record(v) && Object.entries(v).every(([k, n]) => key.test(k) && check(n));
const answers = v => ratings(v, /^(?:[1-9]|10)$/, s => ['ก', 'ข', 'ค', 'ง'].includes(s));
const confidence = v => ratings(v, /^(?:[1-9]|1[0-7])$/, n => integer(n, 10));
const version = v => typeof v === 'string' && /^[a-zA-Z0-9_.:/|+,-]{1,128}$/.test(v);
const iso = v => typeof v === 'string' && /^[1-9]\d{3}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/.test(v) &&
  Number.isFinite(Date.parse(v)) && new Date(v).toISOString() === v;

// Exact clinical scoring envelope shared by Case-01 and Case-02
// (initial=100, mistakePenalty=3, hintPenalty=2, reflection inspection=-1 cap -5, calc=-2).
export function caseScoreBounds(mistakes, hints) {
  const min = Math.max(0, 100 - 3 * mistakes - 2 * hints);
  const max = Math.max(0, 100 - 2 * hints - (mistakes > 0 ? 1 : 0));
  return { min, max };
}

export function validCaseScore(c) {
  if (c.attempts < c.mistakes) return false;
  if (c.completedAt !== undefined && c.attempts < 1) return false;
  if (c.score === null) return true;
  if (!integer(c.score, 100, 0)) return false;
  const { min, max } = caseScoreBounds(c.mistakes, c.hints);
  return c.score >= min && c.score <= max;
}

// Non-destructive server-side reconciliation of a reported Case-01 / Case-02 summary against
// committed server-side `play_events`. Never mutates or deletes the learner's reported score;
// classifies each case as VERIFIED, INCOMPLETE, or REVIEW_REQUIRED for researchers.
export function reconcileCaseScore(caseItem, roundEvents = []) {
  const matching = roundEvents.filter(e => e && e.caseId === caseItem.caseId);
  let scoped = matching;
  const withAttempt = matching.filter(e => typeof e.attemptId === 'string' && e.attemptId.length > 0);
  if (withAttempt.length > 0) {
    let latestAttempt = withAttempt[0].attemptId;
    let latestAt = Number(withAttempt[0].atMs ?? 0);
    for (const ev of withAttempt) {
      const ts = Number(ev.atMs ?? 0);
      if (ts >= latestAt) {
        latestAt = ts;
        latestAttempt = ev.attemptId;
      }
    }
    scoped = withAttempt.filter(e => e.attemptId === latestAttempt);
  }

  const eventCount = scoped.length;
  let serverMistakes = 0;
  let serverSuccesses = 0;
  for (const ev of scoped) {
    if (ev.kind === 'wrong_target' || ev.kind === 'wrong_confirmation') serverMistakes++;
    else if (ev.kind === 'step_success') serverSuccesses++;
  }

  const reasons = [];
  if (caseItem.score === null) reasons.push('unscored_case');
  if (!caseItem.completedAt) reasons.push('missing_completed_at');
  if (eventCount === 0) reasons.push('no_server_events');
  else if (serverSuccesses === 0) reasons.push('no_step_success_events');

  const reviewReasons = [];
  if (!validCaseScore(caseItem)) reviewReasons.push('score_out_of_clinical_bounds');
  if (caseItem.mistakes < serverMistakes) reviewReasons.push('mistakes_below_server_events');
  if (caseItem.score !== null) {
    const serverCeiling = caseScoreBounds(Math.max(caseItem.mistakes, serverMistakes), caseItem.hints).max;
    if (caseItem.score > serverCeiling) reviewReasons.push('score_exceeds_server_event_ceiling');
  }
  if (caseItem.completedAt && caseItem.durationMs < 5000) reviewReasons.push('implausibly_short_duration');
  if (eventCount > 0 && caseItem.attempts < serverMistakes + serverSuccesses) {
    reviewReasons.push('attempts_below_server_events');
  }

  const status = reviewReasons.length > 0
    ? 'REVIEW_REQUIRED'
    : reasons.length > 0
      ? 'INCOMPLETE'
      : 'VERIFIED';

  return {
    caseId: caseItem.caseId,
    status,
    reportedScore: caseItem.score,
    reportedMistakes: caseItem.mistakes,
    reportedHints: caseItem.hints,
    serverMistakes,
    serverSuccesses,
    eventCount,
    reasons: [...reviewReasons, ...reasons],
  };
}

// A qualifying full-case completion is pinned to its own event attempt. A
// stage retry cannot borrow the other six stages from a prior case summary.
export function validQualifyingAttempts(items) {
  return Array.isArray(items) && items.length <= 2 &&
    new Set(items.map(a => a?.result?.caseId)).size === items.length && items.every(a =>
      shape(a, ['attemptId', 'result'], ['stages']) && slug(a.attemptId) && caseSummary(a.result) &&
      a.result.score >= 70 && a.result.completedAt !== undefined &&
      (a.stages === undefined || (Array.isArray(a.stages) && a.stages.length === 7 &&
        a.stages.every((s,i) => shape(s,['stage','attemptId']) && s.stage === i+1 && slug(s.attemptId)))));
}
export function qualifyingAttempt(a, events) {
  if (!validQualifyingAttempts([a])) return false;
  const lanes = [['PATIENT_INFORMATION','ASSESSMENT'], ['DIAGNOSIS'], ['NURSING_INTERVENTION'],
    ['MEDICATION'], ['IO_BALANCE'], ['ABC_ASSESSMENT','ECG_PLACEMENT','ECG_FINDING'], ['EMERGENCY_TREATMENT']];
  const own = events.filter(e => e.caseId === a.result.caseId && (a.stages
    ? a.stages.some(s => s.attemptId === e.attemptId && lanes[s.stage-1].includes(e.stageId))
    : e.attemptId === a.attemptId));
  const stages = new Set(own.filter(e => e.kind === 'step_success').map(e => e.stageId));
  const required = ['PATIENT_INFORMATION', 'ASSESSMENT', 'DIAGNOSIS', 'NURSING_INTERVENTION',
    'MEDICATION', 'IO_BALANCE', 'ABC_ASSESSMENT', 'ECG_PLACEMENT', 'ECG_FINDING'];
  if (a.result.caseId === 'case-01') required.push('EMERGENCY_TREATMENT');
  // Composite stage replacements are deliberate lanes, not a latest-attempt
  // heuristic. Reconcile precisely that selected ledger without regrouping it.
  return required.every(stage => stages.has(stage)) &&
    reconcileCaseScore(a.result, own.map(({ attemptId, ...e }) => e)).status === 'VERIFIED';
}

function caseSummary(c) {
  return shape(c, ['caseId', 'durationMs', 'attempts', 'mistakes', 'hints', 'score'], ['completedAt']) &&
    cases.includes(c.caseId) && Number.isFinite(c.durationMs) && c.durationMs >= 0 && c.durationMs <= 31_536_000_000 &&
    [c.attempts, c.mistakes, c.hints].every(n => integer(n, 1_000_000)) &&
    (c.completedAt === undefined || iso(c.completedAt)) &&
    validCaseScore(c);
}

// Monotonic research integrity guard: once an assessment instrument (`pre`, `post`,
// `before`, `after`, `survey`) is submitted in `sent`, subsequent revisions cannot
// un-submit it, alter its recorded answers/scores, or change `version`/`createdAt`.
const IMMUTABLE_INSTRUMENT_FIELDS = Object.freeze({
  pre: ['preAnswers', 'preScore'],
  post: ['postAnswers', 'postScore'],
  before: ['confidenceBefore'],
  after: ['confidenceAfter'],
  survey: ['surveyScores'],
});

export function hasResearchIntegrityViolation(existing, next) {
  if (!existing || !next) return false;
  if (existing.version !== next.version) return true;
  if (existing.createdAt !== undefined && next.createdAt !== existing.createdAt) return true;
  const prevSent = Array.isArray(existing.sent) ? existing.sent : [];
  const nextSent = new Set(Array.isArray(next.sent) ? next.sent : []);
  for (const step of prevSent) {
    if (!nextSent.has(step)) return true;
    const prevAt = existing.sentAt?.[step];
    if (prevAt !== undefined && next.sentAt?.[step] !== prevAt) return true;
    const fields = IMMUTABLE_INSTRUMENT_FIELDS[step];
    if (!fields) continue;
    for (const field of fields) {
      if (!deepEqual(existing[field], next[field])) return true;
    }
  }
  return false;
}

export function validProgress(body) {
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

export function authoritativeProgressData(d) {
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

export function validEvent(e) {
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

export function reportQuery(body, detail) {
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

export function encodeProgressCursor(roundId) {
  return toBase64Url(encoder.encode(roundId));
}

export function decodeProgressCursor(cursor) {
  if (typeof cursor !== 'string' || !/^[A-Za-z0-9_-]{1,171}$/.test(cursor)) return null;
  try {
    const value = decoder.decode(fromBase64Url(cursor));
    return slug(value) && encodeProgressCursor(value) === cursor ? value : null;
  } catch {
    return null;
  }
}

export function deepEqual(a, b) {
  if (Object.is(a, b)) return true;
  if (a === null || b === null || typeof a !== 'object' || typeof b !== 'object') return false;
  if (Array.isArray(a) !== Array.isArray(b)) return false;
  if (Array.isArray(a)) {
    if (a.length !== b.length) return false;
    for (let i = 0; i < a.length; i++) if (!deepEqual(a[i], b[i])) return false;
    return true;
  }
  const ka = Object.keys(a), kb = Object.keys(b);
  if (ka.length !== kb.length) return false;
  for (const k of ka) {
    if (!Object.hasOwn(b, k) || !deepEqual(a[k], b[k])) return false;
  }
  return true;
}
