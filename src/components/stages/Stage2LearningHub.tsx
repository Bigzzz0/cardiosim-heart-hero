import React, { useMemo, useState } from 'react';
import {
  Activity,
  ArrowLeft,
  BedDouble,
  BookOpen,
  Check,
  CheckCircle2,
  ChevronRight,
  ClipboardCheck,
  Clock,
  HeartPulse,
  Pill,
  Sparkles,
  Stethoscope,
} from 'lucide-react';
import { LEARNING_VIDEOS } from '../../data/learningVideosData';
import { DocumentArt } from '../ui/DocumentArt';
import { AnimatedNurse } from '../ui/AnimatedNurse';
import { clinicalAudio } from '../../services/clinicalAudioEngine';
import { ASSETS } from '../../constants/assets';
import { useVnDialogue } from '../../hooks/useVnDialogue';
import './learning-hub.css';

interface Stage2LearningHubProps {
  onComplete: () => void;
  initialReviewedIds?: number[];
  onReviewedChange?: (reviewedIds: number[]) => void;
}

const TOPIC_NURSE_LINES: Record<number, string> = {
  1: 'บทนี้สำคัญมากค่ะ! เข้าใจกลไก Preload และน้ำท่วมปอดแล้วจะแยกอาการหอบเฉียบพลันได้ไวขึ้น',
  2: 'เวลาตรวจร่างกาย อย่าลืมฟัง Crackles ที่ปอดและเช็ก Pitting Edema ที่ขาทั้งสองข้างนะคะ',
  3: 'ฝึกสังเกตคลื่น EKG ที่เต้นเร็วผิดจังหวะ และเงา Bat-wing จากฟิล์มปอดไว้ช่วยตัดสินใจตอนกู้ชีพค่ะ',
  4: 'จำหลัก ABC ไว้ให้แม่น! จัดท่า High Fowler’s 90 องศา และให้ออกซิเจนช่วยหายใจก่อนเสมอค่ะ',
  5: 'ให้ยา Lasix ต้องท่องหลัก 6 Rights เช็กความดัน และติดตามค่า K+ กับ Mg2+ ป้องกันหัวใจเต้นผิดจังหวะนะคะ',
  6: 'สมดุลสารน้ำ I/O และการส่งเวรแบบ ISBAR คือกุญแจสำคัญในการรายงานแพทย์ให้ทันเวลาค่ะ',
};

const renderTopicIcon = (iconKey: string) => {
  switch (iconKey) {
    case 'heart':
      return <HeartPulse size={18} aria-hidden="true" />;
    case 'stethoscope':
      return <Stethoscope size={18} aria-hidden="true" />;
    case 'activity':
      return <Activity size={18} aria-hidden="true" />;
    case 'bed':
      return <BedDouble size={18} aria-hidden="true" />;
    case 'pill':
      return <Pill size={18} aria-hidden="true" />;
    default:
      return <ClipboardCheck size={18} aria-hidden="true" />;
  }
};

