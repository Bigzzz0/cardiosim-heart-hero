import {reducedMotion} from '../../course/preferences';
import { average, type Results } from '../../types/courseProgress';
import {useContext, useEffect, useRef} from 'react';
import { SkillArt, StarArt, TrophyArt } from './MissionRewardIllustrations';
import './reward-art.css';
import { skillMedals } from '../rewards';
import { Playback } from './RhythmVideo';
import { LockKeyholeOpen } from 'lucide-react';
import { Award, HeartPulse, Radio, RotateCcw } from 'lucide-react';
import type { ChartEntry, PatientState, VitalSigns } from '../types';
import { starsFor } from '../systems/ScoreSystem';
import { VnNurseCoach } from './VnNurseCoach';

type MissionResultCardProps = {
  before: VitalSigns;
  unlocked?: boolean;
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


const comparison: [string,(v:VitalSigns)=>string][] = [
  ['HR (bpm)', v=>formatVital(v.hr)],
  ['BP (mmHg)', v=>formatVital(v.bpSystolic)+'/'+formatVital(v.bpDiastolic)],
  ['RR (/min)', v=>formatVital(v.rr)],
  ['SpO₂', v=>formatVital(v.spo2,'%')],
];

function ScoreCounter({score}:{score:number}) {
  const number = useRef<HTMLElement>(null);
  const elapsed = useRef(0);
  const {paused} = useContext(Playback);
  useEffect(() => {
    if (paused || reducedMotion()) return;
    let last = performance.now();
    let frame = requestAnimationFrame(tick);
    function tick(now:number) {
      elapsed.current += Math.max(0, now - last);
      last = now;
      const t = Math.min(1,elapsed.current/650);
      if (number.current) number.current.textContent = String(Math.round(score * (1 - (1 - t) ** 3)));
      if (t < 1) frame = requestAnimationFrame(tick);
    }
    return () => cancelAnimationFrame(frame);
  },[score,paused]);
  return <em style={{fontStyle:'normal'}} ref={number}>{score}</em>;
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
  const pillars = skillMedals(findings);

  const coachMessage = gradable
    ? rank.grade === 'S'
      ? 'ทำได้ดีมากค่ะ! ลองเทียบอาการแรกรับกับตอนจบในแฟ้มอีกครั้งนะคะ'
      : 'เก่งมากค่ะ! ดูแลผู้ป่วยจนอาการคงที่ได้สำเร็จ ลองทบทวนรายละเอียดแล้วไปต่อได้นะคะ'
    : 'ฝึกทักษะครบทุกขั้นตอนแล้วค่ะ! สามารถกดทบทวนรายการที่ค้นพบหรือลองเล่นซ้ำได้นะคะ';

  return <div className={`result-card ${gradable ? '' : 'result-unscored'}`}>
    <div className="result-hero-row">
      <div className="result-badge"><div style={{width:36,height:36}}><TrophyArt/></div></div>
      {gradable && (
        <div className={`result-rank-pill ${rank.tone}`} aria-label={`ระดับผลงาน ${rank.grade}`}>
          <Award size={15}/>
          <span>RANK <b>{rank.grade}</b> · {rank.title}</span>
        </div>
      )}
    </div>
    {gradable && <div className="care-stars" aria-label={stars + ' จาก 3 ดาว'}>{[0,1,2].map(i =>
      <span key={i} style={{width:32,height:32,animationDelay:`${i * 160}ms`}}><StarArt earned={i < stars}/></span>)}</div>}
    {props.unlocked && <div className="course-unlock" role="status"><LockKeyholeOpen size={18}/> จบครบสองเคส · ปลดล็อก Post-test แล้ว</div>}
    <strong className="result-success">ภารกิจดูแลผู้ป่วยเสร็จสิ้น</strong>
    <p className="result-status">{gradable ? 'คะแนนเดโม · รอตรวจรับรองทางคลินิก' : 'รอบฝึก · ไม่ให้คะแนนทางคลินิก'}</p>

    <VnNurseCoach compact excited variant="hero" tone="success" label="พี่พยาบาลสรุปเวร" message={coachMessage} />

    <div className="result-metrics">
      {gradable && <div><span>คะแนนเดโม</span><b><ScoreCounter score={score}/><small>/100</small></b></div>}
      <div><span>เวลาที่ใช้</span><b>{timeLabel}</b></div>
    </div>

    {onPostTest && <p className="review-list" data-course-results>
      เคส 1 · {results['case-01']?.demoScore ?? 'ยังไม่จบ'}　เคส 2 · {results['case-02']?.demoScore ?? 'ยังไม่จบ'}
      {mean !== null && <b>　เฉลี่ย {mean}/100</b>}
    </p>}
    <div className="result-pillars" aria-label="สรุปทักษะรายด้าน">
      {pillars.map(pillar => (
        <span key={pillar.label} className={`result-pillar ${pillar.done ? 'is-done' : ''}`}>
          <i style={{width:34,height:34,boxSizing:"border-box",padding:4,filter:pillar.done ? undefined : "grayscale(1)",boxShadow:pillar.done ? "inset 0 0 0 2px #ffef9c, inset 0 0 0 3px #d79627, 0 2px 0 #a86720" : undefined}}><span className="result-skill-art" aria-hidden="true"><SkillArt skill={pillar.id}/></span></i>{pillar.label}
        </span>
      ))}
    </div>

    {props.review.length > 0 && <p className="review-list">ทบทวนอีกครั้ง · {props.review.join(' · ')}</p>}
    <details className="result-details"><summary>ทบทวนการดูแล · {findings.length} รายการที่ค้นพบ</summary>
      <div className="result-metrics compact"><div><span>ครั้งที่ลอง</span><b>{attempts}</b></div><div><span>ครั้งที่ผิด</span><b>{mistakes}</b></div><div><span>คำใบ้</span><b>{hints}</b></div></div>
      <table className="vital-comparison"><thead><tr><th>สัญญาณชีพ</th><th>แรกรับ</th><th>หลังดูแล</th></tr></thead>
        <tbody>{comparison.map(([name,format]) => <tr key={name}><th>{name}</th><td>{format(props.before)}</td><td>{format(vitals)}</td></tr>)}</tbody>
      </table>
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
