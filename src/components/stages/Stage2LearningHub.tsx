import React, { useMemo, useRef, useState } from 'react';
import {
  Activity,
  ArrowLeft,
  BedDouble,
  BookOpen,
  Check,
  CheckCircle2,
  ChevronRight,
  ClipboardCheck,
  List,
  ListFilter,
  HeartPulse,
  Pill,
  Sparkles,
  Stethoscope,
} from 'lucide-react';
import { LEARNING_VIDEOS } from '../../data/learningVideosData';
import { DocumentArt } from '../ui/DocumentArt';
import { AnimatedNurse } from '../ui/AnimatedNurse';
import { clinicalAudio } from '../../services/clinicalAudioEngine';
import { ASSETS, wardBackdropSet } from '../../constants/assets';
import { burstFrom } from '../../course/effects';
import { usePageSwipe } from '../../hooks/usePageSwipe';
import { useVnDialogue } from '../../hooks/useVnDialogue';
import './learning-hub.css';

import {Lesson} from '../../course/Lesson';
import '../../course/lesson-polish-12.css';
import '../../course/lesson-polish-34.css';
import '../../course/lesson-polish-5.css';
import '../../course/lesson-polish-6.css';
interface Stage2LearningHubProps {
  selected: number;
  reviewedLessons: number[];
  onChange: (patch: { reviewed?: number[]; selectedLesson?: number }) => void;
  onComplete: () => void;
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
export const Stage2LearningHub: React.FC<Stage2LearningHubProps> = ({ onComplete,selected,reviewedLessons,onChange }) => {
  // Use the round the course writer is currently showing. It can be replaced
  // by “โหลดรอบล่าสุด” without unmounting this same learning step.
  const selectedId = LEARNING_VIDEOS.find(({ id }) => id === selected)?.id ?? LEARNING_VIDEOS[0].id;
  const reviewedIds = LEARNING_VIDEOS.filter(({ id }) => reviewedLessons?.includes(id)).map(({ id }) => id);
  const [filterUnread, showUnreadOnly] = useState(false);
  const unreadOnly = filterUnread && reviewedIds.length > 0 && reviewedIds.length < LEARNING_VIDEOS.length;
  const [turn, setTurn] = useState<'forward' | 'backward'>();
  const headingRef = useRef<HTMLHeadingElement>(null);
  const frameRef = useRef<HTMLDivElement>(null);
  const topics = useRef<HTMLElement>(null);
  const topicRef = useRef<HTMLButtonElement>(null);
  const stamp = useRef<HTMLButtonElement>(null);
  const selectedIndex = LEARNING_VIDEOS.findIndex(topic => topic.id === selectedId);
  const activeTopic = LEARNING_VIDEOS[selectedIndex];
  const reviewed = reviewedIds.includes(selectedId);
  const allReviewed = reviewedIds.length === LEARNING_VIDEOS.length;
  const topicsInIndex = LEARNING_VIDEOS
    .map((topic, index) => ({ topic, index }))
    .filter(({ topic }) => !unreadOnly || !reviewedIds.includes(topic.id));
  // A just-reviewed sheet can remain open for undo even when it leaves the index.
  // Compare its original position so Previous and Next still respect the filter.
  const previousTopic = [...topicsInIndex].reverse().find(({ index }) => index < selectedIndex);
  const nextTopic = topicsInIndex.find(({ index }) => index > selectedIndex);
  // Resume the current unread sheet first, then wrap for topics previously skipped.
  const nextUnread = [...LEARNING_VIDEOS.slice(selectedIndex), ...LEARNING_VIDEOS.slice(0, selectedIndex)]
    .find(({ id }) => !reviewedIds.includes(id));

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
    if (selectedId !== id) {
      setTurn(LEARNING_VIDEOS.findIndex(topic => topic.id === id) > selectedIndex ? 'forward' : 'backward');
      onChange({ selectedLesson: id });
    }
    clinicalAudio.cue('page');
    window.requestAnimationFrame(() => {
      frameRef.current?.scrollIntoView({ block: 'start' });
      headingRef.current?.focus({ preventScroll: true });
    });
  };

