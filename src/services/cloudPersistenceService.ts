import type { GameResult, GameStage, GameTelemetry, NCJMMCompetencyScore } from '../types/game';
import type { Checkpoint } from '../game/types';
import { getSupabaseClient } from './supabaseClient';

export type CaseProgressStatus = 'none' | 'in_progress' | 'cleared';

export interface UserLearningStateRecord {
  userId: string;
  currentStage: GameStage;
  activeCaseId: string | null;
  preTestScore: number;
  preTestAnswers: Record<number, string>;
  learningTopicsRead: number[];
  totalTimeSeconds: number;
  preTestCompletedAt: string | null;
  updatedAt: string;
}

export interface CaseProgressRecord {
  userId: string;
  caseId: string;
  status: 'in_progress' | 'completed';
  currentMission: string | null;
  checkpointVersion: number | null;
  checkpointJson: Checkpoint | null;
  gameResultJson: GameResult | null;
  postTestScore: number | null;
  postTestAnswers: Record<number, string>;
  learningGain: number | null;
  ncjmmScores: NCJMMCompetencyScore | null;
  surveyScores: Record<string, number>;
  feedbackText: string;
  completedAt: string | null;
  updatedAt: string;
}

export interface AdminResearchRow {
  user_id: string;
  email: string;
  case_status: string;
  current_mission: string | null;
  student_id: string;
  student_name: string;
  student_institution: string;
  pre_test_score: number;
  post_test_score: number | null;
  normalized_learning_gain: number | null;
  case_id: string;
  game_score_status: string;
  game_demo_score: number | null;
  game_duration_minutes: number | null;
  game_attempts: number | null;
  game_mistakes: number | null;
  game_hints: number | null;
  game_findings_count: number | null;
  game_clinical_status: string;
  ncjmm_recognize_cues: number | null;
  ncjmm_analyze_cues: number | null;
  ncjmm_prioritize_hypotheses: number | null;
  ncjmm_generate_solutions: number | null;
  ncjmm_take_action: number | null;
  ncjmm_evaluate_outcomes: number | null;
  total_time_minutes: number | null;
  hotspots_discovered: number;
  prioritization_errors: number;
  medication_errors: number;
  io_errors: number;
  survey_q1: number | null;
  survey_q2: number | null;
  survey_q3: number | null;
  survey_q4: number | null;
  survey_q5: number | null;
  survey_q6: number | null;
  survey_q7: number | null;
  survey_q8: number | null;
  survey_q9: number | null;
  survey_q10: number | null;
  survey_domain1_mean: number | null;
  survey_domain2_mean: number | null;
  survey_domain3_mean: number | null;
  survey_overall_mean: number | null;
  feedback_text: string;
  completed_timestamp: string | null;
  updated_at: string;
}

const VALID_STAGES = new Set<GameStage>([
  'LANDING',
  'PRETEST',
  'LEARNING_HUB',
  'SCENARIO_SELECT',
  'MISSION_BRIEF',
  'STAGE1_HANDOVER',
  'STAGE2_ASSESSMENT',
  'STAGE3_PRIORITIZATION',
  'STAGE4_RATIONALE',
  'STAGE5_ABC_ACTION',
  'STAGE6_MEDICATION',
  'STAGE7_IO_RECORD',
  'STAGE8_CRISIS_EVENT',
  'STAGE9_DEBRIEF',
  'POSTTEST',
  'RESULTS_DASHBOARD',
  'SURVEY',
]);

/**
 * Normalizes both URL slugs ('case-01', 'case-02') and Phaser GameCase ids
 * ('cardiosim-vertical-slice', 'case-02-acute-decompensated-heart-failure')
 * into canonical case_id keys stored in Supabase case_progress.
 */
export function canonicalCaseId(rawId: string | null | undefined): string {
  const id = (rawId ?? '').trim();
  if (!id) return 'case-01';
  if (id === 'cardiosim-vertical-slice' || id.startsWith('case-01')) return 'case-01';
  if (id === 'case-02-acute-decompensated-heart-failure' || id.startsWith('case-02')) {
    return 'case-02';
  }
  return id;
}

export function checkpointKeyForCanonicalCase(caseId: string): string {
  const canonical = canonicalCaseId(caseId);
  if (canonical === 'case-01') return 'cardiosim-vertical-slice';
  if (canonical === 'case-02') return 'case-02-acute-decompensated-heart-failure';
  return canonical;
}

export interface CheckpointChoiceResult {
  source: 'cloud' | 'local' | 'none';
  checkpoint: Checkpoint | null;
}

