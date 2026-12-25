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
    }} sectionTitle={index => {
      const { domain } = confidenceItems[index];
      if (confidenceItems[index - 1]?.domain === domain) return null;
      const Symbol = [Stethoscope, Brain, HeartPulse, MessagesSquare, GraduationCap][domain];
      return <><Symbol aria-hidden size={20} /> ด้านที่ {domain + 1} · {domains[domain]}</>;
    }} renderItem={(index, headingId) => {
      const q = confidenceItems[index];
      return <>
        <h3 id={headingId} data-item-heading tabIndex={-1}>{q.text}</h3>
        <RatingScale label={`ข้อ ${q.id} ระดับความมั่นใจ 0 ถึง 10`} value={values[q.id]}
          options={Array.from({ length: 11 }, (_, n) => ({ value: n, label: String(n), content: n }))}
          choose={n => {
            clinicalAudio.cue('pick', { step: Math.floor(n / 2) });
            patch({ cursor: index, telemetry: { [field]: { ...values, [q.id]: n } } });
          }} />
        <div className="scale-ends"><span>0 · ไม่มั่นใจเลย</span><span>10 · มั่นใจมากที่สุด</span></div>
      </>;
    }} />;
}
