import { useBonusStars } from './BonusStars';
import { playCue } from '../systems/sfx';
import {reducedMotion} from '../../course/preferences';
import { average, cases, hasCompletedCase, type Results } from '../../types/courseProgress';
import {useContext, useEffect, useId, useLayoutEffect, useRef, useState} from 'react';
import { CareStarArt, RankMedalArt, ScoreRingArt, SkillArt, StarArt, SummaryArt, TrophyArt } from './MissionRewardIllustrations';
import { VitalArt, type VitalKind } from './VitalArt';
import { burstFrom } from '../../course/effects';
import './reward-art.css';
import { findingsForSkill, skillMedals } from '../rewards';
import './result-ceremony.css';
import { Playback } from './RhythmVideo';
import { Check, ChevronDown, HeartPulse, Lock, LockKeyholeOpen, Radio, RotateCcw } from 'lucide-react';
import type { ChartEntry, PatientState, VitalSigns } from '../types';
import { starsFor } from '../systems/ScoreSystem';
import { stageNames } from '../../course/stages';
import type { StageResult } from '../../types/game';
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
  lastStage?: StageResult | null;
  attempts: number;
  review: string[];
  practiceAnswers: string[];
  mistakes: number;
  hints: number;
  onRestart: () => void;
  onPostTest?: () => void;
  resultRecovery?: React.ReactNode;
};

function formatVital(value: number | null, unit = '') {
  return value === null ? '—' : `${Math.round(value)}${unit}`;
}

const comparison: [string, (v: VitalSigns) => string, VitalKind][] = [
  ['HR (bpm)', v=>formatVital(v.hr), 'hr'],
  ['BP (mmHg)', v=>formatVital(v.bpSystolic)+'/'+formatVital(v.bpDiastolic), 'bp'],
  ['RR (/min)', v=>formatVital(v.rr), 'rr'],
  ['SpO₂', v=>formatVital(v.spo2,'%'), 'spo2'],
];

