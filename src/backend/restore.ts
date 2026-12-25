import { path, start, type CourseSession } from '../course/session';
import { cases, withCaseEvidence } from '../types/courseProgress';
import { ownerOf } from './session';
import type { BackendUser, ProgressRecord } from './sync';
import { accountPlaceholder, readName } from '../course/playerName';
import { resolveKnowledgeVersion } from '../data/knowledgeVersions';

export function restoredRound(record: ProgressRecord & { updatedAt?: string }, user: BackendUser): CourseSession | null {
  const row = record.data;
  const owner = ownerOf(user.id);
  // The server never holds a name, so the one kept on this device fills it in.
  const round = start({ studentId: owner, name: readName(owner) || accountPlaceholder });
  const step = path.find(candidate => candidate === row.step);
  const knowledge = resolveKnowledgeVersion(row.version);
  if (!step || !knowledge || (row.instrumentVersions && (
    row.instrumentVersions.knowledge !== knowledge ||
    row.instrumentVersions.confidence !== round.versions.confidence ||
    row.instrumentVersions.satisfaction !== round.versions.satisfaction
  ))) return null;
  // Legacy snapshots contain completion flags but not their dates. Empty
  // dates mean “unknown”, not the time this device downloaded the record.
  const timestamp = validDate(record.updatedAt) ?? '';
  const sent = Object.fromEntries(row.sent.filter(key => path.some(step => step === key))
    .map(key => [key, validDate(row.sentAt?.[key]) ?? ''])) as CourseSession['sent'];
  const elapsed = row.totalTimeSeconds;
  const knownElapsed = elapsed !== undefined && Number.isFinite(elapsed) && elapsed >= 0;
  const pre = row.preScore, post = row.postScore;
  const caseResults: NonNullable<CourseSession['telemetry']['caseResults']> = {};
  for (const item of row.cases) {
    const key = cases.find(candidate => candidate === item.caseId);
    if (!key) continue;
    caseResults[key] = {
      caseId: key, completedAt: validDate(item.completedAt) ?? '', cloudSummary: true, durationMs: item.durationMs, attempts: item.attempts,
      mistakes: item.mistakes, hints: item.hints, findings: [], clinicalStatus: 'simulation',
      scoreStatus: item.score === null ? 'unscored' : 'demo', demoScore: item.score,
    };
  }
  const maxCursor = step === 'pre' || step === 'post' || step === 'survey' ? 9 : step === 'before' || step === 'after' ? 16 : 0;
  return {
    ...round, id: record.roundId, created: validDate(row.createdAt) ?? '', updated: timestamp,
    versions: { ...round.versions, knowledge },
    cloud: { revision: record.revision, dirty: false, ...(!knownElapsed && { unknownElapsed: true as const }) },
    step, cursor: Math.max(0, Math.min(row.cursor, maxCursor)), reviewed: row.reviewed.filter(n => n >= 1 && n <= 6),
    selectedLesson: Math.max(1, Math.min(6, row.selectedLesson)), sent,
    telemetry: {
      ...round.telemetry, preTestAnswers: row.preAnswers, postTestAnswers: row.postAnswers,
      preTestScore: pre, postTestScore: post, caseResults,
      learningGain: sent.post !== undefined && pre !== undefined && post !== undefined && pre < 10 ? (post - pre) / (10 - pre) : undefined,
      completedAt: step === 'results' ? validDate(row.completedAt) : undefined,
      totalTimeSeconds: knownElapsed ? elapsed : 0,
      confidenceBefore: row.confidenceBefore, confidenceAfter: row.confidenceAfter, surveyScores: row.surveyScores ?? {},
    },
  };
}

function validDate(date: string | undefined) {
  return date && Number.isFinite(Date.parse(date)) ? date : undefined;
}

// A shared snapshot deliberately excludes comments, case checkpoint details,
// and the local receipt IDs used to deduplicate case returns. Preserve matching
// local detail when the cloud moves forward; copy the local round if a server
// case replaced a richer, different local case summary.
export function retainLocalDetails(remote: CourseSession, local: CourseSession) {
  if (remote.id !== local.id || remote.owner !== local.owner) return { candidate: remote, preserve: true };
  const telemetry = { ...remote.telemetry, feedbackText: local.telemetry.feedbackText };
  telemetry.caseResults = { ...telemetry.caseResults };
  const receipts: CourseSession['caseCompletions'] = {};
  let preserve = false;
  for (const key of cases) {
    const previous = local.telemetry.caseResults?.[key], current = telemetry.caseResults[key];
    if (!previous) continue;
    const matching = current && previous.durationMs >= 0 && Math.round(previous.durationMs) === current.durationMs &&
      previous.demoScore === current.demoScore && previous.completedAt === current.completedAt &&
      previous.attempts === current.attempts && previous.hints === current.hints && previous.mistakes === current.mistakes;
    if (matching) {
      telemetry.caseResults[key] = previous;
      for (const [slot, id] of Object.entries(local.caseCompletions ?? {}))
        if (slot === key || slot.startsWith(key + ':')) receipts[slot] = id;
    } else if (!previous.cloudSummary) preserve = true;
  }
  const evidence = withCaseEvidence(local);
  return { candidate: withCaseEvidence({ ...remote, caseCompletions: receipts, telemetry: {
    ...telemetry, student: local.telemetry.student, certificateDates: local.telemetry.certificateDates,
  }, parentRoundId: local.parentRoundId, certificatePolicy: local.certificatePolicy, casePasses: evidence.casePasses,
    caseAttemptHistory: evidence.caseAttemptHistory }), preserve };
}

/**
 * Rounds still waiting on this device upload while the server list is being read, so an
 * empty list may only mean "not there yet". Finish the upload and read once more.
 */
export async function pullAfterUploads(sync: {
  pull(): Promise<ProgressRecord[]>; flush(): Promise<unknown>; status(): { durability: string };
}) {
  const saved = await sync.pull();
  if (saved.length || sync.status().durability === 'confirmed') return saved;
  await sync.flush();
  return sync.pull();
}
