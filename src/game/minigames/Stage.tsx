import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState, type ComponentType } from 'react';
import { Pause, Play, RotateCcw, X } from 'lucide-react';
import { StarArt } from '../components/MissionRewardIllustrations';
import { awardBonusStars, bonusStarsFor } from '../bonusStars';
import { playCue } from '../systems/sfx';
import { burstFrom } from '../../course/effects';
import { reducedMotion } from '../../course/preferences';
import { bonusKey, miniGames, nextStar, starMarks, starsForPoints, type MiniGameId } from './catalog';
import type { MiniGameProps, Report } from './gameProps';
import { DripGame } from './DripGame';
import { BeatGame } from './BeatGame';
import { TriageGame } from './TriageGame';
import { HowTo } from './HowTo';
import { openStageSound } from './stageSound';
import './stage.css';

type Phase = 'ready' | 'count' | 'play' | 'pause' | 'result';
const games: Record<MiniGameId, ComponentType<MiniGameProps>> = { drip: DripGame, beat: BeatGame, triage: TriageGame };
const headlines = ['เกือบแล้ว ลองอีกตานะ', 'ผ่านแล้ว!', 'เก่งมาก!', 'ยอดเยี่ยม ครบ 3 ดาว!'];
// Best points of this visit, so "one more try" has a number to beat.
const bestPoints = new Map<MiniGameId, number>();
const newSeed = () => Math.floor(Math.random() * 2 ** 31);

function StarTrack({ points }: { points: number }) {
  return <div className="mini-track" role="progressbar" aria-label="แต้ม" aria-valuemin={0} aria-valuemax={100} aria-valuenow={points}>
    <i style={{ transform: `scaleX(${points / 100})` }}/>
    {starMarks.map(mark => <span key={mark} data-lit={points >= mark || undefined} style={{ left: mark + '%' }}><StarArt earned={points >= mark}/></span>)}
  </div>;
}