function ScoreCounter({score}:{score:number}) {
  const number = useRef<HTMLElement>(null);
  const elapsed = useRef(0);
  const counted = useRef(-1);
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
      // The number rattles upwards, six ticks however high it goes.
      const step = Math.floor(t * 6);
      if (score > 0 && t < 1 && step > counted.current) { counted.current = step; playCue('tick', { step: step * 2 }); }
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

// The four HUD milestones and medals share the same order. Only earned
// milestones travel. A resize or scroll immediately settles any in flight.
function ResultMedals({ findings }: Pick<MissionResultCardProps, 'findings'>) {
  const pillars = skillMedals(findings);
  const [open, setOpen] = useState<typeof pillars[number] | null>(null);
  const panelId = useId();
  const row = useRef<HTMLDivElement>(null);

  // On shorter phones keep the activated medal and its new findings in view.
  useLayoutEffect(() => {
    if (!open || !row.current) return;
    const footer = row.current.closest('.result-card')?.querySelector(':scope > .result-actions');
    if (footer && row.current.getBoundingClientRect().bottom + 112 > footer.getBoundingClientRect().top) {
      row.current.scrollIntoView({ block: 'start' });
    }
  }, [open]);

  useLayoutEffect(() => {
    const container = row.current;
    const card = container?.closest('.result-card');
    const route = card?.closest('.storybook-game')?.querySelector('.result-route');
    if (!container || !card || !route || reducedMotion()) return;
    const flights: HTMLElement[] = [];
    const finish = () => flights.forEach(el => el.classList.remove('medal-flight', 'medal-arrival'));
    const area = card.getBoundingClientRect();
    const footer = card.querySelector(':scope > .result-actions')?.getBoundingClientRect();
    const targets = container.querySelectorAll<HTMLElement>('.result-pillar i');
    route.querySelectorAll<HTMLElement>('span').forEach((token, i) => {
      const badge = targets[i];
      if (!badge?.closest('.is-done')) return;
      const from = token.getBoundingClientRect();
      const to = badge.getBoundingClientRect();
      if (!from.width || to.bottom > (footer?.top ?? area.bottom) || to.top < area.top) return;
      const dx = to.left - from.left + (to.width - from.width) / 2;
      const dy = to.top - from.top + (to.height - from.height) / 2;
      token.style.setProperty('--land-x', dx + 'px');
      token.style.setProperty('--land-y', dy + 'px');
      token.style.setProperty('--launch', i * 90 + 'ms');
      badge.style.setProperty('--launch', i * 90 + 'ms');
      token.classList.add('medal-flight');
      badge.classList.add('medal-arrival');
      flights.push(token, badge);
    });
    card.addEventListener('pointerdown', finish, {once:true});
    card.addEventListener('keydown', finish, {once:true});
    card.addEventListener('scroll', finish, {once:true, capture:true});
    window.addEventListener('resize', finish, {once:true});
    return () => {
      finish();
      card.removeEventListener('pointerdown', finish);
      card.removeEventListener('keydown', finish);
      card.removeEventListener('scroll', finish, {capture:true});
      window.removeEventListener('resize', finish);
    };
  }, []);

  return <section className="result-skills">
    <h3 className="result-group-title">เหรียญทักษะ <b>{pillars.filter(pillar => pillar.done).length}/{pillars.length}</b></h3>
    <div ref={row} className="result-pillars" aria-label="สรุปทักษะรายด้าน">
      {pillars.map(pillar => {
        const active = open?.id === pillar.id;
        return <button key={pillar.id} type="button" className={`result-pillar ${pillar.done ? 'is-done' : ''}`}
          disabled={!pillar.done} aria-expanded={pillar.done ? active : undefined}
          aria-controls={pillar.done ? panelId : undefined} onClick={() => setOpen(active ? null : pillar)}>
          <i><span className="result-skill-art" aria-hidden="true"><SkillArt skill={pillar.id}/></span></i>
          <em className="result-skill-mark" aria-hidden="true">{pillar.done ? <Check size={13} strokeWidth={4}/> : <Lock size={12} strokeWidth={3}/>}</em>
          <span>{pillar.label}</span>
          {pillar.done && <ChevronDown size={14} aria-hidden="true"/>}
        </button>;
      })}
    </div>
    <section id={panelId} className="result-skill-notes" hidden={!open} aria-label={open?.label}>
      {open && findingsForSkill(open.id, findings).map(item => <article key={item.id}>
        <b>{item.title}</b>
        <p>{item.captureVitals && item.vitals
          ? comparison.map(([name, format]) => name + ' ' + format(item.vitals!)).join(' · ')
          : item.text}</p>
      </article>)}
    </section>
  </section>;
}

function ScoreDial({score}: {score: number}) {
  return <div className="result-score">
    <ScoreRingArt score={score}/>
    <span>คะแนนเดโม</span>
    <b><ScoreCounter score={score}/><small>%</small></b>
  </div>;
}

/** Stars for combos and mini-games. A keepsake beside the score, never part of it. */
function BonusChip() {
  const total = useBonusStars();
  return total > 0 ? <p className="result-bonus" data-bonus-stars={total}><StarArt earned/><b>ดาวโบนัส {total}</b><small>ไม่รวมในคะแนนเคส</small></p> : null;
}

export function MissionResultCard(props: MissionResultCardProps) {
  const { gradable, clinicalStatus, vitals, findings, patientCondition, score, timeLabel, attempts, mistakes, hints, onRestart, onPostTest } = props;
  const rank = getRank(score);
  const results = props.results ?? {};
  const mean = average(results);
  const stars = starsFor(score);

  const coachMessage = gradable
    ? rank.grade === 'S'
      ? 'ทำได้ดีมากค่ะ! ลองเทียบอาการแรกรับกับตอนจบในแฟ้มอีกครั้งนะคะ'
      : 'เก่งมากค่ะ! ดูแลผู้ป่วยจนอาการคงที่ได้สำเร็จ ลองทบทวนรายละเอียดแล้วไปต่อได้นะคะ'
    : 'ฝึกทักษะครบทุกขั้นตอนแล้วค่ะ! สามารถกดทบทวนรายการที่ค้นพบหรือลองเล่นซ้ำได้นะคะ';

  const cup = useRef<HTMLDivElement>(null);
  useEffect(() => {
    // Each earned star rings as it pops, then the fanfare lands with the confetti.
    const timers = Array.from({ length: gradable ? stars : 0 }, (_, i) =>
      window.setTimeout(() => playCue('star', { step: i }), 120 + i * 180));
    timers.push(window.setTimeout(() => {
      playCue('reward');
      burstFrom(cup.current, 'confetti', { count: 40, spread: 230, lift: 110 });
    }, gradable ? 750 : 60));
    return () => timers.forEach(window.clearTimeout);
  }, []);

  const showDetails = (event: React.SyntheticEvent<HTMLDetailsElement>) => {
    if (event.currentTarget.open) event.currentTarget.scrollIntoView({ block: 'start', behavior: reducedMotion() ? 'auto' : 'smooth' });
  };

  return <div className={`result-card ${gradable ? '' : 'result-unscored'}`}>
    <div className="result-scroll">
      <section className="result-stage">
        <div className="result-hero-row">
          {gradable && <div className="care-stars" role="img" aria-label={stars + ' จาก 3 ดาว'}>{[0,1,2].map(i =>
            <span key={i} data-earned={i < stars || undefined} style={{animationDelay:`${i * 160}ms`}}><CareStarArt earned={i < stars}/></span>)}</div>}
          <div className="result-badge" ref={cup}><TrophyArt/></div>
        </div>
        <strong className="result-success game-ribbon">ภารกิจดูแลผู้ป่วยเสร็จสิ้น</strong>
        <p className="result-status">{gradable ? 'คะแนนเดโม · รอตรวจรับรองทางคลินิก' : 'รอบฝึก · ไม่ให้คะแนนทางคลินิก'}</p>
        {gradable && <div className="result-honours">
          <ScoreDial score={score}/>
          <div className={`result-rank-pill ${rank.tone}`} role="img" aria-label={`ระดับผลงาน ${rank.grade}`}>
            <RankMedalArt grade={rank.grade}/>
            <b><small>RANK</small>{rank.grade}</b>
            <span>{rank.title}</span>
          </div>
        </div>}
        {gradable && <BonusChip/>}
        <div className="result-metrics">
          <div><SummaryArt kind="time"/><span>เวลาที่ใช้</span><b>{timeLabel}</b></div>
          {gradable && props.lastStage && <div className="result-last-stage"><SummaryArt kind="stage"/><span>ด่าน {props.lastStage.stage} · {stageNames[props.lastStage.stage - 1]}</span>
            <b>{props.lastStage.attempts === 0 && props.lastStage.practice.length > 0 ? 'ฝึก' : <>{props.lastStage.score}<small>%</small></>}</b></div>}
        </div>
      </section>

      <section className="result-body">
        {props.unlocked && <div className="course-unlock" role="status"><LockKeyholeOpen size={18}/> จบเคสที่เลือกแล้ว · ทำแบบทดสอบหลังเรียนต่อได้</div>}
        {props.resultRecovery}
        <VnNurseCoach compact excited variant="hero" tone="success" label="พี่พยาบาลสรุปเวร" message={coachMessage} />
        <ResultMedals findings={findings}/>

        {onPostTest && <dl className="review-list result-case-recap" data-course-results aria-label="ผลรายเคสในรอบเรียนนี้">
          {cases.map((id, index) => {
            const result = results[id];
            return <div key={id}>
              <dt>เคส {index + 1}</dt>
              <dd>{result?.scoreStatus === 'unscored' ? 'ฝึกจบแล้ว · ไม่คิดคะแนน'
                : result?.demoScore != null ? result.demoScore + '/100' : 'ยังไม่มีผล'}</dd>
            </div>;
          })}
          {mean !== null && <div className="result-case-mean"><dt>เฉลี่ย</dt><dd>{mean}/100</dd></div>}
        </dl>}

        {props.review.length > 0 && <div className="review-list result-review">
          <b>ทบทวนอีกครั้ง</b>
          <ul>{props.review.map(tip => <li key={tip}>{tip}</li>)}</ul>
        </div>}
        <details className="result-details" onToggle={showDetails}>
          <summary><SummaryArt kind="chart"/><span>ทบทวนการดูแล · <span>{findings.length} รายการที่ค้นพบ</span></span><ChevronDown size={20} aria-hidden="true"/></summary>
          <div className="result-sheet">
            <div className="result-metrics compact"><div><span>ครั้งที่ลอง</span><b>{attempts}</b></div><div><span>ครั้งที่ผิด</span><b>{mistakes}</b></div><div><span>คำใบ้</span><b>{hints}</b></div></div>
            <table className="vital-comparison"><thead><tr><th>สัญญาณชีพ</th><th>แรกรับ</th><th>หลังดูแล</th></tr></thead>
              <tbody>{comparison.map(([name,format,kind]) => <tr key={name}><th><span className="vital-name"><VitalArt kind={kind}/>{name}</span></th><td>{format(props.before)}</td><td>{format(vitals)}</td></tr>)}</tbody>
            </table>
            <div className="result-case-data"><span><Radio size={14}/> ECG: {findings.some(entry => entry.id === 'ecg') ? 'ติดครบ 10 จุดแล้ว · คลื่นยังไม่รับรอง' : 'ยังไม่มีข้อมูล'}</span><span><HeartPulse size={14}/> สถานะในเดโม: {patientCondition}</span></div>
            {props.practiceAnswers.length > 0 && <section className="review-list">
              <b>คำตอบที่บันทึกเพื่อฝึก · ไม่คิดคะแนน</b>
              {props.practiceAnswers.map((answer,index) => <p key={index}>{answer}</p>)}
            </section>}
            <div className="result-findings">{findings.map(entry => <article key={entry.id}><b>{entry.title}</b><p>{entry.captureVitals && entry.vitals ? `HR ${formatVital(entry.vitals.hr)} · BP ${formatVital(entry.vitals.bpSystolic)}/${formatVital(entry.vitals.bpDiastolic)} · RR ${formatVital(entry.vitals.rr)} · SpO₂ ${formatVital(entry.vitals.spo2,'%')}` : entry.text}</p></article>)}</div>
          </div>
        </details>
        <small className="result-clinical-status">{clinicalStatus}</small>
      </section>
    </div>
    <div className="result-actions"><button className="restart-button" onClick={onRestart}><RotateCcw size={16}/> เล่นซ้ำ</button>{onPostTest && <button className="primary result-posttest" onClick={onPostTest}>{hasCompletedCase(results) ? 'ไปทำแบบทดสอบหลังเรียน' : 'กลับหน้าเลือกเคส'} <span aria-hidden="true">›</span></button>}</div>
  </div>;
}