/** Gamified Ward Briefing & Clinical Skill Deck preserving readable summaries (no simulated video). */
export const Stage2LearningHub: React.FC<Stage2LearningHubProps> = ({
  onComplete,
  initialReviewedIds,
  onReviewedChange,
}) => {
  const [selectedId, setSelectedId] = useState(LEARNING_VIDEOS[0].id);
  const [reviewedIds, setReviewedIds] = useState<number[]>(() => [
    ...(initialReviewedIds ?? []),
  ]);

  const selectedIndex = LEARNING_VIDEOS.findIndex(topic => topic.id === selectedId);
  const activeTopic = LEARNING_VIDEOS[selectedIndex];
  const reviewed = reviewedIds.includes(selectedId);
  const allReviewed = reviewedIds.length === LEARNING_VIDEOS.length;
  const progress = Math.round((reviewedIds.length / LEARNING_VIDEOS.length) * 100);

  const vnDialogue = useMemo(() => {
    if (allReviewed) {
      return 'ยอดเยี่ยมมากค่ะ! ทบทวนคลังความรู้ครบทั้ง 6 บทแล้ว กดปุ่มชมพู "เข้าสู่การเลือกสถานการณ์" เพื่อเริ่มดูแลผู้ป่วยได้เลย ♡';
    }
    return TOPIC_NURSE_LINES[activeTopic.id] ?? TOPIC_NURSE_LINES[1];
  }, [activeTopic.id, allReviewed]);

  const { typedText, isTyping } = useVnDialogue(vnDialogue, {
    active: true,
    tone: allReviewed ? 'happy' : 'normal',
  });

  const selectTopic = (id: number) => {
    setSelectedId(id);
    clinicalAudio.playHeartBeep(800, 0.05);
    if (window.innerWidth <= 760) {
      window.requestAnimationFrame(() => {
        const heading = document.getElementById('knowledge-sheet-title');
        heading?.scrollIntoView({ block: 'start' });
        heading?.focus({ preventScroll: true });
      });
    }
  };

  const toggleReviewed = () => {
    const adding = !reviewedIds.includes(selectedId);
    setReviewedIds(ids => {
      const next = ids.includes(selectedId)
        ? ids.filter(id => id !== selectedId)
        : [...ids, selectedId];
      onReviewedChange?.(next);
      return next;
    });
    if (adding) {
      clinicalAudio.playSuccessChime();
    } else {
      clinicalAudio.playHeartBeep(640, 0.04);
    }
  };

  return (
    <section className="learning-hub-stage" aria-label="คลังความรู้ประจำวอร์ด">
      <img
        className="hub-bg-art"
        src={ASSETS.ui.loginBackdrop}
        alt=""
        aria-hidden="true"
        draggable={false}
      />
      <div className="hub-bg-veil" aria-hidden="true" />

      <div className="hub-ambient-layer" aria-hidden="true">
        <svg className="hub-ambient-ekg" viewBox="0 0 1200 110" fill="none">
          <path
            d="M0 64 H210 L232 64 L245 36 L260 88 L276 20 L294 94 L308 64 H790 L812 64 L824 44 L836 80 L848 26 L862 86 L876 64 H1200"
            stroke="#5eb4e6"
            strokeWidth="2.5"
            strokeLinecap="round"
            strokeLinejoin="round"
            strokeDasharray="6 6"
          />
        </svg>
        <span className="hub-sparkle hub-sparkle--1">+</span>
        <span className="hub-sparkle hub-sparkle--2">♥</span>
        <span className="hub-sparkle hub-sparkle--3">✦</span>
      </div>

      <div className="learning-hub">
        <header className="knowledge-intro">
          <div className="knowledge-intro-brand">
            <DocumentArt />
            <div>
              <span className="knowledge-eyebrow">
                <Sparkles size={12} aria-hidden="true" />
                <span>ขั้นตอนที่ 2 · คลังความรู้</span>
              </span>
              <h2>ใบความรู้ก่อนเริ่มสถานการณ์</h2>
              <p>เลือกอ่านสรุปทั้ง 6 หัวข้อ แล้วบันทึกหัวข้อที่ทบทวนแล้ว</p>
            </div>
          </div>

          <div className={`knowledge-progress ${allReviewed ? 'is-ready' : ''}`}>
            <div className="knowledge-progress-head">
              <label htmlFor="knowledge-review-progress">
                ทบทวนแล้ว <strong>{reviewedIds.length} / {LEARNING_VIDEOS.length} หัวข้อ</strong>
              </label>
              <span className={`knowledge-progress-pct font-mono ${allReviewed ? 'is-ready' : ''}`}>
                {progress}%
              </span>
            </div>
            <progress
              id="knowledge-review-progress"
              max={LEARNING_VIDEOS.length}
              value={reviewedIds.length}
            />
          </div>
        </header>

        <div className="knowledge-layout">
          <div className="hub-sidebar-col">
            <div className="hub-vn-card" aria-hidden="true">
              <div className="hub-nurse-stage">
                <AnimatedNurse excited={allReviewed || reviewed} speaking={isTyping} flip />
              </div>
              <div className={`hub-vn-bubble ${allReviewed ? 'is-ready' : ''}`}>
                <span className="hub-vn-speaker">
                  <Sparkles size={11} />
                  <span>{allReviewed ? 'พี่พยาบาล · พร้อมขึ้นวอร์ด!' : 'พี่พยาบาล · คลังความรู้'}</span>
                </span>
                <p className="hub-vn-text-wrap">
                  <span className="hub-vn-ghost">{vnDialogue}</span>
                  <span className="hub-vn-typed">
                    {typedText}
                    {isTyping && <span className="hub-vn-cursor">|</span>}
                  </span>
                </p>
                {!isTyping && <span className="hub-vn-caret">▼</span>}
              </div>
            </div>

            <nav className="knowledge-topics" aria-label="หัวข้อใบความรู้">
              {LEARNING_VIDEOS.map((topic, index) => {
                const isDone = reviewedIds.includes(topic.id);
                return (
                  <button
                    key={topic.id}
                    type="button"
                    data-knowledge-topic={topic.id}
                    aria-pressed={selectedId === topic.id}
                    aria-controls="knowledge-sheet"
                    onClick={() => selectTopic(topic.id)}
                  >
                    <span
                      className={`knowledge-topic-number knowledge-topic-number--${topic.iconKey} ${
                        isDone ? 'is-done' : ''
                      }`}
                    >
                      {isDone ? <Check size={18} strokeWidth={3} /> : String(index + 1).padStart(2, '0')}
                    </span>
                    <span className="knowledge-topic-body">
                      <span className="knowledge-topic-title">
                        {topic.title.replace(/^\d+\.\s*/, '')}
                      </span>
                      <span className="knowledge-topic-meta">
                        <small className={`knowledge-topic-status ${isDone ? 'is-done' : ''}`}>
                          {isDone ? '✓ ทบทวนแล้ว' : 'ยังไม่ได้บันทึกการทบทวน'}
                        </small>
                        <span className="knowledge-topic-dur" aria-hidden="true">
                          <Clock size={10} />
                          <span>{topic.duration}</span>
                        </span>
                      </span>
                    </span>
                  </button>
                );
              })}
            </nav>
          </div>

          <div className="hub-sheet-col">
            <div className="knowledge-sheet-frame">
              <article id="knowledge-sheet" className="knowledge-sheet" aria-labelledby="knowledge-sheet-title">
                <div className="knowledge-sheet-heading">
                  <div className="knowledge-sheet-badges">
                    <DocumentArt />
                    <span className="knowledge-eyebrow">
                      ใบความรู้ · {selectedIndex + 1} / {LEARNING_VIDEOS.length}
                    </span>
                  </div>
                  <span className="knowledge-duration-pill">
                    {renderTopicIcon(activeTopic.iconKey)}
                    <span>เวลาทบทวน ~{activeTopic.duration}</span>
                  </span>
                </div>

                <h3 id="knowledge-sheet-title" tabIndex={-1}>
                  {activeTopic.title.replace(/^\d+\.\s*/, '')}
                </h3>

                <section className="hub-summary-card" aria-label="สรุปหัวข้อ">
                  <h4>
                    <BookOpen size={18} aria-hidden="true" />
                    <span>สรุปหัวข้อ</span>
                  </h4>
                  <p>{activeTopic.description}</p>
                </section>

                <section className="hub-skills-section" aria-label="ประเด็นทบทวน">
                  <h4>
                    <Sparkles size={17} aria-hidden="true" />
                    <span>ประเด็นที่ควรทบทวน</span>
                  </h4>
                  <ul className="hub-skills-grid">
                    {activeTopic.topics.map((topic, idx) => (
                      <li key={topic} className="hub-skill-card">
                        <span className="hub-skill-idx font-mono" aria-hidden="true">
                          {String(idx + 1).padStart(2, '0')}
                        </span>
                        <span>{topic}</span>
                      </li>
                    ))}
                  </ul>
                </section>

                <p className="knowledge-source-note">สรุปจากบทเรียนเดิม · วิดีโอประกอบยังไม่พร้อมให้รับชม</p>

                <button
                  className="knowledge-review-button"
                  type="button"
                  aria-pressed={reviewed}
                  onClick={toggleReviewed}
                >
                  <CheckCircle2 size={20} aria-hidden="true" />
                  <span>{reviewed ? 'ทบทวนหัวข้อนี้แล้ว · กดเพื่อยกเลิก' : 'บันทึกว่าอ่านหัวข้อนี้แล้ว'}</span>
                </button>

                <div className="knowledge-pagination">
                  <button
                    type="button"
                    disabled={selectedIndex === 0}
                    onClick={() => selectTopic(LEARNING_VIDEOS[selectedIndex - 1].id)}
                  >
                    <ArrowLeft size={16} aria-hidden="true" />
                    <span>หัวข้อก่อนหน้า</span>
                  </button>
                  <button
                    type="button"
                    disabled={selectedIndex === LEARNING_VIDEOS.length - 1}
                    onClick={() => selectTopic(LEARNING_VIDEOS[selectedIndex + 1].id)}
                  >
                    <span>หัวข้อถัดไป</span>
                    <ChevronRight size={16} aria-hidden="true" />
                  </button>
                </div>
              </article>
            </div>

            <div className={`knowledge-next ${allReviewed ? 'is-ready' : ''}`}>
              <p>
                {allReviewed
                  ? 'ทบทวนครบทุกหัวข้อแล้ว พร้อมเข้าสู่สถานการณ์'
                  : 'เลือกเข้าสู่สถานการณ์ได้แม้ยังทบทวนไม่ครบทุกหัวข้อ'}
              </p>
              <button type="button" className="knowledge-next-btn" onClick={onComplete}>
                <span>เข้าสู่การเลือกสถานการณ์ (เลือกเคส)</span>
                <ChevronRight size={19} aria-hidden="true" />
              </button>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
};
