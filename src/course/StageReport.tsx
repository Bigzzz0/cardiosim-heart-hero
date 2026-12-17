import { useRef, useState } from 'react';
import { BookOpenCheck, BookmarkCheck, ChevronRight } from 'lucide-react';
import { stageNames } from './stages';
import type { Results } from '../types/courseProgress';
import { average, cases, completedCaseKeys } from '../types/courseProgress';
import { starsFor } from '../game/systems/ScoreSystem';

export function StageReport({
  results,
  retry,
  playOptional,
}: {
  results: Results;
  retry?: (key: string, stage: number) => void;
  playOptional?: (key: string) => void;
}) {
  const completed = completedCaseKeys(results);
  const [active, choose] = useState(completed[0]);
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
      <p>{completed.length === 2 ? 'คะแนนเฉลี่ยจากสองเคส' : 'คะแนนจากเคสที่เล่นจบ'} · คะแนนรายด่านใช้ทบทวนจุดที่ควรฝึก</p>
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
              เคส {i + 1} · {score ?? '—'}/100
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
              <p>รอบเดิมไม่มีคะแนนรายด่าน</p>
            ) : (
              <div className="journal-filter">
                <span role="status">
                  {review.length ? `ควรทบทวน ${review.length} จาก ${stages.length} ด่าน` : 'ไม่มีด่านที่ตอบผิดหรือใช้คำใบ้'}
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
            {(filtering ? review : stages).map((s) => (
              <div key={s.stage} className="stage-row" data-review={!!(s.mistakes || s.hints)}>
                <div>
                  <strong>
                    {s.stage}. {stageNames[s.stage - 1]}
                  </strong>
                  <small>
                    {s.mistakes || s.hints ? <>ตอบผิด {s.mistakes} · ใบ้ {s.hints}</> : <><BookmarkCheck size={15} aria-hidden/> ผ่านโดยไม่ใช้คำใบ้</>}
                  </small>
                </div>
                <b>{s.score}%</b>
                {retry && result.starts?.[s.stage - 1] && (
                  <button
                    className="blue-course"
                    onClick={() => retry(key, s.stage)}
                    aria-label={'เล่นแก้เคส ' + (i + 1) + ' ด่าน ' + s.stage}
                  >
                    เล่นแก้
                  </button>
                )}
              </div>
            ))}
          </section>
        );
      })}
      {optional && playOptional && (
        <button className="blue-course journal-optional" type="button" onClick={() => playOptional(optional)}>
          ลองเล่นเคส {cases.indexOf(optional) + 1} (ไม่บังคับ)
        </button>
      )}
    </div>
  );
}
