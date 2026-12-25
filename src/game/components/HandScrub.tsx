import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Check } from 'lucide-react';
import { reducedMotion } from '../../course/preferences';
import { burst } from '../../course/effects';
import { buzz } from '../../course/haptics';
import {
  coverage, foamLeft, freshLather, germSpot, germsLeft, GERMS, PATCHES, rinse, scrub, scrubHand, STAGE, STAR_COVER, washStars,
  type Lather, type Point,
} from '../handScrub';
import { playCue } from '../systems/sfx';
import { Germ, WashHands, WashRoom } from './HandWashArt';
import { HandsOnNext, HandsOnStars } from './HandsOnResult';
import './hand-scrub.css';

type Phase = 'palm' | 'back' | 'rinse' | 'clean';
type Drop = Point & { vx: number; vy: number; r: number; age: number; life: number; water?: boolean };
const phases = [['palm', 'ฝ่ามือ'], ['back', 'หลังมือ'], ['rinse', 'ล้างน้ำ']] as const;
const titles = { 1: 'มือสะอาดแล้ว!', 2: 'สะอาดดีมาก!', 3: 'ฟองทั่วมือ สะอาดวิ้ง!' } as const;

/** Lather the palms, turn the hands over, lather the backs, rinse. Practice only: washing technique is not assessed. */
export function HandScrub({ onDone }: { onDone: (keyboard: boolean) => void }) {
  const [phase, setPhase] = useState<Phase>('palm');
  const [lather, setLather] = useState<Lather>(() => freshLather('palm'));
  const [covers, setCovers] = useState<readonly number[]>([]);
  const [turning, setTurning] = useState(false);
  const [rinsed, setRinsed] = useState(0);
  const [round, setRound] = useState(0);
  const [touched, setTouched] = useState(false);
  const stage = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const soap = useRef<HTMLSpanElement>(null);
  const tap = useRef<SVGGElement>(null);
  const keyboard = useRef(false);
  // The picture is redrawn far more often than React needs to know about it.
  const live = useRef({ lather, phase, turning, held: null as null | { id: number; at: Point }, sweep: null as null | number,
    drops: [] as Drop[], frame: 0, before: 0, clock: 0, popped: 0, way: 0, foamFade: 1 });
  live.current.phase = phase;
  live.current.turning = turning;

  const paint = useCallback(() => {
    const node = canvas.current, now = live.current;
    const context = node?.getContext('2d');
    if (!node || !context) return;
    const scale = node.width / STAGE.width;
    context.setTransform(1, 0, 0, 1, 0, 0);
    context.clearRect(0, 0, node.width, node.height);
    context.setTransform(scale, 0, 0, scale, 0, 0);
    context.globalAlpha = now.foamFade;
    const { side, foam } = now.lather;
    // One cloud, not a grid of balls: every blob is outlined first, then all of them are filled.
    const blobs = foam.flatMap((value, i) => {
      if (value < .08) return [];
      const spot = PATCHES[side][i], puff = Math.min(1, value * 1.15);
      return [{ x: spot.x + Math.sin(i * 7.3) * 2.6, y: spot.y + Math.cos(i * 4.1) * 2.6, r: 3 + puff * (6.6 + 2.2 * Math.abs(Math.sin(i * 2.7))), i, value }];
    });
    const dot = (x: number, y: number, r: number) => { context.beginPath(); context.arc(x, y, r, 0, 7); context.fill(); };
    context.fillStyle = '#5fa9d8';
    for (const blob of blobs) dot(blob.x, blob.y, blob.r + 1.9);
    context.fillStyle = '#cdeafc';
    for (const blob of blobs) dot(blob.x, blob.y, blob.r);
    context.fillStyle = '#fff';
    for (const blob of blobs) dot(blob.x - 1.1, blob.y - 1.5, blob.r * .8);
    context.lineWidth = 1.3;
    for (const blob of blobs) if (blob.i % 5 === 0 && blob.value > .55) {
      context.strokeStyle = '#74bde8'; context.fillStyle = '#e9f8ff';
      context.beginPath(); context.arc(blob.x + 3, blob.y - 2, blob.r * .62, 0, 7); context.fill(); context.stroke();
      context.fillStyle = '#fff'; dot(blob.x + 1.2, blob.y - 4, blob.r * .2);
    }
    context.globalAlpha = 1;
    if (now.phase === 'rinse') {
      const x = tapAt(now), pour = now.held || now.sweep !== null ? 1 : .42;
      const width = 9 + 13 * pour;
      const fall = context.createLinearGradient(x - width, 0, x + width, 0);
      fall.addColorStop(0, '#8fd8fb55'); fall.addColorStop(.3, '#d9f5ffcc'); fall.addColorStop(.6, '#7ccdf7a6'); fall.addColorStop(1, '#58b5ec66');
      context.fillStyle = fall;
      context.beginPath(); context.moveTo(x - 7, 27); context.lineTo(x + 7, 27); context.lineTo(x + width, 200); context.lineTo(x - width, 200); context.fill();
      context.strokeStyle = '#ffffffd9'; context.lineWidth = 2; context.lineCap = 'round';
      for (let i = 0; i < 5; i += 1) {
        const y = 34 + (now.clock * 330 + i * 41) % 160, lane = (i % 3 - 1) * width * .5;
        context.beginPath(); context.moveTo(x + lane * .5, y); context.lineTo(x + lane * .6, y + 13); context.stroke();
      }
    }
    for (const drop of now.drops) {
      context.globalAlpha = Math.max(0, 1 - drop.age / drop.life);
      if (drop.water) { context.fillStyle = '#58b9f0'; dot(drop.x, drop.y, drop.r + .9); context.fillStyle = '#e6f8ff'; dot(drop.x - .3, drop.y - .4, drop.r * .75); }
      else {
        context.strokeStyle = '#6dbcec'; context.lineWidth = 1.4; context.fillStyle = '#f2fbff90';
        context.beginPath(); context.arc(drop.x, drop.y, drop.r, 0, 7); context.fill(); context.stroke();
        context.fillStyle = '#fff'; dot(drop.x - drop.r * .35, drop.y - drop.r * .4, drop.r * .24);
      }
    }
    context.globalAlpha = 1;
  }, []);

  const throwDrops = (at: Point, count: number, water = false) => {
    const now = live.current;
    if (reducedMotion() || now.drops.length > 70) return;
    for (let i = 0; i < count; i += 1) now.drops.push({ x: at.x + (Math.random() - .5) * 18, y: at.y + (Math.random() - .5) * 10, water, age: 0,
      vx: (Math.random() - .5) * (water ? 90 : 44), vy: water ? -40 - Math.random() * 70 : -26 - Math.random() * 34,
      r: water ? 1.4 + Math.random() * 1.8 : 2 + Math.random() * 4.2, life: water ? .55 : 1.1 + Math.random() * .7 });
  };

  /** Runs only while there is something moving. */
  const wake = useCallback(() => {
    const now = live.current;
    if (now.frame) return;
    now.before = performance.now();
    const step = (time: number) => {
      const seconds = Math.min(.05, Math.max(0, (time - now.before) / 1000));
      now.before = time;
      now.clock += seconds;
      for (const drop of now.drops) {
        drop.age += seconds; drop.x += drop.vx * seconds; drop.y += drop.vy * seconds;
        if (drop.water) drop.vy += 420 * seconds; else drop.vx *= 1 - seconds;
      }
      now.drops = now.drops.filter(drop => drop.age < drop.life);
      if (now.phase === 'rinse') {
        if (now.sweep !== null) {
          now.sweep += seconds * (reducedMotion() ? 900 : 190);
          tap.current?.setAttribute('transform', `translate(${tapAt(now)} 0)`);
        }
        if (now.held || now.sweep !== null) {
          const x = tapAt(now), foam = rinse(now.lather.foam, now.lather.side, x, seconds * (reducedMotion() && now.sweep !== null ? 4 : 1));
          if (foam.some((value, i) => value !== now.lather.foam[i])) {
            now.lather = { ...now.lather, foam };
            setRinsed(1 - foamLeft(foam));
          }
          if (Math.random() < .6) throwDrops({ x, y: 60 + Math.random() * 90 }, 1, true);
          playCue('water');
          if (now.sweep !== null && now.sweep >= STAGE.width) { now.sweep = null; now.lather = { ...now.lather, foam: now.lather.foam.map(() => 0) }; setRinsed(1); }
        }
      }
      paint();
      now.frame = now.held || now.sweep !== null || now.drops.length || now.phase === 'rinse' && !reducedMotion() ? window.requestAnimationFrame(step) : 0;
    };
    now.frame = window.requestAnimationFrame(step);
  }, [paint]);

  useLayoutEffect(() => {
    const node = canvas.current!;
    const fit = () => {
      const width = Math.round(node.clientWidth * Math.min(2, window.devicePixelRatio || 1));
      if (width && width !== node.width) { node.width = width; node.height = Math.round(width * STAGE.height / STAGE.width); }
      paint();
    };
    const watch = new ResizeObserver(fit);
    watch.observe(node);
    fit();
    return () => watch.disconnect();
  }, [paint]);
  useEffect(() => () => { window.cancelAnimationFrame(live.current.frame); }, []);
  useEffect(() => {
    if (phase === 'rinse') wake(); else paint();
    if (soap.current && phase !== 'palm' && phase !== 'back') soap.current.style.display = 'none';
  }, [phase, wake, paint]);

  const put = (next: Lather) => {
    const now = live.current;
    if (next === now.lather) return;
    next.germs.forEach((worn, i) => {
      const old = now.lather.germs[i];
      if (old < 1 && worn >= 1) {
        const spot = germSpot(next.side, i, 1);
        playCue('bubble', { step: now.popped });
        now.popped += 1;
        throwDrops(spot, 6);
        const box = stage.current?.getBoundingClientRect();
        if (box) burst({ x: box.left + spot.x / STAGE.width * box.width, y: box.top + spot.y / STAGE.height * box.height }, 'spark', { count: 6, spread: 46, lift: 18 });
        buzz(14);
      } else if (old < .5 && worn >= .5 && GERMS[next.side][i].hop) playCue('whoosh');
    });
    now.lather = next;
    setLather(next);
    wake();
  };

  // The germs are gone: turn the hands over once the player lets go, or as soon as the foam is everywhere.
  const left = germsLeft(lather), cover = coverage(lather);
  const [resting, setResting] = useState(true);
  const lathering = phase === 'palm' || phase === 'back';
  useEffect(() => {
    if (!lathering || left || turning) return;
    if (!resting && cover < .97) return;
    const timer = window.setTimeout(() => {
      setCovers(value => [...value, cover]);
      if (phase === 'back') { setRinsed(1 - foamLeft(live.current.lather.foam)); setPhase('rinse'); return; }
      setTurning(true);
      playCue('whoosh');
    }, cover >= STAR_COVER[1] ? 260 : 900);
    return () => window.clearTimeout(timer);
  }, [lathering, left, turning, resting, cover, phase]);
  useEffect(() => {
    if (!turning) return;
    const timer = window.setTimeout(() => {
      live.current.lather = freshLather('back');
      setLather(live.current.lather);
      setPhase('back');
      setTurning(false);
    }, reducedMotion() ? 0 : 230);
    return () => window.clearTimeout(timer);
  }, [turning]);
  useEffect(() => { live.current.foamFade = turning ? 0 : 1; paint(); }, [turning, paint]);
  useEffect(() => {
    if (phase !== 'rinse' || rinsed < 1) return;
    live.current.held = null;
    setPhase('clean');
  }, [phase, rinsed]);

  const at = (event: React.PointerEvent): Point => {
    const box = stage.current!.getBoundingClientRect();
    return { x: (event.clientX - box.left) / box.width * STAGE.width, y: (event.clientY - box.top) / box.height * STAGE.height };
  };
  const moveTo = (point: Point | null) => {
    const node = soap.current;
    if (node) {
      node.style.display = point && lathering ? 'block' : 'none';
      if (point) { node.style.left = `${point.x / STAGE.width * 100}%`; node.style.top = `${point.y / STAGE.height * 100}%`; }
    }
    if (point && phase === 'rinse') tap.current?.setAttribute('transform', `translate(${clampTap(point.x)} 0)`);
  };
  const down = (event: React.PointerEvent<HTMLDivElement>) => {
    const now = live.current;
    if (event.button || now.held || now.sweep !== null || phase === 'clean' || turning) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    keyboard.current = false;
    now.held = { id: event.pointerId, at: at(event) };
    setResting(false); setTouched(true);
    moveTo(now.held.at);
    wake();
  };
  const move = (event: React.PointerEvent<HTMLDivElement>) => {
    const now = live.current;
    if (now.held?.id !== event.pointerId) return;
    const from = now.held.at, point = at(event);
    now.held.at = point;
    moveTo(point);
    if (!lathering || turning) return;
    // One brush sound for each change of direction gives the rubbing its own beat.
    const way = Math.sign(point.x - from.x);
    if (way && way !== now.way) { now.way = way; playCue('scrub', { step: way > 0 ? 1 : 0 }); throwDrops(point, 2); }
    put(scrub(now.lather, from, point));
  };
  const release = (event: React.PointerEvent) => {
    if (live.current.held?.id !== event.pointerId) return;
    live.current.held = null;
    setResting(true);
    moveTo(null);
  };
  // Resting keeps the button in place, so a keyboard player never loses the focus between two sides.
  const waiting = turning || lathering && !left || rinsed >= 1;
  const byButton = (event: React.MouseEvent) => {
    if (waiting) return;
    keyboard.current = event.detail === 0;
    setTouched(true);
    if (phase === 'rinse') { if (live.current.sweep === null) { live.current.sweep = 0; wake(); } return; }
    playCue('scrub');
    put(scrubHand(live.current.lather));
  };
  const retry = () => {
    // Same object: a frame still running keeps drawing the new round.
    Object.assign(live.current, { lather: freshLather('palm'), held: null, sweep: null, drops: [], popped: 0, way: 0, foamFade: 1 });
    setLather(live.current.lather); setCovers([]); setRinsed(0); setPhase('palm'); setRound(round + 1); setResting(true);
  };

  const stars = washStars(covers);
  const shown = phase === 'rinse' ? 1 - rinsed : phase === 'clean' ? 0 : cover;
  const now = phases.findIndex(([id]) => id === phase);
  return <div className="hand-scrub" data-wash-phase={phase} data-turning={turning || undefined}>
    <div ref={stage} className="scrub-stage" onPointerDown={down} onPointerMove={move} onPointerUp={release} onPointerCancel={release} onLostPointerCapture={release}>
      <WashRoom tap={tap} pouring={phase === 'rinse'}/>
      <WashHands side={lather.side} turning={turning} clean={phase === 'clean'}/>
      {lathering && lather.germs.map((worn, i) => {
        const spot = germSpot(lather.side, i, worn);
        return <i key={`${round}-${lather.side}-${i}`} className="germ" data-gone={worn >= 1 || undefined} data-scared={worn > 0 || undefined}
          style={{ left: `${spot.x / STAGE.width * 100}%`, top: `${spot.y / STAGE.height * 100}%`, scale: String(1 - worn * .32) }}><Germ kind={i}/></i>;
      })}
      <canvas ref={canvas} className="scrub-foam" aria-hidden="true"/>
      <span ref={soap} className="scrub-soap" aria-hidden="true" style={{ display: 'none' }}><i/></span>
      {!touched && lathering && <span className="scrub-demo" aria-hidden="true"><i/></span>}
      {phase === 'clean' && <><span className="scrub-shine" aria-hidden="true">{[[27, 24], [19, 58], [74, 22], [82, 60], [50, 40]].map(([x, y], i) => <i key={i} style={{ left: `${x}%`, top: `${y}%`, animationDelay: `${i * .17}s` }}/>)}</span>
        <HandsOnStars key={round} game="mini:wash" stars={stars} title={titles[stars]}/></>}
    </div>
    <div className="scrub-guide hands-on-guide">
      <ol className="hands-on-steps">{phases.map(([id, label], i) => {
        const done = phase === 'clean' || i < now;
        return <li key={id} data-now={i === now || undefined} data-done={done || undefined}><i>{done ? <Check size={15} strokeWidth={3.4}/> : i + 1}</i>{label}</li>;
      })}</ol>
      <p role="status">{phase === 'clean' ? 'ล้างมือเสร็จแล้ว กิจกรรมนี้ไม่ประเมินเทคนิคปลอดเชื้อ' : phase === 'rinse' ? 'กดค้างแล้วลากก๊อกน้ำ ล้างฟองออกให้หมด'
        : left ? `ถูฟองให้ทั่วมือ ไล่เชื้อโรคอีก ${left} ตัว` : 'เชื้อโรคหมดแล้ว ถูฟองให้ทั่วอีกนิดได้'}</p>
      {phase === 'clean' ? <HandsOnNext stars={stars} next="ไปต่อ" focus={keyboard.current} onNext={() => onDone(keyboard.current)} onRetry={retry}/> : <>
        <div className="hands-on-meter" role="progressbar" aria-label={phase === 'rinse' ? 'ฟองที่ยังเหลือ' : 'ฟองที่ถูทั่วมือ'} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(shown * 100)}>
          <b style={{ width: `${shown * 100}%` }}/>
          {phase !== 'rinse' && STAR_COVER.map(value => <i key={value} data-on={cover >= value || undefined} style={{ left: `${value * 100}%` }}/>)}
        </div>
        <button type="button" className="hands-on-button" data-scrub-action aria-disabled={waiting || undefined} onClick={byButton}>{phase === 'rinse' ? 'เปิดน้ำล้างด้วยปุ่มนี้' : 'ถูด้วยปุ่มนี้'}</button>
      </>}
    </div>
  </div>;
}

const clampTap = (x: number) => Math.max(18, Math.min(STAGE.width - 18, x));
function tapAt(now: { held: null | { at: Point }; sweep: null | number }) {
  return now.sweep !== null ? clampTap(now.sweep) : clampTap(now.held?.at.x ?? STAGE.width / 2);
}
