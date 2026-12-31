import { reducedMotion } from '../../course/preferences';
import { prefetchGameRoomChunks } from '../../course/prefetchGameRoom';
import {starsFor} from '../../game/systems/ScoreSystem';
import { checkpointKey, type Results } from '../../types/courseProgress';
import React, { useMemo, useState } from 'react';
import {
  Activity,
  ArrowRight,
  Award,
  ChevronDown,
  ClipboardList,
  ClipboardPen,
  Clock,
  Droplets,
  HeartPulse,
  Pill,
  Play,
  RotateCcw,
  ShieldCheck,
  Siren,
  SkipForward,
  Stethoscope,
  Wind,
  Sparkles,
  UserRound,
  X,
  Columns2,
} from 'lucide-react';
import { clinicalAudio } from '../../services/clinicalAudioEngine';
import { ASSETS, wardBackdropSet } from '../../constants/assets';
import { AnimatedNurse } from '../ui/AnimatedNurse';
import { useVnDialogue } from '../../hooks/useVnDialogue';
import { MiniGameShelf } from '../../game/minigames/MiniGames';
import { CareStarArt } from '../../game/components/MissionRewardIllustrations';
import './scenario-select.css';

interface Stage3ScenarioSelectProps {
  studentId?: string;
  results?: Results;
  onSelectScenario: (scenarioId: string) => void | Promise<boolean>;
  onSkip?: () => void;
}

type CaseProgressStatus = 'none' | 'in_progress' | 'summary_checkpoint' | 'cleared' | 'practice';

const progressLabels: Record<CaseProgressStatus, string> = {
  none: 'ยังไม่เริ่ม',
  in_progress: 'เล่นค้างไว้',
  summary_checkpoint: 'มีจุดเล่นต่อ',
  cleared: 'จบแล้ว',
  practice: 'ฝึกแล้ว · ไม่คิดคะแนน',
};

const isPlayed = (status: CaseProgressStatus) => status === 'cleared' || status === 'practice';

function readCaseProgress(checkpointCaseId: string, studentId?: string, result?: Results[keyof Results]): CaseProgressStatus {
  if (result) return result.scoreStatus === 'unscored' ? 'practice' : 'cleared';
  if (typeof window === 'undefined') return 'none';
  try {
    const raw = window.localStorage.getItem(checkpointKey(checkpointCaseId,studentId));
    if (!raw) return 'none';
    const data = JSON.parse(raw) as { mission?: unknown };
    // The room can reach its summary even if the separate course-result write failed.
    if (data?.mission === 'CASE_SUMMARY') return 'summary_checkpoint';
    if (typeof data?.mission === 'string') {
      return 'in_progress';
    }
    return 'none';
  } catch {
    return 'none';
  }
}

const scenarios = [
  {
    id: 'case-01',
    checkpointCaseId: 'cardiosim-vertical-slice',
    number: 1,
    cardVariant: 'blue' as const,
    heartRate: 108,
    rhythm: 'ชีพจร',
    urgent: false,
    duration: '~5 นาที',
    title: 'หัวใจล้มเหลวกำเริบร่วมกับภาวะน้ำเกิน',
    patient: 'หญิง 65 ปี · Chronic Heart Failure, Hypertension',
    description:
      'ผู้ป่วยเหนื่อยหอบ นอนราบไม่ได้ น้ำหนักเพิ่มและขาบวม ฝึกประเมินและดูแลเมื่ออาการเปลี่ยนแปลง',
    skills: [
      { name: 'ตรวจร่างกาย', Icon: Stethoscope },
      { name: '12-Lead EKG', Icon: Activity },
      { name: 'บริหารยา', Icon: Pill },
      { name: 'บันทึก I/O', Icon: ClipboardPen },
    ],
    note: 'ฝึกประเมินภาวะน้ำเกินและติดตามการตอบสนอง',
    nurseTip:
      'เคสที่ 1 เหมาะกับการฝึกประเมินภาวะน้ำเกิน, ติดตั้ง 12-Lead EKG และคำนวณสมดุลสารน้ำ I/O ค่ะ!',
  },
  {
    id: 'case-02',
    checkpointCaseId: 'case-02-acute-decompensated-heart-failure',
    number: 2,
    cardVariant: 'pink' as const,
    heartRate: 144,
    rhythm: 'AF w/ RVR',
    urgent: true,
    duration: '~7 นาที',
    title: 'AF with RVR ร่วมกับภาวะหัวใจล้มเหลวกำเริบ',
    patient: 'ชาย 68 ปี · Heart Failure, Hypertension',
    description:
      'ผู้ป่วยใจสั่น เหนื่อยหอบ นอนราบไม่ได้ 2 ชั่วโมงก่อนมาโรงพยาบาล ฝึกประเมินผู้ป่วยและช่วยชีวิตเมื่อคลำชีพจรไม่ได้',
    skills: [
      { name: 'ประเมิน ABC', Icon: Wind },
      { name: 'ความปลอดภัยของยา', Icon: ShieldCheck },
      { name: 'สมดุล I/O', Icon: Droplets },
      { name: 'CPR & EKG', Icon: HeartPulse },
    ],
    note: 'มีแบบฝึกย่อยที่บันทึกคำตอบโดยไม่คิดคะแนน',
    nurseTip:
      'เคสที่ 2 เป็นเคสเร่งด่วน AF with RVR! เตรียมฝึกประเมิน ABC, การบริหารยาฉุกเฉิน และช่วยฟื้นคืนชีพนะคะ ♡',
  },
];

