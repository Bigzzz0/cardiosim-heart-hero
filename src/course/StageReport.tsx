import { stageNames } from './stages';
import type { Results } from '../types/courseProgress';
import { average, cases } from '../types/courseProgress';
import { starsFor } from '../game/systems/ScoreSystem';

export function StageReport({
  results,
  retry,
}: {
  results: Results;
  retry?: (key: string, stage: number) => void;
}) {
  return (
    <div className="stage-report">
      <h2>ผลภารกิจทั้งสองเคส · {average(results) ?? '—'} / 100</h2>
      <p>คะแนนรวมเฉลี่ยจากสองเคส คะแนนรายด่านใช้ทบทวนจุดที่ควรฝึก</p>
      {cases.map((key, i) => {
        const result = results[key];
        if (!result) return null;
        return (
          <section key={key}>
            <h3>
              เคส {i + 1} · {result.demoScore} / 100{' '}
              <span>{'★'.repeat(starsFor(result.demoScore ?? 0))}</span>
            </h3>
            {result.stages?.map((s) => (
              <div key={s.stage} className="stage-row">
                <div>
                  <strong>
                    {s.stage}. {stageNames[s.stage - 1]}
                  </strong>
                  <small>
                    ตอบผิด {s.mistakes} · ใบ้ {s.hints}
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
            )) ?? <p>รอบเดิมไม่มีคะแนนรายด่าน</p>}
          </section>
        );
      })}
    </div>
  );
}
