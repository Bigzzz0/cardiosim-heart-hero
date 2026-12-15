import React from 'react';
import { ClipboardList, Droplets, FlaskConical, HeartPulse, Pill, GlassWater, Bed, Monitor, Wind, Syringe, ScanLine, ShieldCheck } from 'lucide-react';

const symbols = {
  output: HeartPulse, fluid: Droplets, electrolyte: FlaskConical,
  monitoring: Monitor, oxygen: Wind, labs: FlaskConical, diuresis: Pill,
  drinking: GlassWater, supine: Bed, verify: ScanLine, injection: Syringe, safe: ShieldCheck,
};
export function CareArt({id}:{id:string}) {
  const name=id.startsWith('evidence-')?'note':id.split('-').pop()!;
  const Icon=symbols[name as keyof typeof symbols] ?? ClipboardList;
  return <span aria-hidden="true" className={'care-art art-'+name}>
    {name==='gas' ? <svg viewBox="0 0 32 32" fill="#ffa4bc" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round">
      <path d="M13 11Q10 6 5 16T4 28Q15 27 14 20ZM19 11Q22 6 27 16T28 28Q17 27 18 20Z"/>
      <path d="M16 3V14L9 20M16 14L23 20" fill="none" strokeLinecap="round"/>
    </svg> : <Icon size={21} strokeWidth={2.2}/>}
  </span>;
}
