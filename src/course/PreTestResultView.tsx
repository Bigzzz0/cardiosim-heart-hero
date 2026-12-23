import { useLayoutEffect, useRef } from 'react';
import type { FormProps } from './Quiz';

export function PreTestResult({ round, finish, busy }: FormProps) {
  const heading = useRef<HTMLHeadingElement>(null);
  useLayoutEffect(() => { heading.current?.focus(); }, []);
  const score = round.telemetry.preTestScore;
  return <section className="course-sheet pre-test-result" aria-labelledby="pre-test-result-heading">
    <h1 id="pre-test-result-heading" data-course-heading tabIndex={-1} ref={heading}>
      คะแนนก่อนเรียน {score == null ? 'ไม่มีคะแนนที่บันทึกไว้' : `${score} / 10`}
    </h1>
    <p>ส่งแบบทดสอบก่อนเรียนแล้ว ไปประเมินความมั่นใจก่อนเรียนต่อได้เลย</p>
    <button className="primary-course" disabled={busy} onClick={() => finish()}>
      ไปประเมินความมั่นใจก่อนเรียน
    </button>
  </section>;
}