function toEpochMs(isoOrMs: string | number | null | undefined): number {
  if (typeof isoOrMs === 'number' && Number.isFinite(isoOrMs)) return isoOrMs;
  if (typeof isoOrMs === 'string' && isoOrMs) {
    const parsed = Date.parse(isoOrMs);
    if (Number.isFinite(parsed)) return parsed;
  }
  return 0;
}

/**
 * Chooses the newer valid checkpoint between local cache and Supabase cloud save.
 * Ensures a cross-device resume prefers the fresher timestamp or longer progress.
 */
export function pickNewerCheckpoint(
  localCheckpoint: Checkpoint | null,
  localUpdatedAt: string | number | null | undefined,
  cloudCheckpoint: Checkpoint | null,
  cloudUpdatedAt: string | number | null | undefined,
): CheckpointChoiceResult {
  if (!localCheckpoint && !cloudCheckpoint) {
    return { source: 'none', checkpoint: null };
  }
  if (!localCheckpoint && cloudCheckpoint) {
    return { source: 'cloud', checkpoint: cloudCheckpoint };
  }
  if (localCheckpoint && !cloudCheckpoint) {
    return { source: 'local', checkpoint: localCheckpoint };
  }

  // Both exist: compare versions first, then timestamps, then elapsed progress
  const local = localCheckpoint!;
  const cloud = cloudCheckpoint!;
  if (cloud.version !== local.version) {
    return cloud.version > local.version
      ? { source: 'cloud', checkpoint: cloud }
      : { source: 'local', checkpoint: local };
  }

  const localTs = toEpochMs(localUpdatedAt);
  const cloudTs = toEpochMs(cloudUpdatedAt);
  if (localTs > 0 && cloudTs > 0 && Math.abs(cloudTs - localTs) > 1500) {
    return cloudTs > localTs
      ? { source: 'cloud', checkpoint: cloud }
      : { source: 'local', checkpoint: local };
  }

  // Tie-breaker: prefer checkpoint with more completed objectives/elapsed time
  if (cloud.completed.length !== local.completed.length) {
    return cloud.completed.length > local.completed.length
      ? { source: 'cloud', checkpoint: cloud }
      : { source: 'local', checkpoint: local };
  }

  if (cloud.elapsed > local.elapsed) {
    return { source: 'cloud', checkpoint: cloud };
  }
  return { source: 'local', checkpoint: local };
}

function parseNumericAnswerMap(raw: unknown): Record<number, string> {
  if (!raw || typeof raw !== 'object') return {};
  const result: Record<number, string> = {};
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
    const numKey = Number(k);
    if (Number.isFinite(numKey) && typeof v === 'string') {
      result[numKey] = v;
    }
  }
  return result;
}

function parseSurveyScoreMap(raw: unknown): Record<string, number> {
  if (!raw || typeof raw !== 'object') return {};
  const result: Record<string, number> = {};
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
    if (typeof v === 'number' && Number.isFinite(v)) {
      result[k] = v;
    }
  }
  return result;
}

function mapCaseProgressRow(row: Record<string, unknown>): CaseProgressRecord {
  return {
    userId: String(row.user_id ?? ''),
    caseId: canonicalCaseId(String(row.case_id ?? 'case-01')),
    status: row.status === 'completed' ? 'completed' : 'in_progress',
    currentMission: typeof row.current_mission === 'string' ? row.current_mission : null,
    checkpointVersion:
      typeof row.checkpoint_version === 'number' ? row.checkpoint_version : null,
    checkpointJson:
      row.checkpoint_json && typeof row.checkpoint_json === 'object'
        ? (row.checkpoint_json as Checkpoint)
        : null,
    gameResultJson:
      row.game_result_json && typeof row.game_result_json === 'object'
        ? (row.game_result_json as GameResult)
        : null,
    postTestScore: typeof row.post_test_score === 'number' ? row.post_test_score : null,
    postTestAnswers: parseNumericAnswerMap(row.post_test_answers),
    learningGain: typeof row.learning_gain === 'number' ? row.learning_gain : null,
    ncjmmScores:
      row.ncjmm_scores && typeof row.ncjmm_scores === 'object'
        ? (row.ncjmm_scores as NCJMMCompetencyScore)
        : null,
    surveyScores: parseSurveyScoreMap(row.survey_scores),
    feedbackText: typeof row.feedback_text === 'string' ? row.feedback_text : '',
    completedAt: typeof row.completed_at === 'string' ? row.completed_at : null,
    updatedAt: typeof row.updated_at === 'string' ? row.updated_at : '',
  };
}

