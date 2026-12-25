import React, { useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Check } from 'lucide-react';
import type { ECGBoardLayout, ECGPreparation, ECGPreparationStep, ECGTarget, Point } from '../types';
import { ecgPreparationArt } from '../suppliedECGLayout';
import { preparationShelf } from '../ecgVisuals';
import { worldToClient } from '../presentationCoordinates';
import { dab, doneCount, isDone, rub, RUB_LENGTH, type SiteProgress } from '../skinPrep';
import { playCue } from '../systems/sfx';
import { burst } from '../../course/effects';
import { EcgBand } from './EcgKit';
import './ecg-skin-prep.css';

const steps = ecgPreparationArt.filter((item): item is typeof item & { id: ECGPreparationStep } => item.id !== 'kit');
const inlineChest = '(max-width: 760px), (orientation: landscape) and (max-height: 450px) and (max-width: 1119px)';
const guide = {
  cotton: { verb: 'ถู', text: 'กดค้างแล้วถูบนหน้าอก จนเหงื่อหายครบทุกจุด', cheer: 'ผิวแห้งสนิท!' },
  alcohol: { verb: 'เช็ด', text: 'กดค้างแล้วเช็ดให้ครบทุกจุด จากนั้นรอให้แห้ง', cheer: 'ผิวสะอาดแล้ว!' },
  gel: { verb: 'แต้ม', text: 'แตะทีละจุดเพื่อแต้มเจลให้ครบทุกจุด', cheer: 'พร้อมติดสาย!' },
} as const;
// Beads of sweat around a site, in thousandths of the chest width.
const beads = [[-30, -16, 13], [18, -28, 10], [30, 10, 14], [-12, 27, 11], [2, -2, 8]] as const;

type Rect = { x: number; y: number; width: number; height: number };
type Props = {
  preparation: ECGPreparation;
  selection: ECGPreparationStep | null;
  targets: readonly ECGTarget[];
  layout: ECGBoardLayout;
  imageSrc: string;
  feedback: string;
  onSelect: (id: ECGPreparationStep) => boolean;
  onComplete: () => boolean;
  onReady: () => void;
};

