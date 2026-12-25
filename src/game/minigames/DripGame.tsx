import { memo, useId, useMemo, useRef, useState } from 'react';
import { ChevronDown, ChevronUp } from 'lucide-react';
import { PointHand, Skin, skins } from '../components/CareHands';
import { GameArt } from '../components/GameArt';
import { PatientBadge } from '../components/PatientBadge';
import { getGameCase } from '../cases';
import { playCue } from '../systems/sfx';
import { burstFrom } from '../../course/effects';
import { buzz } from '../../course/haptics';
import { dripLimit, dripOrders, dripPhases, dripPoints, rollerTravel, startDrip, stepDrip, straighten, zoneOf, type DripCue, type DripPhase, type DripState } from './dripRules';
import type { MiniGameProps } from './gameProps';
import { restIndex, restLittle, restMiddle, restPalm, restRing } from './miniShapes';
import { clamp, seeded } from './random';
import { useFrames } from './useFrames';

/** Both infusions come from the case 2 Doctor Order, including the sum each target needs. */
export function dripTask() {
  const missions = getGameCase('case-02').missions;
  const order = missions.find(mission => mission.id === 'EMERGENCY_TREATMENT')?.decision?.rows?.find(row => row.label.startsWith('Doctor Order'))?.value ?? '';
  return dripPhases(dripOrders(order));
}

const number = new Intl.NumberFormat('en-US', { maximumFractionDigits: 0 });
const hours = (value: number) => value === 1 ? '1 ชั่วโมง' : `${value} ชั่วโมง`;
const says = {
  arm: { warn: 'ขอขยับแขนหน่อยครับ', hit: 'แขนขยับอยู่ อัตราไหลเพี้ยน' },
  bump: { warn: 'ระวัง! มีคนเดินเฉียดเสา', hit: 'เสาโดนชน ตัวปรับขยับ!' },
  kink: { warn: 'สายเริ่มบิดแล้ว', hit: 'สายพับ! แตะคลายเร็ว' },
};

