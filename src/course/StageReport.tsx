import { useRef, useState } from 'react';
import { BookOpenCheck, BookmarkCheck, ChevronRight } from 'lucide-react';
import { stageNames } from './stages';
import type { Results } from '../types/courseProgress';
import { average, cases, completedCaseKeys } from '../types/courseProgress';
import { starsFor } from '../game/systems/ScoreSystem';
import { SkillArt } from '../game/components/MissionRewardIllustrations';
import { earnedCasePasses } from '../types/courseProgress';
import { MiniGameShelf } from '../game/minigames/MiniGames';
import type { CourseSession } from './session';

export function demoScoreCaption(completedCount: number) {
  if (completedCount === 2) return 'คะแนนจำลองเฉลี่ยจากสองเคส';
  return completedCount ? 'คะแนนจำลองจากเคสที่เล่นจบ' : 'ยังไม่มีคะแนนจำลอง';
}

/** A case without any result yet is a first play, not a replay. */
export const playVerb = (results: Results, key: (typeof cases)[number]) => results[key] ? 'เล่นซ้ำ' : 'เริ่ม';

// Course stage order; two stages can train the same bedside skill.
const stageSkills = ['assessment', 'planning', 'planning', 'medication', 'medication', 'emergency', 'emergency'] as const;

function caseTime(durationMs: number) {
  const seconds = Math.round(durationMs / 1000);
  if (durationMs > 0 && !seconds) return 'น้อยกว่า 1 วิ';
  return seconds < 60 ? seconds + ' วิ' : Math.floor(seconds / 60) + ' นาที ' + (seconds % 60) + ' วิ';
}