export function ECGSkinPrep({ preparation, selection, targets, layout, imageSrc, feedback, onSelect, onComplete, onReady }: Props) {
  const panel = useRef<HTMLElement>(null);
  const chest = useRef<HTMLDivElement>(null);
  const held = useRef<HTMLDivElement>(null);
  const progressNow = useRef<SiteProgress>({});
  const guidance = useId();
  const inline = useInlineChest();
  const board = useBoardRects(layout, !inline);
  const [progress, setProgress] = useState<SiteProgress>({});
  const [strokes, setStrokes] = useState<{ id: number; from: Point; to: Point }[]>([]);
  const [touched, setTouched] = useState(false);
  const [cheer, setCheer] = useState<string>();
  /** The way the hand last moved, so that each change of direction is one brush sound. */
  const sweep = useRef({ way: 0, at: 0 });
  const { image } = layout;
  const ratio = image.height / image.width;
  const sites = useMemo(() => targets.map(target => ({
    id: target.id, x: (target.x - image.x) / image.width, y: (target.y - image.y) / image.width,
  })).sort((a, b) => a.y - b.y || a.x - b.x), [targets, image]);
  const done = doneCount(progress, sites);
  const full = !!selection && done === sites.length;
  const next = steps[preparation.completed.length];
  const [skipped, setSkipped] = useState(false);
  const refused = skipped && feedback.startsWith('ยังข้าม');

  const record = (value: SiteProgress) => {
    if (value === progressNow.current) return;
    const count = doneCount(value, sites);
    if (count > doneCount(progressNow.current, sites)) {
      playCue(selection === 'gel' ? 'bubble' : 'tick', { step: count });
      const box = chest.current?.getBoundingClientRect();
      if (box) for (const site of sites) if (isDone(value, site.id) && !isDone(progressNow.current, site.id))
        burst({ x: box.left + site.x * box.width, y: box.top + site.y * box.width }, 'spark', { count: 4, spread: 30, lift: 14 });
      if (navigator.vibrate) navigator.vibrate(9);
    }
    progressNow.current = value;
    setSkipped(false);
    setProgress(value);
  };

  useLayoutEffect(() => {
    progressNow.current = {};
    setProgress({});
    setStrokes([]);
    setTouched(false);
  }, [selection]);

  // The step ends by itself once every site is covered; alcohol first has to dry.
  // A paused game refuses the step, so it is offered again until play resumes.
  const latest = useRef({ onComplete, onReady });
  latest.current = { onComplete, onReady };
  useEffect(() => {
    if (!full) return;
    let timer: number;
    const finish = () => {
      if (!latest.current.onComplete()) { timer = window.setTimeout(finish, 400); return; }
      setCheer(guide[selection].cheer);
      if (selection === 'gel') latest.current.onReady();
      else requestAnimationFrame(() => panel.current?.querySelector<HTMLButtonElement>('[data-preparation-current="true"]')?.focus({ preventScroll: true }));
    };
    timer = window.setTimeout(finish, selection === 'alcohol' ? 1300 : 450);
    return () => window.clearTimeout(timer);
  }, [full, selection]);

  useEffect(() => {
    if (!cheer) return;
    const timer = window.setTimeout(() => setCheer(undefined), 1500);
    return () => window.clearTimeout(timer);
  }, [cheer]);

  const toChest = (event: PointerEvent): Point | null => {
    const box = chest.current?.getBoundingClientRect();
    return box?.width ? { x: (event.clientX - box.left) / box.width, y: (event.clientY - box.top) / box.width } : null;
  };
  const hold = (at: Point) => {
    if (held.current) { held.current.style.left = `${at.x * 100}%`; held.current.style.top = `${at.y / ratio * 100}%`; }
  };
  const work = (from: Point | null, to: Point) => {
    if (!selection || full) return;
    if (selection === 'gel') {
      record(dab(progressNow.current, sites, to, from ? .035 : .075));
      return;
    }
    if (!from) return;
    const way = Math.abs(to.x - from.x) > .004 ? Math.sign(to.x - from.x) : 0, now = performance.now();
    if (way && (way !== sweep.current.way || now - sweep.current.at > 420) && now - sweep.current.at > 70) {
      sweep.current = { way, at: now };
      playCue(selection === 'alcohol' ? 'water' : 'scrub', { step: way > 0 ? 1 : 0 });
    }
    record(rub(progressNow.current, sites, from, to, RUB_LENGTH[selection]));
    setStrokes(list => [...list.slice(-23), { id: (list[list.length - 1]?.id ?? 0) + 1, from, to }]);
  };

  // Pressing on a tool and dragging it straight onto the chest is one gesture,
  // so the pointer is followed on the window rather than on either element.
  const gesture = useRef<{ pointer: number; x: number; y: number; tool?: ECGPreparationStep; last: Point | null }>();
  const handlers = useRef({ work, hold, toChest, onSelect, selection, next: next?.id });
  handlers.current = { work, hold, toChest, onSelect, selection, next: next?.id };
  useEffect(() => {
    const down = (event: PointerEvent) => {
      if (gesture.current || !event.isPrimary || event.button !== 0 || !(event.target instanceof Element)) return;
      const tool = event.target.closest<HTMLElement>('[data-prep-tool]')?.dataset.prepTool as ECGPreparationStep | undefined;
      const onChest = !!chest.current?.contains(event.target);
      if (!tool && !onChest) return;
      const at = onChest ? handlers.current.toChest(event) : null;
      gesture.current = { pointer: event.pointerId, x: event.clientX, y: event.clientY, tool, last: at };
      if (at) { setTouched(true); handlers.current.hold(at); handlers.current.work(null, at); }
    };
    const move = (event: PointerEvent) => {
      const at = handlers.current.toChest(event);
      if (at && (event.pointerType === 'mouse' || gesture.current?.pointer === event.pointerId)) handlers.current.hold(at);
      const active = gesture.current;
      if (!active || active.pointer !== event.pointerId || !at) return;
      if (active.tool) {
        if (Math.hypot(event.clientX - active.x, event.clientY - active.y) < 8) return;
        if (handlers.current.selection !== active.tool && active.tool === handlers.current.next) handlers.current.onSelect(active.tool);
        active.tool = undefined;
      }
      const from = active.last;
      active.last = at;
      const height = chest.current ? chest.current.clientHeight / chest.current.clientWidth : 0;
      if (at.x < 0 || at.x > 1 || at.y < 0 || at.y > height) return;
      setTouched(true);
      handlers.current.work(from ?? at, at);
    };
    const up = (event: PointerEvent) => { if (gesture.current?.pointer === event.pointerId) gesture.current = undefined; };
    const drop = () => { gesture.current = undefined; };
    window.addEventListener('pointerdown', down);
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', up);
    window.addEventListener('blur', drop);
    return () => {
      window.removeEventListener('pointerdown', down);
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      window.removeEventListener('pointercancel', up);
      window.removeEventListener('blur', drop);
    };
  }, []);

  /** Button and keyboard route: the same work, two sites at a time. */
  const workNextSites = () => {
    if (!selection || full) return;
    const batch = sites.filter(site => !isDone(progressNow.current, site.id)).slice(0, 2);
    setTouched(true);
    if (batch[0]) hold(batch[batch.length - 1]);
    record({ ...progressNow.current, ...Object.fromEntries(batch.map(site => [site.id, 1])) });
  };

  const pick = (id: ECGPreparationStep, keyboard: boolean) => {
    const taken = onSelect(id);
    setSkipped(!taken);
    if (taken && keyboard) requestAnimationFrame(() => panel.current?.querySelector<HTMLButtonElement>('[data-ecg-apply]')?.focus());
  };
  const start = sites.find(site => !isDone(progress, site.id)) ?? sites[0];
  const spot = (point: Point) => ({ left: `${point.x * 100}%`, top: `${point.y / ratio * 100}%` });
  const chestView = <div ref={chest} className="skin-prep-chest" data-prep-step={selection ?? undefined} data-prep-full={full || undefined}
    style={inline ? { aspectRatio: `${image.width} / ${image.height}` } : board?.chest && { position: 'fixed', left: board.chest.x, top: board.chest.y, width: board.chest.width, height: board.chest.height }}>
    {inline && <img src={imageSrc} alt="" draggable="false"/>}
    <svg viewBox={`0 0 1000 ${1000 * ratio}`} aria-hidden="true">
      {strokes.map(line => <line key={line.id} className="skin-prep-stroke" x1={line.from.x * 1000} y1={line.from.y * 1000} x2={line.to.x * 1000} y2={line.to.y * 1000}/>)}
      {strokes.filter(line => line.id % 2 === 0).map(line => <circle key={line.id} className="skin-prep-fly" cx={line.to.x * 1000} cy={line.to.y * 1000} r={6 + line.id * 7 % 9}
        style={{ '--fly-x': `${line.id * 53 % 150 - 75}px`, '--fly-y': `${-40 - line.id * 29 % 70}px` } as React.CSSProperties}/>)}
      {sites.map(site => {
        const amount = progress[site.id] ?? 0;
        const complete = isDone(progress, site.id);
        const dry = selection === 'cotton' ? amount : preparation.completed.includes('cotton') ? 1 : 0;
        return <g key={site.id} transform={`translate(${site.x * 1000} ${site.y * 1000})`} data-prep-site={site.id} data-done={complete || undefined}>
          {dry < 1 && <g className="skin-prep-sweat" opacity={1 - dry * .85}>
            {beads.map(([x, y, r]) => <g key={x}><circle cx={x} cy={y} r={r}/><circle className="shine" cx={x - r * .3} cy={y - r * .3} r={r * .3}/></g>)}
          </g>}
          {selection === 'alcohol' && amount > 0 && <ellipse className="skin-prep-wet" rx="40" ry="34" opacity={amount}/>}
          {selection === 'gel' && complete && <g className="skin-prep-gel"><circle r="20"/><ellipse cx="-6" cy="-7" rx="7" ry="4"/></g>}
          {selection && !complete && <><circle className="skin-prep-ring" r="33"/>
            <circle className="skin-prep-ring amount" r="33" pathLength={1} strokeDasharray={`${amount} 1`} transform="rotate(-90)"/></>}
          {selection && complete && selection !== 'gel' && <path className="skin-prep-spark" d="M0-24 6-6 24 0 6 6 0 24-6 6-24 0-6-6Z"/>}
        </g>;
      })}
    </svg>
    {selection && !full && <div ref={held} className={`skin-prep-held ${selection}${touched ? '' : ' demo'}`} style={spot(start)} aria-hidden="true">
      {selection === 'gel' ? <img src={steps[2].sprite} alt="" draggable="false"/> : selection === 'cotton' ? <svg viewBox="0 0 60 52"><path d="M12 40C2 38 1 25 10 22 8 11 20 5 28 10c7-8 21-4 21 7 10 2 12 16 3 21-3 9-15 12-21 6-7 6-18 4-19-4Z"/><path className="tuft" d="M18 26c3-5 9-5 11-1M33 18c4-2 8 0 8 4M28 37c4 2 9 1 11-3"/></svg>
        : <svg viewBox="0 0 60 52"><path className="pad" d="M9 14 40 5q5-1 7 3l7 23q1 5-4 7L20 48q-6 1-8-4L4 21q-1-5 5-7Z"/><path className="wet" d="m9 33 43-13 2 11q1 5-4 7L20 48q-6 1-8-4Z"/><path className="tuft" d="m13 21 29-9M20 41l25-8"/></svg>}
    </div>}
    {selection === 'alcohol' && full && <span className="skin-prep-drying">รอให้แห้ง…</span>}
    {cheer && !selection && <span className="skin-prep-cheer">{cheer}</span>}
  </div>;

  return <>
    {!inline && board && <>
      {chestView}
      {/* The jars drawn on the ECG board work too. */}
      {steps.map((item, index) => <button key={item.id} type="button" tabIndex={-1} aria-hidden="true" className="skin-prep-shelf"
        data-prep-tool={item.id} data-current={(next?.id === item.id && selection !== item.id) || undefined} data-held={selection === item.id || undefined}
        style={{ left: board.shelf[index].x, top: board.shelf[index].y, width: board.shelf[index].width, height: board.shelf[index].height }}
        onClick={() => pick(item.id, false)}>{preparation.completed.includes(item.id) && <Check size={16}/>}</button>)}
    </>}
    <section ref={panel} className="ecg-preparation-panel skin-prep-panel" aria-label="เตรียมผิวก่อนติดสาย ECG" aria-describedby={guidance}>
      <EcgBand title="เตรียมผิวก่อนติดสาย" done={preparation.completed.length} total={steps.length}/>
      {inline && chestView}
      <div className="skin-prep-controls">
        <div className="skin-prep-tip" data-refused={refused || undefined}>
          <p id={guidance}>{selection ? guide[selection].text : `หยิบ${next?.label ?? 'อุปกรณ์'} แล้วลากไปที่หน้าอกผู้ป่วย`}</p>
          <p className="ecg-preparation-feedback" role="status" aria-live="polite">{refused ? feedback : ''}</p>
          <span className="skin-prep-count" data-idle={!selection || undefined}><b>{done}</b>/{sites.length} จุด</span>
        </div>
        <div className="skin-prep-meter" role="progressbar" aria-label="ความคืบหน้าขั้นนี้" aria-valuemin={0} aria-valuemax={sites.length} aria-valuenow={done}>
          <i style={{ width: `${sites.reduce((sum, site) => sum + (progress[site.id] ?? 0), 0) / sites.length * 100}%` }}/></div>
        <div className="ecg-preparation-tools">{steps.map((item, index) => {
          const complete = preparation.completed.includes(item.id);
          return <button key={item.id} type="button" data-ecg-preparation={item.id} data-prep-tool={item.id}
            data-preparation-current={next?.id === item.id} disabled={complete} aria-pressed={selection === item.id}
            onClick={event => pick(item.id, event.detail === 0)}>
            <i className="skin-prep-number" aria-hidden="true">{complete ? <Check size={17} strokeWidth={4}/> : index + 1}</i>
            <img src={item.sprite} alt="" draggable="false"/><b>{item.label}</b>
            <small>{complete ? 'ทำแล้ว' : selection === item.id ? 'ถืออยู่' : next?.id === item.id ? 'หยิบเลย' : 'รอก่อน'}</small>
          </button>;
        })}</div>
        <button type="button" data-ecg-apply disabled={!selection} aria-disabled={full || undefined} onClick={workNextSites}>
          {selection ? `หรือแตะเพื่อ${guide[selection].verb}ทีละ 2 จุด` : `หยิบ${next?.label ?? 'อุปกรณ์'}ก่อนนะ`}
        </button>
      </div>
    </section>
  </>;
}