export function DripGame({ running, relaxed, seed, onPoints, onEnd }: MiniGameProps) {
  const phases = useMemo(dripTask, []);
  const random = useMemo(() => seeded(seed), [seed]);
  const game = useRef<DripState>(startDrip());
  const [, draw] = useState(0);
  const drop = useRef(0);
  const banner = useRef(0);
  const shake = useRef(0);
  const praise = useRef<{ text: string; key: number } | null>(null);
  const swipe = useRef<{ id: number; y: number; at: number } | null>(null);
  const field = useRef<HTMLDivElement>(null);
  const points = useRef(0);
  const s = game.current;
  const phase = phases[s.phase];
  const zone = zoneOf(s.flow, phase);

  function react(cues: DripCue[]) {
    for (const cue of cues) {
      if (cue === 'enter') playCue('snap');
      if (cue === 'warn') playCue('whoosh');
      if (cue === 'fill') playCue('tick', { step: Math.floor(game.current.hold * 10) });
      if (cue === 'hit') { playCue('error'); shake.current = .45; buzz(20); }
      if (cue === 'save') {
        playCue('combo', { step: game.current.saves });
        praise.current = { text: ['แก้ไว!', 'มือโปร!', 'นิ่งมาก!'][(game.current.saves - 1) % 3], key: game.current.saves };
        burstFrom(field.current?.querySelector('.drip-dial > p'), 'spark', { count: 8, into: field.current?.closest('dialog') });
      }
      if (cue === 'phase' || cue === 'done') {
        playCue('bonus');
        burstFrom(field.current?.querySelector('.drip-dial'), 'spark', { count: 14, spread: 120, into: field.current?.closest('dialog') });
      }
      if (cue === 'phase') banner.current = relaxed ? 2.6 : 1.7;
    }
  }

  useFrames(running, seconds => {
    shake.current = Math.max(0, shake.current - seconds);
    if (banner.current > 0) {
      banner.current = Math.max(0, banner.current - seconds);
      draw(n => n + 1);
      return;
    }
    const next = stepDrip(game.current, seconds, phases, random, relaxed);
    // Once when the clock turns short, then every second of the last five.
    const left = (time: number) => Math.ceil(dripLimit - time);
    const now = left(next.state.time);
    if (!relaxed && now !== left(game.current.time) && (now === 14 || (now > 0 && now <= 5))) playCue('hurry');
    game.current = next.state;
    react(next.cues);
    drop.current += seconds * next.state.flow / 60;
    if (drop.current >= 1) { drop.current %= 1; playCue('drip'); }
    const live = dripPoints(next.state, phases.length, relaxed);
    if (live !== points.current) onPoints(points.current = live);
    draw(n => n + 1);
    if (next.state.done || (!relaxed && next.state.time >= dripLimit)) {
      const last = next.state;
      const share = Math.round(100 * last.steady / Math.max(.1, last.tracked));
      onEnd({
        points: dripPoints(last, phases.length, relaxed),
        stats: [
          { label: relaxed ? 'ใช้เวลา' : 'เวลา', value: `${Math.round(last.time)} วิ` },
          { label: 'นิ่งในโซน', value: `${share}%` },
          { label: 'โซนทอง', value: `${last.golden.toFixed(1)} วิ` },
        ],
        note: !last.done ? `ยังให้ครบไม่ทัน ลองหมุนช้าๆ ใกล้เป้า ${number.format(phases[last.phase].rate)} mL/hr`
          : last.golden > 5 ? 'มือนิ่งมาก! ค้างโซนทองได้นานเติมไวกว่าเกือบเท่าตัว'
            : 'เคล็ดลับ: ปัดเร็วเพื่อหมุนไกล แล้วลากช้าๆ เพื่อเข้าโซนทอง',
      });
    }
  });

  const roll = (amount: number) => {
    if (!running || banner.current > 0) return;
    game.current = { ...game.current, clamp: clamp(game.current.clamp + amount) };
    draw(n => n + 1);
  };
  const fix = () => {
    if (!running || !game.current.event?.hit || game.current.event.kind !== 'kink') return;
    game.current = straighten(game.current, random, relaxed);
    playCue('bubble');
    burstFrom(field.current?.querySelector('.drip-kink'), 'spark', { count: 8, into: field.current?.closest('dialog') });
    field.current?.querySelector<HTMLElement>('[data-keys-home]')?.focus({ preventScroll: true });
    draw(n => n + 1);
  };

  const event = s.event;
  const kinked = event?.kind === 'kink' && event.hit;
  const left = Math.max(0, dripLimit - s.time);
  return <div className="drip-game" ref={field} data-zone={zone} data-flow={s.flow.toFixed(2)} data-target={phase.rate.toFixed(2)} data-clamp={s.clamp.toFixed(4)}
    data-event={event ? event.kind + (event.hit ? ':on' : ':soon') : undefined} data-turn={s.phase} data-shake={shake.current > 0 || undefined}
    onKeyDown={press => {
      const step = press.shiftKey ? .03 : .008;
      if (press.key === 'ArrowUp' || press.key === 'ArrowRight') roll(step);
      else if (press.key === 'ArrowDown' || press.key === 'ArrowLeft') roll(-step);
      else if ((press.key === ' ' || press.key === 'Enter') && kinked) fix();
      else return;
      press.preventDefault();
    }}>
    <div className="drip-order">
      <small>Doctor Order · ถุงที่ {s.phase + 1}/{phases.length}</small>
      <b>{number.format(phase.volume)} mL ÷ {hours(phase.hours)}</b>
      <span>{Number.isInteger(phase.rate) ? '=' : '≈'} <strong>{number.format(phase.rate)}</strong> mL/hr</span>
    </div>
    <div className="drip-scene">
      <Infusion level={s.level} drop={drop.current} flow={s.flow} roller={s.clamp} arm={event?.kind === 'arm' && event.hit} kink={kinked ? 1 : event?.kind === 'kink' ? .35 : 0}/>
      {kinked && <button type="button" className="drip-kink" onPointerDown={press => { press.preventDefault(); press.stopPropagation(); fix(); }} onClick={fix}>
        <svg viewBox="-8 -8 128 146" aria-hidden="true"><PointHand/></svg><span>แตะคลาย!</span></button>}
      {event && <p className="drip-talk" data-hit={event.hit || undefined} role="status"><PatientBadge second/><span>{says[event.kind][event.hit ? 'hit' : 'warn']}</span></p>}
    </div>
    <Dial flow={s.flow} hold={s.hold} phase={phase} zone={zone} left={relaxed ? null : left} praise={praise.current}/>
    <div className="drip-clamp" role="slider" tabIndex={0} data-keys-home aria-label="ตัวปรับสายน้ำเกลือ" aria-orientation="vertical" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(s.clamp * 100)}
      aria-valuetext={`${number.format(s.flow)} mL/hr`}
      onPointerDown={press => {
        if (!running) return;
        press.currentTarget.setPointerCapture(press.pointerId);
        swipe.current = { id: press.pointerId, y: press.clientY, at: press.timeStamp };
      }}
      onPointerMove={press => {
        const last = swipe.current;
        if (!last || last.id !== press.pointerId) return;
        const moved = last.y - press.clientY;
        const travel = rollerTravel(moved, press.timeStamp - last.at);
        swipe.current = { id: last.id, y: press.clientY, at: press.timeStamp };
        roll(travel);
      }}
      onPointerUp={() => { swipe.current = null; }} onPointerCancel={() => { swipe.current = null; }} onLostPointerCapture={() => { swipe.current = null; }}
      onWheel={turn => roll(-Math.sign(turn.deltaY) * .008)}>
      <span className="drip-more"><ChevronUp aria-hidden/> เร็วขึ้น</span>
      <span className="drip-housing"><i className="drip-wheel"><Ridges turn={s.clamp}/></i></span>
      <span className="drip-less"><ChevronDown aria-hidden/> ช้าลง</span>
    </div>
    {banner.current > 0 && <div className="mini-banner" role="status"><b>ถุงแรกนิ่งแล้ว!</b>
      <span>ถุงต่อไป {number.format(phase.volume)} mL ใน {hours(phase.hours)}</span><em>หมุนลงเหลือ {number.format(phase.rate)} mL/hr</em></div>}
  </div>;
}

