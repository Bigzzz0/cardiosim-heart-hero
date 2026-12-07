import React, { useEffect, useRef, useState } from 'react';
import {
  Activity,
  AlertCircle,
  ArrowLeft,
  BadgeInfo,
  Cloud,
  Database,
  Edit3,
  GraduationCap,
  HeartPulse,
  LogOut,
  Play,
  Sparkles,
  Stethoscope,
  Syringe,
  User,
  Volume1,
  Volume2,
  VolumeX
} from 'lucide-react';
import { StudentProfile } from '../../types/game';
import {
  AuthProfileRecord,
  DEFAULT_INSTITUTION,
  ProfileUpdateInput,
} from '../../services/authService';
import { clinicalAudio } from '../../services/clinicalAudioEngine';
import { IllustratedButton } from '../ui/IllustratedButton';
import { AnimatedNurse } from '../ui/AnimatedNurse';
import { CertificateModal } from '../common/CertificateModal';
import { ASSETS } from '../../constants/assets';
import { useVnDialogue } from '../../hooks/useVnDialogue';
import '../../illustrated-entry.css';

interface Stage0LandingProps {
  onStartGame: (profile: StudentProfile) => void;
  cloudAuthEnabled?: boolean;
  authLoading?: boolean;
  authError?: string | null;
  authProfile?: AuthProfileRecord | null;
  savedStageLabel?: string | null;
  onGoogleSignIn?: () => Promise<void> | void;
  onSaveCloudProfile?: (input: ProfileUpdateInput) => Promise<boolean>;
  onContinueCloudSession?: () => void;
  onSignOut?: () => Promise<void> | void;
  onOpenAdminExport?: () => void;
}

