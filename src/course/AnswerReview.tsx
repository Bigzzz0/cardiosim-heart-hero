import { Check, ChevronDown, X } from 'lucide-react';
import { knowledgeQuestions } from '../data/knowledgeVersions';
import type { QuizQuestion } from '../types/game';
import type { CourseSession } from './session';
import { explanationText } from './answerText';
import './answer-review.css';

function Choice({ question, choice }: { question: QuizQuestion; choice?: string }) {
  const option = question.options.find(item => item.key === choice);
  if (!option) return <>ไม่ได้ตอบ</>;
  return <>{option.key}. {option.text}{option.image && <img src={option.image} alt="" loading="lazy" />}</>;
}

function Paper({ title, questions, answers }: {
  title: string;
  questions: QuizQuestion[];
  answers: Record<number, string>;
}) {
  const right = questions.filter(q => answers[q.id] === q.correctAnswer).length;
  return (
    <details className="answer-paper">
      <summary><span>{title}</span><b>ถูก {right} / {questions.length}</b><ChevronDown size={20} aria-hidden /></summary>
      <ol>
        {questions.map(q => {
          const correct = answers[q.id] === q.correctAnswer;
          return (
            <li key={q.id} data-correct={correct}>
              <div className="answer-mark">
                <b>ข้อ {q.id}</b>
                <span>{correct ? <Check size={16} strokeWidth={3} aria-hidden /> : <X size={16} strokeWidth={3} aria-hidden />}{correct ? 'ตอบถูก' : 'ตอบผิด'}</span>
              </div>
              <h3>{q.question}</h3>
              {q.image && <img src={q.image} alt="คลื่นไฟฟ้าหัวใจ" loading="lazy" />}
              <dl>
                {!correct && <div><dt>คำตอบของคุณ</dt><dd><Choice question={q} choice={answers[q.id]} /></dd></div>}
                <div data-key><dt>คำตอบที่ถูก</dt><dd><Choice question={q} choice={q.correctAnswer} /></dd></div>
              </dl>
              {q.explanation && <p>{explanationText(q.explanation)}</p>}
            </li>
          );
        })}
      </ol>
    </details>
  );
}

/** Answers and reasons, shown only after both tests have been submitted. */
export function AnswerReview({ round }: { round: CourseSession }) {
  if (!round.sent.pre || !round.sent.post) return null;
  const pre = knowledgeQuestions('pre', round.versions?.knowledge);
  const post = knowledgeQuestions('post', round.versions?.knowledge);
  if (!pre || !post) return null;
  return (
    <div className="answer-review">
      <h3>เฉลยพร้อมคำอธิบาย</h3>
      <p>เปิดดูได้ทีละชุด · เนื้อหายังรอผู้เชี่ยวชาญตรวจรับรอง</p>
      <Paper title="แบบทดสอบหลังเรียน" questions={post} answers={round.telemetry.postTestAnswers} />
      <Paper title="แบบทดสอบก่อนเรียน" questions={pre} answers={round.telemetry.preTestAnswers} />
    </div>
  );
}