const hints = { slow: 'ช้าไป หมุนขึ้น', fast: 'เร็วไป หมุนลง', green: 'ดีเลย ค้างไว้', gold: 'โซนทอง เติมไว!' };
const polar = (angle: number, radius: number) => `${160 + radius * Math.cos(angle)} ${156 + radius * Math.sin(angle)}`;
const arc = (from: number, to: number, radius: number) => {
  const turn = (value: number) => Math.PI * (1 + clamp(value));
  return `M${polar(turn(from), radius)}A${radius} ${radius} 0 0 1 ${polar(turn(to), radius)}`;
};

function Dial({ flow, hold, phase, zone, left, praise }: { flow: number; hold: number; phase: DripPhase; zone: ReturnType<typeof zoneOf>; left: number | null; praise: { text: string; key: number } | null }) {
  const at = (value: number) => value / phase.dial;
  return <div className="drip-dial" data-zone={zone}>
    <svg viewBox="0 -16 320 196" aria-hidden="true">
      <text fontSize="16" x="160" y="-3" className="dial-goal">เป้า {number.format(phase.rate)}</text>
      <path d={arc(0, 1, 146)} className="dial-fill-track"/>
      <path d={arc(0, 1, 146)} className="dial-fill" pathLength="100" strokeDasharray={`${hold * 100} 200`} opacity={hold > .004 ? 1 : 0}/>
      <path d={arc(0, 1, 114)} className="dial-edge"/><path d={arc(0, 1, 114)} className="dial-track"/>
      <path d={arc(at(phase.rate - phase.green), at(phase.rate + phase.green), 114)} className="dial-green"/>
      <path d={arc(at(phase.rate - phase.gold), at(phase.rate + phase.gold), 114)} className="dial-gold"/>
      <path d={arc(0, 1, 125)} className="dial-shine"/>
      {[0, .25, .75, 1].map(mark => <text key={mark} fontSize="13" x={160 + 84 * Math.cos(Math.PI * (1 + mark))} y={160 + 84 * Math.sin(Math.PI * (1 + mark))}>{number.format(phase.dial * mark)}</text>)}
      <g transform={`rotate(${clamp(at(flow), 0, 1.02) * 180 - 90} 160 156)`}><path d="m160 38 9 104a9 9 0 0 1-18 0Z" className="dial-needle"/><path d="M160 56v84" className="dial-glint"/></g>
      <circle cx="160" cy="156" r="13" className="dial-hub"/><circle cx="157" cy="153" r="3.4" className="dial-dot"/>
    </svg>
    <p><b>{number.format(flow)}</b> <small>mL/hr</small></p>
    <span className="dial-hint">{hints[zone]}{praise && <b key={praise.key} className="dial-praise" aria-hidden="true">{praise.text}</b>}</span>
    {left !== null && <span className="dial-time" data-short={left < 15 || undefined}>{Math.ceil(left)} วิ</span>}
  </div>;
}

