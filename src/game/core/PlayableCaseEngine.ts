import { CaseEngine } from './CaseEngine';
import type { Checkpoint, Point } from '../types';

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
  cuffPoint?: Point;

  override interact(target: string, point?: Point) {
    if (this.cuffPoint) return;
    if (point && !this.paused && !this.interaction.pending && this.tools.selected === 'bp' &&
        this.mission.current.id === 'ASSESSMENT' && this.previewAt(point).outcome === 'valid') {
      this.cuffPoint = { x: point.x, y: point.y };
      this.refresh();
      return;
    }
    super.interact(target, point);
  }

  closeCuff(record: boolean) {
    const point = this.cuffPoint;
    if (!point) return;
    this.cuffPoint = undefined;
    if (record) {
      // Releasing a dragged tool clears selection before the player finishes pumping.
      if (this.tools.selected !== 'bp') this.tools.select('bp');
      super.interact('arm', point);
    } else this.selectTool(null);
    this.refresh();
  }
  private placementFeedback(text: string) {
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
      return this.placementFeedback(diagnosisCategory(slotId) === 'diagnosis'
        ? 'ช่องนี้รับเฉพาะการ์ดข้อวินิจฉัย'
        : 'ช่องนี้รับเฉพาะการ์ดข้อมูลสนับสนุน');
    }
    // Re-selecting the card already in this pocket is not a draft edit.
    // Do not emit a replacement event or discard the previous Undo.
    if (this.mission.decisions.includes(`${slotId}::${optionId}`)) return true;
    super.chooseForSlot(slotId, optionId);
    return true;
  }

  chooseAnswer(optionId: string, slotId?: string): boolean {
    if (slotId) return this.chooseForSlot(slotId, optionId);
    const mission = this.mission.current;
    const decision = mission.decision;
    const slots = decision?.slots ?? [];
    if (this.paused || mission.kind !== 'decision' || this.mission.decisionConfirmed ||
        !slots.length || !decision?.options.some(option => option.id === optionId)) return false;
    const assigned = new Set(this.mission.decisions.map(value => value.split('::', 1)[0]));
    if (mission.id === 'DIAGNOSIS') {
      const open = slots.find(slot => !assigned.has(slot.id) && matchesDiagnosisCategory(slot.id, optionId));
      if (!open) return this.placementFeedback('ช่องสำหรับการ์ดประเภทนี้เต็มแล้ว · เลือกช่องที่ต้องการแก้');
      return this.chooseForSlot(open.id, optionId);
    }
    const firstOpen = slots.find(slot => !assigned.has(slot.id));
    if (!firstOpen) return this.placementFeedback('จัดการ์ดครบทุกช่องแล้ว · เลือกช่องที่ต้องการแก้ก่อนเลือกการ์ด');
    return this.chooseForSlot(firstOpen.id, optionId);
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