function useInlineChest() {
  const [inline, setInline] = useState(() => window.matchMedia(inlineChest).matches);
  useEffect(() => {
    const query = window.matchMedia(inlineChest);
    const update = () => setInline(query.matches);
    update();
    query.addEventListener('change', update);
    return () => query.removeEventListener('change', update);
  }, []);
  return inline;
}

/** Where the Phaser board has drawn the chest and the jars, in client pixels. */
function useBoardRects(layout: ECGBoardLayout, enabled: boolean) {
  const [rects, setRects] = useState<{ chest: Rect; shelf: Rect[] }>();
  useEffect(() => {
    const stage = document.querySelector<HTMLElement>('.room-stage');
    if (!enabled || !stage) return;
    let previous = '';
    const update = () => {
      const canvas = stage.querySelector<HTMLCanvasElement>('.phaser-host canvas')?.getBoundingClientRect();
      if (!canvas?.width || !canvas.height || !stage.dataset.worldView) return;
      let view: Rect;
      try { view = JSON.parse(stage.dataset.worldView) as Rect; } catch { return; }
      if (![view.x, view.y, view.width, view.height].every(Number.isFinite) || !view.width || !view.height) return;
      const project = (rect: Rect): Rect => {
        const from = worldToClient(rect, view, canvas);
        const to = worldToClient({ x: rect.x + rect.width, y: rect.y + rect.height }, view, canvas);
        return { x: from.x, y: from.y, width: to.x - from.x, height: to.y - from.y };
      };
      const value = { chest: project(layout.image), shelf: steps.map((_, index) => project(preparationShelf(layout.board, index))) };
      const key = JSON.stringify(value);
      if (key !== previous) { previous = key; setRects(value); }
    };
    const resize = new ResizeObserver(update);
    resize.observe(stage);
    const mutation = new MutationObserver(update);
    mutation.observe(stage, { attributes: true, attributeFilter: ['data-world-view'] });
    window.addEventListener('resize', update);
    update();
    return () => { resize.disconnect(); mutation.disconnect(); window.removeEventListener('resize', update); };
  }, [layout, enabled]);
  return enabled ? rects : undefined;
}