const ridges = 26;
/** The ribs of the thumb wheel, closer together where the wheel curves away. A finger and the rib under it move alike. */
function Ridges({ turn }: { turn: number }) {
  const step = 2 * Math.PI / ridges;
  const band = (from: number, to: number) => {
    const low = Math.max(-Math.PI / 2, from), high = Math.min(Math.PI / 2, to);
    return low < high ? `M0 ${(100 - 100 * Math.sin(high)).toFixed(1)}H100V${(100 - 100 * Math.sin(low)).toFixed(1)}H0Z` : '';
  };
  let grooves = '', edges = '';
  const start = (turn * 5.1) % step - Math.PI / 2 - step;
  for (let i = 0; i < ridges / 2 + 2; i += 1) {
    const at = start + i * step;
    grooves += band(at, at + step * .28);
    edges += band(at - step * .16, at);
  }
  return <svg viewBox="0 0 100 200" preserveAspectRatio="none" aria-hidden="true"><path d={grooves} fill="#8f1f5b"/><path d={edges} fill="#ffc4e0"/></svg>;
}

type Paint = { pearl: string; steel: string; blue: string; pink: string; gold: string };
/** Pole, hook, bag and the clear parts that never change. */
const Stand = memo(function Stand({ pearl, steel, pink }: Pick<Paint, 'pearl' | 'steel' | 'pink'>) {
  return <>
    <path d="M58 8v390M58 16h54v12" strokeWidth="13"/><path d="M58 10v388M58 16h54v11" stroke="#c3d9ea" strokeWidth="6.6"/><path d="M56.6 20v376M62 14.6h46" stroke="#fff" strokeWidth="2.4"/>
    <rect x="47" y="287" width="22" height="25" rx="6" fill={steel}/><path d="M47 299.5H36" strokeWidth="7"/><circle cx="34" cy="299.5" r="6.5" fill={pink} strokeWidth="2.8"/>
    <path d="M102 27h20v9h-20Z" fill={pearl} strokeWidth="2.8"/>
    <path d="M78 32h68c9 0 14 6 14 14v70c0 17-14 24-27 27l-2 12H93l-2-12c-13-3-27-10-27-27V46c0-8 5-14 14-14Z" fill={pearl}/>
  </>;
});
/** The label, the marks and the light on the bag, over the fluid. */
const BagFace = memo(function BagFace({ pink }: { pink: string }) {
  return <>
    <path d="M147 58h7M150 70h4M147 82h7M150 94h4M147 106h7M150 118h4" stroke="#22496b" strokeWidth="1.9" opacity=".7"/>
    <rect x="86" y="58" width="50" height="42" rx="5" fill="#fff" strokeWidth="2.4"/><path d="M87.5 63q0-3.5 3.5-3.5h40q3.5 0 3.5 3.5v6h-47Z" fill={pink} stroke="none"/>
    <path d="M93 77h35M93 84.5h27M93 92h19" stroke="#7fa6c6" strokeWidth="2.8"/>
    <path d="M74 48v62" stroke="#fff" strokeWidth="5" opacity=".9"/><path d="M75 119q2 8 11 12" stroke="#fff" strokeWidth="3.6" opacity=".75"/><path d="M155.5 48v62" stroke="#fff" strokeWidth="2" opacity=".6"/>
    <path d="M136 146l3 13h9l1-16" fill="#dcecf8" strokeWidth="2.6"/>
  </>;
});
const nail = (x: number, y: number, turn: number, size = 1) => <g key={x} transform={`translate(${x} ${y}) rotate(${turn}) scale(${size})`}>
  <path d="M-6.5 0Q-6.5-3.8-1-4 4.5-4 5-1 5 2.6 0 3.2-6 3.6-6.5 0Z" fill="#ffece5" stroke={skins.back.line} strokeWidth="1.6"/></g>;
