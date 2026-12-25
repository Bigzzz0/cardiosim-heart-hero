import {Opening} from '../../course/Opening';
import { observeReducedMotion, reducedMotion } from '../../course/preferences';
import React, { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import {
  Activity,
  AlertCircle,
  ArrowLeft,
  BadgeInfo,
  GraduationCap,
  HeartPulse,
  Sparkles,
  Stethoscope,
  Syringe,
  User,
  Volume1,
  Volume2,
  VolumeX
} from 'lucide-react';
import { StudentProfile } from '../../types/game';
import { clinicalAudio, useMusicMood } from '../../services/clinicalAudioEngine';
import { IllustratedButton } from '../ui/IllustratedButton';
import { AnimatedNurse } from '../ui/AnimatedNurse';
import { ASSETS, wardBackdropSet } from '../../constants/assets';
import { useVnDialogue } from '../../hooks/useVnDialogue';
import '../../illustrated-entry.css';

import {Resume} from '../../course/Resume';
import type {CourseSession} from '../../course/session';
import { cleanName, nameLimit, readName, saveName } from '../../course/playerName';
import '../../course/entry.css';
import '../../course/entry-fit.css';
import '../../course/entry-cover.css';
type Stage0LandingProps =
  | { onPlay: () => void; onResume?: never; onStartGame?: never }
  | { onPlay?: never; onResume?: (s: CourseSession) => void; onStartGame: (profile: StudentProfile) => void };

// Things floating beside the nurse on the cover. Tapping them is only for fun; nothing is scored.
const coverProps = [
  { id: 'bandaid', art: ASSETS.ui.coverBandaid, label: 'หยิบพลาสเตอร์ปิดแผล', line: 'พลาสเตอร์ปิดแผล เก็บแล้วค่ะ!' },
  { id: 'pills', art: ASSETS.ui.coverPills, label: 'หยิบแผงยา', line: 'แผงยา หยิบมาแล้วค่ะ!' },
  { id: 'firstaid', art: ASSETS.ui.coverFirstaid, label: 'หยิบกระเป๋าพยาบาล', line: 'กระเป๋าพยาบาล พร้อมลุย!' },
] as const;
type CoverProp = (typeof coverProps)[number]['id'];

export const Stage0Landing: React.FC<Stage0LandingProps> = ({ onStartGame, onResume, onPlay }) => {
  const [showLogin, setShowLogin] = useState(false);
  const [startExcited, setStartExcited] = useState(false);
  const [packed, setPacked] = useState<CoverProp[]>([]);
  const [picked, setPicked] = useState<{ id: CoverProp; line: string; nonce: number } | null>(null);
  const [missingLogo, setMissingLogo] = useState(false);
  const [isMuted, setIsMuted] = useState(() => clinicalAudio.getIsMuted());
  const [volume, setVolume] = useState(() => Math.round(clinicalAudio.getVolume() * 100));
  const [soundOpen, setSoundOpen] = useState(false);
  const lastNonZeroVolumeRef = useRef(Math.max(10, Math.round(clinicalAudio.getVolume() * 100) || 70));
  const soundControlRef = useRef<HTMLDivElement>(null);
  const soundToggleRef = useRef<HTMLButtonElement>(null);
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
  const prefersReduced = useSyncExternalStore(observeReducedMotion, reducedMotion, () => true);

  useMusicMood('title');

  useEffect(() => {
    if (showLogin) {
      heading.current?.focus();
    } else if (shouldRestoreStartFocus.current) {
      shouldRestoreStartFocus.current = false;
      start.current?.querySelector('button')?.focus();
    }
  }, [showLogin]);

  useEffect(() => {
    const scene = coverSceneRef.current;
    if (!scene || prefersReduced) return;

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

      scene.style.setProperty('--mx', current.x.toFixed(4));
      scene.style.setProperty('--my', current.y.toFixed(4));
      rafId = window.requestAnimationFrame(tick);
    };

    window.addEventListener('pointermove', onPointerMove, { passive: true });
    document.addEventListener('mouseleave', onPointerLeave);
    rafId = window.requestAnimationFrame(tick);

    return () => {
      window.removeEventListener('pointermove', onPointerMove);
      document.removeEventListener('mouseleave', onPointerLeave);
      window.cancelAnimationFrame(rafId);
      // Restore the neutral CSS pose as soon as motion is reduced, without
      // replacing the active login form or moving focus out of a field.
      scene.style.removeProperty('--mx');
      scene.style.removeProperty('--my');
    };
  }, [prefersReduced]);

  useEffect(() => {
    if (!soundOpen) return undefined;
    const onPointerDown = (event: PointerEvent) => {
      if (soundControlRef.current && !soundControlRef.current.contains(event.target as Node)) {
        setSoundOpen(false);
      }
    };
    document.addEventListener('pointerdown', onPointerDown);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown);
    };
  }, [soundOpen]);

  const toggleSoundPanel = () => setSoundOpen(open => !open);

  const toggleSound = () => {
    if (isMuted || volume === 0) {
      const restoreVol = lastNonZeroVolumeRef.current || 70;
      clinicalAudio.setMuted(false);
      clinicalAudio.setVolume(restoreVol / 100);
      setIsMuted(false);
      setVolume(restoreVol);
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
      // This compact cover control shows zero while muted. Raising it is an
      // explicit play gesture, unlike adjusting the level in course settings.
      if (isMuted) clinicalAudio.setMuted(false);
      setIsMuted(false);
    }
  };

  const effectiveVolume = isMuted ? 0 : volume;

  const openLogin = () => {
    clinicalAudio.cue('open');
    if (onPlay) return onPlay();
    setShowLogin(true);
  };

  const pickProp = ({ id, line }: (typeof coverProps)[number], step: number) => {
    const next = packed.includes(id) ? packed : [...packed, id];
    const complete = next.length === coverProps.length;
    clinicalAudio.cue('pick', { step });
    setPacked(next);
    setPicked(last => ({
      id,
      line: complete ? 'ของครบแล้ว กด START เข้าเวรได้เลย!' : line,
      nonce: (last?.nonce ?? 0) + 1,
    }));
  };

  const coverLine = startExcited
    ? 'ไปกันเลยค่ะ ฮีโร่หัวใจ!'
    : picked?.line ?? 'พร้อมเข้าเวรหรือยังคะ?';

  const closeLogin = () => {
    clinicalAudio.cue('close');
    setValidationError(null);
    shouldRestoreStartFocus.current = true;
    setShowLogin(false);
  };

  const submit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!studentId.trim()) {
      setValidationError({ field: 'id', nonce: Date.now() });
      setFocusedField('id');
      clinicalAudio.cue('wrong');
      idInputRef.current?.focus();
      return;
    }
    if (!name.trim()) {
      setValidationError({ field: 'name', nonce: Date.now() });
      setFocusedField('name');
      clinicalAudio.cue('wrong');
      nameInputRef.current?.focus();
      return;
    }
    setValidationError(null);
    clinicalAudio.cue('stage');
    saveName(studentId.trim(), name);
    onStartGame?.({ studentId: studentId.trim(), name: cleanName(name), institution: institution.trim() });
  };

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
        ? 'บัตรพร้อมแล้วค่ะ กด Login เพื่อเข้าสู่บทเรียนได้เลย ♡'
        : focusedField === 'id'
          ? 'ครั้งหน้าเลือก “เล่นต่อ · ประวัติ” ที่หน้าปก แล้วใส่รหัสเดิมในเบราว์เซอร์นี้ค่ะ'
          : focusedField === 'name'
            ? 'ระบุชื่อ–นามสกุลสำหรับพิมพ์บนบัตรประจำตัวและใบรับรองค่ะ!'
            : focusedField === 'institution'
              ? 'เพิ่มชื่อสถาบันหรือชั้นปีไว้บนบัตรพยาบาลได้เลย (ไม่บังคับค่ะ)'
              : 'เริ่มรอบใหม่ที่นี่ค่ะ ถ้าเคยเล่นแล้ว ให้กลับหน้าปกแล้วเลือก “เล่นต่อ · ประวัติ”';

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
          <Opening/>
          <img
            className="illustrated-cover-art"
            src={ASSETS.ui.coverBackdrop}
            alt="CardioSim เกมจำลองการพยาบาลผู้ป่วยโรคหัวใจ"
          />
          <div className="cover-sky-light" aria-hidden="true"><i className="cover-rays" /></div>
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
        onKeyDown={(event) => {
          if (soundOpen && event.key === 'Escape') {
            event.preventDefault();
            soundToggleRef.current?.focus({ preventScroll: true });
            setSoundOpen(false);
          }
        }}
        onBlur={(event) => {
          if (event.relatedTarget && !event.currentTarget.contains(event.relatedTarget)) setSoundOpen(false);
        }}
      >
        <button
          ref={soundToggleRef}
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
            aria-valuetext={`${effectiveVolume}%`}
            style={{ '--vol-pct': `${effectiveVolume}%` } as React.CSSProperties}
          />
          <span className="entry-volume-pct" aria-hidden="true">{effectiveVolume}%</span>
        </div>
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
              <span className="cover-rise cover-rise--1" />
              <span className="cover-rise cover-rise--2" />
              <span className="cover-rise cover-rise--3" />
              <span className="cover-rise cover-rise--4" />
            </div>

            {/* Bouncing & floating crisp high-res hand-drawn CardioSim title badge */}
            <div className="cover-logo-wrap" aria-hidden="true">
              {missingLogo ? (
                <span className="entry-brand-text">CardioSim<small>Heart Hero</small></span>
              ) : (
                <img
                  className="cover-logo-art"
                  src={ASSETS.ui.cardioSimLogoHd}
                  onError={() => setMissingLogo(true)}
                  alt=""
                  draggable={false}
                  decoding="async"
                />
              )}
            </div>

            <div
              className="illustrated-cover-start"
              ref={start}
              onMouseEnter={() => setStartExcited(true)}
              onMouseLeave={() => setStartExcited(false)}
              onFocus={() => setStartExcited(true)}
              onBlur={() => setStartExcited(false)}
            >
              <i className="spark-pair" aria-hidden="true"/>
              <IllustratedButton artwork="start" onClick={openLogin}>เริ่มเกม START</IllustratedButton>
              {!onPlay && <Resume resume={onResume}/>}
            </div>

            {/* The nurse, her greeting and the props share one box, so they keep together at every size. */}
            <div className="cover-nurse-stage">
              <AnimatedNurse excited={startExcited} />
              <p className="cover-bubble" aria-hidden="true">
                <span key={coverLine}>{coverLine}</span>
              </p>
              {coverProps.map((prop, step) => (
                <button
                  key={prop.id}
                  type="button"
                  className={`cover-prop cover-prop--${prop.id}`}
                  aria-label={prop.label}
                  data-packed={packed.includes(prop.id) || undefined}
                  onClick={() => pickProp(prop, step)}
                >
                  <img src={prop.art} alt="" draggable={false} />
                  {picked?.id === prop.id && (
                    <span className="cover-burst" key={picked.nonce} aria-hidden="true"><i /><i /><i /><i /><i /><i /></span>
                  )}
                </button>
              ))}
              <span className="sr-only" role="status">{picked?.line}</span>
            </div>

            {/* Clouds in front of the nurse give the scene a floor. */}
            <svg className="cover-clouds" viewBox="0 0 1600 240" preserveAspectRatio="xMidYMax slice" aria-hidden="true" focusable="false">
              <path className="cover-clouds-back" d="M-60 120H1660V240H-60ZM-60 120a80 80 0 1 1 160 0a80 80 0 1 1 -160 0ZM82 130a58 58 0 1 1 116 0a58 58 0 1 1 -116 0ZM173 106a82 82 0 1 1 164 0a82 82 0 1 1 -164 0ZM325 122a60 60 0 1 1 120 0a60 60 0 1 1 -120 0ZM416 104a74 74 0 1 1 148 0a74 74 0 1 1 -148 0ZM554 130a56 56 0 1 1 112 0a56 56 0 1 1 -112 0ZM631 102a84 84 0 1 1 168 0a84 84 0 1 1 -168 0ZM785 120a60 60 0 1 1 120 0a60 60 0 1 1 -120 0ZM874 110a76 76 0 1 1 152 0a76 76 0 1 1 -152 0ZM1017 128a58 58 0 1 1 116 0a58 58 0 1 1 -116 0ZM1096 106a84 84 0 1 1 168 0a84 84 0 1 1 -168 0ZM1250 122a60 60 0 1 1 120 0a60 60 0 1 1 -120 0ZM1342 108a78 78 0 1 1 156 0a78 78 0 1 1 -156 0ZM1474 116a66 66 0 1 1 132 0a66 66 0 1 1 -132 0ZM1550 110a70 70 0 1 1 140 0a70 70 0 1 1 -140 0Z" />
              <path className="cover-clouds-front" d="M-60 160H1660V240H-60ZM-84 166a74 74 0 1 1 148 0a74 74 0 1 1 -148 0ZM28 174a62 62 0 1 1 124 0a62 62 0 1 1 -124 0ZM120 162a80 80 0 1 1 160 0a80 80 0 1 1 -160 0ZM262 174a58 58 0 1 1 116 0a58 58 0 1 1 -116 0ZM349 168a76 76 0 1 1 152 0a76 76 0 1 1 -152 0ZM483 172a62 62 0 1 1 124 0a62 62 0 1 1 -124 0ZM573 162a82 82 0 1 1 164 0a82 82 0 1 1 -164 0ZM722 176a58 58 0 1 1 116 0a58 58 0 1 1 -116 0ZM807 166a78 78 0 1 1 156 0a78 78 0 1 1 -156 0ZM950 174a60 60 0 1 1 120 0a60 60 0 1 1 -120 0ZM1035 164a80 80 0 1 1 160 0a80 80 0 1 1 -160 0ZM1180 174a60 60 0 1 1 120 0a60 60 0 1 1 -120 0ZM1270 164a80 80 0 1 1 160 0a80 80 0 1 1 -160 0ZM1410 172a60 60 0 1 1 120 0a60 60 0 1 1 -120 0ZM1502 166a78 78 0 1 1 156 0a78 78 0 1 1 -156 0Z" />
            </svg>
          </div>

        </div>
      ) : (
        <>
          <img
            className="illustrated-login-bg"
            src={ASSETS.ui.loginBackdrop}
            srcSet={wardBackdropSet}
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
                {missingLogo ? (
                  <span className="entry-brand-text">CardioSim<small>Heart Hero</small></span>
                ) : (
                  <img
                    className="login-logo-art"
                    src={ASSETS.ui.cardioSimLogoHd}
                    onError={() => setMissingLogo(true)}
                    alt=""
                    draggable={false}
                    decoding="async"
                  />
                )}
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
                          <span title={name.trim()}>{name.trim() || 'บัตรนักศึกษาพยาบาล'}</span>
                        </span>
                        <span className={`login-level-pill ${isFormReady ? 'is-ready' : ''}`} aria-hidden="true">
                          {isFormReady ? 'พร้อมแล้ว ♥' : 'WARD 01'}
                        </span>
                      </div>
                      <h1 ref={heading} tabIndex={-1}>เข้าสู่บทเรียน</h1>
                      <p id="entry-round-note">เริ่มรอบใหม่ · บันทึกในเบราว์เซอร์นี้</p>
                      <div className="login-sync-bar" aria-hidden="true">
                        <div className="login-sync-track">
                          <span
                            className={`login-sync-fill ${isFormReady ? 'is-ready' : ''}`}
                            style={{ width: `${syncPercent}%` }}
                          />
                        </div>
                        <span className="meter-label">
                          {isFormReady ? '2/2 พร้อมแล้ว' : `${completedRequired}/2 ช่องสำคัญ`}
                        </span>
                      </div>
                    </div>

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
                            aria-describedby={validationError?.field === 'id' ? 'entry-id-error' : undefined}
                            value={studentId}
                            onFocus={() => handleFieldFocus('id')}
                            onBlur={() => {
                              setFocusedField(prev => (prev === 'id' ? null : prev));
                              // A returning student on this device does not type the same name twice.
                              if (studentId.trim() && !name) setName(readName(studentId.trim()) ?? '');
                            }}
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
                            id="entry-id-error"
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
                            maxLength={nameLimit}
                            pattern=".*\S.*"
                            aria-invalid={validationError?.field === 'name' || undefined}
                            aria-describedby={validationError?.field === 'name' ? 'entry-name-error' : undefined}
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
                            id="entry-name-error"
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
                          {isFormReady
                            ? 'ตรวจชื่อบนเกียรติบัตรก่อนเริ่ม'
                            : 'ผ่านทั้ง 2 เคส เพื่อรับเกียรติบัตร'}
                        </small>
                      </div>
                    </div>
                  </div>

                  <button
                    type="submit"
                    className={`illustrated-login-submit ${isFormReady ? 'is-ready' : ''}`}
                    aria-label="เข้าสู่บทเรียน"
                    aria-describedby="entry-round-note"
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

    </section>
  );
};
