import { memo, useMemo, useRef, useState } from 'react';
import { ChevronDown, ChevronUp, Hand } from 'lucide-react';
import { GameArt } from '../components/GameArt';
import { PatientBadge } from '../components/PatientBadge';
import { getGameCase } from '../cases';
import { playCue } from '../systems/sfx';
import { burstFrom } from '../../course/effects';
import { dripLimit, dripOrders, dripPhases, dripPoints, rollerTravel, startDrip, stepDrip, straighten, zoneOf, type DripCue, type DripPhase, type DripState } from './dripRules';
import type { MiniGameProps } from './gameProps';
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
      if (cue === 'hit') { playCue('error'); shake.current = .45; navigator.vibrate?.(20); }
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
      <Infusion level={s.level} drop={drop.current} flow={s.flow} arm={event?.kind === 'arm' && event.hit} kink={kinked ? 1 : event?.kind === 'kink' ? .35 : 0}/>
      {kinked && <button type="button" className="drip-kink" onPointerDown={press => { press.preventDefault(); press.stopPropagation(); fix(); }} onClick={fix}>
        <Hand fill="#fff" aria-hidden/><span>แตะคลาย!</span></button>}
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
      <span className="drip-housing"><i className="drip-wheel" style={{ backgroundPosition: `0 0, 0 ${-s.clamp * 640}px` }}/></span>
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
      <path d={arc(0, 1, 114)} className="dial-track"/>
      <path d={arc(at(phase.rate - phase.green), at(phase.rate + phase.green), 114)} className="dial-green"/>
      <path d={arc(at(phase.rate - phase.gold), at(phase.rate + phase.gold), 114)} className="dial-gold"/>
      {[0, .25, .75, 1].map(mark => <text key={mark} fontSize="13" x={160 + 84 * Math.cos(Math.PI * (1 + mark))} y={160 + 84 * Math.sin(Math.PI * (1 + mark))}>{number.format(phase.dial * mark)}</text>)}
      <g transform={`rotate(${clamp(at(flow), 0, 1.02) * 180 - 90} 160 156)`}><path d="m160 38 9 104a9 9 0 0 1-18 0Z" className="dial-needle"/></g>
      <circle cx="160" cy="156" r="13" className="dial-hub"/>
    </svg>
    <p><b>{number.format(flow)}</b> <small>mL/hr</small></p>
    <span className="dial-hint">{hints[zone]}{praise && <b key={praise.key} className="dial-praise" aria-hidden="true">{praise.text}</b>}</span>
    {left !== null && <span className="dial-time" data-short={left < 15 || undefined}>{Math.ceil(left)} วิ</span>}
  </div>;
}

/** The bag, chamber, tube and arm. Drops follow the flow so the eye can read it too. */
const Infusion = memo(function Infusion({ level, drop, flow, arm, kink }: { level: number; drop: number; flow: number; arm?: boolean; kink: number }) {
  const surface = 42 + (1 - level) * 100;
  const fall = drop < .7 ? 0 : ((drop - .7) / .3) ** 2;
  return <GameArt viewBox="0 0 300 420" className="drip-set">{({ blue, pearl, pink, gold, steel }) => <>
    <g className="drip-stand">
      <path d="M58 6v408" stroke="#22496b" strokeWidth="13"/><path d="M58 8v404" stroke="#dcecf8" strokeWidth="7"/>
      <path d="M58 14h54v12" strokeWidth="9"/><path d="M58 14h54v12" stroke="#dcecf8" strokeWidth="4"/>
      <path d="M78 26h68c9 0 14 6 14 14v76c0 17-15 24-28 27l-3 11h-34l-3-11c-13-3-28-10-28-27V40c0-8 5-14 14-14Z" fill={pearl}/>
      <clipPath id="drip-bag"><path d="M80 31h64c7 0 11 4 11 10v74c0 14-13 20-25 22H94c-12-2-25-8-25-22V41c0-6 4-10 11-10Z"/></clipPath>
      <g clipPath="url(#drip-bag)"><path className="drip-water" d={`M30 ${surface}q14-7 28 0t28 0 28 0 28 0 28 0 28 0V160H30Z`} fill={blue} stroke="none" opacity=".92"/></g>
      <rect x="86" y="54" width="52" height="38" rx="6" fill="#fff" strokeWidth="2.4"/><path d="M93 64h38m-38 9h30m-30 9h22" stroke="#e34576" strokeWidth="3.4"/>
      <path d="M80 40v44" stroke="#fff" strokeWidth="5" opacity=".9"/>
      <rect x="101" y="154" width="22" height="11" rx="4" fill={pink}/>
      <path d="M92 165h40v52c0 10-7 15-14 17h-12c-7-2-14-7-14-17Z" fill={pearl}/>
      <path d="M96 208h32v10c0 6-5 10-11 12h-10c-6-2-11-6-11-12Z" fill={blue} stroke="none"/>
      {flow > .8 && <path d="M112 172c5 7 7 10 7 13a7 7 0 0 1-14 0c0-3 2-6 7-13Z" fill={blue} strokeWidth="2.2"
        transform={`translate(${112 * (1 - Math.min(1, drop / .6))} ${fall * 24 + 172 * (1 - Math.min(1, drop / .6))}) scale(${Math.min(1, drop / .6)})`}/>}
      <path d="M98 172v30" stroke="#fff" strokeWidth="4"/>
    </g>
    <g className="drip-tube" data-kink={kink || undefined}>
      <path d={kink === 1 ? 'M112 234c0 42 6 66 30 74l22-20-14 40 22-14c14 16 10 30-2 46' : 'M112 234c0 54 18 74 44 86 20 9 26 22 14 40'} strokeWidth="13"/>
      <path d={kink === 1 ? 'M112 234c0 42 6 66 30 74l22-20-14 40 22-14c14 16 10 30-2 46' : 'M112 234c0 54 18 74 44 86 20 9 26 22 14 40'} stroke={kink === 1 ? '#ff9db3' : '#a8e1ff'} strokeWidth="6.5"/>
    </g>
    <g className="drip-arm" data-moving={arm || undefined}>
      <path d="M12 400h270c10 0 14 6 14 12s-4 7-10 7H14c-8 0-12-3-12-9s4-10 10-10Z" fill={blue}/>
      <path d="M250 406H18c-10 0-10-13 0-14l52-7c-18 1-34-1-48-4-9-3-7-14 3-14 22 1 42-2 60-8 22-9 46-11 75-11 34 0 64 4 90 11Z" fill="#ffe1cc"/>
      <path d="M70 385c10-1 17-4 23-9M22 399h20" strokeWidth="2.6"/>
      <path d="M232 350c22 1 40 5 52 11 9 5 12 14 12 26 0 13-6 20-18 20h-54c8-18 10-38 8-57Z" fill={steel}/><path d="M243 352c2 18 0 36-7 54" strokeWidth="2.6"/>
      <rect x="146" y="348" width="46" height="26" rx="7" fill="#fff" strokeWidth="2.6" transform="rotate(3 169 361)"/><circle cx="169" cy="361" r="6" fill={gold} strokeWidth="2.4"/>
    </g>
  </>}</GameArt>;
});