export default function Stage({ id, seed: fixedSeed, onClose }: { id: MiniGameId; seed?: number; onClose: () => void }) {
  const info = miniGames.find(game => game.id === id)!;
  const Game = games[id];
  const dialog = useRef<HTMLDialogElement>(null);
  const closeSound = useRef<() => void>();
  const title = useId();
  const [phase, setPhase] = useState<Phase>('ready');
  const [count, setCount] = useState(3);
  const [relaxed, setRelaxed] = useState(reducedMotion);
  const [round, setRound] = useState({ number: 0, seed: fixedSeed ?? newSeed() });
  const [points, setPoints] = useState(0);
  const [result, setResult] = useState<{ report: Report; stars: number; added: number; previous?: number } | null>(null);

  useLayoutEffect(() => {
    const node = dialog.current!;
    const opener = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    // Focus moves by itself between cards, so the ring shows only to someone who is using the keyboard.
    if (opener?.matches(':focus-visible')) node.dataset.keys = '';
    node.showModal();
    return () => {
      node.close();
      closeSound.current?.();
      if (opener?.isConnected) opener.focus({ preventScroll: true });
    };
  }, []);

  // Each card owns the keyboard as it appears. During play the game has it, and may already have picked its own control.
  useEffect(() => {
    const playing = phase === 'play' || phase === 'count';
    if (playing && document.activeElement?.closest('.mini-field')) return;
    dialog.current?.querySelector<HTMLElement>(playing ? '.mini-field [data-keys-home]' : '.mini-card .mini-go')?.focus({ preventScroll: true });
  }, [phase, round.number]);

  useEffect(() => {
    const hide = () => { if (document.hidden) setPhase(now => now === 'play' || now === 'count' ? 'pause' : now); };
    document.addEventListener('visibilitychange', hide);
    window.addEventListener('blur', hide);
    return () => {
      document.removeEventListener('visibilitychange', hide);
      window.removeEventListener('blur', hide);
    };
  }, []);

  useEffect(() => {
    if (phase !== 'count') return;
    if (count > 0) playCue('count', { step: 3 - count });
    else playCue('go');
    const timer = window.setTimeout(() => count > 0 ? setCount(count - 1) : setPhase('play'), count > 0 ? 560 : 340);
    return () => clearTimeout(timer);
  }, [phase, count]);

  const open = useRef(false);
  const begin = () => { open.current = true; setCount(3); setPhase('count'); };
  function start() {
    closeSound.current ??= openStageSound();
    begin();
  }
  function again() {
    setRound(({ number }) => ({ number: number + 1, seed: newSeed() }));
    setPoints(0);
    setResult(null);
    begin();
  }
  const end = useCallback((report: Report) => {
    // One more animation frame can run before the round stops.
    if (!open.current) return;
    open.current = false;
    const stars = starsForPoints(report.points);
    const previous = bestPoints.get(id);
    bestPoints.set(id, Math.max(previous ?? 0, report.points));
    setPoints(report.points);
    setResult({ report, stars, added: awardBonusStars(bonusKey(id), stars), previous });
    setPhase('result');
  }, [id]);

  const active = phase === 'play' || phase === 'count';
  return <dialog ref={dialog} className="mini-stage" data-mini-game={id} data-phase={phase} data-relaxed={relaxed || undefined} aria-labelledby={title}
    onCancel={event => { event.preventDefault(); if (active) setPhase('pause'); else onClose(); }}
    onClose={event => { /* A browser may close a dialog on a second Escape without asking. */ if (!event.currentTarget.open) onClose(); }}
    onPointerDownCapture={event => { delete event.currentTarget.dataset.keys; }}
    onKeyDown={event => {
      // The room keeps its own shortcuts out while the mini-game is on top.
      event.stopPropagation();
      event.currentTarget.dataset.keys = '';
      if (active && !event.repeat && (event.code === 'KeyP')) { event.preventDefault(); setPhase('pause'); }
    }}>
    <div className="mini-top">
      <button type="button" className="mini-round" onClick={onClose} aria-label="ปิดมินิเกม" title="ปิดมินิเกม"><X aria-hidden/></button>
      <h2 id={title}>{info.title}</h2>
      <StarTrack points={points}/>
      <button type="button" className="mini-round" disabled={!active} onClick={() => setPhase('pause')} aria-label="พักเกม" title="พักเกม"><Pause aria-hidden/></button>
    </div>
    <div className="mini-field" role="group" aria-label={info.goal} {...(active ? {} : { inert: '' })}>
      <Game key={round.number + (relaxed ? '-relaxed' : '')} running={phase === 'play'} relaxed={relaxed} seed={round.seed} onPoints={setPoints} onEnd={end}/>
    </div>
    {phase === 'count' && <div className="mini-count" aria-hidden="true"><b key={count}>{count || 'ไป!'}</b></div>}
    {phase === 'ready' && <div className="mini-cover"><div className="mini-card">
      <HowTo id={id} relaxed={relaxed}/>
      <label className="mini-relaxed">
        <input type="checkbox" checked={relaxed} onChange={event => setRelaxed(event.target.checked)}/>
        <span><b>โหมดสบายๆ</b><small>ไม่จับเวลา ได้ดาวเท่ากัน</small></span>
      </label>
      <button type="button" className="mini-go" onClick={start}><Play fill="currentColor" aria-hidden/> เริ่มเล่น</button>
      <p className="mini-fine">ภาพและค่าจำลองเพื่อการฝึก ได้ดาวโบนัส ไม่มีผลกับคะแนนเคส</p>
    </div></div>}
    {phase === 'pause' && <div className="mini-cover"><div className="mini-card is-small">
      <h3 className="game-ribbon">พักก่อน</h3>
      <button type="button" className="mini-go" onClick={begin}><Play fill="currentColor" aria-hidden/> เล่นต่อ</button>
      <div className="mini-row">
        <button type="button" className="mini-soft" onClick={again}><RotateCcw aria-hidden/> เริ่มใหม่</button>
        <button type="button" className="mini-soft" onClick={onClose}><X aria-hidden/> ออก</button>
      </div>
    </div></div>}
    {phase === 'result' && result && <Outcome id={id} {...result} onAgain={again} onClose={onClose}/>}
  </dialog>;
}

