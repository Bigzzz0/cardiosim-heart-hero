import { Stethoscope, Brain, HeartPulse, MessagesSquare, GraduationCap } from 'lucide-react';
import { confidenceItems, domains } from '../data/confidence';
import { Cards, type FormProps } from './Quiz';
import { clinicalAudio } from '../services/clinicalAudioEngine';

export function Confidence(props: FormProps) {
  const { round, patch, finish } = props;
  const pre = round.step === 'before';
  const field = pre ? 'confidenceBefore' : 'confidenceAfter';
  const values = round.telemetry[field] ?? {};
  const q = confidenceItems[round.cursor];
  const Symbol = [Stethoscope, Brain, HeartPulse, MessagesSquare, GraduationCap][q.domain];
  return (
    <Cards
      {...props}
      total={confidenceItems.length}
      title={'ความมั่นใจ' + (pre ? 'ก่อนเรียน' : 'หลังเรียน')}
      label={<><Symbol aria-hidden size={18}/> ด้านที่ {q.domain+1} · {domains[q.domain]}</>}
      done={(id) => values[id] !== undefined}
      submit={() => finish()}
    >
      <h2>
        {q.id}. {q.text}
      </h2>
      <div className="confidence-scale" role="group" aria-label="ระดับความมั่นใจ 0 ถึง 10">
        {Array.from({ length: 11 }, (_, n) => (
          <button
            key={n}
            aria-pressed={values[q.id] === n}
            onClick={() => {
              clinicalAudio.playHeartBeep(670, 0.04);
              patch({ telemetry: { [field]: { ...values, [q.id]: n } } });
            }}
          >
            {n}
          </button>
        ))}
      </div>
      <div className="scale-ends">
        <span>0 · ไม่มั่นใจเลย</span>
        <span>10 · มั่นใจมากที่สุด</span>
      </div>
    </Cards>
  );
}
