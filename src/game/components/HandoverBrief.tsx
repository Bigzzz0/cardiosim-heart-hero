import { Info } from 'lucide-react';
import type { VitalSigns } from '../types';
import { PatientBadge } from './PatientBadge';
import { VitalArt, type VitalKind } from './VitalArt';

type HandoverBriefProps = {
  caseNumber: number;
  title: string;
  description?: string;
  vitals: VitalSigns;
  clinicalStatus: string;
};

/** Patient, story and admission vitals on the clipboard's sheet. */
export function HandoverBrief({ caseNumber, title, description, vitals, clinicalStatus }: HandoverBriefProps) {
  const tiles: [VitalKind, string, string, string][] = [
    ['hr', 'HR', `${vitals.hr ?? '—'}`, 'bpm'],
    ['bp', 'BP', `${vitals.bpSystolic ?? '—'}/${vitals.bpDiastolic ?? '—'}`, 'mmHg'],
    ['rr', 'RR', `${vitals.rr ?? '—'}`, '/min'],
    ['spo2', 'SpO₂', `${vitals.spo2 ?? '—'}%`, ''],
  ];
  return <>
    <div className="brief-patient">
      <span className="brief-portrait"><PatientBadge second={caseNumber === 2}/></span>
      <div>
        <span className="brief-tag">รับเวร · เคส {caseNumber}</span>
        <h2>{title}</h2>
      </div>
    </div>
    <section className="case-brief-summary">
      <p>{description}</p>
      <div className="case-brief-vitals" aria-label="สัญญาณชีพแรกรับ">
        {tiles.map(([kind, name, value, unit]) => <span key={kind} data-vital={kind}>
          <VitalArt kind={kind}/>
          <small>{name}{unit && <i>{unit}</i>}</small>
          <b>{value}</b>
        </span>)}
      </div>
      <small className="case-brief-disclaimer"><Info size={14} aria-hidden="true"/>{clinicalStatus}</small>
    </section>
  </>;
}
