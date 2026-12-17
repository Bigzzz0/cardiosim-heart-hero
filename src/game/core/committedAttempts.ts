import type { CaseEngine } from './CaseEngine';
import type { GameEvent } from '../types';
import type { RejectedInteractionReason } from '../systems/InteractionSystem';

type Pair = [item: string, target: string];
type Action = { pairs: Pair[] } & (
  { kind: 'wrong_target'; reason?: RejectedInteractionReason } |
  { kind: 'wrong_confirmation' | 'step_success'; reason?: never }
);
export type CommittedAttempt = {
  eventId: string; roundId: string; attemptId: string; atMs: number;
  caseId: 'case-01' | 'case-02'; stageId: string; kind: Action['kind']; itemId: string; targetId: string;
  reason?: RejectedInteractionReason;
};

const success = (item: string, target: string): Action => ({ kind: 'step_success', pairs: [[item, target]] });
const failed = (pairs: Pair[]): Action => ({ kind: 'wrong_confirmation', pairs: pairs.length ? pairs : [['form', 'confirm']] });

// This only attributes a rejection already made by the engine. One rejected
// board is one attempt, even when several pieces need correcting. Use actual
// destinations and form field IDs; never record typed values or the answer key.
function rejectedBoard(game: CaseEngine): Pair[] {
  const { activity, decision } = game.mission.current;
  const pairs: Pair[] = [];
  for (const item of activity?.items ?? []) {
    const zone = activity?.zones?.find(zone => zone.id === game.activityPlacements[item.id]);
    if (zone && zone.id !== item.zoneId) pairs.push([item.id, zone.id]);
  }
  for (const slot of decision?.slots ?? []) {
    const selected = decision?.options.find(option => game.mission.decisions.includes(slot.id + '::' + option.id));
    if (selected && selected.id !== slot.expected) pairs.push([selected.id, slot.id]);
  }
  if (decision && !decision.slots?.length) {
    for (const option of decision.options) {
      if (game.mission.decisions.includes(option.id) && !decision.expected.includes(option.id)) pairs.push([option.id, 'decision']);
    }
  }
  if (activity?.careKey && game.responses.care !== activity.careKey) pairs.push(['care', 'selection']);
  for (const field of activity?.fields ?? []) {
    const expected = activity?.expectedResponses?.[field.id];
    if (expected === undefined || field.assessmentMode === 'record-only') continue;
    const value = (game.responses[field.id] ?? '').trim();
    const matches = field.type === 'number' ? Number(value) === Number(expected)
      : value.toLocaleLowerCase() === expected.toLocaleLowerCase();
    if (!matches) pairs.push([field.id, 'field']);
  }
  return pairs;
}

