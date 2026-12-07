import React, { useState } from 'react';
import {
  Cloud,
  CloudOff,
  Database,
  Heart,
  LogOut,
  RotateCcw,
  UserCheck,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { clinicalAudio } from '../../services/clinicalAudioEngine';
import { GameStage, StudentProfile } from '../../types/game';

export type CloudSyncStatus = 'idle' | 'saving' | 'saved' | 'error';

interface HeaderProps {
  currentStage: GameStage;
  progressPercent: number;
  student: StudentProfile;
  onResetToLanding: () => void;
  cloudSyncStatus?: CloudSyncStatus;
  onOpenAdminExport?: () => void;
  onSignOut?: () => void;
}

const STAGE_STEPS: { stage: GameStage; label: string }[] = [
  { stage: 'PRETEST', label: 'Pre-Test' },
  { stage: 'LEARNING_HUB', label: 'คลังความรู้' },
  { stage: 'SCENARIO_SELECT', label: 'เลือกเคส' },
  { stage: 'POSTTEST', label: 'Post-Test' },
  { stage: 'RESULTS_DASHBOARD', label: 'สรุปผล' },
  { stage: 'SURVEY', label: 'แบบประเมิน' },
];

export const Header: React.FC<HeaderProps> = ({
  currentStage,
  progressPercent,
  student,
  onResetToLanding,
  cloudSyncStatus,
  onOpenAdminExport,
  onSignOut,
}) => {
  const [isMuted, setIsMuted] = useState(clinicalAudio.getIsMuted());
  const [volume, setVolumeState] = useState(clinicalAudio.getVolume());
  const [showVolumePopup, setShowVolumePopup] = useState(false);

  const handleToggleSound = () => {
    const muted = clinicalAudio.toggleMute();
    setIsMuted(muted);
  };

  const handleVolumeChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const newVol = parseFloat(e.target.value);
    setVolumeState(newVol);
    clinicalAudio.setVolume(newVol);
    if (isMuted && newVol > 0) {
      clinicalAudio.setMuted(false);
      setIsMuted(false);
    }
  };

  const getStageTitle = (stage: GameStage): string => {
    switch (stage) {
      case 'LANDING': return 'หน้าหลัก';
      case 'PRETEST': return 'Pre-Test · ประเมินความรู้ก่อนเข้าเวร';
      case 'LEARNING_HUB': return 'คลังความรู้ประจำวอร์ด';
      case 'SCENARIO_SELECT': return 'เลือกเคสผู้ป่วย';
      case 'MISSION_BRIEF': return 'บรีฟภารกิจการพยาบาล';
      case 'STAGE1_HANDOVER': return 'ภารกิจ 1: ข้อมูลผู้ป่วย & ISBAR';
      case 'STAGE2_ASSESSMENT': return 'ภารกิจ 2: ประเมินอาการ & ตรวจร่างกาย';
      case 'STAGE3_PRIORITIZATION': return 'ภารกิจ 3: จัดลำดับข้อวินิจฉัย';
      case 'STAGE4_RATIONALE': return 'ภารกิจ 4: สรุปเหตุผลทางคลินิก';
      case 'STAGE5_ABC_ACTION': return 'ภารกิจ 5: ปฏิบัติการพยาบาล ABC';
      case 'STAGE6_MEDICATION': return 'ภารกิจ 6: การบริหารยาขับปัสสาวะ';
      case 'STAGE7_IO_RECORD': return 'ภารกิจ 7: บันทึกสมดุลสารน้ำ I/O';
      case 'STAGE8_CRISIS_EVENT': return 'ภารกิจ 8: ภาวะวิกฤตฉุกเฉิน!';
      case 'STAGE9_DEBRIEF': return 'สรุปผลการพยาบาล (Debrief)';
      case 'POSTTEST': return 'Post-Test · ทดสอบหลังจบภารกิจ';
      case 'RESULTS_DASHBOARD': return 'Mission Clear · สรุปผล & เหรียญรางวัล';
      case 'SURVEY': return 'บันทึกความพึงพอใจ & ส่งออกข้อมูล';
      default: return 'CardioSim';
    }
  };

  const activeStepIdx = STAGE_STEPS.findIndex(item => item.stage === currentStage);

  return (
    <header className="relative z-40 px-3 sm:px-6 pt-2.5 pb-1 pointer-events-none">
      <div className="max-w-[1260px] mx-auto flex items-center justify-between gap-3">
        {/* Left HUD Pill: Brand + Current Quest */}
        <div
          className="pointer-events-auto flex items-center gap-3 min-w-0 px-4 sm:px-5 py-2.5 rounded-full bg-[#fffdf5] border-2 border-[#3f4b53]"
          style={{
            boxShadow: 'inset 0 0 0 2.5px #ffffff, inset 0 0 0 5.5px #9bd5ee, 0 4px 0 #3f4b5338'
          }}
        >
          <div className="w-8 h-8 sm:w-9 sm:h-9 rounded-full bg-gradient-to-b from-[#ff7cb4] to-[#e63e88] border-2 border-[#3f4b53] flex items-center justify-center shrink-0 shadow-[0_2px_0_#9f1f59]">
            <Heart className="w-4 h-4 text-white fill-white" />
          </div>

          <div className="min-w-0 flex flex-col justify-center">
            <div className="flex items-center gap-2">
              <span className="font-extrabold text-sm sm:text-base leading-tight text-[#173d5c] truncate">
                {getStageTitle(currentStage)}
              </span>
            </div>

            {activeStepIdx >= 0 && (
              <div className="hidden md:flex items-center gap-1 mt-1.5" aria-label="ความคืบหน้าด่าน">
                {STAGE_STEPS.map((step, idx) => (
                  <span
                    key={step.stage}
                    title={step.label}
                    className={`h-1.5 rounded-full transition-all ${
                      idx < activeStepIdx
                        ? 'w-4 bg-[#4aa3c8]'
                        : idx === activeStepIdx
                        ? 'w-7 bg-[#e63e88]'
                        : 'w-3 bg-[#d5e7f1]'
                    }`}
                  />
                ))}
              </div>
            )}
          </div>

          <span className="hidden sm:inline-flex items-center justify-center font-mono text-[11px] font-extrabold text-[#216c99] bg-[#e0f1fc] border border-[#9bd5ee] px-2.5 py-0.5 rounded-full shrink-0 ml-0.5">
            {progressPercent}%
          </span>
        </div>

        {/* Right HUD Controls: Nurse ID Badge + Cloud Status + Admin Export + Sound + Home */}
        <div className="pointer-events-auto flex items-center gap-2 shrink-0">
          {student.studentId && (
            <div
              className="hidden lg:flex items-center gap-2 bg-[#fffdf5] border-2 border-[#3f4b53] px-4 py-2.5 rounded-full text-xs text-[#173d5c]"
              style={{
                boxShadow: 'inset 0 0 0 2.5px #ffffff, inset 0 0 0 5.5px #9bd5ee, 0 4px 0 #3f4b5338'
              }}
            >
              <UserCheck className="w-3.5 h-3.5 text-[#216c99]" />
              <span className="font-mono font-extrabold text-[#216c99]">{student.studentId}</span>
              <span className="text-[#456a84] font-semibold truncate max-w-[130px]">{student.name}</span>
              {student.userId && cloudSyncStatus && (
                <span
                  title={
                    cloudSyncStatus === 'saving'
                      ? 'กำลังบันทึกขึ้น Cloud...'
                      : cloudSyncStatus === 'error'
                        ? 'บันทึกบนเครื่องแล้ว (รอซิงค์ Cloud)'
                        : 'ซิงค์กับบัญชี Google แล้ว'
                  }
                  className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-extrabold border ${
                    cloudSyncStatus === 'error'
                      ? 'bg-[#fff0eb] border-[#de8a78] text-[#963b2a]'
                      : cloudSyncStatus === 'saving'
                        ? 'bg-[#fff6dd] border-[#edbd6d] text-[#7a5414]'
                        : 'bg-[#e5f5ec] border-[#7eb79c] text-[#1f6c4a]'
                  }`}
                >
                  {cloudSyncStatus === 'error' ? (
                    <CloudOff className="w-3 h-3" />
                  ) : (
                    <Cloud className="w-3 h-3" />
                  )}
                  <span>
                    {cloudSyncStatus === 'saving'
                      ? 'กำลังเซฟ'
                      : cloudSyncStatus === 'error'
                        ? 'ออฟไลน์'
                        : 'Cloud'}
                  </span>
                </span>
              )}
            </div>
          )}

          {student.role === 'admin' && onOpenAdminExport && (
            <button
              type="button"
              onClick={onOpenAdminExport}
              title="ส่งออกข้อมูลวิจัยรวม (Admin SPSS CSV)"
              className="h-11 px-3.5 rounded-full border-2 border-[#3f4b53] bg-[#edf7fc] text-[#173d5c] text-xs font-extrabold flex items-center gap-1.5 transition-transform hover:-translate-y-0.5 active:translate-y-0.5"
              style={{
                boxShadow: 'inset 0 0 0 3px #ffffff, 0 4px 0 #3f4b5338'
              }}
            >
              <Database className="w-3.5 h-3.5 text-[#216c99]" />
              <span className="hidden sm:inline">Admin CSV</span>
            </button>
          )}

          {student.userId && onSignOut && (
            <button
              type="button"
              onClick={onSignOut}
              title="ออกจากระบบ Google"
              aria-label="ออกจากระบบ Google"
              className="w-11 h-11 rounded-full border-2 border-[#3f4b53] bg-[#fffdf5] text-[#2b546f] flex items-center justify-center transition-transform hover:-translate-y-0.5 active:translate-y-0.5"
              style={{
                boxShadow: 'inset 0 0 0 3px #ffffff, 0 4px 0 #3f4b5338'
              }}
            >
              <LogOut className="w-4 h-4" />
            </button>
          )}

          {/* Volume Control */}
          <div className="relative">
            <button
              type="button"
              onClick={() => setShowVolumePopup(prev => !prev)}
              title={isMuted ? 'เปิดเสียง' : 'ระดับเสียง'}
              aria-label={isMuted ? 'เปิดเสียง' : 'ระดับเสียง'}
              className="w-11 h-11 rounded-full border-2 border-[#3f4b53] bg-[#fffdf5] text-[#2b546f] flex items-center justify-center transition-transform hover:-translate-y-0.5 active:translate-y-0.5"
              style={{
                boxShadow: 'inset 0 0 0 3px #ffffff, 0 4px 0 #3f4b5338'
              }}
            >
              {isMuted ? <VolumeX className="w-4 h-4 text-[#7d97a8]" /> : <Volume2 className="w-4 h-4" />}
            </button>

            {showVolumePopup && (
              <div
                className="absolute top-full right-0 mt-2 p-3.5 bg-[#fffdf5] border-2 border-[#3f4b53] rounded-2xl z-50 w-48"
                style={{
                  boxShadow: 'inset 0 0 0 3px #ffffff, 0 6px 0 #3f4b5338'
                }}
              >
                <div className="flex items-center justify-between text-[11px] font-bold text-[#173d5c] mb-2">
                  <span>ระดับเสียงเกม</span>
                  <span className="font-mono text-[#216c99] font-extrabold">
                    {isMuted ? '0%' : `${Math.round(volume * 100)}%`}
                  </span>
                </div>
                <input
                  type="range"
                  min="0"
                  max="1"
                  step="0.05"
                  value={isMuted ? 0 : volume}
                  onChange={handleVolumeChange}
                  className="w-full accent-[#216c99] cursor-pointer h-1.5 bg-[#d9ebf5] rounded-lg"
                />
                <div className="mt-2.5 pt-2 border-t border-[#d8e8f2] flex justify-between">
                  <button
                    type="button"
                    onClick={handleToggleSound}
                    className="text-[11px] font-bold text-[#216c99] hover:text-[#173d5c]"
                  >
                    {isMuted ? 'เปิดเสียง' : 'ปิดเสียงทั้งหมด'}
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowVolumePopup(false)}
                    className="text-[11px] font-bold text-[#5a798f] hover:text-[#173d5c]"
                  >
                    ปิด
                  </button>
                </div>
              </div>
            )}
          </div>

          <button
            type="button"
            onClick={onResetToLanding}
            title="กลับหน้าหลัก"
            aria-label="กลับหน้าหลัก"
            className="w-11 h-11 rounded-full border-2 border-[#3f4b53] bg-[#fffdf5] text-[#2b546f] flex items-center justify-center transition-transform hover:-translate-y-0.5 active:translate-y-0.5"
            style={{
              boxShadow: 'inset 0 0 0 3px #ffffff, 0 4px 0 #3f4b5338'
            }}
          >
            <RotateCcw className="w-4 h-4" />
          </button>
        </div>
      </div>
    </header>
  );
};
