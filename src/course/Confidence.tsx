import { Stethoscope, Brain, HeartPulse, MessagesSquare, GraduationCap } from 'lucide-react';
import { confidenceItems, domains } from '../data/confidence';
import { type FormProps } from './Quiz';
import { GroupedForm } from './GroupedForm';
import { RatingScale } from './RatingScale';
import { validConfidence } from './groupedForms';
import { clinicalAudio } from '../services/clinicalAudioEngine';

export function Confidence(props: FormProps) {
  const { round, patch, finish } = props;
  const pre = round.step === 'before';
  const field = pre ? 'confidenceBefore' : 'confidenceAfter';
  const values = round.telemetry[field] ?? {};
  return <GroupedForm {...props} title={'ความมั่นใจ' + (pre ? 'ก่อนเรียน' : 'หลังเรียน')}
    total={confidenceItems.length} answered={id => validConfidence(values[id])}
    submit={() => {
      if (confidenceItems.every(q => validConfidence(values[q.id]))) finish();
    }} renderItem={(index, headingId) => {
      const q = confidenceItems[index];
      const Symbol = [Stethoscope, Brain, HeartPulse, MessagesSquare, GraduationCap][q.domain];
      return <>
        <div className="card-label"><Symbol aria-hidden size={18} /> ด้านที่ {q.domain + 1} · {domains[q.domain]}</div>
        <h2 id={headingId} data-item-heading tabIndex={-1}>{q.id}. {q.text}</h2>
        <RatingScale label={`ข้อ ${q.id} ระดับความมั่นใจ 0 ถึง 10`} value={values[q.id]}
          options={Array.from({ length: 11 }, (_, n) => ({ value: n, label: String(n), content: n }))}
          choose={n => {
            clinicalAudio.playHeartBeep(670, 0.04);
            patch({ telemetry: { [field]: { ...values, [q.id]: n } } });
          }} />
        <div className="scale-ends"><span>0 · ไม่มั่นใจเลย</span><span>10 · มั่นใจมากที่สุด</span></div>
      </>;
    }} />;
}