/** The number climbs and each star lands as it is passed. */
const climb = { from: 250, for: 1150 };
const passed = (mark: number, points: number) => climb.from + climb.for * Math.min(1, mark / Math.max(1, points));

function Climb({ points }: { points: number }) {
  const [shown, setShown] = useState(() => reducedMotion() ? points : 0);
  useEffect(() => {
    if (reducedMotion()) return;
    const start = performance.now();
    let frame = 0;
    const tick = (now: number) => {
      const part = Math.min(1, Math.max(0, (now - start - climb.from) / climb.for));
      setShown(Math.round(points * part));
      if (part < 1) frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [points]);
  return <><b aria-hidden="true" data-mini-points={points}>{shown}</b><span className="sr-only bedside-sr">{points}</span></>;
}

function Outcome({ id, report, stars, added, previous, onAgain, onClose }: {
  id: MiniGameId; report: Report; stars: number; added: number; previous?: number; onAgain: () => void; onClose: () => void;
}) {
  const card = useRef<HTMLDivElement>(null);
  const { points } = report;
  useEffect(() => {
    const into = card.current?.closest('dialog');
    const still = reducedMotion();
    const timers = Array.from({ length: stars }, (_, i) => window.setTimeout(() => {
      playCue('combo', { step: i * 4 });
      burstFrom(card.current?.querySelectorAll('.mini-stars > span')[i], 'spark', { count: 9, into });
    }, still ? 120 + i * 160 : passed(starMarks[i], points) + 90));
    // No star yet still gets an answer: a warm "try again" rather than silence.
    if (!stars) timers.push(window.setTimeout(() => playCue('comfort'), still ? 200 : climb.from + climb.for + 120));
    if (stars) timers.push(window.setTimeout(() => {
      playCue(stars === 3 ? 'reward' : 'bonus');
      if (stars === 3) burstFrom(card.current, 'confetti', { count: 34, spread: 260, lift: 90, into });
    }, still ? 700 : climb.from + climb.for + 260));
    return () => timers.forEach(clearTimeout);
  }, [stars, points]);
  const next = nextStar(points);
  const near = next !== null && next.missing <= 8;
  const record = previous !== undefined && points > previous;
  return <div className="mini-cover"><div className="mini-card mini-outcome" ref={card} role="group" aria-label="ผลมินิเกม">
    <div className="mini-stars" aria-hidden="true">{[0, 1, 2].map(i => <span key={i} data-lit={i < stars || undefined} data-near={(near && i === stars) || undefined} style={i < stars ? { animationDelay: `${passed(starMarks[i], points)}ms` } : undefined}><StarArt earned={i < stars}/></span>)}</div>
    <h3 className="game-ribbon">{next && !stars && next.missing > 15 ? 'ซ้อมอีกนิดนะ' : headlines[stars]}</h3>
    <p className="mini-points" role="status"><Climb points={points}/> แต้ม<span className="sr-only bedside-sr"> ได้ {stars} จาก 3 ดาว</span>
      {record && <em>ทำลายสถิติเดิม {previous}!</em>}
      {(near || !record) && next && <em>{near && 'เฉียดฉิว! '}อีก {next.missing} แต้มได้ดาวดวงที่ {next.star}</em>}
      {!record && !next && <em>{added ? 'เก็บดาวครบแล้ว!' : 'เก่งสม่ำเสมอ!'}</em>}</p>
    <dl className="mini-stats">{report.stats.map(stat => <div key={stat.label}><dt>{stat.label}</dt><dd>{stat.value}</dd></div>)}</dl>
    <p className="mini-note">{report.note}</p>
    <button type="button" className="mini-go" onClick={onAgain}><RotateCcw aria-hidden/> {stars === 3 ? 'เล่นอีกตา' : 'ขออีกตา!'}</button>
    <button type="button" className="mini-soft" onClick={onClose}>{bonusStarsFor(bonusKey(id)) ? 'เก็บดาวแล้วกลับ' : 'กลับ'}</button>
  </div></div>;
}
