import { useContext, useRef, useState } from 'react';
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
  return Math.floor(seconds / 60) + ':' + String(Math.floor(seconds % 60)).padStart(2, '0');
}

function ReviewMonitor() {
  const { paused } = useContext(Playback);
  const display = useRef<HTMLDialogElement>(null);
  const video = useRef<HTMLVideoElement>(null);
  const zoomButton = useRef<HTMLButtonElement>(null);
  const [held, setHeld] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const [time, setTime] = useState(0);
  const [duration, setDuration] = useState(0);

  function updateTime(node: HTMLVideoElement) {
    setTime(node.currentTime);
    if (Number.isFinite(node.duration)) setDuration(node.duration);
  }

  function replay() {
    if (!video.current || paused) return;
    video.current.currentTime = 0;
    setHeld(false);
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
    <div className="ecg-monitor-viewport" tabIndex={expanded ? 0 : undefined}>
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
        onChange={event => {
          if (!video.current) return;
          video.current.currentTime = event.target.valueAsNumber;
          setTime(event.target.valueAsNumber);
        }}/>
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