export async function loadUserCloudBundle(userId: string): Promise<{
  learningState: UserLearningStateRecord | null;
  cases: Record<string, CaseProgressRecord>;
}> {
  const client = getSupabaseClient();
  if (!client) return { learningState: null, cases: {} };

  const [stateRes, casesRes] = await Promise.all([
    client
      .from('user_learning_state')
      .select(
        'user_id, current_stage, active_case_id, pre_test_score, pre_test_answers, learning_topics_read, total_time_seconds, pre_test_completed_at, updated_at',
      )
      .eq('user_id', userId)
      .maybeSingle(),
    client
      .from('case_progress')
      .select(
        'user_id, case_id, status, current_mission, checkpoint_version, checkpoint_json, game_result_json, post_test_score, post_test_answers, learning_gain, ncjmm_scores, survey_scores, feedback_text, completed_at, updated_at',
      )
      .eq('user_id', userId),
  ]);

  let learningState: UserLearningStateRecord | null = null;
  if (!stateRes.error && stateRes.data) {
    const row = stateRes.data as Record<string, unknown>;
    const rawStage = String(row.current_stage ?? 'PRETEST') as GameStage;
    learningState = {
      userId,
      currentStage: VALID_STAGES.has(rawStage) ? rawStage : 'PRETEST',
      activeCaseId:
        typeof row.active_case_id === 'string' ? canonicalCaseId(row.active_case_id) : null,
      preTestScore: typeof row.pre_test_score === 'number' ? row.pre_test_score : 0,
      preTestAnswers: parseNumericAnswerMap(row.pre_test_answers),
      learningTopicsRead: Array.isArray(row.learning_topics_read)
        ? row.learning_topics_read.filter((n): n is number => typeof n === 'number')
        : [],
      totalTimeSeconds:
        typeof row.total_time_seconds === 'number' ? row.total_time_seconds : 0,
      preTestCompletedAt:
        typeof row.pre_test_completed_at === 'string' ? row.pre_test_completed_at : null,
      updatedAt: typeof row.updated_at === 'string' ? row.updated_at : '',
    };
  }

  const cases: Record<string, CaseProgressRecord> = {};
  if (!casesRes.error && Array.isArray(casesRes.data)) {
    for (const rawRow of casesRes.data) {
      const mapped = mapCaseProgressRow(rawRow as Record<string, unknown>);
      cases[mapped.caseId] = mapped;
    }
  }

  return { learningState, cases };
}

export async function saveLearningState(
  userId: string,
  patch: Partial<{
    currentStage: GameStage;
    activeCaseId: string | null;
    preTestScore: number;
    preTestAnswers: Record<number, string>;
    learningTopicsRead: number[];
    totalTimeSeconds: number;
    preTestCompletedAt: string | null;
  }>,
): Promise<boolean> {
  const client = getSupabaseClient();
  if (!client) return false;

  const payload: Record<string, unknown> = { user_id: userId };
  if (patch.currentStage !== undefined) payload.current_stage = patch.currentStage;
  if (patch.activeCaseId !== undefined) {
    payload.active_case_id = patch.activeCaseId ? canonicalCaseId(patch.activeCaseId) : null;
  }
  if (patch.preTestScore !== undefined) payload.pre_test_score = patch.preTestScore;
  if (patch.preTestAnswers !== undefined) payload.pre_test_answers = patch.preTestAnswers;
  if (patch.learningTopicsRead !== undefined) {
    payload.learning_topics_read = patch.learningTopicsRead;
  }
  if (patch.totalTimeSeconds !== undefined) {
    payload.total_time_seconds = Math.max(0, Math.round(patch.totalTimeSeconds));
  }
  if (patch.preTestCompletedAt !== undefined) {
    payload.pre_test_completed_at = patch.preTestCompletedAt;
  }

  const { error } = await client
    .from('user_learning_state')
    .upsert(payload, { onConflict: 'user_id' });

  return !error;
}

export async function loadCaseProgress(
  userId: string,
  rawCaseId: string,
): Promise<CaseProgressRecord | null> {
  const client = getSupabaseClient();
  if (!client) return null;

  const caseId = canonicalCaseId(rawCaseId);
  const { data, error } = await client
    .from('case_progress')
    .select(
      'user_id, case_id, status, current_mission, checkpoint_version, checkpoint_json, game_result_json, post_test_score, post_test_answers, learning_gain, ncjmm_scores, survey_scores, feedback_text, completed_at, updated_at',
    )
    .eq('user_id', userId)
    .eq('case_id', caseId)
    .maybeSingle();

  if (error || !data) return null;
  return mapCaseProgressRow(data as Record<string, unknown>);
}