function project(game: CaseEngine, event: GameEvent, priorLeads: Record<string, string>): Action | undefined {
  const { type, detail, interaction } = event;
  if (type === 'ECG_CONFIRMED') return success('leads', 'board');
  if (type === 'DECISION_CORRECT' || type === 'ACTIVITY_CONFIRMED') return success('form', 'confirm');
  if (type !== 'WRONG_ACTION' && type !== 'ASSESSMENT_RECORDED' && type !== 'QUESTION_ASKED' &&
      type !== 'ACTIVITY_STEP_COMPLETED' && type !== 'ACTIVITY_STEP_TOOL_PLACED') return;
  const mission = game.mission.current;
  if (interaction) {
    const tool = game.config.tools.find(t => t.id === interaction.toolId);
    const hotspot = game.config.hotspots.find(t => t.id === interaction.targetId);
    if (!tool || !hotspot) return;
    if (type !== 'WRONG_ACTION') return success(tool.id, hotspot.id);
    // Read the same pure resolver used by CaseEngine on this committed rejection.
    // Its inputs are still current during bus delivery; do not interpret Thai
    // feedback or send patient/DOM coordinates to analytics.
    const target = interaction.point && game.hotspots.at(interaction.point);
    const resolution = game.interaction.resolver.preview(tool, target?.id ?? hotspot.id, mission, game.mission.completed);
    const reason = !resolution.valid && resolution.disposition !== 'duplicate' &&
      resolution.disposition !== 'no_tool' ? resolution.disposition : undefined;
    return { kind: 'wrong_target', pairs: [[tool.id, hotspot.id]], reason };
  }
  if (mission.id === 'PATIENT_INFORMATION') {
    const question = game.config.findings.find(f => f.interview && f.id === detail);
    if (question) return type === 'WRONG_ACTION' ? failed([[question.id, 'interview']]) : success(question.id, 'interview');
    return;
  }
  if (mission.id === 'ECG_PLACEMENT') {
    // ECGSystem removes rejected leads *before* emitting WRONG_ACTION.
    const pairs: Pair[] = [];
    for (const lead of game.ecg.targets) {
      const target = game.ecg.targets.find(t => t.id === priorLeads[lead.id]);
      if (target && !game.ecg.placed.has(lead.id)) pairs.push([lead.id, target.id]);
    }
    return failed(pairs);
  }
  const steps = mission.activity?.steps;
  const step = steps?.find(s => s.id === detail);
  if (type === 'ACTIVITY_STEP_COMPLETED') return step && success(step.id, 'preparation');
  const next = steps?.[game.activitySteps.length];
  if (next) {
    if (step && step.id !== next.id) return failed([[step.id, 'sequence']]);
    const procedure = next.interaction;
    const progress = game.activityStepProgress[next.id];
    if (procedure?.kind === 'syringe-withdrawal') {
      if (type === 'ACTIVITY_STEP_TOOL_PLACED') return success(next.id, procedure.targetId);
      // Equipment feedback can reject an action without deducting points.
      return failed([[next.id, progress?.toolPlaced ? 'amount' : 'syringe']]);
    }
    const missing = procedure?.objects.filter(o => progress?.actions?.[o.id] !== (o.targetId ?? 'reviewed'));
    return failed((missing ?? []).map(o => [o.id, next.id]));
  }
  return failed(rejectedBoard(game));
}

const isUUID = (id: string | undefined): id is string =>
  typeof id === 'string' && /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(id);

// Subscribe once per game document, not per render. Never forward event.detail:
// some engine events contain Thai feedback, coordinates, or clinical text.
export function observeCommittedAttempts(
  game: CaseEngine, ids: () => { roundId?: string; attemptId?: string },
  send: (event: CommittedAttempt) => void,
) {
  let leads = { ...game.ecg.placements };
  let fallbackId: string | undefined;
  return game.bus.subscribe(event => {
    const prior = leads;
    if (event.type === 'CHECKPOINT_RESTORED' || game.mission.current.id === 'ECG_PLACEMENT') {
      leads = { ...game.ecg.placements };
    }
    try {
      const action = project(game, event, prior);
      const caseId = game.config.scenarios[0]?.id;
      if (!action || (caseId !== 'case-01' && caseId !== 'case-02')) return;
      const context = ids();
      const attemptId = isUUID(context.attemptId) ? context.attemptId : (fallbackId ??= crypto.randomUUID());
      const roundId = isUUID(context.roundId) ? context.roundId : attemptId;
      // Pair lists are parallel, not a Cartesian product. Each ID comes from
      // the game's static configuration, never patient text or user input.
      send({
        eventId: crypto.randomUUID(), roundId, attemptId, caseId, stageId: game.mission.current.id,
        kind: action.kind, ...(action.reason ? { reason: action.reason } : {}),
        itemId: action.pairs.map(p => p[0]).join(':'),
        targetId: action.pairs.map(p => p[1]).join(':'), atMs: Date.now(),
      });
    } catch {
      // Analytics cannot interrupt scoring, the chart, or the normal checkpoint.
    }
  });
}
