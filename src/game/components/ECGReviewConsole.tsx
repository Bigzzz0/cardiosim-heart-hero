import { useContext, useEffect, useId, useRef, useState } from 'react';
import { Maximize2, Minimize2, Pause, Play, RotateCcw } from 'lucide-react';
import { Playback, RhythmVideo } from './RhythmVideo';
import type { ActivityConfig } from '../types';
import { ActivityFields } from './ActivityFields';
import './ecg-review-monitor.css';

interface ECGReviewConsoleProps {
  activity: ActivityConfig;
  responses: Readonly<Record<string, string>>;
  confirmed: boolean;
  onSetResponse: (id: string, value: string) => void;
}

function timestamp(seconds: number) {
  const tenths = Math.floor(seconds * 10);
  const minutes = Math.floor(tenths / 600);
  const wholeSeconds = String(Math.floor(tenths / 10) % 60).padStart(2, '0');
  return `${minutes}:${wholeSeconds}.${tenths % 10}`;
}

function ReviewMonitor() {
  const { paused } = useContext(Playback);
  const display = useRef<HTMLDialogElement>(null);
  const viewport = useRef<HTMLDivElement>(null);
  const video = useRef<HTMLVideoElement>(null);
  const zoomButton = useRef<HTMLButtonElement>(null);
  const panTip = useId();
  const [held, setHeld] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const [canPan, setCanPan] = useState(false);
  const [time, setTime] = useState(0);
  const [duration, setDuration] = useState(0);

  useEffect(() => {
    const area = viewport.current;
    if (!expanded || !area) { setCanPan(false); return; }
    const update = () => setCanPan(area.scrollWidth > area.clientWidth + 1);
    update();
    const observer = new ResizeObserver(update);
    observer.observe(area);
    return () => observer.disconnect();
  }, [expanded]);

  function updateTime(node: HTMLVideoElement) {
    setTime(node.currentTime);
    if (Number.isFinite(node.duration)) setDuration(node.duration);
  }

  function replay() {
    if (!video.current || paused) return;
    video.current.currentTime = 0;
    setHeld(false);
  }

  function seek(position: number) {
    const node = video.current;
    if (!node || paused || !Number.isFinite(position)) return;
    // A chosen frame should stay available to inspect until the learner presses Play.
    node.pause();
    node.currentTime = position;
    setTime(node.currentTime);
    setHeld(true);
  }

  // Keep the same media element and playhead when the bezel moves to the top layer.
  function expand(next: boolean) {
    const panel = display.current;
    if (!panel) return;
    panel.close();
    if (next) panel.showModal();
    else panel.show();
    setExpanded(next);
    zoomButton.current?.focus({ preventScroll: true });
  }

  const playLabel = held ? 'เล่นต่อ' : 'หยุดชั่วคราว';
  const zoomLabel = expanded ? 'ย่อจอ ECG' : 'ขยายจอ ECG';
  return <dialog open ref={display} className="ecg-console-display ecg-monitor-unit"
    aria-label="จอทบทวนคลื่น ECG" onKeyDown={event => { if (expanded) event.stopPropagation(); }}
    onCancel={event => { event.preventDefault(); expand(false); }}>
    {expanded && canPan && <p className="ecg-pan-tip" id={panTip}>ปัดซ้าย–ขวา หรือใช้ลูกศรเพื่อเลื่อนดูคลื่นที่ขยาย</p>}
    <div ref={viewport} className="ecg-monitor-viewport" tabIndex={expanded && canPan ? 0 : undefined}
      role={expanded && canPan ? 'region' : undefined} aria-label={expanded && canPan ? 'คลื่น ECG แบบเลื่อนดูได้' : undefined}
      aria-describedby={expanded && canPan ? panTip : undefined}
      onKeyDown={event => {
        if (!expanded || !canPan || event.ctrlKey || event.metaKey || event.altKey || event.shiftKey) return;
        const area = event.currentTarget;
        const step = Math.max(40, area.clientWidth / 5);
        if (event.key === 'ArrowLeft') area.scrollLeft -= step;
        else if (event.key === 'ArrowRight') area.scrollLeft += step;
        else if (event.key === 'Home') area.scrollLeft = 0;
        else if (event.key === 'End') area.scrollLeft = area.scrollWidth - area.clientWidth;
        else return;
        event.preventDefault();
      }}>
      <RhythmVideo review={{ video, held, updateTime }}/>
    </div>
    <div className="ecg-monitor-deck">
      <button type="button" disabled={paused} onClick={() => setHeld(!held)} aria-label={playLabel} title={playLabel}>
        {held ? <Play size={17} fill="currentColor"/> : <Pause size={17} fill="currentColor"/>}
        <span>{held ? 'เล่น' : 'หยุด'}</span>
      </button>
      <button type="button" disabled={paused} onClick={replay} aria-label="เล่นซ้ำตั้งแต่ต้น" title="เล่นซ้ำตั้งแต่ต้น">
        <RotateCcw size={17}/><span>เล่นซ้ำ</span>
      </button>
      <input type="range" aria-label="ตำแหน่งในคลื่น ECG" min={0} max={duration || 1}
        step={0.05} value={time} disabled={paused || !duration}
        aria-valuetext={timestamp(time) + ' / ' + timestamp(duration)}
        title="เลื่อนเพื่อหยุดดูคลื่น ณ จุดที่เลือก"
        onChange={event => seek(event.target.valueAsNumber)}/>
      <span aria-hidden="true" className="ecg-monitor-clock">{timestamp(time)} / {timestamp(duration)}</span>
      <span className="ecg-monitor-still">ภาพนิ่งจากคลื่น ECG</span>
      <button type="button" className="ecg-zoom" ref={zoomButton} onClick={() => expand(!expanded)}
        aria-label={zoomLabel} title={zoomLabel} aria-expanded={expanded}>
        {expanded ? <Minimize2 size={17}/> : <Maximize2 size={17}/>}<span>{expanded ? 'ย่อ' : 'ขยาย'}</span>
      </button>
    </div>
  </dialog>;
}

export function ECGReviewConsole({ activity, responses, confirmed, onSetResponse }: ECGReviewConsoleProps) {
  const { clip } = useContext(Playback);
  return <section className="activity-card ecg-review-console">
    {clip && <ReviewMonitor key={clip}/>}
    <div className="ecg-answer-dock">
      <ActivityFields activity={activity} responses={responses} confirmed={confirmed} onSetResponse={onSetResponse}/>
    </div>
  </section>;
}
