import type { CaseEngine } from './core/CaseEngine';

/** Points the next hint takes; 0 when it is already open or this step is not scored. */
export function hintCost(engine: CaseEngine) {
  const mission = engine.mission.current;
  if (!engine.config.gradable || engine.hints.visible || mission.gradable === false || mission.activity?.gradable === false
    || ['summary', 'intro', 'transition'].includes(mission.kind) || engine.mission.decisionConfirmed
    || (mission.kind === 'interaction' && engine.mission.interactionComplete())
    || (mission.kind === 'placement' && engine.ecg.confirmed)) return 0;
  return engine.config.scoring.hintPenalty;
}
