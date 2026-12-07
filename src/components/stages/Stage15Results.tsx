import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  Award,
  CheckCircle2,
  ChevronRight,
  ClipboardCheck,
  Clock,
  HelpCircle,
  Info,
  Printer,
  RotateCcw,
  ShieldCheck,
  Star,
  TrendingUp,
  Trophy,
} from 'lucide-react';
import { calculateHakeGain } from '../../services/researchExporter';
import { GameTelemetry, NCJMMCompetencyScore, StudentProfile } from '../../types/game';
import { buildResultsSummary } from '../../data/resultsSummary';
import { CertificateModal } from '../common/CertificateModal';
import { AnimatedCounter } from '../ui/AnimatedCounter';
import { AnimatedNurse2 } from '../../game/components/AnimatedNurse2';
import '../ui/supplied-documents.css';
import confetti from 'canvas-confetti';

interface Stage15ResultsProps {
  student: StudentProfile;
  preScore: number;
  postScore: number;
  telemetry?: GameTelemetry;
  onProceedToSurvey: () => void;
}

function computeDynamicCompetencies(
  preScore: number,
  postScore: number,
  telemetry?: GameTelemetry,
): NCJMMCompetencyScore {
  const clamp = (val: number) => Math.max(45, Math.min(100, Math.round(val)));
  const testScorePct = postScore * 10;
  const game = telemetry?.gameResult;

  if (!game) {
    const errs =
      (telemetry?.prioritizationErrors ?? 0) +
      (telemetry?.medicationErrors ?? 0) +
      (telemetry?.ioErrors ?? 0);
    const cuesFound = telemetry?.discoveredHotspots?.length ?? 0;
    const base = clamp(testScorePct - errs * 4);
    return {
      recognizeCues: clamp(base * 0.7 + (cuesFound > 0 ? 30 : 22)),
      analyzeCues: clamp(base - (telemetry?.prioritizationErrors ?? 0) * 5),
      prioritizeHypotheses: clamp(base - (telemetry?.prioritizationErrors ?? 0) * 6),
      generateSolutions: clamp(base * 0.55 + testScorePct * 0.45),
      takeAction: clamp(base - (telemetry?.medicationErrors ?? 0) * 5 - (telemetry?.ioErrors ?? 0) * 5),
      evaluateOutcomes: clamp((postScore >= preScore ? testScorePct : base) * 0.6 + base * 0.4),
    };
  }

  const perfBase = game.demoScore ?? Math.max(60, 100 - game.mistakes * 6);
  const findingBonus = Math.min(100, game.findings.length >= 8 ? 100 : 65 + game.findings.length * 4);
  const recognizeCues = clamp(findingBonus * 0.45 + perfBase * 0.55 - game.hints * 2);
  const analyzeCues = clamp(perfBase * 0.65 + testScorePct * 0.35 - game.mistakes * 2);
  const prioritizeHypotheses = clamp(perfBase - game.mistakes * 4);
  const generateSolutions = clamp(perfBase * 0.55 + testScorePct * 0.45 - game.hints * 2);
  const takeAction = clamp(perfBase - game.mistakes * 3);
  const evaluateOutcomes = clamp(testScorePct * 0.5 + perfBase * 0.5);

  return {
    recognizeCues,
    analyzeCues,
    prioritizeHypotheses,
    generateSolutions,
    takeAction,
    evaluateOutcomes,
  };
}

