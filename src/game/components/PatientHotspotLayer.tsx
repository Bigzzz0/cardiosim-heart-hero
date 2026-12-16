import {worldToClient} from '../presentationCoordinates';
import { ASSETS } from '../../constants/assets';
import React, { useEffect, useState } from 'react';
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

export function PatientHotspotLayer({ completedSpot, hotspots, active, dragging, debug, tutorialTargetId, selectedTool, pendingProgress, onActivate, visibleTargetIds, validTargetIds }: PatientHotspotLayerProps) {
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

  if (!active) return null;
  const guideTarget=positions.find(target=>target.id===tutorialTargetId);
  const guideTool=document.querySelector<HTMLElement>('.tutorial-tool')?.getBoundingClientRect();
  const roomBounds=document.querySelector('.room-stage')?.getBoundingClientRect();
  const guideStart=guideTool&&roomBounds?{x:guideTool.x+guideTool.width/2-roomBounds.x,y:guideTool.y-roomBounds.y}:null;
  const pendingSpot = pendingProgress ? positions.find(target => target.id === pendingProgress.targetId) : undefined;
  const completed = positions.find(t=>t.id===completedSpot);
  const action = pendingSpot && ({chest:'ฟังเสียงปอด',arm:'วัดความดัน',finger:'อ่านค่า SpO₂'} as Record<string,string>)[pendingSpot.id];
  const pendingPercent = pendingProgress ? Math.round(pendingProgress.progress * 100) : 0;
  return <div data-tool={selectedTool?.id} className={`hotspot-control-layer ${dragging ? 'is-dragging' : ''} ${dragging || selectedTool || debug || tutorialTargetId ? 'revealed' : ''}`} aria-label="จุดตรวจผู้ป่วย">
    {guideTarget&&guideStart&&!selectedTool&&!dragging&&<svg className="drag-onboarding-path" aria-hidden="true"><path id="onboarding-route" d={`M ${guideStart.x} ${guideStart.y} Q ${guideStart.x-60} ${guideTarget.top+80} ${guideTarget.left} ${guideTarget.top+35}`}/><circle r="7"><animateMotion dur="2.4s" repeatCount="2"><mpath href="#onboarding-route"/></animateMotion></circle></svg>}
    {completed && !pendingSpot && <div key={completed.id} aria-hidden="true" className="ward-check"
      style={{left:completed.left,top:completed.top}}>✓</div>}
    {positions.map(hotspot => <button
      key={hotspot.id}
      type="button"
      className={`hotspot-control ${tutorialTargetId === hotspot.id ? 'tutorial-target' : ''} ${debug ? 'debug-target' : ''} ${visibleTargetIds.includes(hotspot.id)?'has-marker':''} ${validTargetIds.includes(hotspot.id)?'valid-marker':''}`}
      tabIndex={visibleTargetIds.includes(hotspot.id)?0:-1}
      data-patient-hotspot={hotspot.id}
      data-label={hotspot.label}
      style={{ left: hotspot.left, top: hotspot.top, width: hotspot.width, height: hotspot.height }}
      aria-label={`${hotspot.label}${selectedTool ? ` · ใช้ ${selectedTool.name}` : ' · เลือกเครื่องมือก่อน'}`}
      title={selectedTool ? `ใช้ ${selectedTool.name} ที่ ${hotspot.label}` : `จุดตรวจ ${hotspot.label}`}
      onClick={() => onActivate({ x: hotspot.x, y: hotspot.y })}
    > {selectedTool?.id === 'interview' && validTargetIds.includes(hotspot.id) && <span className="talk-target">พูดคุย</span>}<span className="drop-zone-ring" aria-hidden="true" /><span className="patient-marker" aria-hidden="true"><i className="marker-halo-outer" /><i className="marker-halo-inner" /><img className="supplied-hotspot-art" src={ASSETS.handover.examMagnifier} alt=""/></span></button>)}
    {pendingSpot && pendingProgress && (
      <div
        className="pending-progress-pill"
        style={{ left: pendingSpot.left, top: pendingSpot.top + pendingSpot.height / 2 + 12 }}
        role="status"
        aria-live="off"
      >
        <svg className="exam-meter" viewBox="0 0 24 18" aria-hidden="true">
          {pendingSpot.id === 'arm' ? <><path d="M2 14a10 10 0 0 1 20 0"/><line x1="12" y1="14" x2="12" y2="7"/></> :
            <path d="M1 10h4l3-5 4 10 3-13 3 8h5"/>}
        </svg>
        <span>{selectedTool?.id==='hand' ? 'ประเมิน ABC' : action ?? 'กำลังตรวจ'} {pendingPercent}%</span>
        {pendingSpot.id==='finger' && <span aria-hidden="true" className="ox-light">●</span>}
        <span className="pending-progress-track" aria-hidden="true">
          <i style={{ width: `${pendingPercent}%` }} />
        </span>
      </div>
    )}
  </div>;
}