export function StageReport({
  results,
  retry,
  playOptional,
  round,
}: {
  results: Results;
  retry?: (key: string, stage: number) => void;
  playOptional?: (key: string) => void;
  round?: CourseSession;
}) {
  const passes = round ? earnedCasePasses(round) : {};
  const completed = completedCaseKeys(results);
  const [active, choose] = useState(completed[0] ?? cases.find(key => results[key]));
  const [reviewOnly, setReviewOnly] = useState(false);
  const caseButtons = useRef<(HTMLButtonElement | null)[]>([]);
  const pages = cases.map((key, i) => {
    const result = results[key];
    const stages = result?.stages ?? [];
    return { key, i, result, stages, review: stages.filter(stage => stage.mistakes || stage.hints) };
  });
  const recommendations = pages.filter(page => page.review.length > 0);
  const optional = completed.length === 1 ? cases.find(key => !completed.includes(key)) : undefined;
  const score = completed.length === 2 ? average(results) : completed[0] ? results[completed[0]]?.demoScore ?? null : null;
  return (
    <div className="stage-report">
      {retry && recommendations.length > 0 && (
        <div className="review-note" role="group" aria-label="แนะนำให้ทบทวน">
          <b>แนะนำให้ทบทวน</b>
          {recommendations.map(({ key, i, review }) => (
            <button
              type="button"
              key={key}
              onClick={() => {
                choose(key);
                setReviewOnly(true);
                const target = caseButtons.current[i];
                target?.focus({ preventScroll: true });
                target?.scrollIntoView({ block: 'start' });
              }}
            >
              <span>
                <strong>ดูเคส {i + 1} · {review.length} ด่าน</strong>
                <small>{review.map(stage => stageNames[stage.stage - 1]).join(' · ')}</small>
              </span>
              <ChevronRight size={20} aria-hidden />
            </button>
          ))}
        </div>
      )}
      <h2 data-course-heading={!retry || undefined} tabIndex={retry ? undefined : -1}>
        <BookOpenCheck size={24} aria-hidden /> สมุดภารกิจ · {score ?? '—'} / 100
      </h2>
      <p>{demoScoreCaption(completed.length)} · รอบฝึกไม่นับรวม</p>
      {round && <section className="case-pass-status" aria-label="เงื่อนไขคะแนนรายเคสสำหรับเกียรติบัตร">
        <h3>{cases.every(key => passes[key]) ? 'เกียรติบัตร: ผ่านทั้งสองเคสแล้ว' : 'เกียรติบัตร: ต้องผ่านทั้งสองเคส เคสละอย่างน้อย 70 / 100'}</h3>
        <p>คิดแยกเคส ไม่ใช้ค่าเฉลี่ย และต้องส่งแบบทดสอบกับแบบประเมินให้ครบ</p>
        {cases.map((key, index) => <div key={key} data-case-pass={key} data-passed={!!passes[key]}>
          <p><strong>เคส {index + 1}</strong><i> · </i><span>{results[key]?.demoScore == null ? 'ยังไม่มีคะแนน' : `คะแนนล่าสุด ${results[key].demoScore} / 100`}</span><i> · </i><b>{!passes[key] ? 'ยังไม่ผ่านเกณฑ์ 70'
            // The score that earned the pass is only news when a later replay changed the latest one.
            : passes[key]!.score === results[key]?.demoScore ? 'ผ่านแล้ว' : `ผ่านแล้ว เคยได้ ${passes[key]!.score}`}</b></p>
          {!passes[key] && playOptional && <button className="blue-course" type="button"
            onClick={() => playOptional(key)} aria-label={`${playVerb(results, key)}เคส ${index + 1} เพื่อผ่านเกณฑ์เกียรติบัตร`}>{playVerb(results, key)}เคส {index + 1}</button>}
        </div>)}
      </section>}
      <div className="journal-index" role="group" aria-label="เปิดสมุดรายเคส">
        {cases.map((key, i) => {
          const score = results[key]?.demoScore;
          return (
            <button
              type="button"
              key={key}
              ref={node => { caseButtons.current[i] = node; }}
              aria-pressed={key === active}
              disabled={!results[key]}
              onClick={() => {
                choose(key);
                setReviewOnly(false);
              }}
            >
              เคส {i + 1} · {results[key]?.scoreStatus === 'unscored' ? 'ฝึก · ไม่คิดคะแนน' : score != null ? score + '/100' : 'ยังไม่มีผล'}
              {score != null && <span aria-label={starsFor(score) + ' ดาว'}>{'★'.repeat(starsFor(score))}</span>}
            </button>
          );
        })}
      </div>
      {pages.map(({ key, i, result, stages, review }) => {
        if (!result) return null;
        const filtering = reviewOnly && active === key;
        return (
          <section key={key} className="journal-page" hidden={active !== key} aria-label={'ด่านของเคส '+(i+1)}>
            {stages.length === 0 ? (
              result.cloudSummary ? (
                <>
                  <dl className="journal-summary" aria-label={'สรุปผลเคส ' + (i + 1)}>
                    <div><dt>การกระทำในเกม</dt><dd>{result.attempts} ครั้ง</dd></div>
                    <div><dt>ทำพลาด</dt><dd>{result.mistakes} ครั้ง</dd></div>
                    <div><dt>ใช้คำใบ้</dt><dd>{result.hints} ครั้ง</dd></div>
                    <div><dt>เวลาที่ใช้</dt><dd>{caseTime(result.durationMs)}</dd></div>
                  </dl>
                  <p>ข้อมูลที่ซิงก์มีเฉพาะผลรวม ไม่มีรายละเอียดรายด่าน</p>
                </>
              ) : <p>รอบนี้ไม่มีรายละเอียดรายด่าน</p>
            ) : (
              <div className="journal-filter">
                <span role="status">
                  {review.length ? `ควรทบทวน ${review.length} จาก ${stages.length} ด่าน` : 'ไม่พบรายการตอบผิดหรือใช้คำใบ้'}
                </span>
                {review.length > 0 && review.length < stages.length && (
                  <button
                    type="button"
                    aria-pressed={filtering}
                    onClick={() => setReviewOnly(!filtering)}
                  >
                    {filtering ? 'ดูทุกด่าน' : 'ดูเฉพาะที่ควรทบทวน'}
                  </button>
                )}
              </div>
            )}
            {(filtering ? review : stages).map((s) => {
              // A record-only stage can have a penalty score of 100 without any evaluated answer.
              const practiceCount = s.practice?.length ?? 0;
              const practiceOnly = result.scoreStatus === 'unscored' || (practiceCount > 0 && s.attempts === 0);
              return (
                <div key={s.stage} className="stage-row" data-review={!!(s.mistakes || s.hints)}>
                  <span className="stage-badge" aria-hidden="true"><SkillArt skill={stageSkills[s.stage - 1] ?? 'planning'} /></span>
                  <div>
                    <strong>
                      {s.stage}. {stageNames[s.stage - 1]}
                    </strong>
                    {s.mistakes || s.hints ? (
                      <small>ตอบผิด {s.mistakes} · ใบ้ {s.hints}</small>
                    ) : !practiceOnly && (
                      <small><BookmarkCheck size={15} aria-hidden/> {practiceCount ? 'ส่วนที่คิดคะแนน · ไม่ได้ใช้คำใบ้' : 'ผ่านโดยไม่ใช้คำใบ้'}</small>
                    )}
                    {practiceCount > 0 ? (
                      <small>บันทึกเพื่อฝึก {practiceCount} รายการ · ไม่คิดคะแนน</small>
                    ) : practiceOnly && <small>รอบฝึก · ไม่คิดคะแนน</small>}
                  </div>
                  {!practiceOnly && <b>{s.score}%</b>}
                  {retry && result.starts?.[s.stage - 1] && (
                    <button
                      className="blue-course"
                      onClick={() => retry(key, s.stage)}
                      aria-label={'เล่นซ้ำเคส ' + (i + 1) + ' ด่าน ' + s.stage}
                    >
                      เล่นซ้ำ
                    </button>
                  )}
                </div>
              );
            })}
          </section>
        );
      })}
      {optional && playOptional && (!round || passes[optional]) && (
        <button className="blue-course journal-optional" type="button" onClick={() => playOptional(optional)}>
          เริ่มเคส {cases.indexOf(optional) + 1}
        </button>
      )}
      <MiniGameShelf />
    </div>
  );
}