export const Stage0Landing: React.FC<Stage0LandingProps> = ({
  onStartGame,
  cloudAuthEnabled = false,
  authLoading = false,
  authError = null,
  authProfile = null,
  savedStageLabel = null,
  onGoogleSignIn,
  onSaveCloudProfile,
  onContinueCloudSession,
  onSignOut,
  onOpenAdminExport,
}) => {
  const [showLogin, setShowLogin] = useState(false);
  const [isEditingCloudProfile, setIsEditingCloudProfile] = useState(false);
  const [savingProfile, setSavingProfile] = useState(false);
  const [googleSubmitting, setGoogleSubmitting] = useState(false);
  const [startExcited, setStartExcited] = useState(false);
  const [isMuted, setIsMuted] = useState(() => clinicalAudio.getIsMuted());
  const [volume, setVolume] = useState(() => Math.round(clinicalAudio.getVolume() * 100));
  const [soundOpen, setSoundOpen] = useState(false);
  const lastNonZeroVolumeRef = useRef(Math.max(10, Math.round(clinicalAudio.getVolume() * 100) || 70));
  const soundControlRef = useRef<HTMLDivElement>(null);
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
  const [focusedField, setFocusedField] = useState<'id' | 'name' | 'institution' | null>(null);
  const [validationError, setValidationError] = useState<{ field: 'id' | 'name'; nonce: number } | null>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const idInputRef = useRef<HTMLInputElement>(null);
  const nameInputRef = useRef<HTMLInputElement>(null);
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
    if (!cloudAuthEnabled || !authProfile) return;
    setStudentId((prev) => authProfile.studentId || prev);
    setName((prev) => authProfile.name || prev);
    setInstitution((prev) => authProfile.institution || prev || DEFAULT_INSTITUTION);
    if (!authProfile.isProfileComplete) {
      setShowLogin(true);
    }
  }, [cloudAuthEnabled, authProfile]);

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

  useEffect(() => {
    if (!soundOpen) return undefined;
    const onPointerDown = (event: PointerEvent) => {
      if (soundControlRef.current && !soundControlRef.current.contains(event.target as Node)) {
        setSoundOpen(false);
      }
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setSoundOpen(false);
    };
    document.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [soundOpen]);

  const toggleSoundPanel = () => {
    setSoundOpen(prev => {
      const next = !prev;
      if (next && !isMuted && volume > 0) {
        clinicalAudio.playHeartBeep(784, 0.04);
      }
      return next;
    });
  };

  const toggleSound = () => {
    if (isMuted || volume === 0) {
      const restoreVol = lastNonZeroVolumeRef.current || 70;
      clinicalAudio.setMuted(false);
      clinicalAudio.setVolume(restoreVol / 100);
      setIsMuted(false);
      setVolume(restoreVol);
      clinicalAudio.playHeartBeep(880, 0.08);
      return;
    }
    lastNonZeroVolumeRef.current = volume;
    clinicalAudio.setMuted(true);
    setIsMuted(true);
  };

  const handleVolumeChange = (event: React.ChangeEvent<HTMLInputElement>) => {
    const next = Number(event.target.value);
    setVolume(next);
    if (next <= 0) {
      clinicalAudio.setVolume(0);
      clinicalAudio.setMuted(true);
      setIsMuted(true);
    } else {
      lastNonZeroVolumeRef.current = next;
      clinicalAudio.setVolume(next / 100);
      setIsMuted(false);
    }
  };

  const effectiveVolume = isMuted ? 0 : volume;

  const openLogin = () => {
    clinicalAudio.playHeartBeep(880, 0.1);
    setShowLogin(true);
  };

  const closeLogin = () => {
    clinicalAudio.playHeartBeep(660, 0.06);
    setValidationError(null);
    shouldRestoreStartFocus.current = true;
    setShowLogin(false);
  };

  const submit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!studentId.trim()) {
      setValidationError({ field: 'id', nonce: Date.now() });
      setFocusedField('id');
      clinicalAudio.playHeartBeep(330, 0.08);
      idInputRef.current?.focus();
      return;
    }
    if (!name.trim()) {
      setValidationError({ field: 'name', nonce: Date.now() });
      setFocusedField('name');
      clinicalAudio.playHeartBeep(330, 0.08);
      nameInputRef.current?.focus();
      return;
    }
    setValidationError(null);
    clinicalAudio.playHeartBeep(880, 0.1);

    if (cloudAuthEnabled && authProfile && onSaveCloudProfile) {
      setSavingProfile(true);
      const ok = await onSaveCloudProfile({
        studentId: studentId.trim(),
        name: name.trim(),
        institution: institution.trim() || DEFAULT_INSTITUTION,
      });
      setSavingProfile(false);
      if (ok) {
        setIsEditingCloudProfile(false);
      }
      return;
    }

    onStartGame({ studentId: studentId.trim(), name: name.trim(), institution: institution.trim() });
  };

  const handleGoogleLoginClick = async () => {
    if (!onGoogleSignIn || googleSubmitting) return;
    clinicalAudio.playHeartBeep(880, 0.08);
    setGoogleSubmitting(true);
    try {
      await onGoogleSignIn();
    } finally {
      setGoogleSubmitting(false);
    }
  };

  const showReturningCloudCard =
    cloudAuthEnabled && Boolean(authProfile?.isProfileComplete) && !isEditingCloudProfile;

  const idValid = Boolean(studentId.trim());
  const nameValid = Boolean(name.trim());
  const institutionValid = Boolean(institution.trim());
  const completedRequired = (idValid ? 1 : 0) + (nameValid ? 1 : 0);
  const isFormReady = idValid && nameValid;
  const syncPercent = Math.round((completedRequired / 2) * 100);

  const vnDialogue = validationError?.field === 'id'
    ? 'อ๊ะ! ลืมกรอกรหัสนักศึกษาค่ะ กรอกให้ครบก่อนกด Login นะคะ!'
    : validationError?.field === 'name'
      ? 'อย่าลืมกรอกชื่อ–นามสกุลบนบัตรประจำตัวก่อนเข้าเวรนะคะ!'
      : isFormReady
        ? 'บัตรประจำตัวพร้อมแล้วค่ะ! กดปุ่มหัวใจ Login เข้าเวร Ward 01 ได้เลย! ♡'
        : focusedField === 'id'
          ? 'กรอกรหัสนักศึกษาให้ครบ เพื่อสร้างรหัสผ่านเข้าเวรนะคะ!'
          : focusedField === 'name'
            ? 'ระบุชื่อ–นามสกุลสำหรับพิมพ์บนบัตรประจำตัวและใบรับรองค่ะ!'
            : focusedField === 'institution'
              ? 'เพิ่มชื่อสถาบันหรือชั้นปีไว้บนบัตรพยาบาลได้เลย (ไม่บังคับค่ะ)'
              : 'ยินดีต้อนรับสู่ Ward 01 ค่ะ! ลงทะเบียนบัตรประจำตัวบนบอร์ดเพื่อรับเคสผู้ป่วยกันเลย';

  const vnTone: 'normal' | 'happy' | 'alert' = validationError
    ? 'alert'
    : isFormReady
      ? 'happy'
      : 'normal';

  const { typedText: typedDialogue, isTyping: isVnTyping } = useVnDialogue(vnDialogue, {
    active: showLogin,
    tone: vnTone,
    keyTrigger: validationError?.nonce ?? 0,
  });

  const handleFieldFocus = (field: 'id' | 'name' | 'institution') => {
    setFocusedField(field);
  };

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

      <div
        ref={soundControlRef}
        className="entry-sound-control"
        role="group"
        aria-label="ควบคุมเสียงเกม"
      >
        <div
          id="entry-sound-popover"
          className={`entry-volume-pill ${soundOpen ? 'is-open' : ''}`}
          aria-hidden={!soundOpen}
        >
          <button
            type="button"
            className={`entry-volume-mute-btn ${effectiveVolume === 0 ? 'is-muted' : ''}`}
            onClick={toggleSound}
            tabIndex={soundOpen ? 0 : -1}
            aria-label={effectiveVolume === 0 ? 'เปิดเสียงประกอบเกม' : 'ปิดเสียงประกอบเกม'}
            title={effectiveVolume === 0 ? 'เปิดเสียง' : 'ปิดเสียง'}
          >
            {effectiveVolume === 0 ? (
              <VolumeX size={15} aria-hidden="true" />
            ) : effectiveVolume < 50 ? (
              <Volume1 size={15} aria-hidden="true" />
            ) : (
              <Volume2 size={15} aria-hidden="true" />
            )}
          </button>
          <input
            type="range"
            className="entry-volume-slider"
            min={0}
            max={100}
            step={5}
            tabIndex={soundOpen ? 0 : -1}
            value={effectiveVolume}
            onChange={handleVolumeChange}
            aria-label="ปรับระดับเสียงเกม"
            style={{ '--vol-pct': `${effectiveVolume}%` } as React.CSSProperties}
          />
          <span className="entry-volume-pct" aria-hidden="true">{effectiveVolume}%</span>
        </div>
        <button
          type="button"
          className={`entry-sound-toggle ${soundOpen ? 'is-open' : ''}`}
          onClick={toggleSoundPanel}
          aria-expanded={soundOpen}
          aria-controls="entry-sound-popover"
          aria-label={soundOpen ? 'ซ่อนตัวปรับระดับเสียง' : 'เปิด/ปรับระดับเสียงเกม'}
          title={soundOpen ? 'ซ่อนแถบปรับเสียง' : 'ปรับระดับเสียง'}
        >
          {effectiveVolume === 0 ? (
            <VolumeX size={20} aria-hidden="true" />
          ) : effectiveVolume < 50 ? (
            <Volume1 size={20} aria-hidden="true" />
          ) : (
            <Volume2 size={20} aria-hidden="true" />
          )}
        </button>
      </div>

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

            {/* Bouncing & floating crisp high-res hand-drawn CardioSim title badge */}
            <div className="cover-logo-wrap" aria-hidden="true">
              <img
                className="cover-logo-art"
                src={ASSETS.ui.cardioSimLogoHd}
                alt=""
                draggable={false}
                decoding="async"
              />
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
                <img
                  className="login-logo-art"
                  src={ASSETS.ui.cardioSimLogoHd}
                  alt=""
                  draggable={false}
                  decoding="async"
                />
              </div>

              <div className="login-nurse-host" aria-hidden="true">
                <AnimatedNurse
                  excited={isFormReady || focusedField !== null}
                  speaking={isVnTyping}
                  flip
                />
              </div>

              <div
                className={`login-vn-bubble ${isFormReady ? 'is-ready' : ''} ${validationError ? 'is-alert' : ''}`}
                aria-hidden="true"
              >
                <span className={`login-vn-speaker ${validationError ? 'is-alert' : ''}`}>
                  {validationError ? <AlertCircle size={11} /> : <Sparkles size={11} />}
                  <span>{validationError ? 'พี่พยาบาล · เตือนความจำ' : 'พี่พยาบาล · WARD 01'}</span>
                </span>
                <p className="login-vn-text-wrap">
                  <span className="login-vn-ghost">{vnDialogue}</span>
                  <span className="login-vn-typed">
                    {typedDialogue}
                    {isVnTyping && <span className="login-vn-cursor">|</span>}
                  </span>
                </p>
                {!isVnTyping && <span className="login-vn-caret">▼</span>}
              </div>

              <div className="login-clipboard-card">
                <img
                  className="login-clipboard-art"
                  src={ASSETS.ui.loginClipboard}
                  alt=""
                  aria-hidden="true"
                  draggable={false}
                />
                <form className="illustrated-login-form" onSubmit={submit} noValidate>
                  <div className={`login-paper-inner ${isFormReady ? 'is-ready' : ''}`}>
                    <div className="login-duty-card">
                      <div className="login-duty-top">
                        <span className="login-roster-title">
                          <HeartPulse size={14} aria-hidden="true" />
                          <span>NURSE DUTY PASS · WARD 01</span>
                        </span>
                        <span className={`login-level-pill ${isFormReady ? 'is-ready' : ''}`} aria-hidden="true">
                          {isFormReady ? 'RANK: ACTIVE ♥' : 'PASS BUILDER'}
                        </span>
                      </div>
                      <h1 ref={heading} tabIndex={-1}>
                        {cloudAuthEnabled && authProfile
                          ? authProfile.isProfileComplete && !isEditingCloudProfile
                            ? 'ยินดีต้อนรับกลับเข้าเวร'
                            : 'ยืนยันข้อมูลผู้เรียน'
                          : 'เข้าสู่บทเรียน'}
                      </h1>
                      <p>
                        {cloudAuthEnabled && authProfile
                          ? authProfile.isProfileComplete && !isEditingCloudProfile
                            ? 'บัญชี Google พร้อมซิงค์ความคืบหน้าอัตโนมัติทุกอุปกรณ์'
                            : 'กรอกรหัสนักศึกษาและชื่อภาษาไทยครั้งแรกเพื่อบันทึกผลและพิมพ์ใบประกาศ'
                          : 'ลงชื่อเข้าเวรเพื่อบันทึกคะแนนและรับใบรับรอง'}
                      </p>

                      {cloudAuthEnabled && authError && (
                        <div
                          className="mt-2.5 p-2.5 rounded-xl bg-[#fff0eb] border-2 border-[#de8a78] text-[#963b2a] text-xs font-bold flex items-start gap-2 text-left"
                          role="alert"
                        >
                          <AlertCircle size={15} className="shrink-0 mt-0.5" />
                          <span>{authError}</span>
                        </div>
                      )}

                      {cloudAuthEnabled && !authProfile && (
                        <div className="mt-3 mb-2 space-y-2">
                          <button
                            type="button"
                            onClick={() => void handleGoogleLoginClick()}
                            disabled={authLoading || googleSubmitting}
                            className="w-full py-2.5 px-4 rounded-2xl bg-white hover:bg-[#f4fafe] text-[#173d5c] border-2 border-[#3f4b53] font-extrabold text-xs sm:text-sm flex items-center justify-center gap-2.5 shadow-[0_3px_0_#9bd5ee] transition-transform hover:-translate-y-0.5 active:translate-y-0.5 disabled:opacity-60"
                          >
                            <svg width="18" height="18" viewBox="0 0 48 48" aria-hidden="true">
                              <path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z" />
                              <path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z" />
                              <path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z" />
                              <path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z" />
                            </svg>
                            <span>
                              {googleSubmitting || authLoading
                                ? 'กำลังเชื่อมต่อ Google...'
                                : 'เข้าสู่ระบบด้วย Google (แนะนำ · เซฟข้ามเครื่องได้)'}
                            </span>
                          </button>
                          <p className="text-[11px] text-[#4a6c85] font-semibold flex items-center justify-center gap-1">
                            <Cloud size={13} className="text-[#216c99]" />
                            <span>รองรับบัญชี Google ทุกบัญชี และอีเมล มข. (@kkumail.com / @kku.ac.th)</span>
                          </p>
                          <div className="flex items-center gap-2 pt-1 text-[10px] font-bold text-[#6c8a9e] uppercase tracking-wider">
                            <span className="h-px flex-1 bg-[#c5dfee]" />
                            <span>หรือกรอกเพื่อทดลองเล่นบนเครื่องนี้</span>
                            <span className="h-px flex-1 bg-[#c5dfee]" />
                          </div>
                        </div>
                      )}

                      {cloudAuthEnabled && authProfile && (
                        <div className="mt-2.5 mb-2 p-2.5 rounded-2xl bg-[#edf7fc] border-2 border-[#9ecbe2] flex flex-wrap items-center justify-between gap-2 text-left">
                          <div className="min-w-0">
                            <span className="inline-flex items-center gap-1 text-[10px] font-extrabold text-[#1f6c4a] uppercase">
                              <Cloud size={12} /> เชื่อมต่อบัญชี Google แล้ว
                            </span>
                            <p className="text-xs font-extrabold text-[#173d5c] truncate">
                              {authProfile.email}
                            </p>
                          </div>
                          {onSignOut && (
                            <button
                              type="button"
                              onClick={() => void onSignOut()}
                              className="px-2.5 py-1 rounded-full bg-white border border-[#8eb6cf] text-[11px] font-bold text-[#2e5975] hover:bg-[#dff1fc] inline-flex items-center gap-1"
                            >
                              <LogOut size={12} />
                              <span>เปลี่ยนบัญชี</span>
                            </button>
                          )}
                        </div>
                      )}

                      {!showReturningCloudCard && (
                        <div className="login-sync-bar" aria-hidden="true">
                          <div className="login-sync-track">
                            <span
                              className={`login-sync-fill ${isFormReady ? 'is-ready' : ''}`}
                              style={{ width: `${syncPercent}%` }}
                            />
                          </div>
                          <span className="meter-label">
                            {isFormReady ? '2/2 READY!' : `${completedRequired}/2 REQUIRED`}
                          </span>
                        </div>
                      )}
                    </div>

                    {showReturningCloudCard && authProfile ? (
                      <div className="space-y-3 py-1">
                        <div className="rounded-2xl bg-[#fffdf5] border-2 border-[#9ecbe2] p-3.5 text-left space-y-1.5">
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-[11px] font-bold text-[#4a6c85]">รหัสนักศึกษา</span>
                            <span className="text-xs font-mono font-extrabold text-[#216c99]">
                              {authProfile.studentId}
                            </span>
                          </div>
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-[11px] font-bold text-[#4a6c85]">ชื่อ–นามสกุล</span>
                            <span className="text-xs font-extrabold text-[#173d5c]">
                              {authProfile.name}
                            </span>
                          </div>
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-[11px] font-bold text-[#4a6c85]">สถาบัน</span>
                            <span className="text-[11px] font-bold text-[#2e5975] text-right">
                              {authProfile.institution}
                            </span>
                          </div>
                          {savedStageLabel && (
                            <div className="pt-1.5 mt-1.5 border-t border-[#d8eaf4] flex items-center justify-between gap-2">
                              <span className="text-[11px] font-bold text-[#4a6c85]">ความคืบหน้าล่าสุด</span>
                              <span className="px-2.5 py-0.5 rounded-full bg-[#e5f5ec] border border-[#7eb79c] text-[#1f6c4a] text-[11px] font-extrabold">
                                {savedStageLabel}
                              </span>
                            </div>
                          )}
                        </div>

                        <div className="flex flex-col gap-2">
                          <button
                            type="button"
                            onClick={() => onContinueCloudSession?.()}
                            className="w-full py-3 px-4 rounded-2xl bg-gradient-to-r from-[#216c99] to-[#2e86ba] hover:from-[#1a587e] hover:to-[#216c99] text-white font-extrabold text-sm flex items-center justify-center gap-2 shadow-[0_3px_0_#13415d] transition-transform hover:-translate-y-0.5"
                          >
                            <Play size={16} />
                            <span>
                              {savedStageLabel ? 'เข้าสู่บทเรียนต่อจากที่เซฟไว้' : 'เข้าสู่บทเรียน'}
                            </span>
                          </button>

                          <div className="flex flex-wrap items-center justify-center gap-2">
                            <button
                              type="button"
                              onClick={() => setIsEditingCloudProfile(true)}
                              className="px-3 py-1.5 rounded-full bg-[#edf7fc] border border-[#8eb6cf] text-[#173d5c] text-xs font-bold hover:bg-[#dff1fc] inline-flex items-center gap-1.5"
                            >
                              <Edit3 size={13} />
                              <span>แก้ไขข้อมูลผู้เรียน</span>
                            </button>

                            {authProfile.role === 'admin' && onOpenAdminExport && (
                              <button
                                type="button"
                                onClick={onOpenAdminExport}
                                className="px-3 py-1.5 rounded-full bg-[#fff6dd] border border-[#edbd6d] text-[#7a5414] text-xs font-extrabold hover:bg-[#feefc3] inline-flex items-center gap-1.5"
                              >
                                <Database size={13} />
                                <span>ส่งออกข้อมูลวิจัย (Admin)</span>
                              </button>
                            )}
                          </div>
                        </div>
                      </div>
                    ) : (
                    <>
                    <div className="login-fields-stack">
                      <div className="login-field-block">
                        <label htmlFor="entry-student-id">
                          <span className="login-label-group">
                            <span className="login-step-chip">01</span>
                            <span>รหัสนักศึกษา</span>
                          </span>
                          <span
                            className={`login-field-state ${idValid ? 'is-ok' : validationError?.field === 'id' ? 'is-error' : ''}`}
                            aria-hidden="true"
                          >
                            {idValid ? '✓ กรอกแล้ว' : validationError?.field === 'id' ? '! กรอกก่อนนะ' : 'จำเป็น *'}
                          </span>
                        </label>
                        <div
                          key={validationError?.field === 'id' ? `err-id-${validationError.nonce}` : 'id'}
                          className={`login-input-wrap ${idValid ? 'is-filled' : ''} ${focusedField === 'id' ? 'is-active' : ''} ${validationError?.field === 'id' ? 'is-error' : ''}`}
                        >
                          <span className="login-field-badge login-field-badge--id" aria-hidden="true">
                            <BadgeInfo size={18} />
                          </span>
                          <input
                            ref={idInputRef}
                            id="entry-student-id"
                            name="studentId"
                            autoComplete="username"
                            required
                            maxLength={80}
                            pattern=".*\S.*"
                            aria-invalid={validationError?.field === 'id' || undefined}
                            value={studentId}
                            onFocus={() => handleFieldFocus('id')}
                            onBlur={() => setFocusedField(prev => (prev === 'id' ? null : prev))}
                            onChange={e => {
                              setStudentId(e.target.value);
                              if (e.target.value.trim()) {
                                setValidationError(prev => (prev?.field === 'id' ? null : prev));
                              }
                            }}
                            placeholder="เช่น 67010001"
                          />
                        </div>
                        {validationError?.field === 'id' && (
                          <div
                            key={`toast-id-${validationError.nonce}`}
                            className="login-game-toast"
                            role="alert"
                          >
                            <span className="login-game-toast-badge" aria-hidden="true">
                              <AlertCircle size={13} />
                            </span>
                            <span>กรุณากรอกรหัสนักศึกษาตรงนี้ก่อนนะ!</span>
                          </div>
                        )}
                      </div>

                      <div className="login-field-block">
                        <label htmlFor="entry-name">
                          <span className="login-label-group">
                            <span className="login-step-chip">02</span>
                            <span>ชื่อ–นามสกุล</span>
                          </span>
                          <span
                            className={`login-field-state ${nameValid ? 'is-ok' : validationError?.field === 'name' ? 'is-error' : ''}`}
                            aria-hidden="true"
                          >
                            {nameValid ? '✓ กรอกแล้ว' : validationError?.field === 'name' ? '! กรอกก่อนนะ' : 'จำเป็น *'}
                          </span>
                        </label>
                        <div
                          key={validationError?.field === 'name' ? `err-name-${validationError.nonce}` : 'name'}
                          className={`login-input-wrap ${nameValid ? 'is-filled' : ''} ${focusedField === 'name' ? 'is-active' : ''} ${validationError?.field === 'name' ? 'is-error' : ''}`}
                        >
                          <span className="login-field-badge login-field-badge--user" aria-hidden="true">
                            <User size={18} />
                          </span>
                          <input
                            ref={nameInputRef}
                            id="entry-name"
                            name="name"
                            autoComplete="name"
                            required
                            maxLength={160}
                            pattern=".*\S.*"
                            aria-invalid={validationError?.field === 'name' || undefined}
                            value={name}
                            onFocus={() => handleFieldFocus('name')}
                            onBlur={() => setFocusedField(prev => (prev === 'name' ? null : prev))}
                            onChange={e => {
                              setName(e.target.value);
                              if (e.target.value.trim()) {
                                setValidationError(prev => (prev?.field === 'name' ? null : prev));
                              }
                            }}
                            placeholder="เช่น นางสาวใจดี รักพยาบาล"
                          />
                        </div>
                        {validationError?.field === 'name' && (
                          <div
                            key={`toast-name-${validationError.nonce}`}
                            className="login-game-toast"
                            role="alert"
                          >
                            <span className="login-game-toast-badge" aria-hidden="true">
                              <AlertCircle size={13} />
                            </span>
                            <span>กรุณากรอกชื่อ–นามสกุลตรงนี้ก่อนนะ!</span>
                          </div>
                        )}
                      </div>

                      <div className="login-field-block">
                        <label htmlFor="entry-institution">
                          <span className="login-label-group">
                            <span className="login-step-chip is-opt">03</span>
                            <span>สถาบันการศึกษา / ชั้นปี</span>
                          </span>
                          <span className={`login-field-state ${institutionValid ? 'is-ok' : 'is-opt'}`} aria-hidden="true">
                            {institutionValid ? '✓ กรอกแล้ว' : 'ไม่บังคับ'}
                          </span>
                        </label>
                        <div
                          className={`login-input-wrap ${institutionValid ? 'is-filled' : ''} ${focusedField === 'institution' ? 'is-active' : ''}`}
                        >
                          <span className="login-field-badge login-field-badge--school" aria-hidden="true">
                            <GraduationCap size={18} />
                          </span>
                          <input
                            id="entry-institution"
                            name="institution"
                            autoComplete="organization"
                            maxLength={200}
                            value={institution}
                            onFocus={() => handleFieldFocus('institution')}
                            onBlur={() => setFocusedField(prev => (prev === 'institution' ? null : prev))}
                            onChange={e => setInstitution(e.target.value)}
                            placeholder="เช่น คณะพยาบาลศาสตร์ ชั้นปีที่ 3"
                          />
                        </div>
                      </div>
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
                        <span className={`login-duty-stamp ${isFormReady ? 'is-ready' : ''}`} aria-hidden="true">
                          {isFormReady ? 'ON DUTY ✓' : 'QUEST 01'}
                        </span>
                        <small className={isFormReady ? 'is-ready-hint' : ''}>
                          {savingProfile
                            ? 'กำลังบันทึกข้อมูลขึ้น Cloud...'
                            : isFormReady
                              ? 'พร้อมแล้ว! กดปุ่มหัวใจ Login →'
                              : 'Pre-Test → ใบความรู้ → ดูแล 2 เคสผู้ป่วย'}
                        </small>
                      </div>
                    </div>
                    </>
                    )}
                  </div>

                  {!showReturningCloudCard && (
                    <button
                      type="submit"
                      disabled={savingProfile}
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
                      <span className="login-submit-mobile-label">
                        {savingProfile ? 'กำลังบันทึก...' : 'เข้าสู่บทเรียน (Login)'}
                      </span>
                    </button>
                  )}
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
