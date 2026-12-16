import { CaseEngine } from './CaseEngine';
import type { Checkpoint } from '../types';

// The existing diagnosis deck uses these category prefixes for slots and cards.
// Routing by category is independent of rank, answer key, and grading.
function diagnosisCategory(id: string) {
  if (id.startsWith('diagnosis-')) return 'diagnosis';
  if (id.startsWith('evidence-')) return 'evidence';
  return undefined;
}
function matchesDiagnosisCategory(slotId: string, cardId: string) {
  const category = diagnosisCategory(slotId);
  return category !== undefined && category === diagnosisCategory(cardId);
}

export class PlayableCaseEngine extends CaseEngine {
  private categoryFeedback(text: string) {
    // Visible on the compact matching board; no WRONG_ACTION or scoring event.
    this.feedback = { kind: 'error', text };
    this.refresh();
    return false;
  }

  override chooseForSlot(slotId: string, optionId: string): boolean {
    const mission = this.mission.current;
    const decision = mission.decision;
    if (this.paused || mission.kind !== 'decision' || this.mission.decisionConfirmed ||
        !decision?.slots?.some(slot => slot.id === slotId) ||
        !decision.options.some(option => option.id === optionId)) return false;

    if (mission.id === 'DIAGNOSIS' && !matchesDiagnosisCategory(slotId, optionId)) {
      return this.categoryFeedback(diagnosisCategory(slotId) === 'diagnosis'
        ? 'ช่องนี้รับเฉพาะการ์ดข้อวินิจฉัย'
        : 'ช่องนี้รับเฉพาะการ์ดข้อมูลสนับสนุน');
    }
    super.chooseForSlot(slotId, optionId);
    return true;
  }

  chooseAnswer(optionId: string, slotId?: string): boolean {
    if (slotId) return this.chooseForSlot(slotId, optionId);
    const mission = this.mission.current;
    const decision = mission.decision;
    const slots = decision?.slots ?? [];
    if (this.paused || mission.kind !== 'decision' || this.mission.decisionConfirmed ||
        !decision?.options.some(option => option.id === optionId)) return false;
    const assigned = new Set(this.mission.decisions.map(value => value.split('::', 1)[0]));
    if (mission.id === 'DIAGNOSIS') {
      const open = slots.find(slot => !assigned.has(slot.id) && matchesDiagnosisCategory(slot.id, optionId));
      if (!open) return this.categoryFeedback('ช่องสำหรับการ์ดประเภทนี้เต็มแล้ว · เลือกช่องที่ต้องการแก้');
      return this.chooseForSlot(open.id, optionId);
    }
    const firstOpen = slots.find(slot => !assigned.has(slot.id)) ?? slots[0];
    return firstOpen ? this.chooseForSlot(firstOpen.id, optionId) : false;
  }

  override restore(checkpoint: Checkpoint) {
    if (checkpoint.mission !== 'DIAGNOSIS') return super.restore(checkpoint);
    const decisions = checkpoint.decisions.filter(value => {
      const [slotId, optionId] = value.split('::');
      return optionId !== undefined && matchesDiagnosisCategory(slotId, optionId);
    });
    // Older drafts could contain cross-type placements; keep the rest of the
    // run and let the player fill the affected pockets without a penalty.
    super.restore(decisions.length === checkpoint.decisions.length ? checkpoint
      : { ...checkpoint, decisions, decisionConfirmed: false });
  }
}