const Cushion = memo(function Cushion({ blue }: { blue: string }) {
  return <>
    <path d="M24 379Q150 367 278 379C292 381 297 389 296 399 295 412 288 416 274 416H26C12 416 5 411 4 399 4 388 10 381 24 379Z" fill={blue}/>
    <path d="M14 404q8 5 20 5h232q14 0 21-6" stroke="#2f6fb4" strokeWidth="2.4"/><path d="M14 391q4-6 13-6.6" stroke="#fff" strokeWidth="3"/>
    <path d="M18 402q36 7 74 4 60 6 142 1" stroke="#1f5c97" strokeWidth="7" opacity=".34"/>
  </>;
});
/** The patient's arm at rest, palm down, with the line held by a clear dressing. */
const Arm = memo(function Arm({ pearl, gold }: Pick<Paint, 'pearl' | 'gold'>) {
  const { line } = skins.back;
  return <>
    <Skin shape={restLittle}/><Skin shape={restRing}/><Skin shape={restMiddle}/><Skin shape={restIndex}/>
    {nail(60, 355.5, -34, .8)}{nail(37, 364, -36, .95)}{nail(26, 376.5, -40)}{nail(37, 388.5, -42)}
    <path d="M82 341.5q-2 3-1 6M68 347q-3 3-2 7M60 358.5q-3 3-2 7M69 373q-3 3-2 7" stroke={line} strokeWidth="1.9"/>
    <Skin shape={restPalm}/>
    {nail(96, 398, -8)}<path d="M121 390q-2 4 0 8M125 389q-2 4 0 8" stroke={line} strokeWidth="1.9"/>
    <path d="M122 350q-5 4-3 9M121 366q-5 3-4 8" stroke={line} strokeWidth="2.2"/><path d="M130 353q8-2 15-1M129 370q8-1 14 0" stroke="#e89c7d" strokeWidth="2.2" opacity=".7"/>
    <path d="M203 389q8 2 13 0M206 349q6-1 10 1" stroke={line} strokeWidth="1.9"/>
    <path d="M232 337Q262 330 284 338C292 341 295 350 295 368 295 386 292 396 284 399 266 405 248 404 232 402 238 382 238 358 232 337Z" fill={pearl}/>
    <path d="M293 372c0 14-3 23-10 25.5-14 4.5-32 4.5-46 3 2-4 2.6-8 3-12 20 2 38 0 53-16.5Z" fill="#a9c8e4" stroke="none"/>
    <path d="M243.5 336q7 32 0 66" strokeWidth="2.2"/><path d="M251 336q7 32 0 66" stroke="#7fc4f2" strokeWidth="4.4"/><path d="M266 343q13 1 20 7M268 388q8-3 12-10" stroke="#7fa6c6" strokeWidth="2.2"/>
    <rect x="146" y="342" width="54" height="37" rx="9" fill="#fff" strokeWidth="2.6"/><rect x="152" y="347.5" width="42" height="26" rx="5" fill="#dff2ff" stroke="#9cc7e6" strokeWidth="1.6"/>
    <path d="M186 360.5h6" stroke="#6f93b2" strokeWidth="2.2"/><path d="M158 356.5q0-3 3-3h16l10 4.5v5l-10 4.5h-16q-3 0-3-3Z" fill={gold} strokeWidth="2.2"/>
    <circle cx="169" cy="360" r="6.4" fill={pearl} strokeWidth="2.4"/><path d="M166 359q.5-2 2.4-2.4" stroke="#fff" strokeWidth="1.6"/>
    <path d="M152 344.5h17" stroke="#fff" strokeWidth="2"/>
  </>;
});

