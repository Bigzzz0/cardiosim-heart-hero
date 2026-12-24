import { ECG_PREPARATION_STEPS, type ECGPreparation, type ECGPreparationStep, type ECGTarget, type Point } from '../types';

export const CHEST_LEADS = ['V1', 'V2', 'V3', 'V4', 'V5', 'V6'];
export const LIMB_LEADS = ['RA', 'LA', 'RL', 'LL'];

/** Saves finished before limb leads existed hold exactly the six chest leads. */
export function withLegacyLimbLeads(leads: string[]): string[] {
  return leads.length === CHEST_LEADS.length && CHEST_LEADS.every(id => leads.includes(id))
    ? [...leads, ...LIMB_LEADS] : leads;
}

export function decodeECGPreparation(value: unknown, completedLegacy = false): ECGPreparation {
  if (value === undefined) return { version: 1, completed: completedLegacy ? [...ECG_PREPARATION_STEPS] : [] };
  if (!value || typeof value !== 'object' || !('version' in value) || value.version !== 1 || !('completed' in value)
      || !Array.isArray(value.completed) || value.completed.length > 3 || value.completed.some((id, i) => id !== ECG_PREPARATION_STEPS[i])) throw Error('Invalid ECG preparation');
  return { version: 1, completed: [...value.completed] };
}
export class ECGSystem {
  preparation: ECGPreparation = { version: 1, completed: [] };
  preparationSelection: ECGPreparationStep | null = null;
  get preparationReady() { return this.preparation.completed.length === ECG_PREPARATION_STEPS.length; }
  get nextPreparation() { return ECG_PREPARATION_STEPS[this.preparation.completed.length]; }
  selectPreparation(id: ECGPreparationStep) {
    if (id !== this.nextPreparation) return false;
    this.preparationSelection = id; return true;
  }
  completePreparation() {
    if (!this.preparationSelection || this.preparationSelection !== this.nextPreparation) return false;
    this.preparation.completed.push(this.preparationSelection); this.preparationSelection = null; return true;
  }
  placed = new Set<string>();
  placements: Record<string,string> = {};
  validated = new Set<string>();
  confirmed = false;
  selected: string | null = null;
  constructor(readonly targets: ECGTarget[]) {}
  place(id: string, point: Point) {
    if (!this.preparationReady) return null;
    if (!this.targets.some(item=>item.id===id) || this.confirmed || this.validated.has(id)) return null;
    const target = this.targets.find(item=>Math.hypot(point.x-item.x,point.y-item.y)<=item.snapRadius);
    if (!target || this.validated.has(target.id)) return false;
    const displaced = Object.keys(this.placements).find(lead=>this.placements[lead]===target.id && lead!==id);
    if (displaced) {delete this.placements[displaced];this.placed.delete(displaced);}
    this.placements[id]=target.id;this.placed.add(id);this.selected=null;
    return true;
  }
  remove(id:string) {if(this.confirmed||this.validated.has(id))return false;delete this.placements[id];this.placed.delete(id);return true;}
  confirm(gradable=true) {
    if (!this.preparationReady) return null;
    if(this.placed.size!==this.targets.length || this.confirmed)return null;
    const wrong:string[]=[];
    for(const lead of this.placed) {if(!gradable || this.placements[lead]===lead)this.validated.add(lead);else wrong.push(lead);}
    for(const id of wrong){delete this.placements[id];this.placed.delete(id);}
    this.confirmed=wrong.length===0;this.selected=null;
    return {valid:this.confirmed,wrong};
  }
  get complete() { return this.confirmed; }
}
