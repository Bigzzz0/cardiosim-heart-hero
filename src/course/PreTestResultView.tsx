import { useEffect, useLayoutEffect, useRef } from 'react';
import { ArrowRight } from 'lucide-react';
import { Guide } from './Guide';
import type { FormProps } from './Quiz';
import { burstFrom } from './effects';
import { clinicalAudio } from '../services/clinicalAudioEngine';
import { PulseLine, ScoreMedal } from './PlayerTheme';
import '../components/stages/outcome.css';

export function PreTestResult({ round, finish, busy }: FormProps) {
  const heading = useRef<HTMLHeadingElement>(null);
  useLayoutEffect(() => { heading.current?.focus(); }, []);
  useEffect(() => {
    const timer = window.setTimeout(() => {
      clinicalAudio.cue('stage');
      burstFrom(heading.current, 'confetti', { count: 26, spread: 190, lift: 60 });
    }, 420);
    return () => window.clearTimeout(timer);
  }, []);
  const score = round.telemetry.preTestScore;
  return <div className="card-stage player-view">
    <Guide happy text="ได้คะแนนตั้งต้นแล้วค่ะ เรียนจบแล้วกลับมาดูกันว่าเพิ่มขึ้นเท่าไรนะคะ" />
    <section className="course-sheet pre-test-result" aria-labelledby="pre-test-result-heading"><div className="end-hero">
    <PulseLine />
    <h1 className="game-ribbon" id="pre-test-result-heading" data-course-heading tabIndex={-1} ref={heading}>
      <span className="whitespace-nowrap">คะแนนก่อนเรียน</span> {score == null ? 'ไม่มีคะแนนที่บันทึกไว้' : `${score} / 10`}
    </h1>
    <ScoreMedal value={score ?? null} max={10} unit="เต็ม 10" />
    <p>ส่งแบบทดสอบก่อนเรียนแล้ว ไปประเมินความมั่นใจก่อนเรียนต่อได้เลย</p>
    <button className="primary-course" disabled={busy} onClick={() => finish()}>
      ไปประเมินความมั่นใจก่อนเรียน<ArrowRight size={18} aria-hidden />
    </button>
    </div></section>
  </div>;
}