const tubes = {
  free: 'M112 234c0 54 18 74 44 86 20 9 26 22 14 40',
  bent: 'M112 234c0 46 8 66 32 74 16 5 22-12 8-13-13-1-12 17 4 23 18 7 25 24 14 42',
  folded: 'M112 234c0 42 6 66 30 74l22-20-14 40 22-14c14 16 10 30-2 46',
};

/** The bag, chamber, tube and arm. Drops follow the flow so the eye can read it too. */
const Infusion = memo(function Infusion({ level, drop, flow, roller, arm, kink }: { level: number; drop: number; flow: number; roller: number; arm?: boolean; kink: number }) {
  const bag = useId();
  const surface = 48 + (1 - level) * 92;
  const fall = drop < .7 ? 0 : ((drop - .7) / .3) ** 2;
  const grow = Math.min(1, drop / .6);
  const tube = tubes[kink === 1 ? 'folded' : kink ? 'bent' : 'free'];
  return <GameArt viewBox="0 0 300 420" className="drip-set">{({ blue, pearl, pink, gold, steel }) => <>
    <g className="drip-stand">
      <Stand pearl={pearl} steel={steel} pink={pink}/>
      <clipPath id={bag}><path d="M80 37h64c7 0 11 4 11 10v68c0 14-12 20-24 22H93c-12-2-24-8-24-22V47c0-6 4-10 11-10Z"/></clipPath>
      <g clipPath={`url(#${bag})`}><g className="drip-water"><path d={`M30 ${surface}q14-7 28 0t28 0 28 0 28 0 28 0 28 0V160H30Z`} fill={blue} stroke="none" opacity=".92"/>
        <path d={`M30 ${surface}q14-7 28 0t28 0 28 0 28 0 28 0 28 0`} stroke="#effcff" strokeWidth="2.6"/></g></g>
      <BagFace pink={pink}/>
      <path d="M92 168h40v49c0 10-7 15-14 17h-12c-7-2-14-7-14-17Z" fill={pearl}/>
      <path d="M96 208q16-5 32 0v10c0 6-5 10-11 12h-10c-6-2-11-6-11-12Z" fill={blue} stroke="none"/><ellipse cx="112" cy="208" rx="15.5" ry="3.2" fill="#d6f6ff" stroke="#3f8fd0" strokeWidth="1.4"/>
      {flow > .8 && <path d="M112 172c5 7 7 10 7 13a7 7 0 0 1-14 0c0-3 2-6 7-13Z" fill={blue} strokeWidth="2.2"
        transform={`translate(${112 * (1 - grow)} ${fall * 24 + 172 * (1 - grow)}) scale(${grow})`}/>}
      <path d="M99 178v34" stroke="#fff" strokeWidth="4"/><path d="M126 180v24" stroke="#8fb8d8" strokeWidth="2"/>
      <path d="M103 153h18v9h-18Z" fill={pink} strokeWidth="2.8"/><rect x="87" y="161" width="50" height="11" rx="4.5" fill={steel} strokeWidth="2.8"/>
    </g>
    <Cushion blue={blue}/>
    <g className="drip-tube" data-kink={kink || undefined}>
      <path d={tube} strokeWidth="13"/><path d={tube} stroke={kink === 1 ? '#ff9db3' : '#a8e1ff'} strokeWidth="6.5"/><path d={tube} stroke="#fff" strokeWidth="1.8" opacity=".8" transform="translate(-1.3 -.6)"/>
      <path d="M104.5 231h15l-1.5 9h-12Z" fill={steel} strokeWidth="2.6"/>
      <path d="M101 248h24l-2 36h-20Z" fill={pearl} strokeWidth="2.8"/><path d="M106.5 253v26" strokeWidth="1.8" stroke="#7fa6c6"/>
      <g transform={`translate(114.5 ${274 - roller * 15})`}><circle r="6.5" fill={pink} strokeWidth="2.4"/><path d="M-3-1.6h6M-3 1.8h6" stroke="#8f1f5b" strokeWidth="1.5"/></g>
    </g>
    <g className="drip-arm" data-moving={arm || undefined}><Arm pearl={pearl} gold={gold}/></g>
  </>}</GameArt>;
});
