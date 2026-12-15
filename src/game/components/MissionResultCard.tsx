import { average, type Results } from '../../types/courseProgress';
import React from 'react';
import { Award, Check, HeartPulse, Radio, RotateCcw } from 'lucide-react';
import type { ChartEntry, PatientState, VitalSigns } from '../types';
import { starsFor } from '../systems/ScoreSystem';
import { VnNurseCoach } from './VnNurseCoach';

type MissionResultCardProps = {
  results?: Results;
  gradable: boolean;
  clinicalStatus: string;
  vitals: VitalSigns;
  findings: readonly ChartEntry[];
  patientCondition: PatientState['condition'];
  score: number;
  timeLabel: string;
  attempts: number;
  review: string[];
  practiceAnswers: string[];
  mistakes: number;
  hints: number;
  onRestart: () => void;
  onPostTest?: () => void;
};

function formatVital(value: number | null, unit = '') {
  return value === null ? '—' : `${Math.round(value)}${unit}`;
}

function getRank(score: number): { grade: 'S' | 'A' | 'B'; title: string; tone: string } {
  if (score >= 90) return { grade: 'S', title: 'EXCELLENT CARE', tone: 'rank-s' };
  if (score >= 75) return { grade: 'A', title: 'GOOD RESPONSE', tone: 'rank-a' };
  return { grade: 'B', title: 'COMPLETED', tone: 'rank-b' };
}

export function MissionResultCard(props: MissionResultCardProps) {
  const { gradable, clinicalStatus, vitals, findings, patientCondition, score, timeLabel, attempts, mistakes, hints, onRestart, onPostTest } = props;
  const rank = getRank(score);
  const results = props.results ?? {};
  const mean = average(results);
  const stars = starsFor(score);
  const foundIds = new Set(findings.map(entry => entry.id));

  const pillars = [
    { label: 'ประเมินอาการ', done: ['history', 'lungs', 'bp', 'oxygen'].some(id => foundIds.has(id)) },
    { label: 'วินิจฉัย / แผน', done: ['diagnosis', 'nursing-care'].some(id => foundIds.has(id)) },
    { label: 'ยา & I/O', done: ['medication', 'io'].some(id => foundIds.has(id)) },
    { label: 'ฉุกเฉิน & ECG', done: ['airway', 'breathing', 'circulation', 'ecg', 'emergency-treatment'].some(id => foundIds.has(id)) },
  ];

  const coachMessage = gradable
    ? rank.grade === 'S'
      ? 'ทำได้ดีมากค่ะ! ลองเทียบอาการแรกรับกับตอนจบในแฟ้มอีกครั้งนะคะ'
      : 'เก่งมากค่ะ! ดูแลผู้ป่วยจนอาการคงที่ได้สำเร็จ ลองทบทวนรายละเอียดแล้วไปต่อได้นะคะ'
    : 'ฝึกทักษะครบทุกขั้นตอนแล้วค่ะ! สามารถกดทบทวนรายการที่ค้นพบหรือลองเล่นซ้ำได้นะคะ';

  return <div className={`result-card ${gradable ? '' : 'result-unscored'}`}>
    <div className="result-hero-row">
      <div className="result-badge"><Check size={24}/></div>
      {gradable && (
        <div className={`result-rank-pill ${rank.tone}`} aria-label={`ระดับผลงาน ${rank.grade}`}>
          <Award size={15}/>
          <span>RANK <b>{rank.grade}</b> · {rank.title}</span>
        </div>
      )}
    </div>
    {gradable && <div className="care-stars" aria-label={stars + ' จาก 3 ดาว'}>{'★'.repeat(stars)}{'☆'.repeat(3-stars)}</div>}
    <strong className="result-success">ภารกิจดูแลผู้ป่วยเสร็จสิ้น</strong>
    <p className="result-status">{gradable ? 'คะแนนเดโม · รอตรวจรับรองทางคลินิก' : 'รอบฝึก · ไม่ให้คะแนนทางคลินิก'}</p>

    <VnNurseCoach compact excited variant="hero" tone="success" label="พี่พยาบาลสรุปเวร" message={coachMessage} />

    <div className="result-metrics">
      {gradable && <div><span>คะแนนเดโม</span><b>{score}<small>/100</small></b></div>}
      <div><span>เวลาที่ใช้</span><b>{timeLabel}</b></div>
    </div>

    {onPostTest && <p className="review-list" data-course-results>
      เคส 1 · {results['case-01']?.demoScore ?? 'ยังไม่จบ'}　เคส 2 · {results['case-02']?.demoScore ?? 'ยังไม่จบ'}
      {mean !== null && <b>　เฉลี่ย {mean}/100</b>}
    </p>}
    <div className="result-pillars" aria-label="สรุปทักษะรายด้าน">
      {pillars.map(pillar => (
        <span key={pillar.label} className={`result-pillar ${pillar.done ? 'is-done' : ''}`}>
          <Check size={12}/> {pillar.label}
        </span>
      ))}
    </div>

    {props.review.length > 0 && <p className="review-list">ทบทวนอีกครั้ง · {props.review.join(' · ')}</p>}
    <details className="result-details"><summary>ทบทวนการดูแล · {findings.length} รายการที่ค้นพบ</summary>
      <div className="result-metrics compact"><div><span>ครั้งที่ลอง</span><b>{attempts}</b></div><div><span>ครั้งที่ผิด</span><b>{mistakes}</b></div><div><span>คำใบ้</span><b>{hints}</b></div></div>
      <div className="result-vitals"><span>HR <b>{formatVital(vitals.hr)}</b></span><span>BP <b>{formatVital(vitals.bpSystolic)}/{formatVital(vitals.bpDiastolic)}</b></span><span>RR <b>{formatVital(vitals.rr)}</b></span><span>SpO₂ <b>{formatVital(vitals.spo2,'%')}</b></span></div>
      <div className="result-case-data"><span><Radio size={14}/> ECG: {findings.some(entry => entry.id === 'ecg') ? 'ติด V1–V6 แล้ว · คลื่นยังไม่รับรอง' : 'ยังไม่มีข้อมูล'}</span><span><HeartPulse size={14}/> สถานะในเดโม: {patientCondition}</span></div>
      {props.practiceAnswers.length > 0 && <section className="review-list">
        <b>คำตอบที่บันทึกเพื่อฝึก · ไม่คิดคะแนน</b>
        {props.practiceAnswers.map((answer,index) => <p key={index}>{answer}</p>)}
      </section>}
      <div className="result-findings">{findings.map(entry => <article key={entry.id}><b>{entry.title}</b><p>{entry.captureVitals && entry.vitals ? `HR ${formatVital(entry.vitals.hr)} · BP ${formatVital(entry.vitals.bpSystolic)}/${formatVital(entry.vitals.bpDiastolic)} · RR ${formatVital(entry.vitals.rr)} · SpO₂ ${formatVital(entry.vitals.spo2,'%')}` : entry.text}</p></article>)}</div>
    </details>
    <small className="result-clinical-status">{clinicalStatus}</small>
    <div className="result-actions"><button className="restart-button" onClick={onRestart}><RotateCcw size={16}/> เล่นซ้ำ</button>{onPostTest && <button className="primary result-posttest" onClick={onPostTest}>{mean === null ? 'ไปเลือกเคสที่เหลือ' : 'ไปทำ Post-test'} <span aria-hidden="true">›</span></button>}</div>
  </div>;
}
