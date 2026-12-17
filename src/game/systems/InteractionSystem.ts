import type { MedicalTool, MissionDefinition, Objective } from '../types';
export type RejectedInteractionReason = 'out_of_order' | 'wrong_tool' | 'wrong_target';
export type Resolution = { valid: true; objective: Objective } | {
  valid: false;
  feedback: string;
  disposition: RejectedInteractionReason | 'no_tool' | 'duplicate';
  duplicate?: boolean;
};
export class InteractionResolver {
  preview(tool: MedicalTool | undefined, target: string, mission: MissionDefinition, completed: ReadonlySet<string>): Resolution {
    if (!tool) return { valid: false, disposition: 'no_tool', feedback: 'เลือกเครื่องมือจาก Toolbar ก่อนเริ่มตรวจ' };
    // A station-inappropriate tool at an actual station target is a tool error.
    // Using one of this station's tools on the wrong hotspot is a target error.
    const placementError = () => mission.objectives?.some(item => item.target === target) &&
      !mission.objectives.some(item => item.tool === tool.id) ? 'wrong_tool' : 'wrong_target';
    if (!tool.allowedTargets.includes(target)) return { valid: false, disposition: placementError(), feedback: '✕ เครื่องมือนี้ไม่เหมาะกับบริเวณที่เลือก ลองตำแหน่งอื่นได้' };
    const objective = mission.objectives?.find(item => item.tool === tool.id && item.target === target);
    if (!objective) return { valid: false, disposition: placementError(), feedback: '✕ การตรวจนี้ไม่อยู่ในภารกิจปัจจุบัน ดูรายการประเมินแล้วลองใหม่' };
    if (completed.has(objective.id)) return { valid: false, duplicate: true, disposition: 'duplicate', feedback: 'บันทึกการตรวจนี้แล้ว ตรวจรายการที่เหลือต่อได้เลย' };
    if (mission.ordered && mission.objectives?.find(item => !completed.has(item.id))?.id !== objective.id) return { valid: false, disposition: 'out_of_order', feedback: '✕ ประเมินตามลำดับใน Checklist ก่อน แล้วลองใหม่ได้' };
    return { valid: true, objective };
  }
  resolve(tool: MedicalTool | undefined, target: string, mission: MissionDefinition, completed: ReadonlySet<string>): Resolution {
    return this.preview(tool, target, mission, completed);
  }
}
export class InteractionSystem {
  readonly resolver = new InteractionResolver();
  pending: { objective: Objective; remaining: number; total: number } | null = null;
  start(objective: Objective, duration: number) { this.pending = { objective, remaining: duration, total: duration }; }
  update(delta: number): Objective | null {
    if (!this.pending) return null;
    this.pending.remaining -= delta;
    if (this.pending.remaining > 0) return null;
    const result = this.pending.objective; this.pending = null; return result;
  }
}
