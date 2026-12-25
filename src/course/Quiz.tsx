import { useState, useLayoutEffect, useRef } from 'react';
import { Check, ZoomIn, ZoomOut, X } from 'lucide-react';
import { clinicalAudio } from '../services/clinicalAudioEngine';
import type { QuizQuestion, GameTelemetry } from '../types/game';
import type { CourseSession, SessionPatch } from './session';
import { burstFrom } from './effects';
import { GroupedForm } from './GroupedForm';
import { ImageRecoveryNotice, useQuizImages } from './quizImages';
import { hasPreTestResult } from './preTestResultState';
import { PreTestResult } from './PreTestResultView';
import './cards.css';
import './quiz-answer.css';

export interface FormProps {
  round: CourseSession;
  patch: (p: SessionPatch) => void;
  finish: (changes?: Partial<GameTelemetry>) => void;
  busy?: boolean;
}
export function Quiz({ questions, ...props }: FormProps & { questions: QuizQuestion[] | null }) {
  const { round, patch, finish } = props;
  if (!questions) return <p role="alert">ไม่รองรับเวอร์ชันแบบทดสอบของรอบนี้ กรุณาติดต่อผู้ดูแล โดยคำตอบและคะแนนเดิมยังถูกเก็บไว้</p>;
  if (hasPreTestResult(round)) return <PreTestResult {...props} />;
  const pre = round.step === 'pre';
  const field = pre ? 'preTestAnswers' : 'postTestAnswers';
  const answers = round.telemetry[field];
  function submit() {
    if (!questions || round.sent[round.step] !== undefined) return;
    if (!questions.every((q) => answers[q.id])) return;
    const score = questions.filter((q) => q.correctAnswer === answers[q.id]).length;
    const prior = round.telemetry.preTestScore;
    finish(
      pre
        ? { preTestScore: score }
        : {
            postTestScore: score,
            learningGain: prior == null || prior === 10 ? undefined : (score - prior) / (10 - prior),
          },
    );
  }
  return (
    <GroupedForm
      {...props}
      title={pre ? 'แบบทดสอบก่อนเรียน' : 'แบบทดสอบหลังเรียน'}
      guide="เลือกคำตอบที่เหมาะสมที่สุด เลื่อนกลับขึ้นไปเปลี่ยนคำตอบได้ก่อนกดส่งค่ะ"
      total={questions.length}
      answered={(id) => !!answers[id]}
      submit={submit}
      renderItem={(index, headingId) => {
        const q = questions[index];
        return <QuizBody question={q} headingId={headingId} answer={answers[q.id]} choose={(key) => {
          if (round.sent[round.step] !== undefined) return;
          clinicalAudio.cue('pick', { step: q.options.findIndex(option => option.key === key) });
          patch({ cursor: index, telemetry: { [field]: { ...answers, [q.id]: key } } });
        }} />;
      }}
    />
  );
}

