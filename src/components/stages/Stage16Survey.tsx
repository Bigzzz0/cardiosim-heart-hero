import { Star } from 'lucide-react';
import { ALL_SURVEY_ITEMS, SURVEY_DOMAINS, SURVEY_SCALE_OPTIONS } from '../../data/surveyData';
import { Cards, type FormProps } from '../../course/Quiz';
import { clinicalAudio } from '../../services/clinicalAudioEngine';

export function Stage16Survey(props: FormProps) {
  const {
    round: { cursor, telemetry },
    patch,
    finish,
  } = props;
  const q = ALL_SURVEY_ITEMS[cursor];
  const answers = telemetry.surveyScores;
  return (
    <Cards
      {...props}
      title="ความพึงพอใจ"
      total={ALL_SURVEY_ITEMS.length}
      label={SURVEY_DOMAINS.find((d) => d.id === q.domainId)!.title}
      done={(id) => answers['q' + id] !== undefined}
      submit={() => finish({ completedAt: new Date().toISOString() })}
    >
      <h2>{q.text}</h2>
      <div className="quiz-options">
        {SURVEY_SCALE_OPTIONS.map(({ score, label }) => (
          <button
            key={score}
            className="quiz-choice"
            aria-pressed={answers[q.id] === score}
            onClick={() => {
              clinicalAudio.playHeartBeep(720, 0.04);
              patch({ telemetry: { surveyScores: { ...answers, [q.id]: score } } });
            }}
          >
            <b>{score}</b>
            {label}
            <Star size={18} fill={answers[q.id] === score ? '#ffd478' : 'none'} />
          </button>
        ))}
      </div>
      {cursor === 9 && (
        <label className="survey-notes">
          ข้อเสนอแนะเพิ่มเติม (ถ้ามี)
          <textarea
            rows={3}
            value={telemetry.feedbackText}
            onChange={(e) => patch({ telemetry: { feedbackText: e.target.value } })}
          />
        </label>
      )}
    </Cards>
  );
}