  // On a touch screen the sheet turns like a page: swipe left for the next lesson, right to go back.
  usePageSwipe(frameRef, direction => {
    const target = direction === 'next' ? nextTopic : previousTopic;
    if (target) selectTopic(target.topic.id);
  });

  const returnToTopics = () => {
    const topic = topicRef.current ?? topics.current?.querySelector('button');
    topic?.scrollIntoView({ block: 'center' });
    topic?.focus({ preventScroll: true });
  };

  const toggleReviewed = () => {
    const adding = !reviewedIds.includes(selectedId);
    const updated=adding?[...reviewedIds,selectedId]:reviewedIds.filter(id=>id!==selectedId);
    if (!updated.length || updated.length === LEARNING_VIDEOS.length) showUnreadOnly(false);
    onChange({ reviewed: updated });
    if (adding) {
      const last = updated.length === LEARNING_VIDEOS.length;
      clinicalAudio.cue('star', { step: Math.min(2, Math.floor(reviewedIds.length / 2)) });
      burstFrom(stamp.current, last ? 'confetti' : 'spark', last ? { count: 26, spread: 150, lift: 60 } : { count: 10, spread: 80, lift: 24 });
    } else {
      clinicalAudio.cue('unpick');
    }
  };

  return (
    <section className="learning-hub-stage" aria-label="คลังความรู้ประจำวอร์ด">
      <img
        className="hub-bg-art"
        src={ASSETS.ui.loginBackdrop}
        srcSet={wardBackdropSet}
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
              <h2 data-course-heading tabIndex={-1}>ใบความรู้ก่อนเริ่มสถานการณ์</h2>
              <p>เลือกอ่านสรุปทั้ง 6 หัวข้อ แล้วบันทึกหัวข้อที่ทบทวนแล้ว</p>
            </div>
          </div>

          <div className={`knowledge-progress ${allReviewed ? 'is-ready' : ''}`}>
            <div className="knowledge-progress-head">
              <label htmlFor="knowledge-review-progress">
                ทบทวนแล้ว <strong>{reviewedIds.length} / {LEARNING_VIDEOS.length} หัวข้อ</strong>
              </label>
            </div>
            <progress
              id="knowledge-review-progress"
              max={LEARNING_VIDEOS.length}
              value={reviewedIds.length}
            />
            <button
              type="button"
              className="knowledge-continue"
              onClick={() => nextUnread ? selectTopic(nextUnread.id) : onComplete()}
            >
              {nextUnread ? (
                <>
                  <BookOpen size={17} aria-hidden />
                  {reviewedIds.length ? 'ทบทวนต่อ' : 'เริ่มอ่าน'} · บทที่ {nextUnread.id}
                </>
              ) : (
                <>
                  <CheckCircle2 size={17} aria-hidden />
                  ทบทวนครบแล้ว · ไปเลือกเคส
                </>
              )}
              <ChevronRight size={17} aria-hidden />
            </button>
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

            {reviewedIds.length > 0 && !allReviewed && (
              <button
                type="button"
                className="knowledge-filter"
                aria-controls="knowledge-topics"
                aria-pressed={unreadOnly}
                onClick={() => showUnreadOnly(!unreadOnly)}
              >
                <ListFilter size={17} aria-hidden />
                {unreadOnly ? 'แสดงทุกบท' : 'เฉพาะบทที่ยังไม่ทบทวน'}
                <span>{LEARNING_VIDEOS.length - reviewedIds.length} บทที่เหลือ</span>
              </button>
            )}
            <nav ref={topics} id="knowledge-topics" className="knowledge-topics" aria-label="หัวข้อใบความรู้">
              {topicsInIndex.map(({ topic, index }) => {
                const isDone = reviewedIds.includes(topic.id);
                return (
                  <button
                    key={topic.id}
                    type="button"
                    ref={selectedId === topic.id ? topicRef : undefined}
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
                        <small className={`knowledge-topic-status ${isDone ? 'is-done' : 'sr-only'}`}>
                          {isDone ? '✓ ทบทวนแล้ว' : 'ยังไม่ได้บันทึกการทบทวน'}
                        </small>
                      </span>
                    </span>
                  </button>
                );
              })}
            </nav>
          </div>

          <div className="hub-sheet-col">
            <div className="knowledge-sheet-frame" ref={frameRef}>
              <article id="knowledge-sheet" className="knowledge-sheet" aria-labelledby="knowledge-sheet-title" data-polished-lesson={selectedId}>
                <div className="knowledge-sheet-heading">
                  <div className="knowledge-sheet-badges">
                    <span className={`knowledge-topic-number knowledge-topic-number--${activeTopic.iconKey}`}>
                      {renderTopicIcon(activeTopic.iconKey)}
                    </span>
                    <span className="lesson-route">
                      <span>บทที่ {selectedIndex + 1} / {LEARNING_VIDEOS.length}</span>
                      <span className="lesson-route-track" aria-hidden="true">
                        {LEARNING_VIDEOS.map(topic => (
                          <span
                            key={topic.id}
                            data-current={topic.id === selectedId}
                            data-done={reviewedIds.includes(topic.id)}
                          />
                        ))}
                      </span>
                    </span>
                  </div>
                  <button
                    type="button"
                    className="lesson-topic-return"
                    aria-controls="knowledge-topics"
                    onClick={returnToTopics}
                  >
                    <List size={17} aria-hidden="true" />
                    สารบัญ
                  </button>
                </div>

                <h3 ref={headingRef} id="knowledge-sheet-title" tabIndex={-1}>
                  {activeTopic.title.replace(/^\d+\.\s*/, '')}
                </h3>

                {/* The visual mentor types one character at a time. Keep its complete
                    guidance in reading order beneath the focused lesson heading. */}
                <p className="lesson-mentor-note" role="note" aria-label="คำแนะนำจากพี่พยาบาล">{vnDialogue}</p>

                <div className="lesson-page-content" key={selectedId} data-turn={turn}>
                  <section className="hub-summary-card" aria-label="สรุปหัวข้อ">
                    <h4>
                      <BookOpen size={18} aria-hidden="true" />
                      <span>สรุปหัวข้อ</span>
                    </h4>
                    <p>{activeTopic.description}</p>
                  </section>

                  <Lesson id={selectedId} />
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
                </div>

                <button
                  ref={stamp}
                  className="knowledge-review-button"
                  type="button"
                  aria-pressed={reviewed}
                  onClick={toggleReviewed}
                >
                  <CheckCircle2 size={20} aria-hidden="true" />
                  <span>{reviewed ? 'ทบทวนหัวข้อนี้แล้ว · กดเพื่อยกเลิก' : 'บันทึกว่าอ่านหัวข้อนี้แล้ว'}</span>
                </button>

                {reviewed && (
                  <button
                    className="knowledge-continue"
                    type="button"
                    onClick={() => nextUnread ? selectTopic(nextUnread.id) : onComplete()}
                  >
                    {nextUnread ? `อ่านต่อ · บทที่ ${nextUnread.id}` : 'อ่านครบแล้ว · ไปดูแลผู้ป่วย'}
                    <ChevronRight size={18} aria-hidden />
                  </button>
                )}
                <div className="knowledge-pagination">
                  <button
                    type="button"
                    disabled={!previousTopic}
                    onClick={() => previousTopic && selectTopic(previousTopic.topic.id)}
                  >
                    <ArrowLeft size={16} aria-hidden="true" />
                    <span>
                      หัวข้อก่อนหน้า
                      {unreadOnly && previousTopic && (
                        <small className="block whitespace-nowrap">บทที่ {previousTopic.index + 1}</small>
                      )}
                    </span>
                  </button>
                  <button
                    type="button"
                    disabled={!nextTopic}
                    onClick={() => nextTopic && selectTopic(nextTopic.topic.id)}
                  >
                    <span>
                      หัวข้อถัดไป
                      {unreadOnly && nextTopic && (
                        <small className="block whitespace-nowrap">บทที่ {nextTopic.index + 1}</small>
                      )}
                    </span>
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
