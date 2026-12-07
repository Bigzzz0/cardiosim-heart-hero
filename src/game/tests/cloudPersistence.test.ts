import test from 'node:test';
import assert from 'node:assert/strict';
import { isEmailAllowed, parseAllowedEmailDomains } from '../../services/supabaseClient';
import {
  canonicalCaseId,
  checkpointKeyForCanonicalCase,
  pickNewerCheckpoint,
  type AdminResearchRow,
} from '../../services/cloudPersistenceService';
import { buildBulkResearchCSV } from '../../services/researchExporter';
import type { Checkpoint } from '../types';

function makeCheckpoint(overrides: Partial<Checkpoint> = {}): Checkpoint {
  return {
    version: 2,
    caseId: 'cardiosim-vertical-slice',
    mission: 'ASSESSMENT',
    completed: ['history'],
    chart: [],
    leads: [],
    leadPlacements: {},
    ecgConfirmed: false,
    ecgValidated: [],
    score: { mistakeCount: 0, hintCount: 0, attempts: 1, completionTime: null },
    elapsed: 30000,
    phaseElapsed: 10000,
    emergencyElapsed: 0,
    vitals: { hr: 108, bpSystolic: 140, bpDiastolic: 90, rr: 24, spo2: 92 },
    decisions: [],
    decisionConfirmed: false,
    responses: {},
    activitySteps: [],
    activityPlacements: {},
    activityStepProgress: {},
    ...overrides,
  };
}

test('email allowlist accepts all accounts when empty and enforces exact domain match when set', () => {
  assert.deepEqual(parseAllowedEmailDomains(''), []);
  assert.deepEqual(
    parseAllowedEmailDomains(' @KKUMAIL.com , kku.ac.th '),
    ['kkumail.com', 'kku.ac.th'],
  );

  // Open access when allowlist is empty
  assert.equal(isEmailAllowed('nurse.demo@gmail.com', []), true);
  assert.equal(isEmailAllowed('tankun@kkumail.com', []), true);

  // Restricted to KKU domains
  const kkuDomains = ['kkumail.com', 'kku.ac.th'];
  assert.equal(isEmailAllowed('tankun@kkumail.com', kkuDomains), true);
  assert.equal(isEmailAllowed('advisor@KKU.AC.TH', kkuDomains), true);
  assert.equal(isEmailAllowed('student@gmail.com', kkuDomains), false);
  assert.equal(isEmailAllowed('spoof@evilkkumail.com', kkuDomains), false);
  assert.equal(isEmailAllowed('not-an-email', kkuDomains), false);
  assert.equal(isEmailAllowed(null, kkuDomains), false);
});

test('canonicalCaseId maps Phaser case ids and URL slugs consistently', () => {
  assert.equal(canonicalCaseId('cardiosim-vertical-slice'), 'case-01');
  assert.equal(canonicalCaseId('case-01'), 'case-01');
  assert.equal(canonicalCaseId('case-02-acute-decompensated-heart-failure'), 'case-02');
  assert.equal(canonicalCaseId('case-02'), 'case-02');
  assert.equal(checkpointKeyForCanonicalCase('case-01'), 'cardiosim-vertical-slice');
  assert.equal(
    checkpointKeyForCanonicalCase('case-02'),
    'case-02-acute-decompensated-heart-failure',
  );
});

