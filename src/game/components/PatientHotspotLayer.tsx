import { ASSETS } from '../../constants/assets';
import { nextControl } from './bedsideUx';
import './bedside-ux.css';
import {worldToClient} from '../presentationCoordinates';
import React, { useEffect, useState } from 'react';
import './comfort-touch.css';
import { burstFrom } from '../../course/effects';
import type { Hotspot, MedicalTool, Point } from '../types';

interface PositionedHotspot extends Hotspot { left: number; top: number; width: number; height: number }
interface PatientHotspotLayerProps {
  completedSpot?: string;
  visibleTargetIds: readonly string[];
  validTargetIds: readonly string[];
  hotspots: readonly Hotspot[];
  active: boolean;
  dragging: boolean;
  debug: boolean;
  tutorialTargetId?: string;
  selectedTool?: MedicalTool;
  pendingProgress?: { targetId: string; progress: number } | null;
  onActivate: (point: Point) => void;
}

/** Follows the camera, so controls stay on the same place of the patient. */
function useHotspotPositions(hotspots: readonly Hotspot[]) {
  const [positions, setPositions] = useState<PositionedHotspot[]>([]);
  useEffect(() => {
    const stage = document.querySelector<HTMLElement>('.room-stage');
    if (!stage) return;
    let observedCanvas: HTMLCanvasElement | null = null;
    const update = () => {
      const canvas = stage.querySelector<HTMLCanvasElement>('.phaser-host canvas');
      if (canvas && canvas !== observedCanvas) {
        observedCanvas = canvas;
        resizeObserver.observe(canvas);
      }
      if (!canvas) return;
      const view = stage.dataset.worldView;
      if (!view) return;
      let world: { x: number; y: number; width: number; height: number };
      try { world = JSON.parse(view) as typeof world; }
      catch { return; }
      if (![world.x, world.y, world.width, world.height].every(Number.isFinite)) return;
      const stageBounds = stage.getBoundingClientRect();
      const canvasBounds = canvas.getBoundingClientRect();
      if (!world.width || !world.height || !canvasBounds.width || !canvasBounds.height) return;
      const scaleX = canvasBounds.width / world.width;
      const scaleY = canvasBounds.height / world.height;
      const next = hotspots.map(hotspot => {
        const pt = worldToClient(hotspot, world, canvasBounds);
        return {
          ...hotspot,
          left: pt.x - stageBounds.left,
          top: pt.y - stageBounds.top,
          width: Math.max(44, hotspot.radius * 2 * scaleX),
          height: Math.max(44, hotspot.radius * 2 * scaleY),
        };
      });
      setPositions(prev => {
        if (
          prev.length === next.length &&
          prev.every((p, i) =>
            p.id === next[i].id &&
            Math.abs(p.left - next[i].left) < 0.25 &&
            Math.abs(p.top - next[i].top) < 0.25 &&
            Math.abs(p.width - next[i].width) < 0.25 &&
            Math.abs(p.height - next[i].height) < 0.25,
          )
        ) {
          return prev;
        }
        return next;
      });
    };
    const resizeObserver = new ResizeObserver(update);
    resizeObserver.observe(stage);
    const mutationObserver = new MutationObserver(update);
    mutationObserver.observe(stage, { attributes: true, attributeFilter: ['data-world-view'] });
    window.addEventListener('resize', update);
    update();
    return () => {
      resizeObserver.disconnect();
      mutationObserver.disconnect();
      window.removeEventListener('resize', update);
    };
  }, [hotspots]);
  return positions;
}

/** While the patient recovers, the player can hold their hand. Optional and never scored. */
export function ComfortTouch({ hotspots, onComfort }: { hotspots: readonly Hotspot[]; onComfort: () => void }) {
  const hand = useHotspotPositions(hotspots).find(spot => spot.id === 'wrist');
  const [touches, setTouches] = useState(0);
  const [lift, setLift] = useState(0);
  const button = React.useRef<HTMLButtonElement>(null);
  const place = hand && `${hand.left},${hand.top}`;
  // On small screens the camera can bring the hand under the reading that continues the case. Move clear of it.
  React.useLayoutEffect(() => {
    const plaque = document.querySelector('.recovery-plaque__card')?.getBoundingClientRect(), node = button.current;
    if (!plaque || !node) return;
    const own = node.getBoundingClientRect(), top = own.top - (parseFloat(node.style.marginTop) || 0), height = own.height;
    const apart = own.right < plaque.left || own.left > plaque.right || top + height + 8 < plaque.top || top > plaque.bottom + 8;
    setLift(apart ? 0 : top + height / 2 < plaque.top + plaque.height / 2 ? plaque.top - 12 - top - height : plaque.bottom + 12 - top);
  }, [place]);
  return hand ? <button type="button" ref={button} className="comfort-touch" style={{ left: hand.left, top: hand.top, marginTop: lift }} onClick={event => {
    setTouches(touches + 1);
    burstFrom(event.currentTarget, 'heart', { count: 8, spread: 60, lift: 46 });
    onComfort();
  }}>
    <span key={touches} className={touches ? 'is-touched' : ''}><svg viewBox="0 0 48 48" aria-hidden="true"><path d="M24 42C-2 25 7 6 24 16 41 6 50 25 24 42Z" fill="#ff7fa8" stroke="#a62f5b" strokeWidth="3" strokeLinejoin="round"/></svg></span>
    <b>จับมือให้กำลังใจ</b>
  </button> : null;
}