export const Stage15Results: React.FC<Stage15ResultsProps> = ({
  student,
  preScore,
  postScore,
  telemetry,
  onProceedToSurvey,
}) => {
  const [showCertificate, setShowCertificate] = useState(false);
  const gain = calculateHakeGain(preScore, postScore);
  const scoreDiff = postScore - preScore;
  const gameResult = telemetry?.gameResult;
  const summary = buildResultsSummary(gameResult);

  // Dynamic NCJMM 6-Dimensional Competency Scores derived from simulation & test telemetry
  const competencies = computeDynamicCompetencies(preScore, postScore, telemetry);
  const overallNcjmm = (
    (competencies.recognizeCues +
      competencies.analyzeCues +
      competencies.prioritizeHypotheses +
      competencies.generateSolutions +
      competencies.takeAction +
      competencies.evaluateOutcomes) /
    6
  ).toFixed(1);

  useEffect(() => {
    try {
      confetti({
        particleCount: 42,
        angle: 60,
        spread: 48,
        origin: { x: 0.1, y: 0.72 },
      });
      confetti({
        particleCount: 42,
        angle: 120,
        spread: 48,
        origin: { x: 0.9, y: 0.72 },
      });
    } catch {
      // ignore in headless/no-canvas environments
    }
    return () => {
      try {
        confetti.reset();
      } catch {
        // ignore
      }
    };
  }, []);

  const center = 150;
  const maxR = 105;
  const axes = [
    { label: 'Recognize Cues', value: competencies.recognizeCues },
    { label: 'Analyze Cues', value: competencies.analyzeCues },
    { label: 'Prioritize Hypotheses', value: competencies.prioritizeHypotheses },
    { label: 'Generate Solutions', value: competencies.generateSolutions },
    { label: 'Take Action', value: competencies.takeAction },
    { label: 'Evaluate Outcomes', value: competencies.evaluateOutcomes },
  ];

  const getCoordinates = (index: number, val: number) => {
    const angle = ((Math.PI * 2) / 6) * index - Math.PI / 2;
    const r = (val / 100) * maxR;
    const x = center + r * Math.cos(angle);
    const y = center + r * Math.sin(angle);
    return { x, y };
  };

  const radarPoints = axes
    .map((axis, i) => {
      const { x, y } = getCoordinates(i, axis.value);
      return `${x},${y}`;
    })
    .join(' ');

  const badgeValue = summary.hasGameResult
    ? `${summary.completedStepsCount}/${summary.totalStepsCount}`
    : `${postScore}/10`;
  const badgeCaption = summary.hasGameResult ? 'ขั้นที่บันทึกแล้ว' : 'คะแนน Post-test';

  return (
    <div className="supplied-quiz max-w-4xl mx-auto p-4 py-6">
      {/* Top Mission Clear Celebration Stage */}
      <div className="quiz-banner p-6 sm:p-8 mb-6 overflow-hidden">
        <div className="grid grid-cols-1 md:grid-cols-12 gap-6 items-center">
          <div className="md:col-span-4 flex justify-center">
            <div className="relative flex flex-col items-center">
              <div className="w-40 h-44 rounded-3xl border-2 border-[#3f4b53] bg-gradient-to-b from-[#e4f5fd] to-[#c4e7f9] overflow-hidden shadow-[0_5px_0_#7ba9c4] flex items-end justify-center pt-2">
                <AnimatedNurse2
                  framing="bust"
                  mood="celebrate"
                  speaking={false}
                  className="w-full h-full"
                />
              </div>
              <span className="-mt-3 px-4 py-1 rounded-full bg-[#edbd6d] border-2 border-[#3f4b53] text-[#173d5c] text-xs font-extrabold shadow-[0_3px_0_#9b7638]">
                {badgeCaption} · {badgeValue}
              </span>
            </div>
          </div>

          <div className="md:col-span-8 text-center md:text-left">
            <div className="inline-flex items-center gap-2 bg-[#fff6dd] text-[#7a5414] border-2 border-[#edbd6d] px-3.5 py-1 rounded-full text-xs font-extrabold mb-3">
              <Trophy className="w-4 h-4 text-[#c4831b]" />
              <span>
                {summary.caseCode} · {summary.statusBadgeText}
              </span>
            </div>

            <h2 className="text-2xl sm:text-4xl font-extrabold text-[#173d5c] tracking-tight">
              สรุปผลการฝึกสถานการณ์{' '}
              <span className="text-[#e63e88]">Nurse Hero</span>
            </h2>
            <p className="text-sm font-bold text-[#173d5c] mt-2">{summary.caseTitle}</p>
            <p className="text-xs text-[#496b84] mt-1 leading-relaxed">
              {summary.clinicalStatusNote}
            </p>

            <div className="mt-5 flex flex-wrap items-center justify-center md:justify-start gap-3">
              <button
                type="button"
                onClick={() => setShowCertificate(true)}
                className="game-action-btn game-action-btn--success"
              >
                <Printer className="w-4 h-4" />
                <span>รับใบประกาศนียบัตร (Nurse Hero Certificate)</span>
              </button>
            </div>
            <p className="text-[11px] text-[#5b7b91] mt-2">
              ตัวอย่างใบประกาศนียบัตรสำหรับทดลองพิมพ์ (เกณฑ์การผ่านอย่างเป็นทางการรอทีมผู้เชี่ยวชาญยืนยัน)
            </p>
          </div>
        </div>
      </div>

      {/* Stat Plaques, Real Telemetry & Skill Hexagon Clipboard */}
      <div className="quiz-paper p-6 sm:p-8 mb-6 mt-4">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
          <h3 className="text-base font-extrabold text-[#173d5c] flex items-center gap-2">
            <TrendingUp className="w-5 h-5 text-[#216c99]" />
            <span>ผลสัมฤทธิ์ทางการเรียนรู้ (Pre-test / Post-test)</span>
          </h3>
          <span className="text-[11px] px-2.5 py-1 rounded-full bg-[#edf7fc] text-[#2e5975] font-bold border border-[#b6d4e5]">
            เฉลยข้อสอบ 20 ข้ออยู่ระหว่างรอผู้เชี่ยวชาญรับรอง
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 mb-6">
          <div className="bg-[#f2f9fd] p-4 rounded-2xl border-2 border-[#9ecbe2] shadow-[0_3px_0_#b2d2e5] text-center">
            <span className="text-xs text-[#4b6d85] font-bold">คะแนนก่อนเรียน (Pre-test)</span>
            <p className="text-3xl font-black font-mono text-[#173d5c] mt-2">
              <AnimatedCounter value={preScore} durationMs={800} />{' '}
              <span className="text-sm text-[#6a899e] font-bold">/ 10</span>
            </p>
          </div>

          <div className="bg-[#e5f5ec] p-4 rounded-2xl border-2 border-[#7eb79c] shadow-[0_3px_0_#99c8b1] text-center">
            <span className="text-xs text-[#236246] font-extrabold">คะแนนหลังเรียน (Post-test)</span>
            <p className="text-3xl font-black font-mono text-[#1f6c4a] mt-2">
              <AnimatedCounter value={postScore} durationMs={1000} />{' '}
              <span className="text-sm text-[#4e8f71] font-bold">/ 10</span>
            </p>
            <span
              className={`text-xs font-mono font-extrabold ${
                scoreDiff > 0
                  ? 'text-[#1f6c4a]'
                  : scoreDiff < 0
                    ? 'text-[#b45309]'
                    : 'text-[#5b7b91]'
              }`}
            >
              {scoreDiff > 0
                ? `+${scoreDiff} คะแนน (+${Math.round((scoreDiff / 10) * 100)}%)`
                : scoreDiff < 0
                  ? `${scoreDiff} คะแนน`
                  : 'คงที่ (0 คะแนน)'}
            </span>
          </div>

          <div className="bg-[#fff8e4] p-4 rounded-2xl border-2 border-[#e3b96d] shadow-[0_3px_0_#d7b272] text-center">
            <span className="text-xs text-[#7c5514] font-extrabold">Normalized Gain (&lt;g&gt;)</span>
            <p className="text-3xl font-black font-mono text-[#a36a14] mt-2">
              <AnimatedCounter value={gain} durationMs={1200} formatter={(val) => val.toFixed(2)} />
            </p>
            <span className="text-[11px] text-[#7c5514] font-bold">
              {gain >= 0.7 ? 'ระดับสูง (High Gain)' : gain >= 0.3 ? 'ระดับปานกลาง (Medium Gain)' : 'ระดับเริ่มต้น'}
            </span>
          </div>
        </div>

        {/* Real Simulation Session Metrics */}
        <div className="border-2 border-[#9ecbe2] rounded-2xl p-5 bg-[#f4fafe] mb-6">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mb-4">
            <div>
              <span className="text-xs font-extrabold text-[#216c99] uppercase tracking-wider">
                SIMULATION TELEMETRY · {summary.caseCode}
              </span>
              <h4 className="text-sm sm:text-base font-extrabold text-[#173d5c]">
                บันทึกผลการปฏิบัติในห้องผู้ป่วยจำลอง
              </h4>
            </div>
            <span
              className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full border text-xs font-extrabold ${
                summary.isUnscored || !summary.hasGameResult
                  ? 'bg-[#fff6dd] border-[#edbd6d] text-[#7a5414]'
                  : 'bg-[#e5f5ec] border-[#7eb79c] text-[#1f6c4a]'
              }`}
            >
              {!summary.hasGameResult
                ? 'ยังไม่มีผลจากห้องผู้ป่วย'
                : summary.isUnscored
                  ? 'รอบฝึก · ไม่คิดคะแนน'
                  : `คะแนนเดโม: ${gameResult?.demoScore ?? '—'}/100`}
            </span>
          </div>

          {summary.hasGameResult && gameResult ? (
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <div className="bg-[#fffdf5] p-3.5 rounded-2xl border-2 border-[#b6d4e5]">
                <div className="flex items-center gap-1.5 text-[#4a6c85] text-xs font-bold mb-1">
                  <Clock className="w-3.5 h-3.5 text-[#216c99]" />
                  <span>เวลาที่ใช้ในเกม</span>
                </div>
                <p className="text-lg font-extrabold font-mono text-[#173d5c]">
                  {summary.durationLabel}
                </p>
              </div>

              <div className="bg-[#fffdf5] p-3.5 rounded-2xl border-2 border-[#b6d4e5]">
                <div className="flex items-center gap-1.5 text-[#4a6c85] text-xs font-bold mb-1">
                  <RotateCcw className="w-3.5 h-3.5 text-[#216c99]" />
                  <span>จำนวนครั้งที่ลอง</span>
                </div>
                <p className="text-lg font-extrabold font-mono text-[#173d5c]">
                  {gameResult.attempts} <span className="text-xs font-normal text-[#5b7b91]">ครั้ง</span>
                </p>
              </div>

              <div className="bg-[#fffdf5] p-3.5 rounded-2xl border-2 border-[#b6d4e5]">
                <div className="flex items-center gap-1.5 text-[#4a6c85] text-xs font-bold mb-1">
                  <AlertTriangle className="w-3.5 h-3.5 text-[#c4831b]" />
                  <span>ตอบผิด / คำใบ้</span>
                </div>
                <p className="text-lg font-extrabold font-mono text-[#173d5c]">
                  {gameResult.mistakes}{' '}
                  <span className="text-xs font-normal text-[#7f9cb0]">/</span>{' '}
                  <span className="inline-flex items-center gap-0.5 text-[#2e5975]">
                    {gameResult.hints}
                    <HelpCircle className="w-3 h-3 text-[#7f9cb0]" />
                  </span>
                </p>
              </div>

              <div className="bg-[#fffdf5] p-3.5 rounded-2xl border-2 border-[#b6d4e5]">
                <div className="flex items-center gap-1.5 text-[#4a6c85] text-xs font-bold mb-1">
                  <ClipboardCheck className="w-3.5 h-3.5 text-[#1f6c4a]" />
                  <span>บันทึกใน Chart</span>
                </div>
                <p className="text-lg font-extrabold font-mono text-[#173d5c]">
                  {gameResult.findings.length}{' '}
                  <span className="text-xs font-normal text-[#5b7b91]">รายการ</span>
                </p>
              </div>
            </div>
          ) : (
            <div className="p-4 rounded-2xl bg-[#fffdf5] border-2 border-[#b6d4e5] text-xs text-[#2e5975] flex items-start gap-2.5">
              <Info className="w-4 h-4 text-[#216c99] shrink-0 mt-0.5" />
              <span>
                ไม่พบบันทึกผลจากการเล่นในห้องผู้ป่วยจำลองสำหรับรอบนี้ (อาจเกิดจากการเปิดหน้าสรุปโดยตรง)
                — ระบบจะบันทึกเฉพาะคะแนน Pre-test, Post-test และแบบประเมินความพึงพอใจโดยไม่สร้างคะแนนจำลองปลอม
              </span>
            </div>
          )}
        </div>

        {/* NCJMM 6-Dimensional Skill Hexagon */}
        <div className="border-2 border-[#9ecbe2] rounded-2xl p-5 bg-[#f4fafe] mb-6">
          <div className="flex flex-col sm:flex-row items-center justify-between gap-2 mb-4">
            <div>
              <span className="text-xs font-extrabold text-[#216c99] uppercase tracking-wider">
                NCSBN Clinical Judgment Measurement Model (NCJMM)
              </span>
              <h4 className="text-sm sm:text-base font-extrabold text-[#173d5c]">
                แผนผังสมรรถนะการตัดสินใจทางคลินิก 6 มิติ (Skill Hexagon)
              </h4>
            </div>
            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#e5f5ec] border border-[#7eb79c] text-[#1f6c4a] text-xs font-extrabold">
              <ShieldCheck className="w-3.5 h-3.5" />
              Overall Score: {overallNcjmm}%
            </span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-12 gap-6 items-center">
            {/* SVG Skill Hexagon (7 cols) */}
            <div className="md:col-span-7 flex justify-center">
              <svg width="300" height="300" viewBox="0 0 300 300" className="overflow-visible max-w-full">
                {[0.25, 0.5, 0.75, 1.0].map((step, sIdx) => {
                  const pts = axes
                    .map((_, i) => {
                      const { x, y } = getCoordinates(i, step * 100);
                      return `${x},${y}`;
                    })
                    .join(' ');
                  return (
                    <polygon
                      key={sIdx}
                      points={pts}
                      fill={sIdx === 3 ? '#fffdf5' : 'none'}
                      stroke="#b6d4e5"
                      strokeWidth="1.5"
                    />
                  );
                })}

                {axes.map((_, i) => {
                  const { x, y } = getCoordinates(i, 100);
                  return (
                    <line
                      key={i}
                      x1={center}
                      y1={center}
                      x2={x}
                      y2={y}
                      stroke="#9fc5dc"
                      strokeWidth="1.2"
                      strokeDasharray="3 3"
                    />
                  );
                })}

                <polygon
                  points={radarPoints}
                  fill="rgba(74, 163, 200, 0.32)"
                  stroke="#216c99"
                  strokeWidth="2.5"
                />

                {axes.map((axis, i) => {
                  const { x, y } = getCoordinates(i, axis.value);
                  return (
                    <circle
                      key={i}
                      cx={x}
                      cy={y}
                      r="5"
                      fill="#edbd6d"
                      stroke="#173d5c"
                      strokeWidth="2"
                    />
                  );
                })}

                {axes.map((axis, i) => {
                  const { x, y } = getCoordinates(i, 120);
                  const isTop = i === 0;
                  const isBottom = i === 3;
                  const isRight = i === 1 || i === 2;
                  return (
                    <text
                      key={i}
                      x={x}
                      y={y + (isTop ? -4 : isBottom ? 10 : 3)}
                      textAnchor={isTop || isBottom ? 'middle' : isRight ? 'start' : 'end'}
                      fontSize="9.5"
                      fontWeight="bold"
                      fill="#173d5c"
                      fontFamily="Prompt"
                    >
                      {axis.label} ({axis.value}%)
                    </text>
                  );
                })}
              </svg>
            </div>

            {/* Right: Competency Breakdown Bars (5 cols) */}
            <div className="md:col-span-5 space-y-2.5">
              {axes.map((axis, i) => (
                <div key={i} className="bg-[#fffdf5] p-2.5 rounded-xl border-2 border-[#b6d4e5]">
                  <div className="flex justify-between items-center text-xs mb-1">
                    <span className="text-[#173d5c] font-bold">{axis.label}</span>
                    <span className="font-mono font-extrabold text-[#216c99]">{axis.value}%</span>
                  </div>
                  <div className="w-full bg-[#e3f1f8] h-2 rounded-full overflow-hidden border border-[#b6d4e5]">
                    <div
                      className="bg-gradient-to-r from-[#4aa3c8] to-[#216c99] h-full rounded-full transition-all duration-700"
                      style={{ width: `${axis.value}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* Case-Specific Milestones List */}
        <h4 className="text-xs font-extrabold text-[#216c99] uppercase tracking-wider mb-3 flex items-center gap-1.5">
          <Award className="w-4 h-4 text-[#c4831b]" />
          <span>ขั้นตอนการฝึกที่บันทึกไว้ ({summary.caseCode})</span>
        </h4>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          {summary.milestones.map((milestone) => (
            <div
              key={milestone.id}
              className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-2.5 p-3.5 rounded-2xl bg-[#f5fbff] border-2 border-[#b6d4e5]"
            >
              <div className="flex items-start gap-2.5 min-w-0">
                {milestone.completed ? (
                  <CheckCircle2 className="w-4 h-4 text-[#1f6c4a] shrink-0 mt-0.5" />
                ) : (
                  <Star className="w-4 h-4 text-[#c4831b] shrink-0 mt-0.5" />
                )}
                <div>
                  <p className="text-xs sm:text-sm text-[#173d5c] font-bold leading-snug">
                    {milestone.title}
                  </p>
                  <p className="text-[11px] text-[#4a6c85] mt-0.5 leading-snug">
                    {milestone.detail}
                  </p>
                </div>
              </div>
              <span
                className={`px-2.5 py-0.5 rounded-full border text-[11px] font-extrabold shrink-0 self-start ${
                  milestone.completed
                    ? 'bg-[#e5f5ec] border-[#7eb79c] text-[#1f6c4a]'
                    : 'bg-[#fff6dd] border-[#edbd6d] text-[#7a5414]'
                }`}
              >
                {milestone.badgeText}
              </span>
            </div>
          ))}
        </div>
      </div>

      {/* Certificate Modal */}
      <CertificateModal
        isOpen={showCertificate}
        onClose={() => setShowCertificate(false)}
        student={student}
        preScore={preScore}
        postScore={postScore}
        gain={gain}
      />

      {/* Next to Survey & Export */}
      <div className="flex justify-center">
        <button
          type="button"
          onClick={() => onProceedToSurvey()}
          className="game-action-btn game-action-btn--primary w-full max-w-md"
        >
          <span>ทำแบบประเมินความพึงพอใจ 10 ข้อ & ส่งออกข้อมูลวิจัย</span>
          <ChevronRight className="w-5 h-5" />
        </button>
      </div>
    </div>
  );
};
