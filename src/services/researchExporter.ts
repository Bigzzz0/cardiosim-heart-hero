import { confidenceItems, confidenceSummary } from '../data/confidence';
import { computeSurveySummary, ALL_SURVEY_ITEMS } from '../data/surveyData';
import { average, cases, caseEvidenceRoundId, isStoredResult } from '../types/courseProgress';
import type { CourseSession } from '../course/session';
import type { GameResult } from '../types/game';
import { eligible } from '../course/eligibility';

type Cell = string | number | null | undefined;
function diff(a: number | null, b: number | null) {
  return a === null || b === null ? null : b - a;
}
export function summary(s: CourseSession) {
  const t = s.telemetry;
  const before = confidenceSummary(t.confidenceBefore),
    after = confidenceSummary(t.confidenceAfter);
  const survey = computeSurveySummary(t.surveyScores);
  return {
    before,
    after,
    change: {
      overall: diff(before.overall, after.overall),
      domains: before.domains.map((x, i) => diff(x, after.domains[i])),
    },
    survey,
    average: average(t.caseResults ?? {}),
    eligible: eligible(s),
  };
}
export function researchRow(s: CourseSession) {
  const t = s.telemetry;
  const sum = summary(s);
  const row: Record<string, Cell> = {
    round_id: s.id,
    student_id: s.owner,
    name: t.student.name,
    institution: t.student.institution,
    created: s.created,
    updated: s.updated,
    completed: t.completedAt,
    step: s.step,
    exam_version: s.versions.knowledge,
    confidence_version: s.versions.confidence,
    survey_version: s.versions.satisfaction,
    pre: s.sent.pre ? t.preTestScore : null,
    post: s.sent.post ? t.postTestScore : null,
    gain: s.sent.post ? t.learningGain : null,
    reviewed: s.reviewed.join('|'),
    game_mean: sum.average,
    duration_s: s.cloud?.unknownElapsed ? null : Math.round(t.totalTimeSeconds),
    eligible: Number(sum.eligible),
    issued: t.certificateDates?.join('|'),
    feedback: t.feedbackText,
    submitted: JSON.stringify(s.sent),
  };
  for (let i = 1; i <= 10; i++) {
    row['pre_' + i] = t.preTestAnswers[i];
    row['post_' + i] = t.postTestAnswers[i];
  }
  for (const { id } of confidenceItems) {
    const a = t.confidenceBefore?.[id],
      b = t.confidenceAfter?.[id];
    row['before_' + id] = a;
    row['after_' + id] = b;
    row['change_' + id] = diff(a ?? null, b ?? null);
  }
  for (const period of ['before', 'after', 'change'] as const) {
    row[period + '_mean'] = sum[period].overall;
    sum[period].domains.forEach((n, i) => (row[period + '_d' + (i + 1)] = n));
  }
  for (const q of ALL_SURVEY_ITEMS) row['survey_' + q.number] = t.surveyScores[q.id];
  row.survey_mean = sum.survey.overallMean;
  for (const [domain, value] of Object.entries(sum.survey.domainMeans)) row['survey_' + domain] = value;
  cases.forEach((key, i) => {
    const result = t.caseResults?.[key];
    const prefix = 'case' + (i + 1) + '_';
    row[prefix + 'score'] = result?.demoScore;
    row[prefix + 'duration_ms'] = result?.durationMs;
    row[prefix + 'completed'] = result?.completedAt;
    row[prefix + 'retry_count'] = result ? (result.retries?.length ?? 0) : null;
    row[prefix + 'retries'] = result ? JSON.stringify(result.retries ?? []) : null;
    row[prefix + 'practice'] = result ? JSON.stringify(result.practiceAnswers ?? []) : null;
    for (let stage = 1; stage <= 7; stage++) {
      const current = result?.stages?.[stage - 1],
        original = result?.originalStages?.[stage - 1];
      for (const k of ['score', 'attempts', 'mistakes', 'hints', 'durationMs'] as const) {
        row[prefix + 's' + stage + '_' + k] = current?.[k];
        row[prefix + 's' + stage + '_initial_' + k] = original?.[k];
      }
    }
  });
  return row;
}
function escapeCell(value: Cell) {
  if (value == null) return '';
  if (typeof value === 'number') return Number.isFinite(value) ? String(value) : '';
  const safe = /^[\s\u0000-\u001f]*[=+@\-]|^[\t\r\n]/.test(value) ? "'" + value : value;
  return '"' + safe.replace(/"/g, '""') + '"';
}
export function csv(sessions: CourseSession[]) {
  const rows = sessions.map(researchRow);
  if (!rows.length) return '';
  const fields = Object.keys(rows[0]);
  return (
    '\uFEFF' +
    [fields.join(','), ...rows.map((row) => fields.map((key) => escapeCell(row[key])).join(','))].join('\r\n')
  );
}
// A study report contains outcomes and measured practice, not the engine snapshots
// used to restart a stage. Both the latest result and the per-case map can hold them.
function researchResult(result: GameResult | undefined): Omit<GameResult, 'starts'> | undefined {
  if (!result) return undefined;
  const { caseId, completedAt, durationMs, attempts, mistakes, hints, findings, clinicalStatus,
    demoScore, scoreStatus, stages, originalStages, retries, medals, patientComparison, practiceAnswers, cloudSummary,
    scorePolicy, breakdown } = result;
  return { caseId, completedAt, durationMs, attempts, mistakes, hints, findings, clinicalStatus,
    demoScore, scoreStatus, stages, originalStages, retries, medals, patientComparison, practiceAnswers, cloudSummary,
    scorePolicy, breakdown };
}
function researchTelemetry(s: CourseSession) {
  const { gameResult, caseResults, ...rest } = s.telemetry;
  return {
    ...rest,
    totalTimeSeconds: s.cloud?.unknownElapsed ? null : rest.totalTimeSeconds,
    gameResult: researchResult(gameResult),
    caseResults: caseResults && Object.fromEntries(cases.map(key => [key, researchResult(caseResults[key])])),
  };
}
export function asJSON(sessions: CourseSession[]) {
  return JSON.stringify(
    // This is a research report, not a backup of IndexedDB. New session fields
    // (for example sync receipts or device checkpoint IDs) stay local by default.
    sessions.map((s) => ({
      id: s.id, schema: s.schema, versions: s.versions, owner: s.owner,
      created: s.created, updated: s.updated, step: s.step, cursor: s.cursor,
      reviewed: s.reviewed, selectedLesson: s.selectedLesson, sent: s.sent,
      // Retain full-case replay measurements, scoped to this learner and round.
      // Completion receipts and restart snapshots remain local.
      ...(s.caseAttemptHistory ? { caseAttemptHistory: s.caseAttemptHistory.filter(a =>
        a.owner === s.owner && s.owner === s.telemetry.student.studentId &&
        a.roundId === caseEvidenceRoundId(s) && cases.some(key => isStoredResult(key, a.result)))
        .map(a => ({ provenance: a.provenance, result: researchResult(a.result) })) } : {}),
      telemetry: researchTelemetry(s),
      summary: summary(s),
    })),
    null,
    2,
  );
}
// One row for the whole local collection, not one row per learner. Count
// course rounds (including repeats), using the same results step as Resume.
export function roundCountsCSV(rounds: ReadonlyArray<Pick<CourseSession, 'step'>>) {
  const results = rounds.reduce((n, round) => n + Number(round.step === 'results'), 0);
  return '\uFEFFtotal_rounds,results_rounds,in_progress_rounds\r\n' +
    [rounds.length, results, rounds.length - results].join(',');
}

function saveFile(text: string, type: string, filename: string) {
  const href = URL.createObjectURL(new Blob([text], { type }));
  const a = document.createElement('a');
  a.href = href;
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(href), 3000);
}

