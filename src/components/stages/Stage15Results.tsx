import { useEffect, useState, type ReactNode } from 'react';
import { Medal, Star, HeartPulse, ClipboardCheck, Pill, Siren } from 'lucide-react';
import { ExportButtons } from '../../course/Research';
import { Guide } from '../../course/Quiz';
import { StageReport } from '../../course/StageReport';
import type { CourseSession } from '../../course/session';
import { average, cases, completedCaseKeys } from '../../types/courseProgress';
import { confidenceSummary, domains } from '../../data/confidence';
import { computeSurveySummary } from '../../data/surveyData';
import { stageNames } from '../../course/stages';
import { clinicalAudio } from '../../services/clinicalAudioEngine';
import './outcome.css';

function Compare({ title, before, after }: { title: string; before: number | null; after: number | null }) {
  const change = before == null || after == null ? null : Number((after - before).toFixed(2));
  return (
    <div className="compare-row">
      <header>
        <b>{title}</b>
        {change !== null && (
          <span className="result-delta" data-direction={Math.sign(change)}>
            {change === 0 ? 'เท่าเดิม' : (change > 0 ? 'เพิ่มขึ้น ' : 'ลดลง ') + Math.abs(change)}
          </span>
        )}
      </header>
      {[before, after].map((n, i) => (
        <div key={i}>
          <span>{i ? 'หลัง' : 'ก่อน'}</span>
          <i aria-hidden>
            <em style={{ width: (n ?? 0) * 10 + '%' }} />
          </i>
          <strong>{n == null ? '—' : Number(n.toFixed(2))}</strong>
        </div>
      ))}
    </div>
  );
}
export function Stage15Results({
  round,
  retry,
  playOptional,
  children,
}: {
  round: CourseSession;
  retry: (key: string, stage: number) => void;
  playOptional: (key: string) => void;
  children?: ReactNode;
}) {
  const t = round.telemetry,
    results = t.caseResults ?? {};
  const completed = completedCaseKeys(results);
  const score = completed.length === 2 ? average(results) : completed[0] ? results[completed[0]]?.demoScore ?? null : null;
  const before = confidenceSummary(t.confidenceBefore),
    after = confidenceSummary(t.confidenceAfter);
  const survey = computeSurveySummary(t.surveyScores);
  const review = cases.flatMap(
    (key, i) =>
      results[key]?.stages
        ?.filter((s) => s.mistakes || s.hints)
        .map((s) => 'เคส ' + (i + 1) + ' · ' + stageNames[s.stage - 1]) ?? [],
  );
  const [settled, settle] = useState(false);
  const finished = completed.length > 0;
  useEffect(() => {
    if (finished) clinicalAudio.playSuccessChime();
  }, [finished]);
  return (
    <div className="end-stage">
      <Guide
        happy={finished}
        text={
          finished
            ? 'จบรอบเรียนแล้วค่ะ มาดูทักษะที่ฝึกไปด้วยกันนะคะ'
            : 'ทบทวนด่านที่ใช้คำใบ้หรือตอบผิด แล้วเลือกเล่นแก้จากรายการด้านล่างได้ค่ะ'
        }
      />
      <article className="end-panel" data-celebrate={finished} data-settled={settled}>
        <div className="end-hero" onPointerDown={() => settle(true)} onKeyDown={() => settle(true)}>
          {finished && <div className="end-sparkles" aria-hidden="true">
            {Array.from({length:16},(_,i) => <i key={i} style={{left: (i*37%98)+'%',top:(i*67%87)+'%',animationDelay:(i%5*.12)+'s'}}>✦</i>)}
          </div>}
          <div className="reward-stars">
            <Star />
            <Medal />
            <Star />
          </div>
          <h1>{finished ? 'จบรอบเรียนแล้ว!' : 'สรุปผลการเรียน'}</h1>
          <div className="reward-score">
            {score ?? '—'}
            <small> / 100</small>
            {score != null && <span className="reward-gauge" aria-hidden><i style={{width:score+'%'}} /></span>}
          </div>
          <p>{completed.length === 2 ? 'คะแนนเฉลี่ยจากสองเคส' : finished ? 'คะแนนจากเคสที่เล่นจบ' : 'ยังไม่พบผลการเล่น'}</p>
          {children}
        </div>
        <div className="medals">
          {[HeartPulse, ClipboardCheck, Pill, Siren].map((Icon, i) => (
            <div key={i}>
              <Icon style={{animationDelay:(.34+i*.13)+'s'}} />
              {['การประเมิน', 'วางแผน', 'ยาและสารน้ำ', 'ภาวะฉุกเฉิน'][i]}
            </div>
          ))}
        </div>
        {review.length > 0 && (
          <p className="review-note">
            <b>แนะนำให้ทบทวน</b> {review.join(' • ')}
          </p>
        )}
        <StageReport results={results} retry={retry} playOptional={playOptional} />
        <h2>พัฒนาการของคุณ</h2>
        <Compare title="แบบทดสอบ · เต็ม 10" before={t.preTestScore ?? null} after={t.postTestScore ?? null} />
        <p className="result-gain">
          Learning Gain {t.learningGain != null
            ? t.learningGain.toFixed(2)
            : t.preTestScore === 10 ? '— คะแนนก่อนเรียนเต็ม' : '— ไม่มีข้อมูล'}
        </p>
        <Compare title="ความมั่นใจโดยรวม · เต็ม 10" before={before.overall} after={after.overall} />
        {domains.map((name, i) => (
          <Compare key={i} title={name} before={before.domains[i]} after={after.domains[i]} />
        ))}
        <p>ความพึงพอใจเฉลี่ย {survey.overallMean?.toFixed(2) ?? '—'} / 5</p>
        <details className="personal-record">
          <summary>ข้อมูลการเรียน · ดาวน์โหลดสำเนา</summary>
          <ExportButtons data={[round]} />
        </details>
        <small>เกมจำลองเพื่อการศึกษา · ผลการฝึกใช้ทบทวนการเรียนรู้</small>
      </article>
    </div>
  );
}
