import { useState, useLayoutEffect, useRef, useId, useCallback, type ReactNode } from 'react';
import { ArrowLeft, ArrowRight, Check, ChevronDown, ClipboardList, ZoomIn, ZoomOut, X } from 'lucide-react';
import { AnimatedNurse2 } from '../game/components/AnimatedNurse2';
import { clinicalAudio } from '../services/clinicalAudioEngine';
import type { QuizQuestion, GameTelemetry } from '../types/game';
import type { CourseSession, SessionPatch } from './session';
import { nextButtonRow } from './nextButtonRow';
import { ImageRecoveryNotice, useQuizImages } from './quizImages';
import { hasPreTestResult } from './preTestResultState';
import { PreTestResult } from './PreTestResultView';
import './cards.css';
import './quiz-answer.css';
import './confidence-index.css';

export interface FormProps {
  round: CourseSession;
  patch: (p: SessionPatch) => void;
  finish: (changes?: Partial<GameTelemetry>) => void;
  busy?: boolean;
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
  busy,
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
  const missing = ids.filter((id) => !done(id));
  const count = total - missing.length;
  const skipped = missing.find((id) => id < i + 1);
  const onlyCurrent = missing.length === 1 && missing[0] === i + 1;
  const question = useRef<HTMLDivElement>(null);
  const nextQuestionFocus = useRef<number>();
  const [expanded, expand] = useState(false);
  const [mapFocus, setMapFocus] = useState<{ question: number; tile: number }>();
  const indexBar = useRef<HTMLElement>(null);
  const confidence = round.step === 'before' || round.step === 'after';
  const indexId = useId();
  const indexKeysId = useId();
  const mapButton = useRef<HTMLButtonElement>(null);
  const [compact, setCompact] = useState(() => window.matchMedia('(max-width: 700px)').matches);
  const collapsible = compact || confidence;
  const focusIndexOnResize = useRef(false);
  useLayoutEffect(() => {
    const media = window.matchMedia('(max-width: 700px)');
    const resize = () => {
      if (!confidence) {
        // Keep the index open when it would otherwise hide a keyboard user's tile.
        // CSS follows this state so we can inspect focus *before* hiding a control.
        expand(media.matches && !!indexBar.current?.contains(document.activeElement));
        focusIndexOnResize.current = !media.matches && document.activeElement === mapButton.current;
      }
      setCompact(media.matches);
    };
    setCompact(media.matches);
    media.addEventListener('change', resize);
    return () => media.removeEventListener('change', resize);
  }, [confidence]);
  useLayoutEffect(() => {
    if (collapsible || !focusIndexOnResize.current) return;
    focusIndexOnResize.current = false;
    indexBar.current?.querySelector<HTMLButtonElement>('[data-question-tile][tabindex="0"]')?.focus();
  }, [collapsible]);
  const focusQuestion = useCallback(() => {
    const target = question.current;
    if (!target) return;
    target.focus({ preventScroll: true });
    // The previous answer/Next control can be at the bottom of a long card.
    const prompt = target.querySelector('h2') ?? target.firstElementChild ?? target;
    const { top, bottom } = prompt.getBoundingClientRect();
    if (top < 12 || bottom > window.innerHeight - 12) target.scrollIntoView({ block: 'start' });
  }, []);
  useLayoutEffect(() => {
    if (nextQuestionFocus.current !== i) return;
    nextQuestionFocus.current = undefined;
    focusQuestion();
  }, [i, focusQuestion]);
  const go = (cursor: number) => {
    clinicalAudio.playHeartBeep(680, 0.05);
    expand(false);
    setMapFocus(undefined);
    if (cursor === i) {
      // Wait for the collapsible map to close before measuring the question.
      window.requestAnimationFrame(focusQuestion);
    } else {
      nextQuestionFocus.current = cursor;
      patch({ cursor });
    }
  };
  return (
    <div className="card-stage" data-confidence={confidence || undefined} data-map-collapsible={collapsible || undefined}>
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
          if (collapsible && expanded && event.key === 'Escape' && !(event.target as HTMLElement).closest('dialog')) {
            event.preventDefault();
            expand(false);
            setMapFocus(undefined);
            mapButton.current?.focus();
          }
        }}
      >
        <div className="card-title">
          <ClipboardList />
          <h1 data-course-heading tabIndex={-1}>{title}</h1>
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
          onClick={() => {
            setMapFocus(undefined);
            expand(!expanded);
          }}
        >
          <ClipboardList size={18}/> {expanded ? 'ซ่อนแผนที่ข้อ' : 'เลือกข้อ'} · เหลือ {total - count} ข้อ
          {confidence && <ChevronDown size={17} aria-hidden />}
        </button>
        <nav id={indexId} data-expanded={expanded} ref={indexBar} className="card-index" aria-label="เลือกข้อ">
          <span className="sr-only" id={indexKeysId}>ใช้ลูกศรซ้ายขวาเพื่อเลื่อนทีละข้อ หรือลูกศรขึ้นลงเพื่อเลื่อนทีละแถว แล้วกด Enter เพื่อเปิดข้อ</span>
          {ids.map((n) => (
            <button
              key={n}
              data-question-tile={n}
              tabIndex={(mapFocus?.question === i ? mapFocus.tile : i + 1) === n ? 0 : -1}
              onFocus={() => setMapFocus({ question: i, tile: n })}
              onKeyDown={(event) => {
                if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
                if (event.key === 'ArrowUp' || event.key === 'ArrowDown') {
                  const tiles = indexBar.current?.querySelectorAll<HTMLButtonElement>('[data-question-tile]');
                  if (!tiles) return;
                  event.preventDefault();
                  nextButtonRow(event.currentTarget, tiles, event.key === 'ArrowDown' ? 1 : -1)?.focus();
                  return;
                }
                const destinations: Partial<Record<string, number>> = {
                  ArrowLeft: Math.max(1, n - 1),
                  ArrowRight: Math.min(total, n + 1),
                  Home: 1,
                  End: total,
                };
                const target = destinations[event.key];
                if (target == null) return;
                event.preventDefault();
                indexBar.current?.querySelector<HTMLButtonElement>(`[data-question-tile="${target}"]`)?.focus();
              }}
              onClick={() => go(n - 1)}
              aria-label={'ข้อ ' + n + (done(n) ? ' ตอบแล้ว' : ' ยังไม่ตอบ')}
              aria-describedby={indexKeysId}
              aria-current={n === i + 1 ? 'step' : undefined}
              className={done(n) ? 'answered' : ''}
            >
              {n}
              {done(n) && <Check size={14} strokeWidth={3} aria-hidden />}
            </button>
          ))}
          {skipped && (
            <button className="question-skip-link" onClick={() => go(skipped - 1)}>
              กลับไปข้อ {skipped} ที่ข้ามไว้
            </button>
          )}
        </nav>
        <div
          className="page-turn"
          key={i}
          ref={question}
          tabIndex={-1}
          role="group"
          aria-label={`ข้อที่ ${i + 1} จาก ${total}`}
        >
          <div className="card-label">{label}</div>
          {children}
          {count === total && i < total - 1 && (
            <button type="button" className="blue-course card-review-next" onClick={() => go(i + 1)}>
              ทบทวนข้อถัดไป <ArrowRight size={18} aria-hidden />
            </button>
          )}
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
            <button className="primary-course" onClick={submit} disabled={busy}>
              ยืนยันและส่ง <Check size={18} />
            </button>
          ) : (
            <button
              className="primary-course"
              disabled={onlyCurrent}
              onClick={() => go(i === total - 1 ? missing[0] - 1 : i + 1)}
            >
              {onlyCurrent ? 'เลือกคำตอบก่อน' : i === total - 1 ? 'ไปข้อที่ขาด' : 'ข้อถัดไป'}
              {!onlyCurrent && <ArrowRight size={18} />}
            </button>
          )}
        </div>
      </section>
    </div>
  );
}
export function Quiz({ questions, ...props }: FormProps & { questions: QuizQuestion[] | null }) {
  const { round, patch, finish } = props;
  if (!questions) return <p role="alert">ไม่รองรับเวอร์ชันแบบทดสอบของรอบนี้ กรุณาติดต่อผู้ดูแล โดยคำตอบและคะแนนเดิมยังถูกเก็บไว้</p>;
  if (hasPreTestResult(round)) return <PreTestResult {...props} />;
  const pre = round.step === 'pre';
  const field = pre ? 'preTestAnswers' : 'postTestAnswers';
  const answers = round.telemetry[field];
  const q = questions[round.cursor];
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
    <Cards
      {...props}
      title={pre ? 'แบบทดสอบก่อนเรียน' : 'แบบทดสอบหลังเรียน'}
      label={'ข้อที่ ' + q.id}
      total={questions.length}
      selectedChoice={answers[q.id]}
      done={(id) => !!answers[id]}
      submit={submit}
    >
      <QuizBody question={q} answer={answers[q.id]} choose={(key) => {
        if (round.sent[round.step] !== undefined) return;
        clinicalAudio.playHeartBeep(740, 0.04);
        patch({ telemetry: { [field]: { ...answers, [q.id]: key } } });
      }} />
    </Cards>
  );
}

// Cards keys its question panel by cursor; image recovery and zoom therefore
// start fresh on each question without remounting the navigation controls.
function QuizBody({ question: q, answer, choose }: {
  question: QuizQuestion;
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
      <h2>{q.question}</h2>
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
      <div className={'quiz-options ' + (illustrated ? 'has-art' : '')}>
        {q.options.map((o) => (
          <button
            className="quiz-choice"
            key={o.key}
            aria-pressed={answer === o.key}
            onClick={() => choose(o.key)}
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