test('pickNewerCheckpoint chooses fresher save across devices and breaks ties by progress', () => {
  const local = makeCheckpoint({ elapsed: 45000, completed: ['history', 'bp'] });
  const cloudNewer = makeCheckpoint({
    mission: 'MEDICATION',
    elapsed: 90000,
    completed: ['history', 'bp', 'oxygen'],
  });

  // Cloud-only (new device)
  const cloudOnly = pickNewerCheckpoint(null, 0, cloudNewer, '2026-12-08T01:00:00.000Z');
  assert.equal(cloudOnly.source, 'cloud');
  assert.equal(cloudOnly.checkpoint?.mission, 'MEDICATION');

  // Local-only (offline play)
  const localOnly = pickNewerCheckpoint(local, Date.parse('2026-12-08T01:05:00.000Z'), null, null);
  assert.equal(localOnly.source, 'local');
  assert.equal(localOnly.checkpoint?.elapsed, 45000);

  // Cloud timestamp strictly newer than local
  const preferCloud = pickNewerCheckpoint(
    local,
    Date.parse('2026-12-08T01:00:00.000Z'),
    cloudNewer,
    '2026-12-08T01:05:00.000Z',
  );
  assert.equal(preferCloud.source, 'cloud');

  // Local timestamp strictly newer than cloud
  const preferLocal = pickNewerCheckpoint(
    local,
    Date.parse('2026-12-08T01:10:00.000Z'),
    cloudNewer,
    '2026-12-08T01:05:00.000Z',
  );
  assert.equal(preferLocal.source, 'local');

  // Equal timestamps -> tie-break by completed objectives
  const tieBreak = pickNewerCheckpoint(
    local,
    Date.parse('2026-12-08T01:05:00.000Z'),
    cloudNewer,
    '2026-12-08T01:05:00.500Z',
  );
  assert.equal(tieBreak.source, 'cloud');
});

test('buildBulkResearchCSV outputs UTF-8 BOM, Thai escaped rows, and SPSS headers', () => {
  const rows: AdminResearchRow[] = [
    {
      user_id: 'u-1',
      email: 'tankun@kkumail.com',
      case_status: 'completed',
      current_mission: 'CASE_SUMMARY',
      student_id: '66010204',
      student_name: 'พว. ณัฐชา "ใจดี" พงษ์ไพศาล',
      student_institution: 'คณะพยาบาลศาสตร์ มหาวิทยาลัยขอนแก่น',
      pre_test_score: 5,
      post_test_score: 9,
      normalized_learning_gain: 0.8,
      case_id: 'case-01',
      game_score_status: 'demo',
      game_demo_score: 92,
      game_duration_minutes: 6.5,
      game_attempts: 14,
      game_mistakes: 1,
      game_hints: 0,
      game_findings_count: 8,
      game_clinical_status: 'DEMO DATA',
      ncjmm_recognize_cues: 95,
      ncjmm_analyze_cues: 90,
      ncjmm_prioritize_hypotheses: 88,
      ncjmm_generate_solutions: 91,
      ncjmm_take_action: 92,
      ncjmm_evaluate_outcomes: 91,
      total_time_minutes: 12.3,
      hotspots_discovered: 4,
      prioritization_errors: 0,
      medication_errors: 0,
      io_errors: 0,
      survey_q1: 5,
      survey_q2: 5,
      survey_q3: 4,
      survey_q4: 5,
      survey_q5: 5,
      survey_q6: 4,
      survey_q7: 4,
      survey_q8: 5,
      survey_q9: 5,
      survey_q10: 5,
      survey_domain1_mean: 4.8,
      survey_domain2_mean: 4.33,
      survey_domain3_mean: 5,
      survey_overall_mean: 4.7,
      feedback_text: 'ระบบเซฟกลางเกมดีมาก\nเปิดต่อในมือถือได้',
      completed_timestamp: '2026-12-08T01:30:00.000Z',
      updated_at: '2026-12-08T01:30:00.000Z',
    },
  ];

  const csv = buildBulkResearchCSV(rows);
  assert.equal(csv.startsWith('\uFEFF'), true, 'CSV must begin with UTF-8 BOM for Excel/SPSS');
  const lines = csv.slice(1).split('\n');
  assert.equal(lines.length, 2, 'Header + 1 student row');
  assert.match(lines[0], /^student_id,student_name,student_institution,email,/);
  assert.match(lines[1], /"พว\. ณัฐชา ""ใจดี"" พงษ์ไพศาล"/);
  assert.match(lines[1], /"ระบบเซฟกลางเกมดีมาก เปิดต่อในมือถือได้"/);
});
