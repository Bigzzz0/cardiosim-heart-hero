import React, { useState } from 'react';
import { DocumentArt } from '../ui/DocumentArt';
import { POSTTEST_QUESTIONS } from '../../data/postTestData';
import { ChevronRight, ChevronLeft, HelpCircle, Send } from 'lucide-react';
import { clinicalAudio } from '../../services/clinicalAudioEngine';
import { AnimatedCounter } from '../ui/AnimatedCounter';
import confetti from 'canvas-confetti';

interface Stage14PostTestProps {
  onComplete: (score: number, answers: Record<number, string>) => void;
  initialAnswers?: Record<number, string>;
  onDraftChange?: (answers: Record<number, string>) => void;
}

export const Stage14PostTest: React.FC<Stage14PostTestProps> = ({
  onComplete,
  initialAnswers,
  onDraftChange,
}) => {
  const [currentIdx, setCurrentIdx] = useState(0);
  const [answers, setAnswers] = useState<Record<number, string>>(() => ({
    ...(initialAnswers ?? {}),
  }));

  const question = POSTTEST_QUESTIONS[currentIdx];
  const totalQuestions = POSTTEST_QUESTIONS.length;
  const answeredCount = Object.keys(answers).length;

  const handleSelectOption = (key: string) => {
    clinicalAudio.playHeartBeep(880, 0.05);
    setAnswers(prev => {
      const next = {
        ...prev,
        [question.id]: key
      };
      onDraftChange?.(next);
      return next;
    });
  };

  const handleNext = () => {
    if (currentIdx < totalQuestions - 1) {
      clinicalAudio.playHeartBeep(760, 0.04);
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
    let score = 0;
    POSTTEST_QUESTIONS.forEach(q => {
      if (answers[q.id] === q.correctAnswer) {
        score++;
      }
    });

    clinicalAudio.playSuccessChime();
    onComplete(score, answers);
  };

  return (
    <div className="supplied-quiz max-w-4xl mx-auto p-3 py-3">
      {/* Top Game Briefing Banner */}
      <div className="quiz-banner p-4 mb-3">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-4">
            <div className="shrink-0">
              <DocumentArt />
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <span className="inline-block text-xs font-extrabold text-[#216c99] bg-[#e0f1fc] border border-[#9bd5ee] px-3 py-0.5 rounded-full">
                  ด่านสรุป · ประเมินผลหลังปฏิบัติการ
                </span>
                <span className="text-xs font-mono text-[#a92768] font-extrabold bg-[#fff0f7] border border-[#e79bc1] px-2.5 py-0.5 rounded-full">
                  ความคืบหน้า 95%
                </span>
              </div>
              <h2 className="text-xl sm:text-2xl font-extrabold text-[#173d5c] mt-1.5">
                Post-Test (แบบทดสอบหลังเรียน 10 ข้อ)
              </h2>
              <p className="text-xs sm:text-sm text-[#4a6c85] mt-0.5">
                ประเมินความรู้และความพร้อมในการปฏิบัติการพยาบาลผู้ป่วยโรคหัวใจหลังจบการจำลองสถานการณ์
              </p>
            </div>
          </div>

          <div className="flex items-center gap-3 self-end sm:self-center bg-[#edf7fc] border-2 border-[#9bd5ee] px-4 py-2 rounded-2xl">
            <div className="text-right">
              <div className="text-[11px] text-[#4a6c85] font-bold">ความคืบหน้า</div>
              <div className="text-base font-extrabold font-mono text-[#173d5c]">
                <AnimatedCounter value={answeredCount} /> / {totalQuestions}
              </div>
            </div>
            <div className="w-10 h-10 rounded-full border-[3px] border-[#9bd5ee] bg-[#fffdf5] flex items-center justify-center font-extrabold text-xs text-[#216c99] font-mono">
              {Math.round((answeredCount / totalQuestions) * 100)}%
            </div>
          </div>
        </div>

        {/* Question Palette Pips */}
        <div className="flex items-center gap-1.5 mt-2.5 pt-2.5 border-t border-[#d7e8f2] overflow-x-auto pb-1">
          {POSTTEST_QUESTIONS.map((q, idx) => {
            const isAnswered = answers[q.id] !== undefined;
            const isCurrent = idx === currentIdx;
            return (
              <button
                key={q.id}
                type="button"
                onClick={() => setCurrentIdx(idx)}
                className={`min-w-[44px] h-11 rounded-xl text-xs font-mono font-extrabold transition-all shrink-0 border-2 ${
                  isCurrent
                    ? 'bg-[#e63e88] text-white border-[#3f4b53] shadow-[0_2px_0_#9f1f59] scale-105'
                    : isAnswered
                    ? 'bg-[#d8f1e5] text-[#236246] border-[#7eb79c]'
                    : 'bg-[#f4f9fc] text-[#4c6f88] border-[#bfd7e5] hover:bg-white'
                }`}
              >
                {q.id}
              </button>
            );
          })}
        </div>
      </div>

      {/* Main Clipboard Question Card */}
      <div className="quiz-paper p-4 sm:p-5 mt-3">
        <div className="flex items-center justify-between gap-2 mb-3 pb-2 border-b border-[#d9e8f1]">
          <span className="text-xs font-mono font-extrabold text-[#173d5c] bg-[#e0f1fc] border border-[#9bd5ee] px-3 py-1 rounded-full">
            ข้อที่ {currentIdx + 1} จาก {totalQuestions}
          </span>
          <span className="text-xs text-[#64849a] font-mono font-bold">CHF-POST-{question.id}</span>
        </div>

        <h3 className="text-base sm:text-lg font-extrabold text-[#173d5c] leading-snug mb-3.5">
          {question.question}
        </h3>

        {/* Options */}
        <div className="space-y-2 mb-4">
          {question.options.map(opt => {
            const isSelected = answers[question.id] === opt.key;
            return (
              <button
                key={opt.key}
                type="button"
                aria-pressed={isSelected}
                onClick={() => handleSelectOption(opt.key)}
                className={`quiz-choice-btn w-full text-left p-3 flex items-center gap-3.5 ${
                  isSelected ? 'is-selected' : ''
                }`}
              >
                <div
                  className={`w-8 h-8 rounded-xl font-extrabold text-xs flex items-center justify-center shrink-0 border-2 transition-colors ${
                    isSelected
                      ? 'bg-[#216c99] text-white border-[#154b6e]'
                      : 'bg-white text-[#3b617a] border-[#bad3e3]'
                  }`}
                >
                  {opt.key}
                </div>
                <div className="text-sm sm:text-base leading-relaxed flex-1 font-semibold">
                  {opt.text}
                </div>
              </button>
            );
          })}
        </div>

        {/* Navigation Buttons */}
        <div className="flex items-center justify-between pt-4 border-t border-[#d9e8f1]">
          <button
            type="button"
            onClick={handlePrev}
            disabled={currentIdx === 0}
            className="game-action-btn game-action-btn--secondary"
          >
            <ChevronLeft className="w-4 h-4" />
            <span>ข้อก่อนหน้า</span>
          </button>

          {currentIdx < totalQuestions - 1 ? (
            <button
              type="button"
              onClick={handleNext}
              className="game-action-btn game-action-btn--primary"
            >
              <span>ข้อถัดไป</span>
              <ChevronRight className="w-4 h-4" />
            </button>
          ) : (
            <button
              type="button"
              onClick={handleSubmit}
              disabled={answeredCount < totalQuestions}
              className="game-action-btn game-action-btn--success"
            >
              <Send className="w-4 h-4" />
              <span>ส่งแบบทดสอบ & ดูผลลัพธ์</span>
            </button>
          )}
        </div>

        {answeredCount < totalQuestions && currentIdx === totalQuestions - 1 && (
          <p className="text-center text-xs text-[#9c5a18] mt-3 flex items-center justify-center gap-1.5 font-bold">
            <HelpCircle className="w-4 h-4" />
            กรุณาตอบคำถามให้ครบทั้ง 10 ข้อก่อนกดยืนยันส่งแบบทดสอบ
          </p>
        )}
      </div>
    </div>
  );
};
