import { useLayoutEffect, useRef, useState } from 'react';
import { Droplets, GlassWater, ClipboardList, BookOpen, MousePointer2, RefreshCw, ScanLine } from 'lucide-react';
import { clinicalAudio } from '../services/clinicalAudioEngine';
import { PackViewer } from '../game/components/PackViewer';
import './lesson.css';

const media = '/assets/bedside-media/';
const rhythms = [
  ['af', 'Atrial fibrillation'],
  ['nsr', 'Normal sinus rhythm'],
  ['st', 'Sinus tachycardia'],
  ['vt', 'Ventricular tachycardia'],
];
const lessons = [
  ['หัวใจ · Cardiac Output ลดลง', 'หลอดเลือดดำ · การคั่งของน้ำ', 'ปอด · Pulmonary Edema'],
  ['เสมหะฟองสีชมพู', 'ฟังเสียงปอด · Crepitation', 'ประเมินบวมกดบุ๋ม · Pitting Edema'],
  rhythms.map((r) => r[1]),
  ['A · Airway', 'B · Breathing', 'C · Circulation'],
  ['Lasix · ทบทวนหลัก 6 Rights', 'Amiodarone · ทบทวนภาพยาจากเคส 2'],
  ['การบันทึกสารน้ำเข้าและออก', 'สมดุลสารน้ำบวกและลบ', 'การรายงานด้วย ISBAR'],
];
function Clip({ source, poster, title }: { source: string; poster?: string; title: string }) {
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [metadataReady, setMetadataReady] = useState(false);
  const player = useRef<HTMLVideoElement>(null);
  const retry = useRef<HTMLButtonElement>(null);
  const moveFocus = useRef(false);
  useLayoutEffect(() => {
    // Leave the selected example or chapter alone when a preload fails.
    // Only replace focus when the focused player or retry button disappears.
    if (!moveFocus.current) return;
    moveFocus.current = false;
    (failed ? retry.current : player.current)?.focus({ preventScroll: true });
  }, [failed, attempt]);
  const retryUrl = attempt ? new URL(source, document.baseURI) : undefined;
  retryUrl?.searchParams.set('retry', String(attempt));
  return (
    <>
      {failed ? (poster && <img src={poster} alt={title} />) : (
        <video
          ref={player}
          controls
          muted
          playsInline
          loop
          preload="metadata"
          tabIndex={0}
          src={retryUrl?.href ?? source}
          poster={poster}
          aria-label={title}
          onLoadedMetadata={() => setMetadataReady(true)}
          onError={(event) => {
            moveFocus.current = document.activeElement === event.currentTarget;
            setFailed(true);
          }}
        />
      )}
      <p className={failed ? 'lesson-clip-error' : 'sr-only'} role="status">
        {failed
          ? poster ? `เล่นคลิปไม่ได้ · ภาพตัวอย่าง ${title}` : 'เล่นคลิปไม่ได้'
          : attempt > 0 ? metadataReady ? 'โหลดคลิปแล้ว · กดเล่นเพื่อดู' : 'กำลังโหลดคลิปอีกครั้ง…' : ''}
      </p>
      {failed && (
        <button
          ref={retry}
          className="lesson-clip-retry blue-course"
          type="button"
          onClick={(event) => {
            moveFocus.current = document.activeElement === event.currentTarget;
            setMetadataReady(false);
            setAttempt(n => n + 1);
            setFailed(false);
          }}
        >
          <RefreshCw size={16} aria-hidden /> โหลดคลิปอีกครั้ง
        </button>
      )}
    </>
  );
}
export function Lesson({ id, video }: { id: number; video?: string }) {
  const [idx, select] = useState(0);
  const [order, setOrder] = useState<number[]>([]);
  const labels = lessons[id - 1];
  const buttons = id === 4 ? [1, 2, 0] : labels.map((_, i) => i);
  const Icon = [GlassWater, Droplets, ClipboardList][idx];
  const sequenceFeedback = order.length === 3
    ? order.join('') === '012' ? '✓ เรียงครบตามลำดับ ABC' : 'ลองเรียงอีกครั้ง'
    : `เลือกแล้ว ${order.length} จาก 3 ขั้น`;
  function choose(i: number) {
    clinicalAudio.cue('pick', { step: i });
    if (id === 4) {
      const next = order.includes(i) ? order.filter((n) => n !== i) : [...order, i];
      setOrder(next);
      // The third pick completes the sequence: answer it like any other question.
      if (next.length === 3) window.setTimeout(() => clinicalAudio.cue(next.join('') === '012' ? 'success' : 'wrong'), 220);
      return;
    }
    select(i);
  }
  return (
    <section className="lesson-art" data-topic={id} aria-labelledby={`lesson-media-title-${id}`}>
      <header className="lesson-media-header">
        <span className="lesson-media-book" aria-hidden="true"><BookOpen size={20} /></span>
        <div>
          <h4 id={`lesson-media-title-${id}`}>สื่อประกอบบทเรียน</h4>
          <p>{id === 4 ? 'ลองเลือกเพื่อจัดลำดับ' : 'เลือกตัวอย่างเพื่อสำรวจ'}</p>
        </div>
      </header>
      <div className="lesson-media-content">
        <div className="lesson-media-stage">
          {id === 1 && (
            <svg
              viewBox="0 0 240 130"
              role="img"
              aria-label="ภาพประกอบหัวใจ หลอดเลือด และปอด"
              strokeWidth="4"
              strokeLinejoin="round"
            >
              {[0, 1].map((n) => (
                <path
                  key={n}
                  transform={n ? 'translate(240 0) scale(-1 1)' : ''}
                  d="M100 36 Q85 12 61 38 Q27 72 29 110 Q34 126 77 107 Q104 100 100 72Z"
                  fill={idx === 2 ? '#6bc9fb' : '#ffcfdb'}
                  stroke="#c47c9e"
                />
              ))}
              <path
                d="M119 8V45L67 78M119 45L173 78"
                fill="none"
                stroke={idx === 1 ? '#1e7dd2' : '#86c4e8'}
                strokeWidth="10"
                strokeLinecap="round"
              />
              <path
                className="heart-art"
                d="M120 118C50 72 103 40 120 68C142 38 187 77 120 118Z"
                stroke="#d23b79"
                fill={idx === 0 ? '#ff609c' : '#ffa2bf'}
              />
            </svg>
          )}
          {id === 2 && (
            <div className="lesson-patient">
              <img src="/assets/patients/patient-case-02.webp" alt="ผู้ป่วยจำลอง" />
              {labels.map((label, i) => (
                <button
                  key={i}
                  aria-label={label}
                  aria-pressed={idx === i}
                  style={{ left: [48, 26, 71][i] + '%', top: [1, 30, 46][i] + '%' }}
                  onClick={() => choose(i)}
                >
                  {i + 1}
                </button>
              ))}
            </div>
          )}
          {id === 3 && (
            <Clip
              key={idx}
              source={media + rhythms[idx][0] + '.mp4'}
              poster={media + rhythms[idx][0] + '.jpg'}
              title={labels[idx]}
            />
          )}
          {id === 4 && (
            <div className="lesson-sequence">
              <b>เลือกเพื่อเรียงลำดับ ABC · เลือกซ้ำเพื่อนำออก</b>
              <p className="sequence-pockets" aria-hidden="true">{[0,1,2].map(slot => (
                <span key={slot} data-filled={order[slot] !== undefined}>
                  {labels[order[slot]]?.[0] ?? slot+1}
                </span>
              ))}</p>
              <button type="button" onClick={() => setOrder([])}>เริ่มใหม่</button>
            </div>
          )}
          {id === 5 && <img src={media + (idx ? 'amiodarone' : 'lasix') + '.jpg'} alt={labels[idx]} />}
          {id === 6 && <div className="lesson-ribbon" key={idx} aria-hidden>
            <Icon size={54} color="#328fce" />
            {idx === 2 ? Array.from('ISBAR').map(letter => <span key={letter}>{letter}</span>) :
              <div className="fluid-demo"><i/><i/></div>}
          </div>}
        </div>
        <div className="lesson-media-controls">
          {id !== 4 && (
            <strong className="lesson-media-caption" aria-live="polite">
              <ScanLine size={17} aria-hidden="true" />
              <span>{labels[idx]}</span>
            </strong>
          )}
          <span className="lesson-media-control-label" aria-hidden="true">
            <MousePointer2 size={14} />
            {id === 4 ? 'จัดลำดับตัวเลือก' : 'เลือกตัวอย่าง'}
          </span>
          <div className="lesson-tabs" role="group" aria-label={id === 4 ? 'จัดลำดับตัวเลือก' : 'เลือกตัวอย่าง'}>
            {buttons.map((i) => (
              <button key={i} aria-pressed={id === 4 ? order.includes(i) : idx === i} onClick={() => choose(i)}>
                {id === 4
                  ? labels[i]
                  : id === 3
                    ? rhythms[i][0].toUpperCase()
                    : [
                        [],
                        ['หัวใจ', 'หลอดเลือด', 'ปอด'],
                        ['1 · เสมหะ', '2 · ปอด', '3 · อาการบวม'],
                        [],
                        [],
                        ['Lasix', 'Amiodarone'],
                        ['I/O', 'สมดุล', 'ISBAR'],
                      ][id][i]}
              </button>
            ))}
          </div>
          {id === 5 && <div className="course-med-photo">
            <PackViewer key={idx} photo={idx ? 'amiodarone' : 'lasix'} />
          </div>}
          {id === 4 && (
            <p className="lesson-sequence-feedback" role="status" aria-atomic="true">
              {sequenceFeedback}
              {order.length > 0 && <span className="sr-only"> · {order.map((item, position) =>
                `ลำดับ ${position + 1}: ${labels[item]}`).join(' · ')}</span>}
            </p>
          )}
        </div>
      </div>
      {video && <Clip source={video} title="วิดีโอประกอบบทเรียน" />}
    </section>
  );
}
