import { MISSION_STATES, type CalculationAttempt, type GameCase, type ScoreBreakdown, type ScoreData } from '../types';

export const emptyBreakdown = (): ScoreBreakdown => ({ otherMistakes: 0, inspectionKeys: [], calculationAttempts: [] });
export const freshScore = (): ScoreData => ({ scorePolicy: 'reflection-v2', breakdown: emptyBreakdown(), mistakeCount: 0, hintCount: 0, attempts: 0, completionTime: null });
export const inspectionKey = (mission: string, tool: string, target: string) => JSON.stringify([mission, tool, target]);
/** Accept a single localized measurement, never digits extracted from prose. */
export function calculationNumber(text: string): number {
  const value = text.trim().replace(/[๐-๙]/g, digit => String(digit.charCodeAt(0) - 0x0E50))
    .replace(/^−/, '-').replace(/\s*mL$/i, '');
  return /^[+-]?(?:(?:\d+|\d{1,3}(?:,\d{3})+)(?:\.\d+)?|\.\d+)(?:e[+-]?\d+)?$/i.test(value)
    ? Number(value.replace(/,/g, '')) : NaN;
}
export const reflectionScore = (b: ScoreBreakdown, hints: number, initial = 100, mistakePenalty = 3, hintPenalty = 2) =>
  Math.max(0, initial - mistakePenalty * b.otherMistakes - hintPenalty * hints
    - Math.min(5, new Set(b.inspectionKeys).size) - (b.calculationAttempts.some(a => !a.correct) ? 2 : 0));

/** Never grant an empty ledger to a damaged new save. */
export function validAccounting(value: ScoreData, config?: GameCase): boolean {
  if (value.scorePolicy === undefined || value.scorePolicy === 'legacy-v1') return value.breakdown === undefined;
  if (value.scorePolicy !== 'reflection-v2') return false;
  const b = value.breakdown;
  if (!b || !Number.isInteger(b.otherMistakes) || b.otherMistakes < 0 || !Array.isArray(b.inspectionKeys)
      || !Array.isArray(b.calculationAttempts) || b.calculationAttempts.length > 1) return false;
  if (new Set(b.inspectionKeys).size !== b.inspectionKeys.length || b.inspectionKeys.some(key => {
    if (typeof key !== 'string') return true;
    try {
      const pair: unknown = JSON.parse(key);
      return !Array.isArray(pair) || pair.length !== 3 || !MISSION_STATES.includes(pair[0]) || pair.some(v => typeof v !== 'string' || !v.length)
        || !!config && (!config.missions.some(m => m.id === pair[0] && m.kind === 'interaction') || !config.tools.some(t => t.id === pair[1]) || !config.hotspots.some(t => t.id === pair[2]));
    } catch { return true; }
  })) return false;
  if (b.calculationAttempts.some(a => !a || a.representation !== 'magnitude-direction-v2' || a.mission !== 'IO_BALANCE'
      || typeof a.correct !== 'boolean' || !['positive', 'negative'].includes(a.direction)
      || !a.responses || typeof a.responses !== 'object' || Array.isArray(a.responses)
      || Object.values(a.responses).some(v => typeof v !== 'string' || !v.trim()))) return false;
  if (config && b.calculationAttempts.some(a => {
    const c = config.missions.find(m => m.id === a.mission)?.activity?.calculation;
    return !c || Object.keys(a.responses).length !== Object.keys(c.expectedResponses).length
      || Object.keys(c.expectedResponses).some(id => typeof a.responses[id] !== 'string' || !a.responses[id].trim())
      || a.correct !== (a.direction === c.direction && Object.entries(c.expectedResponses).every(([id, expected]) => calculationNumber(a.responses[id]) === Number(expected)));
  })) return false;
  return b.otherMistakes + b.inspectionKeys.length + b.calculationAttempts.filter(a => !a.correct).length <= value.mistakeCount;
}

export class ScoreSystem {
  data = freshScore();
  constructor(private config: GameCase['scoring']) {}
  restore(data: ScoreData, config?: GameCase) {
    if (!validAccounting(data, config)) throw Error('Invalid score accounting');
    this.data = structuredClone(data);
  }
  attempt(valid: boolean) {
    this.data.attempts++;
    if (!valid) { this.data.mistakeCount++; if (this.data.breakdown) this.data.breakdown.otherMistakes++; }
  }
  inspection(mission: string, tool: string, target: string) {
    const before = this.total;
    if (!this.data.breakdown) this.attempt(false);
    else {
      this.data.attempts++; this.data.mistakeCount++;
      const key = inspectionKey(mission, tool, target);
      if (!this.data.breakdown.inspectionKeys.includes(key)) this.data.breakdown.inspectionKeys.push(key);
    }
    return this.total - before;
  }
  calculation(attempt: CalculationAttempt) {
    const before = this.total;
    if (!this.data.breakdown || this.data.breakdown.calculationAttempts.length) return 0;
    this.data.attempts++;
    if (!attempt.correct) this.data.mistakeCount++;
    this.data.breakdown.calculationAttempts.push(structuredClone(attempt));
    return this.total - before;
  }
  hint() { this.data.hintCount++; }
  get total() {
    return this.data.breakdown ? reflectionScore(this.data.breakdown, this.data.hintCount, this.config.initial, this.config.mistakePenalty, this.config.hintPenalty)
      : Math.max(0, this.config.initial - this.data.mistakeCount * this.config.mistakePenalty - this.data.hintCount * this.config.hintPenalty);
  }
}

export function starsFor(score: number) {
  return score >= 90 ? 3 : score >= 75 ? 2 : 1;
}
