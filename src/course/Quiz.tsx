import { useState, useEffect, useRef, useId, type ReactNode } from 'react';
import { ArrowLeft, ArrowRight, Check, ChevronDown, ClipboardList, ZoomIn, X } from 'lucide-react';
import { AnimatedNurse2 } from '../game/components/AnimatedNurse2';
import { clinicalAudio } from '../services/clinicalAudioEngine';
import type { QuizQuestion, GameTelemetry } from '../types/game';
import type { CourseSession, SessionPatch } from './session';
import './cards.css';
import './quiz-answer.css';
import './confidence-index.css';

export interface FormProps {
  round: CourseSession;
  patch: (p: SessionPatch) => void;
  finish: (changes?: Partial<GameTelemetry>) => void;
}
export function Guide({ text, happy = false }: { text: string; happy?: boolean }) {
  return (
    <aside className="guide">
      <img className="guide-logo" src="/assets/ui/cardiosim-logo-hd.webp" alt="CardioSim" />
      <div className="guide-person">
        <AnimatedNurse2 framing="full" mood={happy ? 'celebrate' : 'calm'} />
      </div>
      <div className="guide-talk">
        <b>พยาบาลพี่เลี้ยง</b>
        <p>{text}</p>
      </div>
    </aside>
  );
}
export function Cards({
  round,
  patch,
  total,
  done,
  submit,
  title,
  label,
  children,
  selectedChoice,
}: FormProps & {
  total: number;
  done: (id: number) => boolean;
  submit: () => void;
  title: string;
  label: ReactNode;
  children: ReactNode;
  selectedChoice?: string;
}) {
  const i = round.cursor;
  const ids = Array.from({ length: total }, (_, idx) => idx + 1);
  const count = ids.filter(done).length;
  const [expanded, expand] = useState(false);
  const indexBar = useRef<HTMLElement>(null);
  const confidence = round.step === 'before' || round.step === 'after';
  const indexId = useId();
  const mapButton = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    const current = indexBar.current?.querySelector<HTMLElement>('[aria-current=step]');
    if (current && indexBar.current) indexBar.current.scrollTop = current.offsetTop - 4;
  }, [i]);
  const go = (cursor: number) => {
    clinicalAudio.playHeartBeep(680, 0.05);
    expand(false);
    patch({ cursor });
  };
  return (
    <div className="card-stage" data-confidence={confidence || undefined}>
      <Guide
        happy={count === total}
        text={
          count === total
            ? 'ครบทุกข้อแล้วค่ะ ตรวจคำตอบอีกครั้งก่อนส่งนะคะ'
            : round.step === 'pre' || round.step === 'post'
              ? 'เลือกคำตอบที่เหมาะสมที่สุด แล้วแตะหมายเลขข้อเพื่อกลับมาทบทวนได้ค่ะ'
              : 'เลือกตามความรู้สึกจริงของคุณนะคะ คำตอบไม่มีผลต่อคะแนนเกมค่ะ'
        }
      />
      <section
        className="course-sheet"
        onKeyDown={(event) => {
          if (confidence && expanded && event.key === 'Escape') {
            event.preventDefault();
            expand(false);
            mapButton.current?.focus();
          }
        }}
      >
        <div className="card-title">
          <ClipboardList />
          <h1>{title}</h1>
          <b>
            {count} / {total}
          </b>
        </div>
        <progress value={count} max={total} aria-label="จำนวนข้อที่ตอบแล้ว" />
        <button
          ref={mapButton}
          className="question-map blue-course"
          aria-controls={indexId}
          aria-expanded={expanded}
          onClick={() => expand(!expanded)}
        >
          <ClipboardList size={18}/> {expanded ? 'ซ่อนแผนที่ข้อ' : 'เลือกข้อ'} · เหลือ {total - count} ข้อ
          {confidence && <ChevronDown size={17} aria-hidden />}
        </button>
        <nav id={indexId} data-expanded={expanded} ref={indexBar} className="card-index" aria-label="เลือกข้อ">
          {ids.map((n) => (
            <button
              key={n}
              onClick={() => {
                go(n - 1);
                if (confidence) mapButton.current?.focus();
              }}
              aria-label={'ข้อ ' + n + (done(n) ? ' ตอบแล้ว' : ' ยังไม่ตอบ')}
              aria-current={n === i + 1 ? 'step' : undefined}
              className={done(n) ? 'answered' : ''}
            >
              {n}
            </button>
          ))}
        </nav>
        <div className="page-turn" key={i}>
          <div className="card-label">{label}</div>
          {children}
        </div>
        <div className={selectedChoice ? "card-nav quiz-answer-dock" : "card-nav"}>
          <button className="blue-course" disabled={i === 0} onClick={() => go(i - 1)}>
            <ArrowLeft size={18} />
            ย้อนกลับ
          </button>
          {selectedChoice && (
            <span role="status" className="quiz-current-choice">
              เลือก <b>{selectedChoice}</b>
            </span>
          )}
          {count === total ? (
            <button className="primary-course" onClick={submit}>
              ยืนยันและส่ง <Check size={18} />
            </button>
          ) : (
            <button
              className="primary-course"
              onClick={() => go(i === total - 1 ? ids.find((n) => !done(n))! - 1 : i + 1)}
            >
              {i === total - 1 ? 'ไปข้อที่ขาด' : 'ข้อถัดไป'}
              <ArrowRight size={18} />
            </button>
          )}
        </div>
      </section>
    </div>
  );
}
export function Quiz({ questions, ...props }: FormProps & { questions: QuizQuestion[] }) {
  const { round, patch, finish } = props;
  const pre = round.step === 'pre';
  const field = pre ? 'preTestAnswers' : 'postTestAnswers';
  const answers = round.telemetry[field];
  const q = questions[round.cursor];
  const popup = useRef<HTMLDialogElement>(null);
  const illustrated = !!q.options[0].image;
  function submit() {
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
    <Cards
      {...props}
      title={pre ? 'แบบทดสอบก่อนเรียน' : 'แบบทดสอบหลังเรียน'}
      label={'ข้อที่ ' + q.id}
      total={questions.length}
      selectedChoice={answers[q.id]}
      done={(id) => !!answers[id]}
      submit={submit}
    >
      <h2>{q.question}</h2>
      {q.image && (
        <button className="quiz-trace" onClick={() => popup.current?.showModal()}>
          <img src={q.image} alt="คลื่นไฟฟ้าหัวใจ" />
          <ZoomIn />
        </button>
      )}
      {illustrated && (
        <button className="blue-course" onClick={() => popup.current?.showModal()}>
          <ZoomIn size={18} />
          ขยายภาพเพื่อเปรียบเทียบ
        </button>
      )}
      <div className={'quiz-options ' + (illustrated ? 'has-art' : '')}>
        {q.options.map((o) => (
          <button
            className="quiz-choice"
            key={o.key}
            aria-pressed={answers[q.id] === o.key}
            onClick={() => {
              clinicalAudio.playHeartBeep(740, 0.04);
              patch({ telemetry: { [field]: { ...answers, [q.id]: o.key } } });
            }}
          >
            <b>
              {o.key}
              {answers[q.id] === o.key && (
                <Check className="quiz-pick-mark" size={16} strokeWidth={3.5} aria-hidden="true" />
              )}
            </b>
            {o.image ? <img src={o.image} alt={o.text} /> : <span>{o.text}</span>}
          </button>
        ))}
      </div>
      <dialog ref={popup} className="compare">
        <button className="blue-course" onClick={() => popup.current?.close()}>
          <X />
          ปิดภาพ
        </button>
        {q.image ? (
          <img src={q.image} alt="คลื่นไฟฟ้าหัวใจ" />
        ) : (
          <div>
            {q.options.map((o) => (
              <figure key={o.key}>
                <figcaption>{o.key}</figcaption>
                <img src={o.image} alt={o.text} />
              </figure>
            ))}
          </div>
        )}
      </dialog>
    </Cards>
  );
}