export function PatientHotspotLayer({ completedSpot, hotspots, active, dragging, debug, tutorialTargetId, selectedTool, pendingProgress, onActivate, visibleTargetIds }: PatientHotspotLayerProps) {
  const positions = useHotspotPositions(hotspots);
  const guideId = React.useId();

  function navigateTargets(event: React.KeyboardEvent<HTMLDivElement>) {
    if (dragging || event.ctrlKey || event.metaKey || event.altKey || event.shiftKey) return;
    const layer = event.currentTarget;
    if (event.key === 'Escape') {
      // Let the existing game-level Escape handler clear the selected tool.
      const tray = layer.closest('main')?.querySelector('.tray-tools-group');
      const tool = tray?.querySelector<HTMLButtonElement>('[aria-pressed=true]')
        ?? tray?.querySelector<HTMLButtonElement>('button:enabled');
      tool?.focus({ preventScroll: true });
      return;
    }
    const buttons = [...layer.querySelectorAll<HTMLButtonElement>('[data-patient-hotspot][tabindex="0"]')];
    const next = nextControl(event.key, buttons.indexOf(event.target as HTMLButtonElement), buttons.length, 'both');
    if (next === undefined) return;
    event.preventDefault();
    buttons[next].focus({ preventScroll: true });
  }


  React.useLayoutEffect(() => {
    // The completed target remains mounted for the checkmark, but has left
    // the tab order. Don't strand keyboard users there or steal pointer focus.
    if (!active || pendingProgress) return;
    const focused = document.activeElement;
    if (!focused?.matches('[data-patient-hotspot][tabindex="-1"]:focus-visible')) return;
    const room = focused.closest('main[data-game-paused="false"]');
    if (!room || room.querySelector('.interview-sheet')) return;
    const controls = room.querySelectorAll<HTMLButtonElement>(
      '.tray-tools-group [data-tool-id]:enabled, .mission-panel .primary:enabled',
    );
    const next = [...controls].find(control =>
      control.getClientRects().length && getComputedStyle(control).visibility === 'visible');
    next?.focus();
  });

  if (!active) return null;
  const pendingSpot = pendingProgress ? positions.find(target => target.id === pendingProgress.targetId) : undefined;
  const completed = positions.find(t=>t.id===completedSpot);
  const action = pendingSpot && ({chest:'ฟังเสียงปอด',arm:'วัดความดัน',finger:'อ่านค่า SpO₂',leg:'กดประเมินบวม'} as Record<string,string>)[pendingSpot.id];
  const progressLabel = selectedTool?.id === 'hand' ? 'ประเมิน ABC' : action ?? 'กำลังตรวจ';
  const pendingPercent = pendingProgress ? Math.round(pendingProgress.progress * 100) : 0;
  return <div data-tool={selectedTool?.id} className={`hotspot-control-layer ${dragging ? 'is-dragging' : ''} ${dragging || selectedTool || debug || tutorialTargetId ? 'revealed' : ''}`} role="group" aria-label="จุดตรวจผู้ป่วย" onKeyDown={navigateTargets}>
    <span hidden id={guideId}>กดลูกศรเปลี่ยนจุดตรวจ กด Enter เพื่อใช้เครื่องมือ หรือกด Escape เพื่อกลับถาด</span>
    {completed && !pendingSpot && <div key={completed.id} aria-hidden="true" className="ward-check"
      style={{left:completed.left,top:completed.top}}>✓</div>}
    {positions.map(hotspot => <button
      key={hotspot.id}
      type="button"
      className={`hotspot-control ${debug ? 'debug-target' : ''} ${visibleTargetIds.includes(hotspot.id)?'has-marker':''}`}
      tabIndex={visibleTargetIds.includes(hotspot.id)?0:-1}
      data-patient-hotspot={hotspot.id}
      data-label={hotspot.label}
      aria-describedby={guideId}
      aria-disabled={pendingProgress ? true : undefined}
      style={{ left: hotspot.left, top: hotspot.top, width: hotspot.width, height: hotspot.height }}
      aria-label={`${hotspot.label}${selectedTool ? ` · ใช้ ${selectedTool.name}` : ' · เลือกเครื่องมือก่อน'}`}
      title={selectedTool ? `ใช้ ${selectedTool.name} ที่ ${hotspot.label}` : `จุดตรวจ ${hotspot.label}`}
      onClick={() => onActivate({ x: hotspot.x, y: hotspot.y })}
    >
      <span className="target-keyboard-label" aria-hidden="true">{hotspot.label}</span>
      <span className="examination-plus" aria-hidden="true"><img src={ASSETS.handover.examPoint} alt="" draggable={false}/></span></button>)}
    {pendingSpot && pendingProgress && (
      <div
        className="pending-progress-pill"
        // Centred under the spot, but never past either side of the room.
        style={{ left: `clamp(112px, ${pendingSpot.left}px, calc(100% - 112px))`, top: pendingSpot.top + pendingSpot.height / 2 + 12 }}
        role="progressbar"
        aria-label={`${progressLabel} · ${pendingSpot.label}`}
        aria-valuemin={0} aria-valuemax={100} aria-valuenow={pendingPercent}
      >
        <svg className="exam-meter" viewBox="0 0 24 18" aria-hidden="true">
          {pendingSpot.id === 'arm' ? <><path d="M2 14a10 10 0 0 1 20 0"/><line x1="12" y1="14" x2="12" y2="7"/></> :
            <path d="M1 10h4l3-5 4 10 3-13 3 8h5"/>}
        </svg>
        <span>{progressLabel} {pendingPercent}%</span>
        {pendingSpot.id==='finger' && <span aria-hidden="true" className="ox-light">●</span>}
        <span className="pending-progress-track" aria-hidden="true">
          <i style={{ width: `${pendingPercent}%` }} />
        </span>
      </div>
    )}
  </div>;
}
