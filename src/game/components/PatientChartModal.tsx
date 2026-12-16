import { ChartHudArt } from './ChartHudArt';
import React from 'react';
import {
  Activity,
  ClipboardList,
  Droplets,
  FileClock,
  HeartPulse,
  Pill,
  Radio,
  Sparkles,
  Wind,
  X,
} from 'lucide-react';
import type { ChartEntry, ChartSection, VitalSigns } from '../types';
import { AnimatedClinicProp } from './AnimatedClinicProp';

const CHART_SECTIONS: readonly ChartSection[] = [
  'History',
  'Vital Signs',
  'Laboratory',
  'Respiratory Assessment',
  'Perfusion Assessment',
  'Care Plan',
  'Medication',
  'Intake / Output',
  'ECG',
];

const SECTION_ICONS: Record<ChartSection, React.ReactNode> = {
  History: <FileClock size={14} />,
  'Vital Signs': <Activity size={14} />,
  Laboratory: <Droplets size={14} />,
  'Respiratory Assessment': <Wind size={14} />,
  'Perfusion Assessment': <HeartPulse size={14} />,
  'Care Plan': <ClipboardList size={14} />,
  Medication: <Pill size={14} />,
  'Intake / Output': <Droplets size={14} />,
  ECG: <Radio size={14} />,
};

interface PatientChartModalProps {
  entries: readonly ChartEntry[];
  sources: readonly string[];
  formatVitals: (vitals: VitalSigns) => string;
  onClose: () => void;
}

/**
 * Pastel clinical chart binder modal displaying discovered findings by body system.
 */
export function PatientChartModal({
  entries,
  sources,
  formatVitals,
  onClose,
}: PatientChartModalProps) {
  const discoveredCount = CHART_SECTIONS.filter((section) =>
    entries.some((entry) => entry.section === section),
  ).length;
  const latestEntryId = entries[entries.length - 1]?.id;

  return (
    <div
      className="modal-backdrop"
      role="presentation"
      onPointerDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <section className="chart-modal" role="dialog" aria-modal="true" aria-labelledby="chart-title">
        <div className="chart-header">
          <span>
            <ChartHudArt kind="folder" /> PATIENT CHART
          </span>
          <span className="chart-discovery-pill">
            ค้นพบแล้ว <b>{discoveredCount}</b>/{CHART_SECTIONS.length} หมวด
          </span>
          <button onClick={onClose} aria-label="ปิด Chart">
            <X size={18} />
          </button>
        </div>

        <div className="chart-intro-strip">
          <div>
            <h2 id="chart-title">ข้อมูลที่ค้นพบ</h2>
            <p>ข้อมูลที่ยังไม่ได้ตรวจจะแสดงเป็น ???</p>
          </div>
          <AnimatedClinicProp kind="chart" className="chart-header-prop" />
        </div>

        {entries.some((entry) => entry.section !== 'History' && /edema|บวม/i.test(`${entry.title} ${entry.text}`)) && (
          <div className="chart-edema-spotlight">
            <AnimatedClinicProp kind="edema" className="chart-edema-prop" />
            <div>
              <strong>PITTING EDEMA ASSESSMENT</strong>
              <p>พบอาการบวมกดบุ๋ม (Pitting Edema) บริเวณขาทั้ง 2 ข้าง แสดงถึงภาวะน้ำเกิน</p>
            </div>
          </div>
        )}

        <div className="chart-binder-grid">
          {CHART_SECTIONS.map((section) => {
            const sectionEntries = entries.filter((entry) => entry.section === section);
            const hasData = sectionEntries.length > 0;
            return (
              <div className={`chart-section ${hasData ? 'is-populated' : 'is-empty'}`} key={section}>
                <b className="chart-section-head">
                  <span className="chart-section-icon">{SECTION_ICONS[section]}</span>
                  <span>{section.toUpperCase()}</span>
                </b>
                {!hasData ? (
                  <div className="unknown">
                    ??? <span>ยังไม่ได้ตรวจ</span>
                  </div>
                ) : (
                  sectionEntries.map((entry) => (
                    <div
                      className={`chart-entry ${entry.id === latestEntryId ? 'is-latest' : ''}`}
                      key={entry.id}
                    >
                      <b>
                        {entry.title}
                        {entry.id === latestEntryId && (
                          <i className="chart-new-tag">
                            <Sparkles size={10} /> ล่าสุด
                          </i>
                        )}
                      </b>
                      <span>
                        {entry.captureVitals && entry.vitals
                          ? formatVitals(entry.vitals)
                          : entry.text}
                      </span>
                      <small>พบระหว่าง {entry.mission.replace(/_/g, ' ')}</small>
                    </div>
                  ))
                )}
              </div>
            );
          })}
        </div>

        <div className="chart-source">
          แหล่งข้อมูล: {sources.join(' · ')} · ค่าทั้งหมดเป็นตัวอย่างสำหรับสาธิต
        </div>
      </section>
    </div>
  );
}