export function downloadRoundCounts(rounds: ReadonlyArray<Pick<CourseSession, 'step'>>, canContinue: () => boolean) {
  if (!canContinue() || !confirm('ไฟล์นี้มีเฉพาะจำนวนรอบทั้งหมด รอบที่ถึงหน้าผล และรอบที่ยังไม่ถึงหน้าผล ไม่มีข้อมูลรายคนหรือรายรอบ ยืนยันการดาวน์โหลดหรือไม่')) return;
  if (!canContinue()) return;
  saveFile(roundCountsCSV(rounds), 'text/csv;charset=utf-8', 'CardioSim-round-counts.csv');
}

export interface ResearchExportOptions {
  includeSubmittedFeedback: boolean;
  resultsOnly?: boolean;
  canContinue: () => boolean;
}

export function download(sessions: CourseSession[], format: 'json' | 'csv', research?: ResearchExportOptions) {
  const canContinue = research?.canContinue;
  if (!sessions.length || (canContinue && !canContinue())) return;
  const disclosure = research
    ? 'ไฟล์นี้มีชื่อ รหัสนักศึกษา สถาบัน และคำตอบส่วนบุคคลจาก ' + sessions.length + ' รอบ (' +
      (research.resultsOnly ? 'เฉพาะรอบที่ถึงหน้าผล; ' : 'ทุกสถานะ; ') +
      (research.includeSubmittedFeedback ? 'รวมข้อเสนอแนะเฉพาะรอบที่ส่งแบบประเมินแล้ว' : 'ไม่รวมข้อความข้อเสนอแนะ') + ')'
    : 'ไฟล์นี้มีชื่อ รหัสนักศึกษา สถาบัน คำตอบ และข้อเสนอแนะส่วนบุคคล ' + sessions.length + ' รอบ';
  if (!confirm(disclosure + ' กรุณาจัดเก็บอย่างปลอดภัย ยืนยันการดาวน์โหลดหรือไม่')) return;
  // Native confirmation can stay open past the local research key's idle deadline.
  if (canContinue && !canContinue()) return;
  // The local survey autosaves as the learner types. Only a submitted survey
  // can contribute free text to research, and only if this export requests it.
  // Keep blank fields for schema compatibility; never edit the learner's save.
  const reports = research ? sessions.map(s => research.includeSubmittedFeedback && s.sent.survey
    ? s : { ...s, telemetry: { ...s.telemetry, feedbackText: '' } }) : sessions;
  saveFile(format === 'csv' ? csv(reports) : asJSON(reports),
    format === 'csv' ? 'text/csv;charset=utf-8' : 'application/json',
    'CardioSim-' + (research?.resultsOnly ? 'research-results' : sessions.length === 1 ? sessions[0].id : 'research') + '.' + format);
}
