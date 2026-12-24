import { useEffect, useId, useState, type ReactNode } from 'react';
import { Medal, Star } from 'lucide-react';
import { PulseLine } from '../../course/PlayerTheme';
import { ExportButtons } from '../../course/Research';
import { Guide } from '../../course/Quiz';
import { demoScoreCaption, StageReport } from '../../course/StageReport';
import type { CourseSession } from '../../course/session';
import { average, completedCaseKeys } from '../../types/courseProgress';
import { confidenceCoverage, confidenceSummary, domains } from '../../data/confidence';
import { computeSurveySummary } from '../../data/surveyData';
import { clinicalAudio } from '../../services/clinicalAudioEngine';
import './outcome.css';

function Compare({ title, before, after, missingLabels, selfReported = false }: {
  title: string;
  before: number | null;
  after: number | null;
  selfReported?: boolean;
  missingLabels?: [string, string];
}) {
  const change = before == null || after == null ? null : Number((after - before).toFixed(2));
  return (
    <div className="compare-row">
      <header>
        <b>{title}</b>
        {change !== null && (
          <span className="result-delta" data-direction={selfReported ? undefined : Math.sign(change)}>
            {change === 0 ? 'เท่าเดิม' : (change > 0 ? 'เพิ่มขึ้น ' : 'ลดลง ') + Math.abs(change)}
          </span>
        )}
      </header>
      {[before, after].map((n, i) => (
        <div key={i}>
          <span>{i ? 'หลัง' : 'ก่อน'}</span>
          {n == null ? <strong className="compare-missing">{missingLabels?.[i] ?? 'ไม่มีข้อมูล'}</strong> : (
            <>
              <i aria-hidden><em style={{ width: n * 10 + '%' }} /></i>
              <strong>{Number(n.toFixed(2))}</strong>
            </>
          )}
        </div>
      ))}
    </div>
  );
}

