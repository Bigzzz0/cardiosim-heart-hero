import React, { useState } from 'react';
import { GameTelemetry } from '../../types/game';
import { exportTelemetryToCSV, exportTelemetryToJSON } from '../../services/researchExporter';
import {
  ALL_SURVEY_ITEMS,
  SURVEY_DOMAINS,
  SURVEY_INSTRUCTION,
  SURVEY_SCALE_OPTIONS,
  SURVEY_SUBTITLE,
  SURVEY_TITLE,
  computeSurveySummary,
} from '../../data/surveyData';
import {
  Download,
  FileSpreadsheet,
  Send,
  CheckCircle2,
  RotateCcw,
  MessageSquare,
  AlertCircle,
} from 'lucide-react';
import { clinicalAudio } from '../../services/clinicalAudioEngine';
import { AnimatedNurse2 } from '../../game/components/AnimatedNurse2';
import { ASSETS } from '../../constants/assets';
import '../ui/supplied-documents.css';

interface Stage16SurveyProps {
  telemetry: GameTelemetry;
  onRestart: () => void;
  onSubmitSurvey?: (updatedTelemetry: GameTelemetry) => Promise<void> | void;
  onDraftChange?: (surveyScores: Record<string, number>, feedbackText: string) => void;
}

export const Stage16Survey: React.FC<Stage16SurveyProps> = ({
  telemetry,
  onRestart,
  onSubmitSurvey,
  onDraftChange,
}) => {
  const [ratings, setRatings] = useState<Record<string, number>>(() => ({
    ...telemetry.surveyScores,
  }));
  const [feedback, setFeedback] = useState(telemetry.feedbackText || '');
  const [isSubmitted, setIsSubmitted] = useState(false);
  const [showValidationError, setShowValidationError] = useState(false);
  const [submittedAt, setSubmittedAt] = useState<string | undefined>(telemetry.completedAt);

  const summary = computeSurveySummary(ratings);
  const isComplete = summary.answeredCount === summary.totalItems;

  const buildCurrentTelemetry = (): GameTelemetry => ({
    ...telemetry,
    surveyScores: ratings,
    feedbackText: feedback,
    completedAt: submittedAt || new Date().toISOString(),
  });

  const handleSetRating = (id: string, score: number) => {
    clinicalAudio.playHeartBeep(880, 0.04);
    setRatings((prev) => {
      const next = {
        ...prev,
        [id]: score,
      };
      onDraftChange?.(next, feedback);
      return next;
    });
    if (isSubmitted) {
      setIsSubmitted(false);
    }
  };

  const handleExportCSV = () => {
    exportTelemetryToCSV(buildCurrentTelemetry());
  };

  const handleExportJSON = () => {
    exportTelemetryToJSON(buildCurrentTelemetry());
  };

  const handleSubmitSurvey = (e: React.FormEvent) => {
    e.preventDefault();
    if (!isComplete) {
      setShowValidationError(true);
      return;
    }
    setShowValidationError(false);
    const nowIso = new Date().toISOString();
    setSubmittedAt(nowIso);
    clinicalAudio.playSuccessChime();
    setIsSubmitted(true);
    void onSubmitSurvey?.({
      ...telemetry,
      surveyScores: ratings,
      feedbackText: feedback,
      completedAt: nowIso,
    });
  };

  const remainingCount = summary.totalItems - summary.answeredCount;

  return (
    <div className="relative min-h-full">
      <div
        className="pointer-events-none fixed inset-0 -z-10 opacity-20 bg-cover bg-center"
        style={{ backgroundImage: `url("${ASSETS.ui.loginBackdrop}")` }}
        aria-hidden="true"
      />
    <div className="supplied-quiz max-w-4xl mx-auto p-4 py-6">
      {/* Thank you & Research Export Banner */}
      <div className="quiz-banner p-6 sm:p-8 mb-6 text-center">
        <div className="w-24 h-24 rounded-full bg-gradient-to-b from-[#eef9ff] to-[#cdebfb] border-2 border-[#3f4b53] flex items-end justify-center mx-auto mb-3.5 overflow-hidden shadow-[0_4px_0_#79adc9]">
          <AnimatedNurse2
            framing="bust"
            mood={isSubmitted ? 'celebrate' : 'calm'}
            speaking={isSubmitted}
            className="w-24 h-24"
          />
        </div>
        <h2 className="text-2xl sm:text-3xl font-extrabold text-[#173d5c]">
          ขอบคุณที่ร่วมภารกิจ CardioSim!
        </h2>
        <p className="text-xs sm:text-sm text-[#4b6c84] max-w-md mx-auto mt-2 leading-relaxed">
          หวังว่าผู้เรียนทุกคนจะได้รับประสบการณ์และความมั่นใจจากการฝึกดูแลผู้ป่วยโรคหัวใจในสถานการณ์จำลองนี้
        </p>

        {/* Research Export Zone */}
        <div className="flex flex-wrap items-center justify-center gap-3 mt-6">
          <button
            type="button"
            onClick={handleExportCSV}
            className="game-action-btn game-action-btn--primary"
          >
            <FileSpreadsheet className="w-4 h-4" />
            <span>ดาวน์โหลดข้อมูลวิจัย (SPSS .CSV)</span>
          </button>

          <button
            type="button"
            onClick={handleExportJSON}
            className="game-action-btn game-action-btn--secondary"
          >
            <Download className="w-4 h-4" />
            <span>ดาวน์โหลด Raw Data (.JSON)</span>
          </button>
        </div>
      </div>

      {/* Satisfaction Survey Clipboard */}
      <div className="quiz-paper p-6 sm:p-8 mt-4 mb-8">
        <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-3 mb-5 pb-4 border-b border-[#d9e8f1]">
          <div className="flex items-start gap-2.5">
            <MessageSquare className="w-5 h-5 text-[#216c99] mt-0.5 shrink-0" />
            <div>
              <h3 className="text-base sm:text-lg font-extrabold text-[#173d5c]">{SURVEY_TITLE}</h3>
              <p className="text-xs text-[#4a6c85] font-semibold mt-0.5">{SURVEY_SUBTITLE}</p>
            </div>
          </div>
          <span
            className={`inline-flex items-center px-3 py-1 rounded-full text-xs font-extrabold shrink-0 border ${
              isComplete
                ? 'bg-[#e5f5ec] text-[#1f6c4a] border-[#7eb79c]'
                : 'bg-[#e0f1fc] text-[#216c99] border-[#9bd5ee]'
            }`}
          >
            ตอบแล้ว {summary.answeredCount} / {ALL_SURVEY_ITEMS.length} ข้อ
          </span>
        </div>

        {/* Instruction & 5-level Likert Scale Key */}
        <div className="mb-6 p-4 rounded-2xl bg-[#f1f8fd] border-2 border-[#b6d4e5]">
          <p className="text-xs sm:text-sm text-[#173d5c] leading-relaxed mb-3">
            <span className="font-extrabold">คำชี้แจง :</span> {SURVEY_INSTRUCTION}
          </p>
          <div className="grid grid-cols-1 sm:grid-cols-5 gap-2 text-xs">
            {SURVEY_SCALE_OPTIONS.map((opt) => (
              <div
                key={opt.score}
                className="flex sm:flex-col items-center sm:items-start gap-2 sm:gap-0.5 px-2.5 py-1.5 rounded-xl bg-[#fffdf5] border border-[#b6d4e5]"
              >
                <span className="font-mono font-extrabold text-[#216c99]">{opt.score} หมายถึง</span>
                <span className="text-[#4a6c85] font-medium">{opt.label}</span>
              </div>
            ))}
          </div>
        </div>

        <form onSubmit={handleSubmitSurvey} className="space-y-7">
          {SURVEY_DOMAINS.map((domain) => (
            <div key={domain.id} className="space-y-3">
              <div className="px-4 py-2.5 rounded-xl bg-[#dff1fc] border-2 border-[#8fb7d4] text-[#173d5c] font-extrabold text-xs sm:text-sm">
                {domain.title}
              </div>

              <div className="space-y-3">
                {domain.items.map((item) => {
                  const currentScore = ratings[item.id];
                  const isMissing = showValidationError && currentScore === undefined;
                  return (
                    <div
                      key={item.id}
                      className={`p-4 rounded-2xl border-2 transition-colors ${
                        isMissing
                          ? 'bg-[#fff0eb] border-[#de8a78]'
                          : 'bg-[#f7fbfe] border-[#c4dce9]'
                      }`}
                    >
                      <p className="text-xs sm:text-sm text-[#173d5c] mb-3 font-bold leading-relaxed">
                        {item.text}
                      </p>
                      <div className="grid grid-cols-5 gap-1.5 sm:gap-2 max-w-lg">
                        {SURVEY_SCALE_OPTIONS.map((opt) => {
                          const isSelected = currentScore === opt.score;
                          return (
                            <button
                              key={opt.score}
                              type="button"
                              onClick={() => handleSetRating(item.id, opt.score)}
                              aria-pressed={isSelected}
                              className={`min-h-[48px] py-2 px-1 sm:px-1.5 rounded-xl transition-all border-2 flex flex-col items-center justify-center gap-0.5 ${
                                isSelected
                                  ? 'bg-[#216c99] text-white border-[#154b6e] shadow-[0_2px_0_#154b6e]'
                                  : 'bg-[#fffdf5] text-[#2e5975] border-[#b6d4e5] shadow-[0_2px_0_#c6dce8] hover:border-[#6ea9cf]'
                              }`}
                            >
                              <span className="font-extrabold font-mono text-sm leading-none">
                                {opt.score}
                              </span>
                              <span
                                className={`text-[10px] leading-tight text-center ${
                                  isSelected ? 'text-[#e0f1fc]' : 'text-[#5b7b91]'
                                }`}
                              >
                                {opt.shortLabel}
                              </span>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          ))}

          <div>
            <label className="block text-xs font-extrabold text-[#173d5c] mb-1.5">
              ข้อเสนอแนะเพิ่มเติมเพื่อการพัฒนานวัตกรรม CardioSim ในอนาคต (ถ้ามี)
            </label>
            <textarea
              rows={3}
              value={feedback}
              onChange={(e) => {
                const next = e.target.value;
                setFeedback(next);
                onDraftChange?.(ratings, next);
              }}
              placeholder="แสดงความคิดเห็นหรือข้อเสนอแนะ..."
              className="w-full bg-[#fffdf8] border-2 border-[#8eb6cf] rounded-2xl p-3.5 text-xs sm:text-sm text-[#173d5c] focus:ring-2 focus:ring-[#56b1e3] focus:bg-white focus:outline-none"
            />
          </div>

          {showValidationError && !isComplete && (
            <div className="p-3.5 rounded-2xl bg-[#fff0eb] border-2 border-[#de8a78] text-[#963b2a] text-xs flex items-center gap-2 font-bold">
              <AlertCircle className="w-4 h-4 text-[#c24d38] shrink-0" />
              <span>
                กรุณาประเมินให้ครบทั้ง {summary.totalItems} ข้อก่อนส่งแบบประเมิน (ยังขาดอีก {remainingCount} ข้อ)
              </span>
            </div>
          )}

          <div className="flex flex-col-reverse sm:flex-row sm:items-center sm:justify-between gap-3 pt-4 border-t border-[#d9e8f1]">
            <button
              type="button"
              onClick={onRestart}
              className="game-action-btn game-action-btn--secondary"
            >
              <RotateCcw className="w-4 h-4" />
              <span>เริ่มเล่นใหม่ตั้งแต่ต้น (Restart)</span>
            </button>

            <button
              type="submit"
              disabled={isSubmitted}
              className="game-action-btn game-action-btn--success"
            >
              {isSubmitted ? <CheckCircle2 className="w-4 h-4" /> : <Send className="w-4 h-4" />}
              <span>{isSubmitted ? 'ส่งแบบประเมินเรียบร้อย' : 'ส่งแบบประเมิน'}</span>
            </button>
          </div>
        </form>

        {isSubmitted && (
          <div className="mt-4 p-4 rounded-2xl bg-[#e5f5ec] border-2 border-[#7eb79c] text-[#1f5238] text-xs space-y-2">
            <div className="flex items-center gap-2 font-extrabold">
              <CheckCircle2 className="w-4 h-4 text-[#1f6c4a] shrink-0" />
              <span>
                บันทึกแบบประเมินเรียบร้อยแล้ว (ค่าเฉลี่ยรวม {summary.overallMean?.toFixed(2)} / 5.00)
                — กดปุ่ม &quot;ดาวน์โหลดข้อมูลวิจัย (SPSS .CSV)&quot; ด้านบนเพื่อนำผลไปวิเคราะห์สถิติได้ทันที
              </span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 pt-1 text-[11px] text-[#1f5238]">
              <div className="bg-[#fffdf5] rounded-xl px-3 py-1.5 border border-[#7eb79c]">
                ด้านที่ 1 (ความชัดเจน): <span className="font-mono font-extrabold">{summary.domainMeans.domain1?.toFixed(2)}</span>
              </div>
              <div className="bg-[#fffdf5] rounded-xl px-3 py-1.5 border border-[#7eb79c]">
                ด้านที่ 2 (ลดความกังวล): <span className="font-mono font-extrabold">{summary.domainMeans.domain2?.toFixed(2)}</span>
              </div>
              <div className="bg-[#fffdf5] rounded-xl px-3 py-1.5 border border-[#7eb79c]">
                ด้านที่ 3 (พึงพอใจรวม): <span className="font-mono font-extrabold">{summary.domainMeans.domain3?.toFixed(2)}</span>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
    </div>
  );
};
