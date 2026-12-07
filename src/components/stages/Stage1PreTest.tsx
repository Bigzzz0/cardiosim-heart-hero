import React, { useMemo, useState } from 'react';
import {
  AlertCircle,
  Check,
  ChevronLeft,
  ChevronRight,
  HeartPulse,
  Send,
  Sparkles,
} from 'lucide-react';
import { PRETEST_QUESTIONS } from '../../data/preTestData';
import { clinicalAudio } from '../../services/clinicalAudioEngine';
import { AnimatedCounter } from '../ui/AnimatedCounter';
import { AnimatedNurse2 } from '../../game/components/AnimatedNurse2';
import { ASSETS } from '../../constants/assets';
import { useVnDialogue } from '../../hooks/useVnDialogue';
import './pretest-game.css';

interface Stage1PreTestProps {
  onComplete: (score: number, answers: Record<number, string>) => void;
  initialAnswers?: Record<number, string>;
  onDraftChange?: (answers: Record<number, string>) => void;
}

export const Stage1PreTest: React.FC<Stage1PreTestProps> = ({
  onComplete,
  initialAnswers,
  onDraftChange,
}) => {
  const [currentIdx, setCurrentIdx] = useState(0);
  const [answers, setAnswers] = useState<Record<number, string>>(() => ({
    ...(initialAnswers ?? {}),
  }));
  const [alertNonce, setAlertNonce] = useState(0);

  const question = PRETEST_QUESTIONS[currentIdx];
  const totalQuestions = PRETEST_QUESTIONS.length;
  const answeredCount = Object.keys(answers).length;
  const isAllAnswered = answeredCount === totalQuestions;
  const progressPct = Math.round((answeredCount / totalQuestions) * 100);

  const firstUnansweredIdx = useMemo(
    () => PRETEST_QUESTIONS.findIndex(q => !answers[q.id]),
    [answers]
  );

  const vnDialogue = useMemo(() => {
    if (alertNonce > 0 && !isAllAnswered) {
      const targetNum = firstUnansweredIdx >= 0 ? firstUnansweredIdx + 1 : 1;
      return `อ๊ะ! ยังตอบไม่ครบทั้ง 10 ข้อเลยค่ะ ลองเช็กข้อ ${targetNum} บนแถบภารกิจด้านบนนะคะ!`;
    }
    if (isAllAnswered) {
      return 'เก่งมากค่ะ! ตอบครบทั้ง 10 ข้อแล้ว กดปุ่ม "ส่งแบบทดสอบ & ไปต่อ" เพื่อไปศึกษาใบความรู้ได้เลย ♡';
    }
    if (answeredCount >= 7) {
      return 'ใกล้ครบแล้วค่ะ! อีกนิดเดียวก็จะได้เข้าเวรดูแลเคสผู้ป่วยจริงในวอร์ดแล้ว';
    }
    if (answeredCount >= 4) {
      return 'มาเกินครึ่งทางแล้ว! ค่อยๆ วิเคราะห์สัญญาณชีพ อาการสำคัญ และความปลอดภัยของผู้ป่วยนะคะ';
    }
    if (currentIdx === 0 && answeredCount === 0) {
      return 'มาประเมินความรู้พื้นฐานก่อนขึ้นวอร์ดกันค่ะ! อ่านโจทย์ให้ครบ แล้วเลือกข้อที่เหมาะสมที่สุดนะคะ';
    }
    return `ข้อที่ ${currentIdx + 1} จาก ${totalQuestions} แล้วค่ะ วิเคราะห์อาการหลักแล้วเลือกคำตอบที่มั่นใจได้เลย`;
  }, [alertNonce, answeredCount, currentIdx, firstUnansweredIdx, isAllAnswered, totalQuestions]);

  const vnTone =
    alertNonce > 0 && !isAllAnswered ? 'alert' : isAllAnswered ? 'happy' : 'normal';

  const { typedText, isTyping } = useVnDialogue(vnDialogue, {
    active: true,
    tone: vnTone,
    keyTrigger: alertNonce,
  });

  const handleSelectOption = (key: string) => {
    const pitchStep = Math.min(10, answeredCount + (answers[question.id] ? 0 : 1));
    clinicalAudio.playHeartBeep(760 + pitchStep * 24, 0.05);
    setAlertNonce(0);
    setAnswers(prev => {
      const next = {
        ...prev,
        [question.id]: key,
      };
      onDraftChange?.(next);
      return next;
    });
  };

  const handleNext = () => {
    if (currentIdx < totalQuestions - 1) {
      clinicalAudio.playHeartBeep(780, 0.04);
      setCurrentIdx(prev => prev + 1);
    }
  };

  const handlePrev = () => {
    if (currentIdx > 0) {
      clinicalAudio.playHeartBeep(680, 0.04);
      setCurrentIdx(prev => prev - 1);
    }
  };

  const handleSubmit = () => {
    if (!isAllAnswered) {
      clinicalAudio.playHeartBeep(330, 0.08);
      setAlertNonce(prev => prev + 1);
      if (firstUnansweredIdx >= 0) {
        setCurrentIdx(firstUnansweredIdx);
      }
      return;
    }

    let score = 0;
    PRETEST_QUESTIONS.forEach(q => {
      if (answers[q.id] === q.correctAnswer) {
        score++;
      }
    });
    clinicalAudio.playSuccessChime();
    onComplete(score, answers);
  };

  return (
    <section className="pretest-stage" aria-label="ภารกิจเตรียมความพร้อม Pre-Test">
      <img
        className="pretest-bg-art"
        src={ASSETS.ui.loginBackdrop}
        alt=""
        aria-hidden="true"
        draggable={false}
      />
      <div className="pretest-bg-veil" aria-hidden="true" />

      <div className="pretest-ambient-layer" aria-hidden="true">
        <svg className="pretest-ambient-ekg" viewBox="0 0 1200 110" fill="none">
          <path
            d="M0 64 H210 L232 64 L245 36 L260 88 L276 20 L294 94 L308 64 H790 L812 64 L824 44 L836 80 L848 26 L862 86 L876 64 H1200"
            stroke="#5eb4e6"
            strokeWidth="2.5"
            strokeLinecap="round"
            strokeLinejoin="round"
            strokeDasharray="6 6"
          />
        </svg>
        <span className="pretest-sparkle pretest-sparkle--1">+</span>
        <span className="pretest-sparkle pretest-sparkle--2">♥</span>
        <span className="pretest-sparkle pretest-sparkle--3">✦</span>
      </div>

      <div className="pretest-stage-grid">
        {/* Left Column: CardioSim badge, Animated Nurse host & Visual Novel Dialogue */}
        <div className="pretest-host-col" aria-hidden="true">
          <div className="pretest-mini-brand">
            <img src={ASSETS.ui.cardioSimLogoHd} alt="" draggable={false} />
          </div>

          <div className="pretest-nurse-stage">
            <AnimatedNurse2
              framing="full"
              mood={vnTone === 'alert' ? 'alert' : vnTone === 'happy' ? 'celebrate' : 'calm'}
              speaking={isTyping}
            />
          </div>

          <div
            className={`pretest-vn-bubble ${isAllAnswered ? 'is-ready' : ''} ${
              alertNonce > 0 && !isAllAnswered ? 'is-alert' : ''
            }`}
          >
            <span
              className={`pretest-vn-speaker ${
                alertNonce > 0 && !isAllAnswered ? 'is-alert' : ''
              }`}
            >
              {alertNonce > 0 && !isAllAnswered ? (
                <AlertCircle size={12} />
              ) : (
                <Sparkles size={12} />
              )}
              <span>
                {alertNonce > 0 && !isAllAnswered
                  ? 'พี่พยาบาล · เตือนความจำ'
                  : 'พี่พยาบาล · PRE-TEST'}
              </span>
            </span>

            <p className="pretest-vn-text-wrap">
              <span className="pretest-vn-ghost">{vnDialogue}</span>
              <span className="pretest-vn-typed">
                {typedText}
                {isTyping && <span className="pretest-vn-cursor">|</span>}
              </span>
            </p>
            {!isTyping && <span className="pretest-vn-caret">▼</span>}
          </div>
        </div>

        {/* Right Column: Illustrated Nurse Duty Clipboard Quiz */}
        <div className="pretest-clipboard">
          <div className="pretest-paper-sheet">
            <div className="pretest-quest-head">
              <div className="pretest-quest-top">
                <span className="pretest-roster-tag">
                  <HeartPulse size={15} aria-hidden="true" />
                  <span>PRE-TEST BRIEFING · WARD 01</span>
                </span>
                <span className={`pretest-rank-pill ${isAllAnswered ? 'is-ready' : ''}`}>
                  {isAllAnswered ? '10/10 READY! ♥' : `${progressPct}% COMPLETE`}
                </span>
              </div>

              <h2>Pre-Test (แบบทดสอบก่อนเรียน 10 ข้อ)</h2>
              <p className="pretest-quest-sub">
                ประเมินความรู้การพยาบาลผู้ป่วย Congestive Heart Failure ก่อนเข้าสู่สถานการณ์จำลอง
              </p>

              <div className="pretest-progress-row">
                <div className="pretest-progress-track" aria-hidden="true">
                  <span
                    className={`pretest-progress-fill ${isAllAnswered ? 'is-ready' : ''}`}
                    style={{ width: `${progressPct}%` }}
                  />
                </div>
                <span className="pretest-progress-count font-mono">
                  <AnimatedCounter value={answeredCount} /> / {totalQuestions}
                </span>
              </div>

              {/* 10-Stage Mission Stepper Pips */}
              <div className="pretest-pips" role="navigation" aria-label="เลือกข้อคำถาม Pre-Test">
                {PRETEST_QUESTIONS.map((q, idx) => {
                  const chosen = answers[q.id];
                  const isCurrent = idx === currentIdx;
                  return (
                    <button
                      key={q.id}
                      type="button"
                      onClick={() => setCurrentIdx(idx)}
                      aria-label={`ข้อที่ ${idx + 1}${chosen ? ` เลือกแล้ว (${chosen})` : ''}`}
                      aria-current={isCurrent ? 'step' : undefined}
                      className={`pretest-pip font-mono ${
                        isCurrent ? 'is-current' : chosen ? 'is-answered' : ''
                      }`}
                    >
                      <span>{idx + 1}</span>
                      {chosen && <span className="pretest-pip-choice" aria-hidden="true">{chosen}</span>}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="pretest-q-meta">
              <span className="pretest-q-badge font-mono">
                ข้อที่ {currentIdx + 1} จาก {totalQuestions}
              </span>
              <span className="pretest-q-code font-mono">CHF-PRE-{question.id}</span>
            </div>

            <div key={question.id} className="pretest-q-body">
              <h3 className="pretest-q-title">{question.question}</h3>

              <div className="pretest-choices">
                {question.options.map((opt, optIdx) => {
                  const isSelected = answers[question.id] === opt.key;
                  return (
                    <button
                      key={opt.key}
                      type="button"
                      aria-pressed={isSelected}
                      onClick={() => handleSelectOption(opt.key)}
                      className={`pretest-choice ${isSelected ? 'is-selected' : ''}`}
                    >
                      <span
                        className={`pretest-choice-key pretest-choice-key--${optIdx % 4}`}
                      >
                        {opt.key}
                      </span>
                      <span className="pretest-choice-text">
                        {' '}
                        {opt.text}
                      </span>
                      {isSelected && (
                        <span className="pretest-choice-check" aria-hidden="true">
                          <Check size={12} strokeWidth={3} />
                          <span>เลือกแล้ว</span>
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="pretest-footer">
              <button
                type="button"
                onClick={handlePrev}
                disabled={currentIdx === 0}
                className="pretest-btn pretest-btn--prev"
              >
                <ChevronLeft size={18} aria-hidden="true" />
                <span>ข้อก่อนหน้า</span>
              </button>

              {currentIdx < totalQuestions - 1 ? (
                <button
                  type="button"
                  onClick={handleNext}
                  className="pretest-btn pretest-btn--next"
                >
                  <span>ข้อถัดไป</span>
                  <ChevronRight size={18} aria-hidden="true" />
                </button>
              ) : (
                <button
                  type="button"
                  onClick={handleSubmit}
                  disabled={!isAllAnswered}
                  className="pretest-btn pretest-btn--submit"
                >
                  <Send size={17} aria-hidden="true" />
                  <span>ส่งแบบทดสอบ & ไปต่อ</span>
                </button>
              )}
            </div>

            {!isAllAnswered && currentIdx === totalQuestions - 1 && (
              <div className="pretest-missing-hint" role="status">
                <AlertCircle size={15} aria-hidden="true" />
                <span>กรุณาตอบคำถามให้ครบทั้ง 10 ข้อก่อนกดยืนยันส่งแบบทดสอบ</span>
                {firstUnansweredIdx >= 0 && (
                  <button
                    type="button"
                    className="pretest-jump-btn"
                    onClick={() => setCurrentIdx(firstUnansweredIdx)}
                  >
                    ไปข้อที่ยังไม่ได้ตอบ (ข้อ {firstUnansweredIdx + 1})
                  </button>
                )}
              </div>
            )}
          </div>
        </div>
      </div>
    </section>
  );
};