export async function upsertCaseCheckpoint(
  userId: string,
  rawCaseId: string,
  checkpoint: Checkpoint,
): Promise<boolean> {
  const client = getSupabaseClient();
  if (!client) return false;

  const caseId = canonicalCaseId(rawCaseId);
  const isCleared =
    typeof checkpoint.score?.completionTime === 'number' ||
    checkpoint.mission === 'CASE_SUMMARY';

  const { error } = await client.from('case_progress').upsert(
    {
      user_id: userId,
      case_id: caseId,
      status: isCleared ? 'completed' : 'in_progress',
      current_mission: checkpoint.mission,
      checkpoint_version: checkpoint.version,
      checkpoint_json: checkpoint,
    },
    { onConflict: 'user_id,case_id' },
  );

  return !error;
}

export async function upsertCaseGameResult(
  userId: string,
  rawCaseId: string,
  result: GameResult,
  checkpoint?: Checkpoint,
): Promise<boolean> {
  const client = getSupabaseClient();
  if (!client) return false;

  const caseId = canonicalCaseId(rawCaseId || result.caseId);
  const { error } = await client.from('case_progress').upsert(
    {
      user_id: userId,
      case_id: caseId,
      status: 'completed',
      current_mission: checkpoint?.mission ?? 'CASE_SUMMARY',
      ...(checkpoint
        ? {
            checkpoint_version: checkpoint.version,
            checkpoint_json: checkpoint,
          }
        : {}),
      game_result_json: result,
      game_score_status: result.scoreStatus,
      game_demo_score: result.demoScore,
      game_duration_ms: Math.max(0, Math.round(result.durationMs)),
      game_attempts: Math.max(0, result.attempts),
      game_mistakes: Math.max(0, result.mistakes),
      game_hints: Math.max(0, result.hints),
      game_findings_count: result.findings.length,
      game_clinical_status: result.clinicalStatus,
    },
    { onConflict: 'user_id,case_id' },
  );

  return !error;
}

export async function upsertCasePostgameTelemetry(
  userId: string,
  rawCaseId: string,
  telemetry: GameTelemetry,
): Promise<boolean> {
  const client = getSupabaseClient();
  if (!client) return false;

  const caseId = canonicalCaseId(rawCaseId || telemetry.gameResult?.caseId);
  const game = telemetry.gameResult;

  const payload: Record<string, unknown> = {
    user_id: userId,
    case_id: caseId,
    status: 'completed',
    post_test_score: telemetry.postTestScore,
    post_test_answers: telemetry.postTestAnswers,
    learning_gain: telemetry.learningGain,
    ncjmm_scores: telemetry.ncjmmScores ?? null,
    hotspots_discovered: telemetry.discoveredHotspots.length,
    prioritization_errors: telemetry.prioritizationErrors,
    medication_errors: telemetry.medicationErrors,
    io_errors: telemetry.ioErrors,
    survey_scores: telemetry.surveyScores,
    feedback_text: telemetry.feedbackText || '',
    completed_at: telemetry.completedAt || new Date().toISOString(),
  };

  if (game) {
    payload.game_result_json = game;
    payload.game_score_status = game.scoreStatus;
    payload.game_demo_score = game.demoScore;
    payload.game_duration_ms = Math.max(0, Math.round(game.durationMs));
    payload.game_attempts = Math.max(0, game.attempts);
    payload.game_mistakes = Math.max(0, game.mistakes);
    payload.game_hints = Math.max(0, game.hints);
    payload.game_findings_count = game.findings.length;
    payload.game_clinical_status = game.clinicalStatus;
  }

  const { error } = await client
    .from('case_progress')
    .upsert(payload, { onConflict: 'user_id,case_id' });

  return !error;
}

export async function clearCloudCaseCheckpoint(
  userId: string,
  rawCaseId: string,
): Promise<boolean> {
  const client = getSupabaseClient();
  if (!client) return false;

  const caseId = canonicalCaseId(rawCaseId);
  const { error } = await client
    .from('case_progress')
    .upsert(
      {
        user_id: userId,
        case_id: caseId,
        status: 'in_progress',
        current_mission: 'CASE_INTRO',
        checkpoint_json: null,
      },
      { onConflict: 'user_id,case_id' },
    );

  return !error;
}

export async function fetchAdminResearchRows(): Promise<{
  rows: AdminResearchRow[];
  error: string | null;
}> {
  const client = getSupabaseClient();
  if (!client) {
    return { rows: [], error: 'ยังไม่ได้ตั้งค่า Supabase' };
  }

  const { data, error } = await client
    .from('v_research_spss_export')
    .select('*')
    .order('updated_at', { ascending: false });

  if (error) {
    return { rows: [], error: error.message };
  }

  return { rows: (data ?? []) as AdminResearchRow[], error: null };
}
