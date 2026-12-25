import { Frown, Meh, Smile, SmilePlus, Laugh } from 'lucide-react';
import { ALL_SURVEY_ITEMS, SURVEY_DOMAINS, SURVEY_SCALE_OPTIONS } from '../../data/surveyData';
import { type FormProps } from '../../course/Quiz';
import { GroupedForm } from '../../course/GroupedForm';
import { RatingScale } from '../../course/RatingScale';
import { validSatisfaction } from '../../course/groupedForms';
import { clinicalAudio } from '../../services/clinicalAudioEngine';

export function Stage16Survey(props: FormProps) {
  const { round: { telemetry }, patch, finish } = props;
  const expressions = [Frown, Meh, Smile, SmilePlus, Laugh];
  const answers = telemetry.surveyScores;
  return <GroupedForm {...props} title="ความพึงพอใจ" total={ALL_SURVEY_ITEMS.length}
    answered={id => validSatisfaction(answers['q' + id])}
    submit={() => {
      if (ALL_SURVEY_ITEMS.every(q => validSatisfaction(answers[q.id]))) finish({ completedAt: new Date().toISOString() });
    }} sectionTitle={index => {
      const { domainId } = ALL_SURVEY_ITEMS[index];
      return ALL_SURVEY_ITEMS[index - 1]?.domainId !== domainId && SURVEY_DOMAINS.find(d => d.id === domainId)!.title;
    }} renderItem={(index, headingId) => {
      const q = ALL_SURVEY_ITEMS[index];
      return <>
        <h3 id={headingId} data-item-heading tabIndex={-1}>{q.text.replace(/^\d+\.\s*/, '')}</h3>
        <RatingScale label={`ข้อ ${q.number} ระดับความพึงพอใจ 1 ถึง 5`} value={answers[q.id]}
          className="confidence-scale survey-scale" options={SURVEY_SCALE_OPTIONS.map(({ score, label, shortLabel }) => {
            const Face = expressions[score - 1];
            return { value: score, label: `${score} ${label}`, content: <>
              <Face size={24} aria-hidden /><b>{score}</b>
              <span className="rating-full-label">{label}</span><span className="rating-short-label" aria-hidden>{shortLabel}</span>
            </> };
          })} choose={score => {
            clinicalAudio.cue('pick', { step: score - 1 });
            patch({ cursor: index, telemetry: { surveyScores: { ...answers, [q.id]: score } } });
          }} />
      </>;
    }} notes={<label className="survey-notes">
      ข้อเสนอแนะเพิ่มเติม (ถ้ามี)
      <textarea rows={3} value={telemetry.feedbackText}
        onChange={event => patch({ telemetry: { feedbackText: event.target.value } })} />
    </label>} />;
}
