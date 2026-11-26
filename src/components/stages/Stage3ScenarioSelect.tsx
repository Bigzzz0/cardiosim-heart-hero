import React, { useMemo, useState } from 'react';
import {
  ArrowRight,
  ClipboardList,
  HeartPulse,
  ShieldAlert,
  Sparkles,
  UserRound,
} from 'lucide-react';
import { clinicalAudio } from '../../services/clinicalAudioEngine';
import { ASSETS } from '../../constants/assets';
import { AnimatedNurse } from '../ui/AnimatedNurse';
import { useVnDialogue } from '../../hooks/useVnDialogue';
import './scenario-select.css';

interface Stage3ScenarioSelectProps {
  onSelectScenario: (scenarioId: string) => void;
}

const scenarios = [
  {
    id: 'case-01',
    number: 1,
    theme: 'ward' as const,
    status: 'เคสหลัก',
    acuity: 'WARD 01 · ROUTINE CARE',
    wardTag: 'BED 01 · CHF MONITOR',
    avatar: ASSETS.patients.patientCase02,
    avatarMode: 'patient' as const,
    title: 'หัวใจล้มเหลวกำเริบร่วมกับภาวะน้ำเกิน',
    patient: 'หญิง 65 ปี · Chronic Heart Failure, Hypertension',
    description:
      'ผู้ป่วยเหนื่อยหอบ นอนราบไม่ได้ น้ำหนักเพิ่มและขาบวม ฝึกประเมินและดูแลเมื่ออาการเปลี่ยนแปลง',
    skills: ['ตรวจร่างกาย', '12-Lead EKG', 'บริหารยา', 'บันทึก I/O'],
    note: 'สถานการณ์สาธิต พร้อมระบบประเมินผลครบวงจร',
    nurseTip:
      'เคสที่ 1 เหมาะกับการฝึกประเมินภาวะน้ำเกิน, ติดตั้ง 12-Lead EKG และคำนวณสมดุลสารน้ำ I/O ค่ะ!',
  },
  {
    id: 'case-02',
    number: 2,
    theme: 'critical' as const,
    status: 'เคสทางเลือก',
    acuity: 'ER / CRITICAL · RAPID ACTION',
    wardTag: 'ALERT · AF WITH RVR',
    avatar: ASSETS.handover.crisisAlertScene,
    avatarMode: 'alert' as const,
    title: 'AF with RVR ร่วมกับภาวะหัวใจล้มเหลวกำเริบ',
    patient: 'ชาย 68 ปี · Heart Failure, Hypertension',
    description:
      'ผู้ป่วยใจสั่น เหนื่อยหอบ นอนราบไม่ได้ 2 ชั่วโมงก่อนมาโรงพยาบาล ฝึกประเมินผู้ป่วยและช่วยชีวิตเมื่อคลำชีพจรไม่ได้',
    skills: ['ประเมิน ABC', 'ความปลอดภัยของยา', 'สมดุล I/O', 'CPR & EKG'],
    note: 'รอบฝึกบันทึกคำตอบและรับมือภาวะฉุกเฉิน',
    nurseTip:
      'เคสที่ 2 เป็นเคสวิกฤต AF with RVR! เตรียมฝึกประเมิน ABC การบริหารยาฉุกเฉิน และช่วยฟื้นคืนชีพนะคะ',
  },
];