function gainCopy(t: CourseSession['telemetry']) {
  if (t.preTestScore == null || t.postTestScore == null) return 'ต้องมีคะแนนทั้งก่อนและหลังเรียน';
  if (t.preTestScore === 10) return 'คำนวณไม่ได้ เพราะคะแนนก่อนเรียนเต็ม';
  return t.learningGain != null ? t.learningGain.toFixed(2) : 'ไม่มีค่าที่บันทึกไว้';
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
  const confidenceLabels = (domain?: number): [string, string] => {
    const label = (values: typeof t.confidenceBefore) => {
      const { answered, total } = confidenceCoverage(values, domain);
      return answered ? `ตอบ ${answered} จาก ${total} ข้อ` : 'ไม่มีข้อมูล';
    };
    return [label(t.confidenceBefore), label(t.confidenceAfter)];
  };
  const survey = computeSurveySummary(t.surveyScores);
  const surveyComplete = survey.answeredCount === survey.totalItems;
  const [settled, settle] = useState(false);
  const knowledgeHeading = useId();
  const confidenceHeading = useId();
  const satisfactionHeading = useId();
  const finished = completed.length > 0;
  const pre = t.preTestScore, post = t.postTestScore;
  const difference = pre == null || post == null ? null : post - pre;
  useEffect(() => {
    if (finished) clinicalAudio.playSuccessChime();
  }, [finished]);
  return (
    <div className="end-stage player-view">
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
          <PulseLine />
          <div className="reward-main">
            <div className="reward-score">
              <svg viewBox="0 0 120 120" aria-hidden="true">
                <circle cx="60" cy="60" r="54" />
                {score != null && score > 0 && <circle cx="60" cy="60" r="54" pathLength="100" strokeDasharray={`${score} 100`} />}
              </svg>
              <b>{score ?? '—'}</b><small> / 100</small>
            </div>
            <div>
              <div className="reward-stars" aria-hidden="true"><Star /><Medal /><Star /></div>
              <h1 data-course-heading tabIndex={-1}>{finished ? 'จบรอบเรียนแล้ว!' : 'สรุปผลการเรียน'}</h1>
              <p>{demoScoreCaption(completed.length)}</p>
            </div>
          </div>
          <dl className="reward-summary">
            <div><dt>ก่อนเรียน</dt><dd>{pre ?? '–'}<small> / 10</small></dd></div>
            <div><dt>หลังเรียน</dt><dd>{post ?? '–'}<small> / 10</small></dd></div>
            <div><dt>ผลต่าง</dt><dd>{difference == null ? '–' : (difference > 0 ? '+' : '') + difference}</dd></div>
          </dl>
          <small>ใช้ทบทวนเท่านั้น ไม่ใช้ตัดเกรด · เนื้อหาคลินิกยังรอผู้เชี่ยวชาญตรวจรับรอง</small>
          {children}
        </div>
        <nav className="result-jump" aria-label="ไปที่ผลการเรียน">
          {[[knowledgeHeading, 'แบบทดสอบ'], [confidenceHeading, 'ความมั่นใจ'], [satisfactionHeading, 'ความพึงพอใจ']].map(([id, label]) =>
            <button type="button" key={id} onClick={() => {
              const heading = document.getElementById(id);
              heading?.focus({ preventScroll: true });
              heading?.scrollIntoView({ block: 'start' });
            }}>{label}</button>)}
        </nav>
        <StageReport results={results} retry={retry} playOptional={playOptional} />
        <section aria-labelledby={knowledgeHeading}>
          <h2 id={knowledgeHeading} tabIndex={-1}>คะแนนแบบทดสอบก่อนและหลังเรียน</h2>
          <Compare title="แบบทดสอบในเกม · เต็ม 10" before={t.preTestScore ?? null} after={t.postTestScore ?? null} />
          <p className="result-gain">
            <b>Learning Gain: {gainCopy(t)}</b>
            <span> เทียบคะแนนที่เปลี่ยนไปกับคะแนนที่ยังเพิ่มได้จากก่อนเรียน</span>
          </p>
        </section>
        <section aria-labelledby={confidenceHeading}>
          <h2 id={confidenceHeading} tabIndex={-1}>ความมั่นใจที่ประเมินด้วยตนเอง</h2>
          <p className="result-comparison-note">มาจากแบบประเมินตนเอง ไม่ใช่คะแนนทดสอบทักษะหรือผลรับรองสมรรถนะ แสดงค่าเฉลี่ยเมื่อมีคำตอบครบทุกข้อของหัวข้อนั้น</p>
          <Compare title="ความมั่นใจโดยรวม · เต็ม 10" before={before.overall} after={after.overall} missingLabels={confidenceLabels()} selfReported />
          {domains.map((name, i) => (
            <Compare key={i} title={name} before={before.domains[i]} after={after.domains[i]} missingLabels={confidenceLabels(i)} selfReported />
          ))}
        </section>
        <section className="result-satisfaction" aria-labelledby={satisfactionHeading}>
          <h2 id={satisfactionHeading} tabIndex={-1}>ความพึงพอใจที่ประเมินด้วยตนเอง</h2>
          {survey.overallMean === null ? (
            <p>ไม่มีคำตอบแบบประเมินในรอบนี้</p>
          ) : (
            <div className="satisfaction-values">
              <p>ความพึงพอใจเฉลี่ย{surveyComplete ? '' : 'เฉพาะข้อที่ตอบ'} {survey.overallMean.toFixed(2)} / 5</p>
              <small data-partial={!surveyComplete}>
                {surveyComplete
                  ? 'มีคำตอบครบ ' + survey.totalItems + ' ข้อ'
                  : 'มีคำตอบ ' + survey.answeredCount + ' จาก ' + survey.totalItems + ' ข้อ · ข้อมูลไม่ครบ'}
              </small>
            </div>
          )}
        </section>
        <details className="personal-record">
          <summary>ข้อมูลการเรียน · ดาวน์โหลดสำเนา</summary>
          <ExportButtons data={[round]} />
        </details>
        <small>เกมจำลองเพื่อการศึกษา · ผลการฝึกใช้ทบทวนการเรียนรู้</small>
      </article>
    </div>
  );
}