// One per question, so image recovery and zoom never carry over to another.
function QuizBody({ question: q, headingId, answer, choose }: {
  question: QuizQuestion;
  headingId: string;
  answer?: string;
  choose: (key: string) => void;
}) {
  const popup = useRef<HTMLDialogElement>(null);
  const viewport = useRef<HTMLDivElement>(null);
  const fitControl = useRef<HTMLButtonElement>(null);
  const zoomAnchor = useRef<{ x: number; y: number }>();
  const [zoom, setZoom] = useState(1);
  useLayoutEffect(() => {
    const anchor = zoomAnchor.current;
    const view = viewport.current;
    zoomAnchor.current = undefined;
    if (anchor && view) {
      // Recenter the same part of the illustration at the new scale, before paint.
      view.scrollTo(
        anchor.x * view.scrollWidth - view.clientWidth / 2,
        anchor.y * view.scrollHeight - view.clientHeight / 2,
      );
    }
  }, [zoom]);
  function fitImage() {
    zoomAnchor.current = undefined;
    setZoom(1);
    viewport.current?.scrollTo(0, 0);
  }
  function changeZoom(delta: number) {
    const next = Math.max(1, Math.min(3, zoom + delta));
    if (next === zoom) return;
    const view = viewport.current;
    if (view?.scrollWidth && view.scrollHeight) {
      zoomAnchor.current = {
        x: (view.scrollLeft + view.clientWidth / 2) / view.scrollWidth,
        y: (view.scrollTop + view.clientHeight / 2) / view.scrollHeight,
      };
    }
    // The focused zoom button will become disabled at its limit. Move focus
    // before that happens so the learner can pan or reset using the keyboard.
    if (next === 3 && delta > 0) viewport.current?.focus({ preventScroll: true });
    if (next === 1 && delta < 0) fitControl.current?.focus({ preventScroll: true });
    setZoom(next);
  }
  const illustrated = !!q.options[0].image;
  const { image, notice } = useQuizImages(q);
  return (
    <>
      <h2 id={headingId} data-item-heading tabIndex={-1}>{q.question}</h2>
      {q.image && (
        <button className="quiz-trace" aria-haspopup="dialog" onClick={() => popup.current?.showModal()}>
          <img {...image(q.image)} alt="คลื่นไฟฟ้าหัวใจ" />
          <ZoomIn />
        </button>
      )}
      {illustrated && (
        <button className="blue-course" aria-haspopup="dialog" onClick={() => popup.current?.showModal()}>
          <ZoomIn size={18} />
          ขยายภาพเพื่อเปรียบเทียบ
        </button>
      )}
      {(q.image || illustrated) && <ImageRecoveryNotice {...notice} />}
      <div className={'quiz-options ' + (illustrated ? 'has-art' : '')} onKeyDown={event => {
        if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
        // 1 to 4 picks an answer of the question in focus; the arrows walk between its answers.
        const choices = [...event.currentTarget.querySelectorAll<HTMLButtonElement>('.quiz-choice')];
        const at = choices.indexOf(document.activeElement as HTMLButtonElement);
        const picked = choices[Number(event.key) - 1];
        const target = picked ?? choices[at + ({ ArrowDown: 1, ArrowRight: 1, ArrowUp: -1, ArrowLeft: -1 }[event.key] ?? NaN)];
        if (!target) return;
        event.preventDefault();
        target.focus();
        if (picked) picked.click();
      }}>
        {q.options.map((o) => (
          <button
            className="quiz-choice"
            key={o.key}
            aria-pressed={answer === o.key}
            onClick={event => { choose(o.key); burstFrom(event.currentTarget.querySelector('b'), 'spark', { count: 7, spread: 44, lift: 10 }); }}
          >
            <b>
              {o.key}
              {answer === o.key && (
                <Check className="quiz-pick-mark" size={16} strokeWidth={3.5} aria-hidden="true" />
              )}
            </b>
            {o.image ? <img {...image(o.image)} alt={o.text} /> : <span>{o.text}</span>}
          </button>
        ))}
      </div>
      {(q.image || illustrated) && (
        <dialog ref={popup} className="compare" aria-label="ภาพประกอบคำถาม" onClose={fitImage}>
          <header>
            <button className="blue-course" onClick={() => popup.current?.close()}>
              <X size={17} aria-hidden /> ปิดภาพ
            </button>
            <div role="group" aria-label="ปรับขนาดภาพ">
              <button disabled={zoom <= 1} onClick={() => changeZoom(-0.5)} aria-label="ย่อภาพ">
                <ZoomOut size={18} aria-hidden />
              </button>
              <button ref={fitControl} onClick={fitImage} aria-label="ปรับให้พอดีจอ">
                <span aria-hidden="true">{zoom * 100}%</span>
              </button>
              <button disabled={zoom >= 3} onClick={() => changeZoom(0.5)} aria-label="ขยายภาพ">
                <ZoomIn size={18} aria-hidden />
              </button>
              <span className="sr-only" role="status">ขนาดภาพ {zoom * 100}%</span>
            </div>
          </header>
          <ImageRecoveryNotice {...notice} />
          <div
            ref={viewport}
            className="compare-window"
            tabIndex={0}
            role="region"
            aria-label="เลื่อนดูรายละเอียดภาพ"
          >
            <div className={q.image ? 'compare-trace' : 'compare-grid'} style={{ width: zoom * 100 + '%' }}>
              {q.image ? (
                <img {...image(q.image)} alt="คลื่นไฟฟ้าหัวใจ" />
              ) : q.options.map((o) => (
                <figure key={o.key}>
                  <figcaption>{o.key}</figcaption>
                  {o.image ? <img {...image(o.image)} alt={o.text} /> : o.text}
                </figure>
              ))}
            </div>
          </div>
        </dialog>
      )}
    </>
  );
}
