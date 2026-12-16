import React, { useRef, useState } from 'react';
import { LockKeyhole, X } from 'lucide-react';
import type { ChartEntry, ChartSection, VitalSigns } from '../types';
import { AnimatedClinicProp } from './AnimatedClinicProp';
import { ChartHudArt } from './ChartHudArt';
import { FindingCard, FindingIcon, chartSections } from './FindingCard';

const sections = Object.keys(chartSections) as ChartSection[];

interface PatientChartModalProps {
  caseId: string;
  entries: readonly ChartEntry[];
  sources: readonly string[];
  formatVitals: (vitals: VitalSigns) => string;
  onClose: () => void;
}

export function PatientChartModal({
  caseId,
  entries,
  sources,
  formatVitals,
  onClose,
}: PatientChartModalProps) {
  const [filter, setFilter] = useState<ChartSection | 'all'>('all');
  const sheet = useRef<HTMLDivElement>(null);
  const discovered = new Set(entries.map(entry => entry.section));
  const latest = entries[entries.length - 1];
  const records = entries.filter(entry => filter === 'all' || filter === entry.section).reverse();
  const hasEdema = records.some(entry =>
    entry.section !== 'History' && /edema|บวม/i.test(`${entry.title} ${entry.text}`));

  // Keep reading keys available even if the only enabled control is Close.
  function scrollSheet(event: React.KeyboardEvent) {
    const page = sheet.current;
    if (!page || event.ctrlKey || event.metaKey || event.altKey) return;
    const distance = page.clientHeight * .85;
    const steps: Record<string, number> = {
      PageDown: distance, PageUp: -distance, Home: -page.scrollHeight, End: page.scrollHeight,
      ArrowUp: -60, ArrowDown: 60,
    };
    if (typeof steps[event.key] === 'number') {
      event.preventDefault();
      page.scrollTop += steps[event.key];
    }
  }

  function divider(key: ChartSection | 'all') {
    const all = key === 'all';
    const count = all ? entries.length : entries.filter(entry => entry.section === key).length;
    const selected = key === filter;
    return (
      <button
        key={key}
        type="button"
        className={`dossier-tab${!count && !all ? ' unknown' : ''}`}
        aria-pressed={selected}
        aria-controls="dossier-records"
        disabled={!count || discovered.size < 2}
        onClick={event => {
          setFilter(key);
          event.currentTarget.scrollIntoView({ block: 'nearest', inline: 'nearest' });
          if (sheet.current) sheet.current.scrollTop = 0;
        }}
      >
        <span aria-hidden="true">{all ? <ChartHudArt kind="folder" /> : <FindingIcon section={key} />}</span>
        <b>{all ? 'ผลที่พบ' : chartSections[key]}</b>
        {count || all ? <i>{count}</i> : <LockKeyhole size={14} aria-label="ยังไม่พบข้อมูล" />}
      </button>
    );
  }

  return (
    <div
      className="modal-backdrop dossier-backdrop"
      role="presentation"
      onPointerDown={event => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <section className="chart-modal dossier" role="dialog" aria-modal="true" aria-labelledby="chart-title" onKeyDown={scrollSheet}>
        <div className="chart-header">
          <ChartHudArt kind="folder" />
          <div className="dossier-identity">
            <small>{caseId.replace('-', ' ').toUpperCase()}</small>
            <h2 id="chart-title">แฟ้มผู้ป่วย</h2>
          </div>
          <div className="dossier-count">
            <b>{discovered.size}/{sections.length}</b> หมวด
            <div aria-hidden="true">{sections.map(section => <i key={section} className={discovered.has(section) ? 'filled' : ''} />)}</div>
          </div>
          <button type="button" onClick={onClose} aria-label="ปิด Chart"><X size={20} /></button>
        </div>

        <div className="dossier-body">
          <nav className="dossier-index" aria-label="หมวดข้อมูลผู้ป่วย">
            {divider('all')}
            {sections.map(divider)}
          </nav>
          <div className="dossier-paper">
            <div id="dossier-records" ref={sheet} className="dossier-scroll" role="region"
              aria-label={filter === 'all' ? 'ผลที่พบ' : chartSections[filter]}>
              <div className="dossier-page" key={filter}>
                {!records.length && <div className="dossier-empty">
                  <AnimatedClinicProp kind="chart" className="chart-header-prop" />
                  <h3>ยังไม่มีบันทึก</h3>
                  <p>เมื่อซักประวัติหรือตรวจผู้ป่วยแล้ว ข้อมูลที่ค้นพบจะปรากฏที่นี่</p>
                </div>}
                {hasEdema && (
                  <div className="chart-edema-spotlight">
                    <AnimatedClinicProp kind="edema" className="chart-edema-prop" />
                    <div>
                      <strong>PITTING EDEMA ASSESSMENT</strong>
                      <p>พบอาการบวมกดบุ๋ม (Pitting Edema) บริเวณขาทั้ง 2 ข้าง แสดงถึงภาวะน้ำเกิน</p>
                    </div>
                  </div>
                )}
                {records.map(entry => (
                  <FindingCard key={entry.id} entry={entry} latest={entry.id === latest?.id} formatVitals={formatVitals} />
                ))}
                <div className="chart-source">
                  <strong>ค่าทั้งหมดเป็นตัวอย่างสำหรับสาธิต</strong>
                  <div>แหล่งข้อมูล: {sources.join(' · ')}</div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