export const Stage3ScenarioSelect: React.FC<Stage3ScenarioSelectProps> = ({ onSelectScenario }) => {
  const [focusedCase, setFocusedCase] = useState<'case-01' | 'case-02' | null>(null);

  const vnDialogue = useMemo(() => {
    if (focusedCase === 'case-01') return scenarios[0].nurseTip;
    if (focusedCase === 'case-02') return scenarios[1].nurseTip;
    return 'เลือกเคสผู้ป่วยที่ต้องการขึ้นเวรดูแลได้เลยค่ะ ชี้การ์ดแต่ละใบเพื่อดูคำแนะนำก่อนเข้าเล่นได้นะคะ';
  }, [focusedCase]);

  const { typedText, isTyping } = useVnDialogue(vnDialogue, {
    active: true,
    tone: focusedCase === 'case-02' ? 'alert' : 'happy',
  });

  return (
    <section className="scenario-stage" aria-labelledby="scenario-heading">
      <img
        className="scenario-bg-art"
        src={ASSETS.ui.loginBackdrop}
        alt=""
        aria-hidden="true"
        draggable={false}
      />
      <div className="scenario-bg-veil" aria-hidden="true" />

      <div className="scenario-ambient-layer" aria-hidden="true">
        <svg className="scenario-ambient-ekg" viewBox="0 0 1200 110" fill="none">
          <path
            d="M0 64 H210 L232 64 L245 36 L260 88 L276 20 L294 94 L308 64 H790 L812 64 L824 44 L836 80 L848 26 L862 86 L876 64 H1200"
            stroke="#5eb4e6"
            strokeWidth="2.5"
            strokeLinecap="round"
            strokeLinejoin="round"
            strokeDasharray="6 6"
          />
        </svg>
        <span className="scenario-sparkle scenario-sparkle--1">+</span>
        <span className="scenario-sparkle scenario-sparkle--2">♥</span>
        <span className="scenario-sparkle scenario-sparkle--3">✦</span>
      </div>

      <div className="scenario-shell">
        {/* Top Ward Dispatch Header + Live Nurse Briefing */}
        <header className="scenario-dispatch-bar">
          <div className="scenario-title-block">
            <span className="scenario-eyebrow">
              <HeartPulse size={13} aria-hidden="true" />
              <span>ขั้นตอนที่ 3 · WARD DISPATCH</span>
            </span>
            <h1 id="scenario-heading">เลือกเคสผู้ป่วย</h1>
            <p className="scenario-sub">เลือกสถานการณ์จำลองที่ต้องการฝึกปฏิบัติการพยาบาลหัวใจ</p>
          </div>

          <div className="scenario-vn-strip" aria-hidden="true">
            <div className="scenario-nurse-avatar">
              <div className="scenario-nurse-avatar-inner">
                <AnimatedNurse
                  excited={focusedCase !== null}
                  speaking={isTyping}
                  flip
                />
              </div>
            </div>
            <div className="scenario-vn-copy">
              <span
                className={`scenario-vn-speaker ${focusedCase === 'case-02' ? 'is-critical' : ''}`}
              >
                <Sparkles size={10} />
                <span>
                  {focusedCase === 'case-01'
                    ? 'พี่พยาบาล · แนะนำ CASE 01'
                    : focusedCase === 'case-02'
                      ? 'พี่พยาบาล · แจ้งเตือน CASE 02'
                      : 'พี่พยาบาล · แจกจ่ายเคส'}
                </span>
              </span>
              <p className="scenario-vn-text-wrap">
                <span className="scenario-vn-ghost">{vnDialogue}</span>
                <span className="scenario-vn-typed">
                  {typedText}
                  {isTyping && <span className="scenario-vn-cursor">|</span>}
                </span>
              </p>
            </div>
          </div>

          <div className="scenario-hd-brand" aria-hidden="true">
            <img src={ASSETS.ui.cardioSimLogoHd} alt="" draggable={false} />
          </div>
        </header>

        {/* 2-Column Case Admission Cards */}
        <div className="scenario-grid">
          {scenarios.map(scenario => (
            <article
              key={scenario.id}
              className={`scenario-card scenario-card--${scenario.theme}`}
              onMouseEnter={() => setFocusedCase(scenario.id as 'case-01' | 'case-02')}
              onMouseLeave={() => setFocusedCase(prev => (prev === scenario.id ? null : prev))}
              onFocus={() => setFocusedCase(scenario.id as 'case-01' | 'case-02')}
              onBlur={() => setFocusedCase(prev => (prev === scenario.id ? null : prev))}
            >
              <div className="scenario-card-paper">
                <div className="scenario-card-meta">
                  <div className="scenario-meta-left">
                    <span className="scenario-chip-id font-mono">CASE 0{scenario.number}</span>
                    <span className="scenario-chip-status">{scenario.status}</span>
                  </div>
                  <span
                    className={`scenario-acuity-pill font-mono ${
                      scenario.theme === 'critical' ? 'is-critical' : ''
                    }`}
                  >
                    {scenario.theme === 'critical' ? (
                      <ShieldAlert size={12} aria-hidden="true" />
                    ) : (
                      <HeartPulse size={12} aria-hidden="true" />
                    )}
                    <span>{scenario.acuity}</span>
                  </span>
                </div>

                <div
                  className={`scenario-portrait-stage scenario-portrait-stage--${scenario.avatarMode}`}
                >
                  <img src={scenario.avatar} alt="" aria-hidden="true" draggable={false} />
                  <span className="scenario-ward-tag font-mono">{scenario.wardTag}</span>
                </div>

                <h2>{scenario.title}</h2>

                <div className="scenario-patient-pill">
                  <UserRound size={14} aria-hidden="true" />
                  <span>{scenario.patient}</span>
                </div>

                <p className="scenario-desc">{scenario.description}</p>

                <div className="scenario-skills-row" aria-label="ทักษะที่ฝึก">
                  <ClipboardList size={16} aria-hidden="true" />
                  <div className="scenario-skill-tags">
                    {scenario.skills.map(skill => (
                      <span key={skill}>{skill}</span>
                    ))}
                  </div>
                </div>

                <small className="scenario-note">{scenario.note}</small>

                <button
                  type="button"
                  className={`scenario-cta scenario-cta--${scenario.theme}`}
                  onClick={() => {
                    clinicalAudio.playHeartBeep(880, 0.1);
                    onSelectScenario(scenario.id);
                  }}
                >
                  <span>เริ่มเล่นสถานการณ์ที่ {scenario.number}</span>
                  <ArrowRight size={18} aria-hidden="true" />
                </button>
              </div>
            </article>
          ))}
        </div>
      </div>
    </section>
  );
};
