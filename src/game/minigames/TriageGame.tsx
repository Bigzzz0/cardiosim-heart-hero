import { useEffect, useMemo, useRef, useState } from 'react';
import { Check, Flame, X } from 'lucide-react';
import { playCue } from '../systems/sfx';
import { burstFrom } from '../../course/effects';
import { buzz } from '../../course/haptics';
import { FindingArt } from './MiniArt';
import type { MiniGameProps } from './gameProps';
import { seeded } from './random';
import { dealTurns, dueCard, flickLetter, letterNames, letters, turnPoints, waves, type Letter, type TriageCard } from './triageRules';
import { useFrames } from './useFrames';

type Answer = { right: boolean; letter?: Letter; wrong?: string };
const waveOf = (kind: string) => waves.findIndex(wave => wave.kind === kind);

export function TriageGame({ running, relaxed, seed, onPoints, onEnd }: MiniGameProps) {
  const turns = useMemo(() => dealTurns(seeded(seed)), [seed]);
  const [index, setIndex] = useState(0);
  const [taken, setTaken] = useState<string[]>([]);
  const [answer, setAnswer] = useState<Answer | null>(null);
  const [streak, setStreak] = useState(0);
  const [intro, setIntro] = useState(false);
  const [, draw] = useState(0);
  const field = useRef<HTMLDivElement>(null);
  const clock = useRef({ used: 0, wait: 0, total: 0 });
  const score = useRef({ points: 0, right: 0, best: 0, missed: [] as TriageCard[] });
  const marks = useRef<boolean[]>([]);
  const grab = useRef<{ id: number; x: number; y: number; at: number } | null>(null);
  const card = useRef<HTMLButtonElement>(null);
  const [aim, setAim] = useState<Letter | null>(null);
  const turn = turns[index];
  const wave = waves[waveOf(turn.kind)];
  const due = dueCard(turn, taken);

  function resolve(right: boolean, detail: Omit<Answer, 'right'> = {}) {
    const state = score.current;
    state.points += turnPoints(turn, right, clock.current.used, relaxed);
    marks.current = [...marks.current, right];
    if (right) state.right += 1;
    else if (due && !state.missed.some(item => item.id === due.id)) state.missed.push(due);
    const next = right ? streak + 1 : 0;
    state.best = Math.max(state.best, next);
    setStreak(next);
    onPoints(Math.round(state.points));
    playCue(right ? 'combo' : 'error', { step: Math.min(12, next - 1) });
    if (right && next > 0 && next % 5 === 0) playCue('bonus');
    if (!right) buzz([14, 34, 14]);
    clock.current.wait = right ? .42 : relaxed ? 1.9 : 1.25;
    setAnswer({ right, ...detail });
  }
  function sort(letter: Letter) {
    if (!running || answer || intro || turn.kind !== 'sort') return;
    const right = letter === turn.cards[0].letter;
    if (right) burstFrom(field.current?.querySelector(`[data-bin="${letter}"]`), 'spark', { count: 7, spread: 56, into: field.current?.closest('dialog') });
    resolve(right, { letter });
  }
  function pick(choice: TriageCard) {
    if (!running || answer || intro || turn.kind === 'sort' || taken.includes(choice.id) || !due) return;
    if (choice.letter !== due.letter) { resolve(false, { wrong: choice.id }); return; }
    const next = [...taken, choice.id];
    setTaken(next);
    burstFrom(field.current?.querySelector(`[data-card="${choice.id}"]`), 'spark', { count: 7, spread: 60, into: field.current?.closest('dialog') });
    if (turn.kind === 'duel' || next.length === turn.cards.length) resolve(true);
    else playCue('snap');
  }
  function advance() {
    setAnswer(null);
    setTaken([]);
    setAim(null);
    clock.current.used = 0;
    if (index + 1 === turns.length) {
      const { points, right, best, missed } = score.current;
      onEnd({
        points: Math.round(points),
        stats: [{ label: 'ตอบถูก', value: `${right}/${turns.length}` }, { label: 'คอมโบ', value: String(best) }, { label: 'เวลาคิด', value: `${Math.round(clock.current.total)} วิ` }],
        note: missed.length ? `จำไว้ตาหน้า: ${missed.slice(0, 2).map(item => `${item.text.replace('จุดตรวจ: ', '')} อยู่ ${item.letter}`).join(' · ')}`
          : 'แม่นครบทุกใบ! ตาหน้าลองให้ไวขึ้นอีก',
      });
      return;
    }
    setIndex(index + 1);
    if (turns[index + 1].kind !== turn.kind) {
      setIntro(true);
      clock.current.wait = relaxed ? 2.4 : 1.5;
      playCue('whoosh');
    }
  }

  useFrames(running, seconds => {
    const c = clock.current;
    if (c.wait > 0) {
      c.wait -= seconds;
      if (c.wait <= 0) { if (answer) advance(); else setIntro(false); }
      return;
    }
    const before = c.used;
    c.used += seconds;
    c.total += seconds;
    if (relaxed) return;
    // The bar turns red at this share of the time: say so for eyes that are on the cards.
    if (before < turn.limit * .62 && c.used >= turn.limit * .62 && c.used < turn.limit) playCue('hurry');
    if (c.used >= turn.limit) { resolve(false); return; }
    draw(n => n + 1);
  });
  // A new single card takes the keyboard, so letters, arrows and Enter always reach the game.
  useEffect(() => { if (running) (intro ? field.current : field.current?.querySelector<HTMLElement>('.triage-card'))?.focus({ preventScroll: true }); }, [index, intro, running]);

  const spent = relaxed ? 0 : clock.current.used / turn.limit;
  const move = (dx: number, dy: number) => { if (card.current) card.current.style.translate = dx || dy ? `${dx}px ${dy}px` : ''; if (card.current) card.current.style.rotate = dx ? `${Math.max(-16, Math.min(16, dx / 9))}deg` : ''; };
  const drop = () => { grab.current = null; setAim(null); move(0, 0); };
  const teach = answer && !answer.right && due ? due : null;

  return <div className="triage-game" ref={field} tabIndex={-1} data-keys-home data-hot={streak >= 5 || undefined} data-kind={turn.kind} data-turn={index} data-due={answer || intro ? undefined : due?.letter} data-due-card={answer || intro ? undefined : due?.id}
    onKeyDown={event => {
      const letter = ({ a: 'A', b: 'B', c: 'C', '1': 'A', '2': 'B', '3': 'C', arrowleft: 'A', arrowdown: 'B', arrowright: 'C' } as Record<string, Letter>)[event.key.toLowerCase()]
        ?? ({ KeyA: 'A', KeyB: 'B', KeyC: 'C' } as Record<string, Letter>)[event.code];
      if (turn.kind === 'sort') { if (!letter) return; sort(letter); }
      else {
        const at = event.key === 'ArrowLeft' ? 0 : event.key === 'ArrowRight' ? turn.cards.length - 1 : event.key === 'ArrowDown' ? 1 : Number(event.key) - 1;
        if (!turn.cards[at]) return;
        pick(turn.cards[at]);
      }
      event.preventDefault();
    }}>
    <div className="triage-head">
      <b>{wave.title}</b>
      <ol aria-label={`ใบที่ ${index + 1} จาก ${turns.length}`}>{turns.map((item, i) => <li key={i} data-gap={i > 0 && item.kind !== turns[i - 1].kind || undefined} data-state={marks.current[i] === undefined ? i === index ? 'now' : undefined : marks.current[i] ? 'right' : 'wrong'}/>)}</ol>
      <span className="triage-streak" data-hot={streak >= 5 || undefined}>{streak > 1 && <><Flame aria-hidden/><i key={streak}>x{streak}</i></>}</span>
    </div>
    <i className="mini-timer" data-low={spent > .62 || undefined} aria-hidden="true"><i style={{ transform: `scaleX(${relaxed ? 1 : 1 - spent})` }}/></i>
    <div className="triage-cards" data-aim={aim ?? undefined}>
      {turn.cards.map((item, i) => {
        const state = turn.kind === 'sort' ? answer ? answer.right ? 'gone' : 'wrong' : undefined
          : taken.includes(item.id) ? 'right' : answer?.wrong === item.id ? 'wrong' : answer ? answer.right ? 'dim' : item.id === due?.id ? 'due' : 'dim' : undefined;
        return <button type="button" key={index + item.id} data-card={item.id} data-letter={item.letter} className="triage-card" data-state={state} data-to={answer?.letter}
          ref={turn.kind === 'sort' ? card : undefined} style={{ animationDelay: `${i * 60}ms` }}
          onPointerDown={event => {
            if (turn.kind !== 'sort' || !running || answer || event.button) return;
            event.currentTarget.setPointerCapture(event.pointerId);
            grab.current = { id: event.pointerId, x: event.clientX, y: event.clientY, at: event.timeStamp };
            playCue('tool-pickup');
          }}
          onPointerMove={event => {
            const from = grab.current;
            if (!from || from.id !== event.pointerId) return;
            const dx = event.clientX - from.x, dy = event.clientY - from.y;
            move(dx, Math.max(-24, dy));
            setAim(flickLetter(dx, dy, 0));
          }}
          onPointerUp={event => {
            const from = grab.current;
            if (!from || from.id !== event.pointerId) return;
            const dx = event.clientX - from.x, dy = event.clientY - from.y;
            const letter = flickLetter(dx, dy, Math.hypot(dx, dy) / Math.max(1, event.timeStamp - from.at));
            drop();
            if (letter) sort(letter);
          }}
          onPointerCancel={drop} onLostPointerCapture={drop}
          onClick={() => pick(item)}>
          <FindingArt art={item.art}/><b>{item.text}</b>
          {state === 'right' || state === 'due' || state === 'wrong' ? <em>{item.letter}</em> : null}
          {turn.kind === 'trio' && taken.includes(item.id) && <span className="triage-order">{taken.indexOf(item.id) + 1}</span>}
        </button>;
      })}
      {teach && <p className="triage-teach" role="status"><X aria-hidden/><span>{answer?.wrong || answer?.letter ? '' : 'หมดเวลา! '}<b>{teach.letter} {letterNames[teach.letter]}</b> {turn.kind === 'sort' ? 'คือช่องของใบนี้' : 'ต้องมาก่อน'}</span></p>}
      {answer?.right && <span className="triage-yes" aria-hidden="true"><Check/></span>}
    </div>
    <div className="triage-bins" data-idle={turn.kind !== 'sort' || undefined}>{letters.map(letter => <button type="button" key={letter} data-bin={letter} disabled={turn.kind !== 'sort'}
      data-aim={aim === letter || undefined} data-state={answer && turn.kind === 'sort' ? answer.right && answer.letter === letter ? 'right' : !answer.right && turn.cards[0].letter === letter ? 'due' : undefined : undefined}
      onClick={() => sort(letter)}><b>{letter}</b><span>{letterNames[letter]}</span></button>)}</div>
    {intro && <div className="mini-banner" role="status"><b>{wave.title}</b><span>{wave.tip}</span></div>}
  </div>;
}