// Bedside strip: a steady rhythm with P waves for case 1; for case 2 a trembling
// baseline, no P waves and uneven gaps between beats, as atrial fibrillation looks.
const steadyBeats = Array.from({ length: 11 }, (_, beat) => 10 + beat * 40);
const unevenBeats = [8, 34, 71, 93, 128, 150, 186, 209, 247, 270, 292, 331, 354, 392, 414];
const steadyStrip = 'M0 26' + steadyBeats.map(x =>
  `H${x}q3-6 6 0h3l2 3 3-24 3 29 2-8h4q5-10 10 0`).join('') + 'H450';
const unevenStrip = 'M0 26' + unevenBeats.map((x, beat) => {
  const from = beat ? unevenBeats[beat - 1] + 9 : 0;
  const ripples = Math.max(1, Math.round((x - from) / 6));
  const step = (x - from) / ripples;
  return `${`q${step / 4}-3 ${step / 2} 0t${step / 2} 0`.repeat(ripples)}l2 2 2.5-23 2.5 28 2-7`;
}).join('') + 'H450';

export const Stage3ScenarioSelect: React.FC<Stage3ScenarioSelectProps> = ({ onSelectScenario, onSkip, studentId, results }) => {
  const [brief, openFile] = useState<(typeof scenarios)[number]>();
  const compare = React.useRef<HTMLDialogElement>(null);
  const launched = React.useRef(false);
  const [pending, setPending] = useState<string>();
  const [failed, setFailed] = useState<string>();
  const [openMore, setOpenMore] = useState<string>();
  const enter = React.useCallback(async (id: string) => {
    if (launched.current) return;
    launched.current = true;
    setFailed(undefined);
    setPending(id);
    try {
      if ((await onSelectScenario(id)) !== false) return;
    } catch {
      // A rejected launch should leave the chooser usable as well.
    }
    launched.current = false;
    setPending(undefined);
    openFile(undefined);
    setFailed(id);
  }, [onSelectScenario]);

  // Runs once the buttons are enabled again, so the focus is never lost to a slow render.
  React.useEffect(() => {
    if (failed) document.querySelector<HTMLButtonElement>(`#case-file-${failed} .scenario-cta`)?.focus();
  }, [failed]);

  React.useEffect(() => {
    const restore = (event: PageTransitionEvent) => {
      if (!event.persisted) return;
      launched.current = false;
      setPending(undefined);
      openFile(undefined);
    };
    window.addEventListener('pageshow', restore);
    return () => window.removeEventListener('pageshow', restore);
  }, []);
  React.useEffect(() => {
    if (!brief) return;
    const timeout = window.setTimeout(() => enter(brief.id), 900);
    return () => clearTimeout(timeout);
  }, [brief, enter]);
  React.useEffect(() => {
    // Warm up heavy room chunks (Phaser + main JS/CSS) at low priority once the
    // learner reaches case selection, respecting Save-Data / slow connections.
    const w = window as Window & {
      requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => number;
      cancelIdleCallback?: (id: number) => void;
    };
    if (typeof w.requestIdleCallback === 'function') {
      const id = w.requestIdleCallback(() => { prefetchGameRoomChunks(); }, { timeout: 600 });
      return () => { w.cancelIdleCallback?.(id); };
    }
    const timer = window.setTimeout(() => { prefetchGameRoomChunks(); }, 180);
    return () => window.clearTimeout(timer);
  }, []);
  const [focusedCase, setFocusedCase] = useState<'case-01' | 'case-02' | null>(null);
  function previewCase(id: 'case-01' | 'case-02') {
    prefetchGameRoomChunks();
    // The mobile briefing sits above the cards. Keep it stable while a tap or keyboard focus targets a case.
    if (!window.matchMedia('(max-width: 680px)').matches) setFocusedCase(id);
  }

  const progressMap = useMemo(
    () => ({
      'case-01': readCaseProgress(scenarios[0].checkpointCaseId, studentId, results?.['case-01']),
      'case-02': readCaseProgress(scenarios[1].checkpointCaseId, studentId, results?.['case-02']),
    }),
    [studentId,results]
  );

  const doneCount = Object.values(progressMap).filter(isPlayed).length;

  const vnDialogue = useMemo(() => {
    if (focusedCase === 'case-01') return scenarios[0].nurseTip;
    if (focusedCase === 'case-02') return scenarios[1].nurseTip;
    return 'เลือกเล่นเคสไหนก็ได้ค่ะ พอจบเคสที่มีคะแนนจำลองหนึ่งเคส ก็เริ่มแบบทดสอบหลังเรียนได้เลย';
  }, [focusedCase]);

  const { typedText, isTyping } = useVnDialogue(vnDialogue, {
    active: true,
    tone: focusedCase === 'case-02' ? 'happy' : 'normal',
  });

  return (
    <section className="scenario-stage" aria-labelledby="scenario-heading">
      <img
        className="scenario-bg-art"
        src={ASSETS.ui.loginBackdrop}
        srcSet={wardBackdropSet}
        alt=""
        aria-hidden="true"
        draggable={false}
      />
      <div className="scenario-ambient-layer" aria-hidden="true">
        <i className="scenario-sunbeam" />
        <span className="scenario-sparkle">✦</span>
        <span className="scenario-sparkle">♥</span>
        <span className="scenario-sparkle">+</span>
        <span className="scenario-sparkle">✦</span>
      </div>

      {brief && <button autoFocus className="open-case" data-variant={brief.cardVariant} disabled={!!pending} onClick={() => enter(brief.id)}>
        <span><i className="scenario-clip" aria-hidden="true" /><em><ClipboardList size={18} aria-hidden="true" /> CASE 0{brief.number}</em>
          <strong>{brief.title}</strong>
          <small>{brief.patient}</small>
          <b role="status">{pending ? 'กำลังเปิดเคส…' : 'เปิดแฟ้มผู้ป่วย · แตะเพื่อข้าม'}</b>
        </span>
      </button>}
      <div className="scenario-stage-grid" ref={node => { if (node) node.inert = !!brief; }}>
        {/* Left Column: Consistent Nurse Host + VN Dialogue matching Login, Pre-Test & Learning Hub */}
        <div className="scenario-host-col" aria-hidden="true">
          <div className="scenario-mini-brand">
            <img src={ASSETS.ui.cardioSimLogoHd} alt="" draggable={false} />
          </div>

          <div className="scenario-nurse-stage">
            <AnimatedNurse
              excited={focusedCase !== null}
              speaking={isTyping}
              flip
            />
          </div>

          <div
            className={`scenario-vn-bubble ${focusedCase === 'case-01' ? 'is-case1' : focusedCase === 'case-02' ? 'is-case2' : ''
              }`}
          >
            <span className="scenario-vn-speaker">
              <Sparkles size={11} />
              <span>
                {focusedCase === 'case-01'
                  ? 'พี่พยาบาล · แนะนำ CASE 01'
                  : focusedCase === 'case-02'
                    ? 'พี่พยาบาล · แนะนำ CASE 02'
                    : 'พี่พยาบาล · WARD 01'}
              </span>
            </span>

            <p className="scenario-vn-text-wrap">
              <span className="scenario-vn-ghost">{vnDialogue}</span>
              <span className="scenario-vn-typed">
                {typedText}
                {isTyping && <span className="scenario-vn-cursor">|</span>}
              </span>
            </p>
            {!isTyping && <span className="scenario-vn-caret">▼</span>}
          </div>
        </div>

        {/* Right Column: Ward Briefing Header + 2 Bright Pastel Clipboard Cards */}
        <div className="scenario-deck-col">
          <header className="scenario-brief-card">
            <div className="scenario-brief-title">
              <span className="scenario-ward" aria-hidden="true"><HeartPulse size={16} /> แฟ้มผู้ป่วย · WARD 01</span>
              <h1 id="scenario-heading" data-course-heading tabIndex={-1}>เลือกเคสผู้ป่วย</h1>
              <p>เริ่มเคสไหนก่อนก็ได้ จบ 1 เคสก็เรียนต่อได้ <span>เกียรติบัตร</span>ต้องผ่านทั้งสองเคส เคสละ 70 คะแนนขึ้นไป</p>
            </div>
            <div className="scenario-meter" data-full={doneCount === scenarios.length || undefined}>
              <span aria-hidden="true">{scenarios.map(({ id }) => <i key={id} data-done={isPlayed(progressMap[id as 'case-01' | 'case-02']) || undefined} />)}</span>
              จบแล้ว {doneCount}/{scenarios.length} เคส
            </div>
            <div className="scenario-brief-actions">
              <button
                type="button"
                className="case-compare-toggle"
                aria-haspopup="dialog"
                onClick={() => compare.current?.showModal()}
              >
                <Columns2 size={17} aria-hidden /> เทียบสองเคส
              </button>
              {onSkip && (
                <button
                  type="button"
                  className="case-skip-toggle"
                  onClick={() => {
                    if (confirm('ข้ามทั้ง 2 เคสใช่ไหม?\nจะไปแบบทดสอบหลังเรียนทันที โดยยังไม่มีคะแนนเคส (เล่นทีหลังได้จากหน้าสรุปผล)')) onSkip();
                  }}
                  disabled={Boolean(pending)}
                >
                  <SkipForward size={16} aria-hidden /> ข้าม (Skip)
                </button>
              )}
            </div>
          </header>

          <dialog ref={compare} className="case-compare" aria-labelledby="case-compare-title">
            <header>
              <h2 id="case-compare-title">เทียบสองเคส</h2>
              <button type="button" onClick={() => compare.current?.close()} aria-label="ปิดการเปรียบเทียบ">
                <X size={18} aria-hidden />
              </button>
            </header>
            <div>
              {scenarios.map(({ id, number, title, duration, skills }) => (
                <section key={id}>
                  <b>เคส {number} · {duration}</b>
                  <h3>{title}</h3>
                  <ul>
                    {skills.map(({ name }) => <li key={name}>{name}</li>)}
                  </ul>
                  <button
                    type="button"
                    onClick={() => {
                      compare.current?.close();
                      const card = document.getElementById('case-file-' + id);
                      card?.focus({ preventScroll: true });
                      card?.scrollIntoView({ block: 'start' });
                    }}
                  >
                    ดูเคส {number} <ArrowRight size={16} aria-hidden />
                  </button>
                </section>
              ))}
            </div>
          </dialog>

          <div className="scenario-cards-grid">
            {scenarios.map(scenario => {
              const caseProgress = progressMap[scenario.id as 'case-01' | 'case-02'];
              const played = isPlayed(caseProgress);
              const canResume = caseProgress === 'in_progress' || caseProgress === 'summary_checkpoint';
              const score=results?.[scenario.id as keyof Results]?.demoScore;
              return (
                <article
                  key={scenario.id}
                  id={`case-file-${scenario.id}`}
                  tabIndex={-1}
                  aria-labelledby={`case-title-${scenario.id}`}
                  data-highlight={focusedCase === scenario.id}
                  className={`scenario-card scenario-card--${scenario.cardVariant}`}
                  onMouseEnter={() => previewCase(scenario.id as 'case-01' | 'case-02')}
                  onMouseLeave={() => setFocusedCase(prev => (prev === scenario.id ? null : prev))}
                  onFocus={() => previewCase(scenario.id as 'case-01' | 'case-02')}
                  onBlur={() => setFocusedCase(prev => (prev === scenario.id ? null : prev))}
                >
                  <i className="scenario-clip" aria-hidden="true" />
                  <div className="scenario-card-paper">
                    <div className="scenario-card-top">
                      <div className="scenario-top-badges">
                        <span className="scenario-chip-id">เคส <b>{scenario.number}</b></span>
                        {scenario.urgent && <span className="scenario-chip-urgent"><Siren size={14} aria-hidden="true" /> เร่งด่วน</span>}
                      </div>
                    </div>

                    <div className="scenario-portrait-stage">
                      <img
                        className="scenario-room-bg"
                        src={ASSETS.environments.patientRoom}
                        alt=""
                        aria-hidden="true"
                        draggable={false}
                      />

                      {scenario.urgent && (
                        <div className="scenario-urgent-glow" aria-hidden="true" />
                      )}

                      <div
                        className={`scenario-bed-composite ${
                          scenario.urgent ? 'is-urgent' : ''
                        }`}
                        aria-hidden="true"
                      >
                        <img src={ASSETS.patients.patientCase02Bed} alt="" draggable={false} />
                        <img src={ASSETS.patients.patientCase02Pillow} alt="" draggable={false} />
                        {scenario.id === 'case-02' ? (
                          <svg
                            className="scenario-bed-male-svg is-dyspnea"
                            viewBox="382.5 177 1198.5 903"
                            preserveAspectRatio="xMidYMid meet"
                          >
                            <image href={ASSETS.patientBed.pillow} x={612} y={246} width={360} height={262} />
                            <image href={ASSETS.patientBed.neck} x={739} y={316} width={81} height={76} />
                            <image href={ASSETS.patientBed.topwear} x={704} y={365} width={246} height={213} />
                            <image href={ASSETS.patientBed.maleBackHair} x={700} y={260} width={50} height={94} />
                            <image href={ASSETS.patientBed.ears} x={726} y={306} width={31} height={45} />
                            <image href={ASSETS.patientBed.face} x={708} y={222} width={141} height={159} />
                            <image href={ASSETS.patientBed.eyewhiteR} x={772} y={304} width={28} height={13} />
                            <image href={ASSETS.patientBed.eyewhiteL} x={818} y={297} width={21} height={14} />
                            <image href={ASSETS.patientBed.iridesR} x={774} y={305} width={26} height={13} />
                            <image href={ASSETS.patientBed.iridesL} x={817} y={297} width={22} height={16} />
                            <image href={ASSETS.patientBed.eyelashR} x={762} y={295} width={41} height={24} />
                            <image href={ASSETS.patientBed.eyelashL} x={820} y={293} width={22} height={12} />
                            <image href={ASSETS.patientBed.nose} x={812} y={293} width={19} height={42} />
                            <image href={ASSETS.patientBed.mouth} x={788} y={337} width={47} height={19} />
                            <image href={ASSETS.patientBed.maleFacial} x={732} y={314} width={118} height={72} />
                            <image href={ASSETS.patientBed.maleEyebrowR} x={760} y={278} width={46} height={26} />
                            <image href={ASSETS.patientBed.maleEyebrowL} x={813} y={274} width={32} height={24} />
                            <image href={ASSETS.patientBed.maleFrontHair} x={696} y={206} width={152} height={130} />
                            <image href={ASSETS.patientBed.blanket} x={724} y={494} width={726} height={433} />
                            <image href={ASSETS.patientBed.handwear} x={705} y={371} width={297} height={249} />
                          </svg>
                        ) : (
                          <img
                                                        src={ASSETS.patients.patientCase02}
                            alt=""
                            draggable={false}
                          />
                        )}
                      </div>

                      <div className="scenario-result">
                        {caseProgress === 'cleared' && (
                          <span className="scenario-progress-badge is-cleared">
                            <Award size={11} aria-hidden="true" />
                            <span>{score == null ? progressLabels.cleared : `คะแนนจำลอง ${score}/100`}</span>
                          </span>
                        )}
                        {caseProgress === 'practice' && (
                          <span className="scenario-progress-badge is-practice">
                            <ClipboardList size={11} aria-hidden="true" />
                            <span>{progressLabels.practice}</span>
                          </span>
                        )}
                        {canResume && (
                          <span className="scenario-progress-badge is-in-progress">
                            <Clock size={11} aria-hidden="true" />
                            <span>{progressLabels[caseProgress]}</span>
                          </span>
                        )}
                        {/* Same scale as the case summary. An unscored practice run earns none. */}
                        <span className="scenario-stars" aria-hidden="true">
                          {[1, 2, 3].map(star => <CareStarArt key={star} earned={score != null && star <= starsFor(score)} />)}
                        </span>
                      </div>
                    </div>

                    <div className="scenario-vitals">
                      <span className="scenario-vitals-rate"><small>{scenario.rhythm}</small><b>{scenario.heartRate}</b></span>
                      <svg viewBox="0 0 450 36" preserveAspectRatio="xMinYMid slice" fill="none" aria-hidden="true">
                        <path d={scenario.urgent ? unevenStrip : steadyStrip} />
                      </svg>
                      <span className="scenario-vitals-time"><Clock size={14} aria-hidden="true" />{scenario.duration}</span>
                    </div>

                    <h2 id={`case-title-${scenario.id}`}>{scenario.title}</h2>

                    <div className="scenario-patient-line">
                      <UserRound size={14} aria-hidden="true" />
                      <span>{scenario.patient}</span>
                    </div>

                    <div className="scenario-more" id={`case-more-${scenario.id}`} data-open={openMore === scenario.id || undefined}>
                      <p className="scenario-desc">{scenario.description}</p>

                      <ul className="scenario-skills" aria-label="ทักษะที่ฝึก">
                        {scenario.skills.map(({ name, Icon }) => (
                          <li key={name}><Icon size={17} aria-hidden="true" />{name}</li>
                        ))}
                      </ul>

                      <small className="scenario-note">{scenario.note}</small>
                    </div>

                    {failed === scenario.id && (
                      <p className="scenario-launch-error" role="alert">
                        ยังเปิดเคสไม่ได้ ตรวจสิทธิ์เก็บข้อมูลแล้วเลือกเคสอีกครั้ง
                      </p>
                    )}
                    <div className="scenario-actions">
                      <button
                        type="button"
                        disabled={!!brief || !!pending}
                        aria-busy={pending === scenario.id || undefined}
                        className={`scenario-cta ${played ? 'is-again' : ''}`}
                        onClick={() => {
                          clinicalAudio.cue('open');
                          setFailed(undefined);
                          if (caseProgress === 'in_progress' || reducedMotion()) void enter(scenario.id);
                          else openFile(scenario);
                        }}
                      >
                        <i aria-hidden="true">{played ? <RotateCcw size={18} /> : <Play size={18} />}</i>
                        <span>
                          {pending === scenario.id
                            ? 'กำลังเปิดเคส…'
                            : (canResume ? 'เล่นต่อ' : played ? 'เล่นซ้ำ' : 'เริ่มเล่น') + 'สถานการณ์ที่ ' + scenario.number}
                        </span>
                      </button>
                      {/* Only small screens fold the briefing away; elsewhere it is always on the card. */}
                      <button type="button" className="scenario-more-toggle" aria-expanded={openMore === scenario.id}
                        aria-controls={`case-more-${scenario.id}`} aria-label={`ข้อมูลเคส ${scenario.number}`}
                        onClick={() => setOpenMore(open => open === scenario.id ? undefined : scenario.id)}>
                        ข้อมูล<ChevronDown size={16} aria-hidden="true" />
                      </button>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
          <MiniGameShelf compact />
        </div>
      </div>
    </section>
  );
};
