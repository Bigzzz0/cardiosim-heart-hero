import { useCallback, useContext, useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { Maximize2, Minimize2, Pause, Play, RotateCcw } from 'lucide-react';
import { Playback, RhythmVideo } from './RhythmVideo';
import type { ActivityConfig } from '../types';
import { ActivityFields } from './ActivityFields';
import { observeReducedMotion, reducedMotion } from '../../course/preferences';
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
  const retryButton = useRef<HTMLButtonElement>(null);
  const playButton = useRef<HTMLButtonElement>(null);
  const transport = useRef<HTMLDivElement>(null);
  const focusAfterChange = useRef<'retry' | 'play'>();
  const retrying = useRef<{ node: HTMLVideoElement; held: boolean; position: number } | null>(null);
  const zoomButton = useRef<HTMLButtonElement>(null);
  const panTip = useId();
  const [held, setHeld] = useState(reducedMotion);
  const motionWasReduced = useRef(held);
  const [media, setMedia] = useState<'ready' | 'still' | 'retrying'>('ready');
  const [expanded, setExpanded] = useState(false);
  const [canPan, setCanPan] = useState(false);
  const [time, setTime] = useState(0);
  const [duration, setDuration] = useState(0);

  useEffect(() => {
    const syncMotion = () => {
      const reduced = reducedMotion();
      const justEnabled = reduced && !motionWasReduced.current;
      motionWasReduced.current = reduced;
      // Hold once when the preference turns on. An explicit Play still works,
      // and turning the preference off never restarts a held frame.
      if (justEnabled) {
        if (retrying.current) retrying.current.held = true;
        setHeld(true);
      }
    };
    const unsubscribe = observeReducedMotion(syncMotion);
    syncMotion();
    return unsubscribe;
  }, []);

  useEffect(() => {
    const area = viewport.current;
    if (!expanded || !area) { setCanPan(false); return; }
    const update = () => setCanPan(area.scrollWidth > area.clientWidth + 1);
    update();
    const observer = new ResizeObserver(update);
    observer.observe(area);
    return () => observer.disconnect();
  }, [expanded]);

  useLayoutEffect(() => {
    if (media === 'ready' && focusAfterChange.current === 'play') {
      focusAfterChange.current = undefined;
      playButton.current?.focus({ preventScroll: true });
    } else if (media === 'still' && focusAfterChange.current === 'retry') {
      focusAfterChange.current = undefined;
      retryButton.current?.focus({ preventScroll: true });
    }
  }, [media]);

  const failed = useCallback((node: HTMLVideoElement) => {
    if (video.current !== node) return;
    const active = document.activeElement;
    if (transport.current?.contains(active) && active !== zoomButton.current && active !== retryButton.current)
      focusAfterChange.current = 'retry';
    retrying.current = null;
    node.pause();
    setMedia('still');
  }, []);

  function updateTime(node: HTMLVideoElement) {
    setTime(node.currentTime);
    if (Number.isFinite(node.duration)) setDuration(node.duration);
  }

  function recovered(attempt: NonNullable<typeof retrying.current>) {
    if (retrying.current !== attempt || video.current !== attempt.node) return;
    retrying.current = null;
    if (attempt.held) attempt.node.pause();
    if (document.activeElement === retryButton.current) focusAfterChange.current = 'play';
    updateTime(attempt.node);
    setMedia('ready');
  }

  function onMetadata(node: HTMLVideoElement) {
    const attempt = retrying.current;
    if (attempt?.node === node && attempt.position > 0 && Number.isFinite(node.duration))
      node.currentTime = Math.min(attempt.position, Math.max(0, node.duration - 0.05));
    if (media === 'ready') updateTime(node);
  }

  function onFrame(node: HTMLVideoElement) {
    const attempt = retrying.current;
    // A learner inspecting a paused frame (including reduced-motion mode)
    // can reload the clip without starting the animation.
    if (attempt?.node === node && attempt.held) recovered(attempt);
  }

  function retry() {
    const node = video.current;
    if (!node || paused || media !== 'still' || retrying.current) return;
    const attempt = { node, held, position: time };
    retrying.current = attempt;
    setMedia('retrying');
    node.load();
    if (!held) {
      // Browser gesture checks happen at play(), not in a later React effect.
      void node.play().then(() => recovered(attempt), error => {
        if (retrying.current !== attempt) return;
        // A new reduced-motion hold can interrupt the retry's play promise.
        // Keep the recovered frame, or let loadeddata finish the still retry.
        if (attempt.held && error.name === 'AbortError') {
          if (node.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA) recovered(attempt);
          return;
        }
        failed(node);
      });
    }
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
      <RhythmVideo review={{ video, held, still: media !== 'ready', onFailure: failed, onMetadata, onFrame,
        updateTime: node => { if (media === 'ready') updateTime(node); } }}/>
    </div>
    <div ref={transport} className="ecg-monitor-deck">
      {media === 'ready' ? <>
        <button ref={playButton} type="button" disabled={paused} onClick={() => setHeld(!held)} aria-label={playLabel} title={playLabel}>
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
      </> : <>
        <span className="ecg-monitor-still" role="status">
          {media === 'retrying' ? 'กำลังโหลดคลื่น ECG…' : 'เล่นคลื่น ECG ไม่ได้ · ใช้ภาพนิ่งแทน'}
        </span>
        <button className="ecg-retry" type="button" ref={retryButton} onClick={retry}
          aria-disabled={paused || media === 'retrying'} aria-label="ลองเล่นคลื่น ECG อีกครั้ง">
          <RotateCcw size={17}/><span>ลองใหม่</span>
        </button>
      </>}
      <button type="button" className="ecg-zoom" ref={zoomButton} onClick={() => expand(!expanded)}
        aria-label={zoomLabel} title={zoomLabel} aria-expanded={expanded}>
        {expanded ? <Minimize2 size={17}/> : <Maximize2 size={17}/>}<span>{expanded ? 'ย่อ' : 'ขยาย'}</span>
      </button>
    </div>
  </dialog>;
}

export function ECGReviewConsole({ activity, responses, confirmed, onSetResponse }: ECGReviewConsoleProps) {
  const { clip } = useContext(Playback);
  const short = useShortScreen();
  return <section className="activity-card ecg-review-console">
    {clip && <ReviewMonitor key={clip}/>}
    <div className="ecg-answer-dock">
      {short ? <ActivityFields activity={activity} responses={responses} confirmed={confirmed} onSetResponse={onSetResponse}/>
        : activity.fields?.map(field => <RhythmCards key={field.id} field={field} value={responses[field.id]} confirmed={confirmed} onChoose={value => onSetResponse(field.id, value)}/>)}
    </div>
  </section>;
}

type RhythmField = NonNullable<ActivityConfig['fields']>[number];
function RhythmCards({ field, value, confirmed, onChoose }: { field: RhythmField; value?: string; confirmed: boolean; onChoose: (value: string) => void }) {
  return <fieldset className="rhythm-cards" disabled={confirmed}>
    <legend>{field.label}</legend>
    <div>{field.options?.map(option => <label key={option}>
      <input type="radio" name={field.id} value={option} checked={value === option} onChange={() => onChoose(option)}/>{option}
    </label>)}</div>
  </fieldset>;
}

/** A sideways phone has no room for cards beside the wave, so it keeps the menu. */
const shortScreen = '(orientation: landscape) and (max-height: 450px)';
function useShortScreen() {
  const [short, setShort] = useState(() => window.matchMedia(shortScreen).matches);
  useEffect(() => {
    const query = window.matchMedia(shortScreen);
    const update = () => setShort(query.matches);
    update();
    query.addEventListener('change', update);
    return () => query.removeEventListener('change', update);
  }, []);
  return short;
}
