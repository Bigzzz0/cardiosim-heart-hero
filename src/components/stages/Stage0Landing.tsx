import React, { useEffect, useRef, useState } from 'react';
import {
  Activity,
  ArrowLeft,
  BadgeInfo,
  Check,
  GraduationCap,
  HeartPulse,
  Stethoscope,
  Syringe,
  User,
  Volume2,
  VolumeX
} from 'lucide-react';
import { StudentProfile } from '../../types/game';
import { clinicalAudio } from '../../services/clinicalAudioEngine';
import { IllustratedButton } from '../ui/IllustratedButton';
import { AnimatedNurse } from '../ui/AnimatedNurse';
import { CertificateModal } from '../common/CertificateModal';
import { ASSETS } from '../../constants/assets';
import '../../illustrated-entry.css';

interface Stage0LandingProps { onStartGame: (profile: StudentProfile) => void; }

export const Stage0Landing: React.FC<Stage0LandingProps> = ({ onStartGame }) => {
  const [showLogin, setShowLogin] = useState(false);
  const [startExcited, setStartExcited] = useState(false);
  const [isMuted, setIsMuted] = useState(() => clinicalAudio.getIsMuted());
  const [showCertificateTest, setShowCertificateTest] = useState(() => {
    try {
      const p = new URLSearchParams(window.location.search);
      return p.get('test') === 'certificate' || p.get('certificate') === 'true';
    } catch {
      return false;
    }
  });
  const [studentId, setStudentId] = useState('');
  const [name, setName] = useState('');
  const [institution, setInstitution] = useState('');
  const heading = useRef<HTMLHeadingElement>(null);
  const start = useRef<HTMLDivElement>(null);
  const coverSceneRef = useRef<HTMLDivElement>(null);
  const shouldRestoreStartFocus = useRef(false);

  useEffect(() => {
    clinicalAudio.playBgm(ASSETS.audio.titleBgm);
    return () => {
      clinicalAudio.stopBgm();
    };
  }, []);

  useEffect(() => {
    if (showLogin) {
      heading.current?.focus();
    } else if (shouldRestoreStartFocus.current) {
      shouldRestoreStartFocus.current = false;
      start.current?.querySelector('button')?.focus();
    }
  }, [showLogin]);

  useEffect(() => {
    const prefersReduced =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    if (prefersReduced) return undefined;

    const target = { x: 0, y: 0 };
    const current = { x: 0, y: 0 };
    let rafId = 0;
    let lastTime = performance.now();

    const onPointerMove = (e: PointerEvent) => {
      const w = window.innerWidth || 1;
      const h = window.innerHeight || 1;
      target.x = Math.max(-1, Math.min(1, (e.clientX / w - 0.5) * 2));
      target.y = Math.max(-1, Math.min(1, (e.clientY / h - 0.5) * 2));
    };
    const onPointerLeave = () => {
      target.x = 0;
      target.y = 0;
    };

    const tick = (now: number) => {
      const dt = Math.min(0.05, (now - lastTime) / 1000);
      lastTime = now;
      const ease = 1 - Math.exp(-7.5 * dt);
      current.x += (target.x - current.x) * ease;
      current.y += (target.y - current.y) * ease;

      const el = coverSceneRef.current;
      if (el) {
        el.style.setProperty('--mx', current.x.toFixed(4));
        el.style.setProperty('--my', current.y.toFixed(4));
      }
      rafId = window.requestAnimationFrame(tick);
    };

    window.addEventListener('pointermove', onPointerMove, { passive: true });
    document.addEventListener('mouseleave', onPointerLeave);
    rafId = window.requestAnimationFrame(tick);

    return () => {
      window.removeEventListener('pointermove', onPointerMove);
      document.removeEventListener('mouseleave', onPointerLeave);
      window.cancelAnimationFrame(rafId);
    };
  }, []);

  const toggleSound = () => {
    const muted = clinicalAudio.toggleMute();
    setIsMuted(muted);
    if (!muted) clinicalAudio.playHeartBeep(880, 0.08);
  };

  const openLogin = () => {
    clinicalAudio.playHeartBeep(880, 0.1);
    setShowLogin(true);
  };

  const closeLogin = () => {
    clinicalAudio.playHeartBeep(660, 0.06);
    shouldRestoreStartFocus.current = true;
    setShowLogin(false);
  };

  const submit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!studentId.trim() || !name.trim()) return;
    clinicalAudio.playHeartBeep(880, 0.1);
    onStartGame({ studentId: studentId.trim(), name: name.trim(), institution: institution.trim() });
  };

  const idValid = Boolean(studentId.trim());
  const nameValid = Boolean(name.trim());
  const institutionValid = Boolean(institution.trim());
  const completedRequired = (idValid ? 1 : 0) + (nameValid ? 1 : 0);
  const isFormReady = idValid && nameValid;

  return (
    <section
      ref={coverSceneRef}
      className={`illustrated-entry ${showLogin ? 'is-login' : 'is-cover'}`}
      aria-label="CardioSim Heart Hero"
    >
      {!showLogin && (
        <>
          <img
            className="illustrated-cover-art"
            src={ASSETS.ui.coverBackdrop}
            alt="CardioSim เกมจำลองการพยาบาลผู้ป่วยโรคหัวใจ"
          />
          <div className="entry-sky-backdrop" aria-hidden="true">
          <span className="entry-sun-glow" />
          <span className="entry-soft-cloud entry-soft-cloud--1" />
          <span className="entry-soft-cloud entry-soft-cloud--2" />
          <span className="entry-soft-cloud entry-soft-cloud--3" />
          <svg className="entry-sky-ekg" viewBox="0 0 1200 120" preserveAspectRatio="none">
            <defs>
              <linearGradient id="entry-ekg-grad" x1="0%" y1="0%" x2="100%" y2="0%">
                <stop offset="0%" stopColor="#8bd2ec" stopOpacity="0" />
                <stop offset="15%" stopColor="#72c5e6" stopOpacity="0.65" />
                <stop offset="50%" stopColor="#ec6ca9" stopOpacity="0.55" />
                <stop offset="85%" stopColor="#72c5e6" stopOpacity="0.65" />
                <stop offset="100%" stopColor="#8bd2ec" stopOpacity="0" />
              </linearGradient>
            </defs>
            <path
              d="M0,72 L180,72 L205,72 L218,58 L230,72 L252,72 L262,84 L276,20 L290,96 L302,72 L328,72 L344,54 L362,72 L600,72 L625,72 L638,58 L650,72 L672,72 L682,84 L696,20 L710,96 L722,72 L748,72 L764,54 L782,72 L1200,72"
              fill="none"
              stroke="url(#entry-ekg-grad)"
              strokeWidth="3"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
          </div>
        </>
      )}

      <button
        type="button"
        className="entry-sound-toggle"
        onClick={toggleSound}
        aria-label={isMuted ? 'เปิดเสียงประกอบเกม' : 'ปิดเสียงประกอบเกม'}
        title={isMuted ? 'เปิดเสียง' : 'ปิดเสียง'}
      >
        {isMuted ? <VolumeX size={20} aria-hidden="true" /> : <Volume2 size={20} aria-hidden="true" />}
      </button>

      {!showLogin ? (
        <div className="illustrated-cover">
          <h1 className="sr-only">CardioSim: Heart Hero Simulation</h1>
          <div className="illustrated-cover-scene">
            {/* Floating game-style particles & medical accents */}
            <div className="cover-ambient-layer" aria-hidden="true">
              <span className="cover-sparkle cover-sparkle--1">+</span>
              <span className="cover-sparkle cover-sparkle--2">♥</span>
              <span className="cover-sparkle cover-sparkle--3">✦</span>
              <span className="cover-sparkle cover-sparkle--4">+</span>
            </div>

            {/* Bouncing & floating high-res CardioSim title badge */}
            <div className="cover-logo-wrap" aria-hidden="true">
              <img className="cover-logo-art" src={ASSETS.ui.coverLogoHd} alt="" />
            </div>

            {/* Interactive floating original medical props */}
            <div
              className="cover-prop cover-prop--firstaid"
              aria-hidden="true"
              onClick={() => clinicalAudio.playHeartBeep(784, 0.06)}
            >
              <img src={ASSETS.ui.coverFirstaid} alt="" />
            </div>
            <div
              className="cover-prop cover-prop--bandaid"
              aria-hidden="true"
              onClick={() => clinicalAudio.playHeartBeep(988, 0.05)}
            >
              <img src={ASSETS.ui.coverBandaid} alt="" />
            </div>
            <div
              className="cover-prop cover-prop--pills"
              aria-hidden="true"
              onClick={() => clinicalAudio.playHeartBeep(880, 0.05)}
            >
              <img src={ASSETS.ui.coverPills} alt="" />
            </div>

            {/* Live rigged watermark-free Nurse character */}
            <div className="cover-nurse-stage">
              <AnimatedNurse excited={startExcited} />
            </div>

            <div
              className="illustrated-cover-start"
              ref={start}
              onMouseEnter={() => setStartExcited(true)}
              onMouseLeave={() => setStartExcited(false)}
              onFocus={() => setStartExcited(true)}
              onBlur={() => setStartExcited(false)}
            >
              <IllustratedButton artwork="start" onClick={openLogin}>เริ่มเกม START</IllustratedButton>
            </div>
          </div>

          <div className="entry-mobile-highlights" aria-hidden="true">
            <div><Stethoscope size={16} /><span>ตรวจร่างกาย</span></div>
            <div><Activity size={16} /><span>12-Lead EKG</span></div>
            <div><Syringe size={16} /><span>บริหารยา & กู้ชีพ</span></div>
          </div>
        </div>
      ) : (
        <>
          <img
            className="illustrated-login-bg"
            src={ASSETS.ui.loginBackdrop}
            alt=""
            aria-hidden="true"
            draggable={false}
          />
          <div className="login-ambient-layer" aria-hidden="true">
            <span className="login-sunbeam" />
            <span className="cover-sparkle login-sparkle--1">+</span>
            <span className="cover-sparkle login-sparkle--2">♥</span>
            <span className="cover-sparkle login-sparkle--3">✦</span>
          </div>

          <div className="illustrated-login">
            <button
              className="illustrated-back"
              type="button"
              onClick={closeLogin}
            >
              <ArrowLeft size={17} aria-hidden="true" /> กลับหน้าปก
            </button>

            <div className="illustrated-login-stage">
              <div className="login-logo-wrap" aria-hidden="true">
                <img className="login-logo-art" src={ASSETS.ui.loginLogo} alt="" draggable={false} />
              </div>

              <div className="login-clipboard-card">
                <img
                  className="login-clipboard-art"
                  src={ASSETS.ui.loginClipboard}
                  alt=""
                  aria-hidden="true"
                  draggable={false}
                />
                <form className="illustrated-login-form" onSubmit={submit}>
                  <div className={`login-paper-inner ${isFormReady ? 'is-ready' : ''}`}>
                    <div className="login-roster-head">
                      <span className="login-roster-title">
                        <HeartPulse size={14} aria-hidden="true" />
                        <span>NURSE DUTY ROSTER</span>
                      </span>
                      <span className="login-roster-code">WARD 01</span>
                    </div>

                    <div className="login-duty-card">
                      <div className="login-duty-title-col">
                        <h1 ref={heading} tabIndex={-1}>เข้าสู่บทเรียน</h1>
                        <p>ลงชื่อเข้าเวรเพื่อบันทึกคะแนนตลอดภารกิจ</p>
                        <div className="login-check-meter" aria-hidden="true">
                          <span className={`meter-pip ${idValid ? 'is-lit' : ''}`} />
                          <span className={`meter-pip ${nameValid ? 'is-lit' : ''}`} />
                          <span className="meter-label">
                            {isFormReady ? '2/2 READY' : `${completedRequired}/2 REQUIRED`}
                          </span>
                        </div>
                      </div>
                      <div className={`login-nurse-avatar ${isFormReady ? 'is-ready' : ''}`} aria-hidden="true">
                        <img src={ASSETS.props.nurseCharacter} alt="" draggable={false} />
                        <span className="login-avatar-tag">
                          {isFormReady ? 'READY ♥' : 'STANDBY'}
                        </span>
                      </div>
                    </div>

                    <div className="login-fields-stack">
                      <div className="login-field-block">
                        <label htmlFor="entry-student-id">
                          <span className="login-label-group">
                            <span className="login-step-chip">01</span>
                            <span>รหัสนักศึกษา <span aria-hidden="true">*</span></span>
                          </span>
                          {idValid && <i className="field-check" aria-hidden="true"><Check size={12} /></i>}
                        </label>
                        <div className={`login-input-wrap ${idValid ? 'is-filled' : ''}`}>
                          <span className="login-field-badge login-field-badge--id" aria-hidden="true">
                            <BadgeInfo size={18} />
                          </span>
                          <input
                            id="entry-student-id"
                            name="studentId"
                            autoComplete="username"
                            required
                            maxLength={80}
                            pattern=".*\S.*"
                            value={studentId}
                            onChange={e => setStudentId(e.target.value)}
                            placeholder="กรอกรหัสนักศึกษา"
                          />
                        </div>
                      </div>

                      <div className="login-field-block">
                        <label htmlFor="entry-name">
                          <span className="login-label-group">
                            <span className="login-step-chip">02</span>
                            <span>ชื่อ–นามสกุล <span aria-hidden="true">*</span></span>
                          </span>
                          {nameValid && <i className="field-check" aria-hidden="true"><Check size={12} /></i>}
                        </label>
                        <div className={`login-input-wrap ${nameValid ? 'is-filled' : ''}`}>
                          <span className="login-field-badge login-field-badge--user" aria-hidden="true">
                            <User size={18} />
                          </span>
                          <input
                            id="entry-name"
                            name="name"
                            autoComplete="name"
                            required
                            maxLength={160}
                            pattern=".*\S.*"
                            value={name}
                            onChange={e => setName(e.target.value)}
                            placeholder="กรอกชื่อ–นามสกุล"
                          />
                        </div>
                      </div>

                      <div className="login-field-block">
                        <label htmlFor="entry-institution">
                          <span className="login-label-group">
                            <span className="login-step-chip is-opt">OPT</span>
                            <span>สถาบันการศึกษา / ชั้นปี</span>
                          </span>
                          {institutionValid && <i className="field-check" aria-hidden="true"><Check size={12} /></i>}
                        </label>
                        <div className={`login-input-wrap ${institutionValid ? 'is-filled' : ''}`}>
                          <span className="login-field-badge login-field-badge--school" aria-hidden="true">
                            <GraduationCap size={18} />
                          </span>
                          <input
                            id="entry-institution"
                            name="institution"
                            autoComplete="organization"
                            maxLength={200}
                            value={institution}
                            onChange={e => setInstitution(e.target.value)}
                            placeholder="เช่น คณะพยาบาลศาสตร์ ชั้นปีที่ 3"
                          />
                        </div>
                      </div>
                    </div>

                    <div className="login-shift-tags" aria-hidden="true">
                      <span><Stethoscope size={13} /> ซักประวัติ & ตรวจร่างกาย</span>
                      <span><Activity size={13} /> 12-Lead EKG</span>
                      <span><Syringe size={13} /> บริหารยา & กู้ชีพ</span>
                    </div>

                    <div className="login-footer-status">
                      <svg className="login-mini-ekg" viewBox="0 0 180 18" preserveAspectRatio="none" aria-hidden="true">
                        <path
                          d="M0,10 L36,10 L42,6 L47,10 L54,10 L58,14 L63,2 L68,16 L72,10 L82,10 L87,7 L93,10 L180,10"
                          fill="none"
                          stroke="currentColor"
                          strokeWidth="2"
                          strokeLinecap="round"
                          strokeLinejoin="round"
                        />
                      </svg>
                      <div className="login-footer-row">
                        {isFormReady && (
                          <span className="login-duty-stamp" aria-hidden="true">ON DUTY ✓</span>
                        )}
                        <small className={isFormReady ? 'is-ready-hint' : ''}>
                          {isFormReady
                            ? 'พร้อมแล้ว! กดปุ่มหัวใจ Login →'
                            : 'เริ่มด้วยแบบทดสอบก่อนเรียน แล้วเลือกเคสผู้ป่วย'}
                        </small>
                      </div>
                    </div>
                  </div>

                  <button
                    type="submit"
                    className={`illustrated-login-submit ${isFormReady ? 'is-ready' : ''}`}
                    aria-label="เข้าสู่บทเรียน"
                    title="กด Login เพื่อเข้าสู่บทเรียน"
                  >
                    <img
                      className="login-heart-art"
                      src={ASSETS.ui.loginHeart}
                      alt=""
                      aria-hidden="true"
                      draggable={false}
                    />
                    <span className="login-submit-mobile-label">เข้าสู่บทเรียน (Login)</span>
                  </button>
                </form>
              </div>
            </div>
          </div>
        </>
      )}

      {/* Standalone Certificate Testing Modal (accessible via ?test=certificate) */}
      <CertificateModal
        isOpen={showCertificateTest}
        onClose={() => setShowCertificateTest(false)}
        student={{
          studentId: studentId.trim() || '66010204',
          name: name.trim() || 'พว. ณัฐชา พงษ์ไพศาล',
          institution: institution.trim() || 'คณะพยาบาลศาสตร์ มหาวิทยาลัยขอนแก่น'
        }}
        preScore={4}
        postScore={10}
        gain={0.86}
      />
    </section>
  );
};
