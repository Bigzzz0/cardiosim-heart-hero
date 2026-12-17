import { Clock3, Sparkles } from 'lucide-react';
import { recordClock } from './bedsideUx';
import type { ChartEntry, ChartSection, VitalSigns } from '../types';
import { ChartHudArt } from './ChartHudArt';
import { DiagnosisArt } from './DiagnosisArt';
import { Ampoule } from './MedicationArt';
import { ToolCustomArt } from './ToolCustomArt';
import './patient-dossier.css';

export const chartSections: Record<ChartSection, string> = {
  History: 'ประวัติผู้ป่วย',
  'Vital Signs': 'สัญญาณชีพ',
  Laboratory: 'ผลตรวจแล็บ',
  'Respiratory Assessment': 'การหายใจ',
  'Perfusion Assessment': 'การไหลเวียน',
  'Care Plan': 'แผนการดูแล',
  Medication: 'การให้ยา',
  'Intake / Output': 'สารน้ำเข้า–ออก',
  ECG: 'คลื่นไฟฟ้าหัวใจ',
};

export function FindingIcon({ section, id }: { section: ChartSection; id?: string }) {
  switch (section) {
    case 'History': return <ToolCustomArt toolId="interview" />;
    case 'Vital Signs': return <ToolCustomArt toolId={id === 'oxygen' ? 'spo2' : 'bp'} />;
    case 'Laboratory': return <DiagnosisArt id="chart-electrolyte" />;
    case 'Respiratory Assessment': return id === 'lungs'
      ? <ToolCustomArt toolId="stethoscope" /> : <DiagnosisArt id="chart-gas" />;
    case 'Perfusion Assessment': return <DiagnosisArt id="chart-output" />;
    case 'Care Plan': return <ChartHudArt kind="mission" />;
    case 'Medication': return <Ampoule className="finding-ampoule" />;
    case 'Intake / Output': return <DiagnosisArt id="chart-fluid" />;
    case 'ECG': return <ChartHudArt kind="stable" />;
  }
}

function reading(value: number | null) {
  return value === null ? '—' : Math.round(value);
}

// Only captured snapshots belong in a finding, never the live monitor or inferred values.
function RecordedVitals({ vitals, formatVitals, sourceId }: {
  sourceId: string;
  vitals: VitalSigns;
  formatVitals?: (vitals: VitalSigns) => string;
}) {
  const values = [
    ['BP', reading(vitals.bpSystolic) + '/' + reading(vitals.bpDiastolic), 'mmHg'],
    ['HR', reading(vitals.hr), 'bpm'],
    ['RR', reading(vitals.rr), '/min'],
    ['SpO₂', reading(vitals.spo2), '%'],
  ];
  const captured = sourceId === 'bp' ? 'BP' : sourceId === 'oxygen' ? 'SpO₂' : null;
  return (
    <dl className="finding-values" aria-label={formatVitals?.(vitals) ?? 'สัญญาณชีพที่บันทึก'}>
      {values.map(([label, value, unit]) => (
        <div key={label} className={label === captured ? 'finding-measure' : undefined}>
          <dt>{label}</dt>
          <dd><strong>{value}</strong> <small>{unit}</small></dd>
        </div>
      ))}
    </dl>
  );
}

export function FindingCard({ entry, latest, compact, formatVitals, missionTitle }: {
  entry: ChartEntry;
  latest?: boolean;
  missionTitle?: string;
  compact?: boolean;
  formatVitals?: (vitals: VitalSigns) => string;
}) {
  const elapsed = recordClock(entry.at);
  const snapshot = entry.captureVitals && entry.vitals;
  return (
    <article className={`finding-card${compact ? '' : ' chart-entry'}${latest ? ' is-latest' : ''}`} data-section={entry.section}>
      <div className="finding-emblem" aria-hidden="true">
        <FindingIcon section={entry.section} id={entry.id} />
      </div>
      <div className="finding-copy">
        {!compact && <div className="finding-kicker">
          <span>{chartSections[entry.section]}</span>
          {latest && <span className="finding-seal"><Sparkles size={13} aria-hidden="true" /> ล่าสุด</span>}
        </div>}
        <h3>{entry.title}</h3>
        {(!snapshot || compact) && <p>{entry.text}</p>}
        {snapshot && <RecordedVitals sourceId={entry.id} vitals={snapshot} formatVitals={formatVitals} />}
        {!compact && <div className="finding-phase">
          {elapsed && <span className="finding-time" title="เวลาตั้งแต่เริ่มรอบ">
            <Clock3 size={13} aria-hidden="true" />
            <span className="bedside-sr">เวลาตั้งแต่เริ่มรอบ </span>{elapsed}
          </span>}
          {missionTitle && <span>พบระหว่าง {missionTitle}</span>}
        </div>}
      </div>
    </article>
  );
}
