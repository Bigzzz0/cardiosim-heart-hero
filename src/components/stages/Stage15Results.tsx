import { useEffect, useId, useState, type ReactNode } from 'react';
import { PulseLine, ScoreMedal } from '../../course/PlayerTheme';
import { SkillArt, StarArt, TrophyArt } from '../../game/components/MissionRewardIllustrations';
import { starsFor } from '../../game/systems/ScoreSystem';
import { ExportButtons } from '../../course/Research';
import { Guide } from '../../course/Guide';
import { burstFrom } from '../../course/effects';
import { AnswerReview } from '../../course/AnswerReview';
import { historicalCertificate } from '../../course/eligibility';
import { demoScoreCaption, playVerb, StageReport } from '../../course/StageReport';
import type { CourseSession } from '../../course/session';
import { average, cases, completedCaseKeys, earnedCasePasses } from '../../types/courseProgress';
import { confidenceCoverage, confidenceSummary, domains } from '../../data/confidence';
import { computeSurveySummary } from '../../data/surveyData';
import { clinicalAudio, useMusicMood } from '../../services/clinicalAudioEngine';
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
  const [wide] = useState(() => window.matchMedia('(min-width: 761px) and (min-height: 451px)').matches);
  const knowledgeHeading = useId();
  const confidenceHeading = useId();
  const satisfactionHeading = useId();
  const finished = completed.length > 0;
  const passes = earnedCasePasses(round);
  // Rounds issued under the earlier policy keep their certificate.
  const goal = finished && !historicalCertificate(round) ? cases.find(key => !passes[key]) : undefined;
  const stars = score == null ? 0 : starsFor(score);
  const pre = t.preTestScore, post = t.postTestScore;
  const difference = pre == null || post == null ? null : post - pre;
  useMusicMood(finished ? 'triumph' : 'study');
  useEffect(() => {
    if (!finished) return;
    clinicalAudio.cue('reward');
    const timers = [350, 900].map((delay, index) => window.setTimeout(() =>
      burstFrom(document.querySelector('.end-hero .reward-stars'), 'confetti', { count: 30, spread: 170 + index * 90, lift: 40 }), delay));
    // The earned stars are counted out once the fanfare has had its say.
    for (let i = 0; i < stars; i++) timers.push(window.setTimeout(() => clinicalAudio.cue('star', { step: i }), 1500 + i * 240));
    return () => timers.forEach(timer => window.clearTimeout(timer));
  }, [finished]);
  return (
    <div className="end-stage player-view">
      <Guide
        happy={finished}
        text={
          finished
            ? 'จบรอบเรียนแล้วค่ะ มาดูทักษะที่ฝึกไปกันนะคะ'
            : 'ทบทวนด่านที่ใช้คำใบ้หรือตอบผิด แล้วเลือกเล่นซ้ำจากรายการด้านล่างได้ค่ะ'
        }
      />
      <article className="end-panel" data-celebrate={finished} data-settled={settled}>
        <div className="end-hero" onPointerDown={() => settle(true)} onKeyDown={() => settle(true)}>
          {finished && <div className="end-sparkles" aria-hidden="true">
            {Array.from({length:16},(_,i) => <i key={i} style={{left: (i*37%98)+'%',top:(i*67%87)+'%',animationDelay:(i%5*.12)+'s'}}>✦</i>)}
          </div>}
          <PulseLine />
          <div className="reward-main">
            <div className="reward-stars" role="img" aria-label={stars + ' จาก 3 ดาว'}>
              {[0, 1, 2].map(i => <StarArt key={i} earned={i < stars} />)}
            </div>
            <h1 className="game-ribbon" data-course-heading tabIndex={-1}>{finished ? 'จบรอบเรียนแล้ว!' : 'สรุปผลการเรียน'}</h1>
            <ScoreMedal value={score} max={100} unit=" / 100" />
            <p>{demoScoreCaption(completed.length)}</p>
          </div>
          <dl className="reward-summary">
            <div><dt><SkillArt skill="planning" />ก่อนเรียน</dt><dd>{pre ?? '–'}<small> / 10</small></dd></div>
            <div><dt><TrophyArt />หลังเรียน</dt><dd>{post ?? '–'}<small> / 10</small></dd></div>
            <div><dt><StarArt earned={difference != null && difference > 0} />ผลต่าง</dt><dd>{difference == null ? '–' : (difference > 0 ? '+' : '') + difference}</dd></div>
          </dl>
          <small>ใช้ทบทวนเท่านั้น ไม่ใช้ตัดเกรด · เนื้อหาคลินิกยังรอผู้เชี่ยวชาญตรวจรับรอง</small>
          {goal && <div className="certificate-goal">
            <TrophyArt />
            <p><b>อีกนิดเดียวก็ได้เกียรติบัตร</b>{results[goal]
              ? `เคส ${cases.indexOf(goal) + 1} ได้ ${results[goal].demoScore ?? 0} คะแนน ต้องได้อย่างน้อย 70`
              : `เหลือเล่นเคส ${cases.indexOf(goal) + 1} ให้ได้อย่างน้อย 70 คะแนน`}</p>
            <button type="button" className="primary-course" onClick={() => playOptional(goal)}>
              {playVerb(results, goal)}เคส {cases.indexOf(goal) + 1}
            </button>
          </div>}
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
        <StageReport results={results} round={round} retry={retry} playOptional={playOptional} />
        <section aria-labelledby={knowledgeHeading}>
          <h2 id={knowledgeHeading} tabIndex={-1}>คะแนนแบบทดสอบก่อนและหลังเรียน</h2>
          <Compare title="แบบทดสอบในเกม · เต็ม 10" before={t.preTestScore ?? null} after={t.postTestScore ?? null} />
          <p className="result-gain">
            <b>Learning Gain: {gainCopy(t)}</b>
            <span> เทียบคะแนนที่เปลี่ยนไปกับคะแนนที่ยังเพิ่มได้จากก่อนเรียน</span>
          </p>
          <AnswerReview round={round} />
        </section>
        <section aria-labelledby={confidenceHeading}>
          <h2 id={confidenceHeading} tabIndex={-1}>ความมั่นใจที่ประเมินด้วยตนเอง</h2>
          <p className="result-comparison-note">มาจากแบบประเมินตนเอง ไม่ใช่คะแนนทดสอบทักษะหรือผลรับรองสมรรถนะ แสดงค่าเฉลี่ยเมื่อมีคำตอบครบทุกข้อของหัวข้อนั้น</p>
          <Compare title="ความมั่นใจโดยรวม · เต็ม 10" before={before.overall} after={after.overall} missingLabels={confidenceLabels()} selfReported />
          {/* Five more bars are a long scroll on a phone, so they start folded there. */}
          <details className="result-domains" open={wide}>
            <summary>แยกดู {domains.length} ด้าน</summary>
            {domains.map((name, i) => (
              <Compare key={i} title={name} before={before.domains[i]} after={after.domains[i]} missingLabels={confidenceLabels(i)} selfReported />
            ))}
          </details>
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
