import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { ArrowRight, Check, X } from 'lucide-react';
import { playCue } from '../systems/sfx';
import { burst } from '../../course/effects';
import { buzz } from '../../course/haptics';
import { beatPoints, dealStrips, judge, missedBy, relaxedWindows, spread, traceAt, windows, type RoundResult, type Strip, type Tap, type Verdict } from './beatRules';
import type { MiniGameProps } from './gameProps';
import { seeded } from './random';
import { useFrames } from './useFrames';

type Step = 'tap' | 'answer' | 'reveal';
const words: Record<Verdict | 'extra', string> = { perfect: 'เป๊ะ!', good: 'ดี', miss: 'หลุด', extra: 'ยังไม่ถึงยอด' };
const colors = { perfect: '#ffd24d', good: '#6ff0c4', miss: '#7d93ab', extra: '#ff8aa0' };
const answerSeconds = 5;
const revealSeconds = 3;

export function BeatGame({ running, relaxed, seed, onPoints, onEnd }: MiniGameProps) {
  const strips = useMemo(() => dealStrips(seeded(seed), relaxed), [seed, relaxed]);
  const [round, setRound] = useState(0);
  const [step, setStep] = useState<Step>('tap');
  const [combo, setCombo] = useState(0);
  const [word, setWord] = useState<{ id: number; verdict: Verdict | 'extra' } | null>(null);
  const [cursor, setCursor] = useState(.4);
  const [, draw] = useState(0);
  const canvas = useRef<HTMLCanvasElement>(null);
  const screen = useRef<HTMLDivElement>(null);
  const clock = useRef({ t: 0, at: 0, answer: 0, reveal: 0, sounded: 0 });
  const taps = useRef<Tap[]>([]);
  const results = useRef<RoundResult[]>([]);
  const best = useRef(0);
  const asked = useRef(-1);
  const root = useRef<HTMLDivElement>(null);
  const size = useRef({ width: 0, height: 0 });
  const strip = strips[round];
  const limits = relaxed ? relaxedWindows : windows;

  function settle(found: Tap[]) {
    if (!found.length) return;
    taps.current = [...taps.current, ...found];
    const last = found[found.length - 1];
    const hit = last.verdict === 'perfect' || last.verdict === 'good';
    setWord(current => ({ id: (current?.id ?? 0) + 1, verdict: last.verdict }));
    setCombo(now => {
      const next = hit ? now + 1 : 0;
      best.current = Math.max(best.current, next);
      return next;
    });
    onPoints(beatPoints([...results.current, { strip, taps: taps.current, answer: null }]));
  }

  function strike(at: number, x?: number) {
    const tap = judge(strip, taps.current, at, limits);
    settle([tap]);
    if (tap.verdict === 'extra') { playCue('error'); return; }
    playCue('combo', { step: Math.min(12, combo) });
    buzz(tap.verdict === 'perfect' ? 14 : 10);
    const box = canvas.current?.getBoundingClientRect();
    if (box && tap.verdict === 'perfect') burst({ x: x ?? box.left + lineAt(box.width), y: box.top + box.height * .22 }, 'spark', { count: 6, spread: 44, lift: 14, into: canvas.current?.closest('dialog') });
    if (relaxed && strip.peaks.every((_, i) => taps.current.some(item => item.peak === i))) window.setTimeout(ask, 500);
  }
  /** Time is read at the press itself, not at the next frame. */
  const press = () => {
    if (!running || step !== 'tap' || relaxed) return;
    const at = clock.current.t + Math.min(.05, (performance.now() - clock.current.at) / 1000);
    if (at < .7) return;
    strike(at);
  };
  function ask() {
    // The last tap asks after a moment, and the player may have pressed on before that.
    if (asked.current === round) return;
    asked.current = round;
    clock.current.answer = 0;
    setWord(null);
    setStep('answer');
  }
  function answer(value: boolean | null) {
    if (step !== 'answer') return;
    results.current = [...results.current, { strip, taps: taps.current, answer: value }];
    onPoints(beatPoints(results.current));
    playCue(value === strip.source.regular ? 'success' : 'error');
    clock.current.reveal = 0;
    setStep('reveal');
  }
  function advance() {
    if (round + 1 < strips.length) {
      taps.current = [];
      clock.current = { t: 0, at: performance.now(), answer: 0, reveal: 0, sounded: 0 };
      if (root.current) root.current.dataset.clock = '0';
      setWord(null);
      setCursor(.4);
      setRound(round + 1);
      setStep('tap');
      return;
    }
    const all = results.current.flatMap(item => item.taps);
    const perfect = all.filter(tap => tap.verdict === 'perfect').length;
    const beats = strips.reduce((sum, item) => sum + item.peaks.length, 0);
    const right = results.current.filter(item => item.answer === item.strip.source.regular).length;
    onEnd({
      points: beatPoints(results.current),
      stats: [{ label: 'เป๊ะ', value: `${perfect}/${beats}` }, { label: 'คอมโบ', value: String(best.current) }, { label: 'ไขจังหวะ', value: `${right}/3` }],
      note: right < 3 ? 'ลองมองช่องว่างระหว่างยอด ถ้ายาวบ้างสั้นบ้าง คือไม่สม่ำเสมอ'
        : perfect < beats * .6 ? 'ไขคดีถูกหมดแล้ว! ลองฟังเสียงยอดคลื่น แล้วแตะตามจังหวะ' : 'ตาไวมาก! จับได้ทั้งยอดคลื่นและจังหวะ',
    });
  }

  useFrames(running, seconds => {
    const c = clock.current;
    c.at = performance.now();
    if (step === 'tap' && !relaxed) {
      c.t += seconds;
      if (root.current) root.current.dataset.clock = c.t.toFixed(3);
      while (c.sounded < strip.peaks.length && strip.peaks[c.sounded] <= c.t) { c.sounded += 1; playCue('beat'); }
      settle(missedBy(strip, taps.current, c.t));
      if (c.t >= strip.end) ask();
    } else if (step === 'answer' && !relaxed) {
      c.answer += seconds;
      if (c.answer >= answerSeconds) answer(null);
      draw(n => n + 1);
    } else if (step === 'reveal') {
      c.reveal += seconds;
      if (!relaxed && c.reveal >= revealSeconds) advance();
    }
    paint();
  });

  function paint() {
    const node = canvas.current, { width, height } = size.current;
    const ctx = node?.getContext('2d');
    if (!node || !ctx || !width) return;
    const ratio = node.width / width;
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
    const still = relaxed || step !== 'tap';
    const view = still ? { from: 0, scale: width / strip.end, line: null }
      : { from: clock.current.t - lineAt(width) / paperSpeed(strip, width), scale: paperSpeed(strip, width), line: lineAt(width) };
    drawStrip(ctx, strip, taps.current, { width, height, ...view, notes: round < 2 || still, cursor: relaxed && step === 'tap' ? cursor : null });
  }
  useLayoutEffect(() => {
    const node = canvas.current!, box = screen.current!;
    const fit = () => {
      const width = box.clientWidth, height = box.clientHeight, ratio = Math.min(2, window.devicePixelRatio || 1);
      size.current = { width, height };
      node.width = Math.round(width * ratio);
      node.height = Math.round(height * ratio);
      paint();
    };
    const observer = new ResizeObserver(fit);
    observer.observe(box);
    fit();
    return () => observer.disconnect();
  }, [round, step, cursor, relaxed]);
  // Buttons come and go with each step, so the keyboard is handed on instead of being dropped with them.
  useEffect(() => {
    if (running) (root.current?.querySelector<HTMLElement>('.beat-answers button, .beat-reveal button') ?? root.current)?.focus({ preventScroll: true });
  }, [running, step]);

  const next = strip.peaks.find((_, i) => !taps.current.some(tap => tap.peak === i));
  const verdict = results.current[round];
  const right = verdict && verdict.answer === strip.source.regular;
  const { gaps, longest } = spread(strip);
  const share = (seconds: number) => `${seconds / strip.end * 100}%`;
  return <div className="beat-game" data-step={step} data-hot={combo >= 5 || undefined} data-round={round + 1} data-next-peak={next} data-regular={strip.source.regular} data-end={strip.end} ref={root} tabIndex={-1} data-keys-home
    onPointerDown={event => {
      if (!running || step !== 'tap' || event.button) return;
      if (!relaxed) { press(); return; }
      const box = canvas.current!.getBoundingClientRect();
      if (event.clientY < box.top || event.clientY > box.bottom) return;
      const at = (event.clientX - box.left) / box.width * strip.end;
      setCursor(at);
      strike(at, event.clientX);
    }}
    onKeyDown={event => {
      if (step === 'answer') {
        if (event.key === 'ArrowLeft' || event.key === '1') answer(true);
        else if (event.key === 'ArrowRight' || event.key === '2') answer(false);
        else return;
      } else if (step === 'tap' && relaxed && event.key.startsWith('Arrow')) {
        setCursor(now => Math.min(strip.end, Math.max(0, now + (event.key === 'ArrowLeft' || event.key === 'ArrowDown' ? -1 : 1) * (event.shiftKey ? .3 : .05))));
      } else if (step === 'tap' && (event.key === ' ' || event.key === 'Enter')) {
        if (!event.repeat) { if (relaxed) strike(cursor); else press(); }
      } else return;
      event.preventDefault();
    }}>
    <div className="beat-head">
      <ol aria-label="รอบ">{strips.map((item, i) => <li key={i} data-state={i < round || (i === round && step === 'reveal') ? (results.current[i]?.answer === item.source.regular ? 'right' : 'wrong') : i === round ? 'now' : undefined}>{i + 1}</li>)}</ol>
      <p>{step === 'tap' ? relaxed ? 'แตะที่ยอดคลื่นให้ครบ' : round < 2 ? 'แตะเมื่อวงถึงเส้นชมพู' : 'รอบยาก! ไม่มีวงนำ ดูยอดเอง' : step === 'answer' ? 'จังหวะนี้เป็นแบบไหน?' : strip.source.label}</p>
      <b className="beat-combo" data-hot={combo >= 5 || undefined}>{combo > 1 ? <>คอมโบ <i key={combo}>x{combo}</i></> : null}</b>
    </div>
    <div className="beat-monitor">
      <div className="beat-screen" ref={screen}><canvas ref={canvas} aria-hidden="true"/>
        {word && step === 'tap' && <b key={word.id} className="beat-word" data-verdict={word.verdict} data-still={relaxed || undefined}>{words[word.verdict]}</b>}
      </div>
      <small>คลื่นจำลองเพื่อฝึกจับยอด R</small>
    </div>
    {step === 'tap' && <div className="beat-pad">{relaxed
      ? <button type="button" className="mini-soft" onPointerDown={event => event.stopPropagation()} onClick={ask}>ตอบเลย <ArrowRight aria-hidden/></button>
      : <button type="button" className="beat-heart" tabIndex={-1} aria-label="แตะตามยอดคลื่น" onClick={event => { if (event.detail === 0) press(); }}><svg key={word?.id} viewBox="0 0 64 64" aria-hidden="true">
        <path d="M32 58C12 44 4 34 5 22 6 7 25 3 32 17 39 3 58 7 59 22 60 34 52 44 32 58Z" fill="#fff"/><path d="M59 22c1 12-7 22-27 36C24 52.4 18 47.5 13.6 43 34 47 50 36 53 12c3.6 2.6 5.7 6 6 10Z" fill="#ffd3e6"/></svg><span>แตะ</span></button>}</div>}
    {step === 'answer' && <div className="beat-answers">
      {!relaxed && <i className="mini-timer" aria-hidden="true"><i style={{ transform: `scaleX(${1 - clock.current.answer / answerSeconds})` }}/></i>}
      <button type="button" data-answer="regular" onClick={() => answer(true)}><Bars heights={[1, 1, 1, 1, 1]}/><span>สม่ำเสมอ</span></button>
      <button type="button" data-answer="irregular" onClick={() => answer(false)}><Bars heights={[.45, 1, .6, .85, .38]}/><span>ไม่สม่ำเสมอ</span></button>
    </div>}
    {step === 'reveal' && <div className="beat-reveal" data-right={right}>
      <p><span>{right ? <Check aria-hidden/> : <X aria-hidden/>}</span><b>{right ? 'ไขถูก!' : 'พลาดนิดเดียว'}</b> {strip.source.regular ? 'ระยะระหว่างยอดเท่ากัน จังหวะสม่ำเสมอ' : 'ระยะระหว่างยอดสั้นยาวไม่เท่ากัน'}</p>
      <div className="beat-gaps" aria-hidden="true" style={{ paddingLeft: share(strip.peaks[0]), paddingRight: share(strip.end - strip.peaks[strip.peaks.length - 1]) }}>
        {gaps.map((gap, i) => <i key={i} style={{ flexGrow: gap, height: `${gap / longest * 100}%`, animationDelay: `${i * 40}ms` }}/>)}</div>
      {relaxed && <button type="button" className="mini-go" onClick={advance}>ต่อไป <ArrowRight aria-hidden/></button>}
    </div>}
  </div>;
}

const lineAt = (width: number) => Math.round(Math.min(width * .3, 210));
const paperSpeed = (strip: Strip, width: number) => strip.speed * (width < 560 ? .72 : 1);

function Bars({ heights }: { heights: number[] }) {
  return <svg viewBox="0 0 64 40" aria-hidden="true">{heights.map((height, i) => <g key={i}>
    <rect x={4 + i * 12} y={36 - height * 32} width="8" height={height * 32} rx="3.4"/><path d={`M${6.6 + i * 12} ${40 - height * 32}v${height * 32 - 8}`}/></g>)}<path d="M2 38.5h60"/></svg>;
}

type View = { width: number; height: number; from: number; scale: number; line: number | null; notes: boolean; cursor: number | null };
function drawStrip(ctx: CanvasRenderingContext2D, strip: Strip, taps: readonly Tap[], view: View) {
  const { width, height, from, scale, line } = view;
  const base = height * .74, tall = height * .5;
  const glass = ctx.createLinearGradient(0, 0, 0, height);
  glass.addColorStop(0, '#17406a'); glass.addColorStop(.55, '#0f2c49'); glass.addColorStop(1, '#0b2139');
  ctx.fillStyle = glass;
  ctx.fillRect(0, 0, width, height);
  // The paper grid rides with the wave, so speed can be felt.
  const cell = Math.max(16, .2 * scale / Math.ceil(.2 * scale / 34));
  ctx.lineWidth = 1;
  ctx.strokeStyle = '#2d5f8a66';
  ctx.beginPath();
  for (let x = -((from * scale) % cell + cell) % cell; x < width; x += cell) { ctx.moveTo(x, 0); ctx.lineTo(x, height); }
  for (let y = base % cell; y < height; y += cell) { ctx.moveTo(0, y); ctx.lineTo(width, y); }
  ctx.stroke();
  // The resting line of the paper, a touch brighter than the grid.
  ctx.fillStyle = '#4d86b659';
  ctx.fillRect(0, base - .75, width, 1.5);
  if (line !== null) {
    const glow = ctx.createLinearGradient(line - 26, 0, line + 26, 0);
    glow.addColorStop(0, '#ff80b800'); glow.addColorStop(.5, '#ff80b855'); glow.addColorStop(1, '#ff80b800');
    ctx.fillStyle = glow;
    ctx.fillRect(line - 26, 0, 52, height);
    ctx.fillStyle = '#ff80b8';
    ctx.fillRect(line - 1.5, 0, 3, height);
  }
  const trace = (start: number, end: number, color: string) => {
    const wave = new Path2D();
    for (let x = start; x <= end; x += line === null ? .5 : 1) {
      const y = base - traceAt(strip, from + x / scale) * tall;
      if (x === start) wave.moveTo(x, y); else wave.lineTo(x, y);
    }
    // A wide soft glow, the beam, and its hot core.
    const beam = Math.max(2.4, height / 84);
    ctx.strokeStyle = color; ctx.lineWidth = beam * 4; ctx.globalAlpha = .12; ctx.stroke(wave);
    ctx.lineWidth = beam * 2.1; ctx.globalAlpha = .24; ctx.stroke(wave);
    ctx.lineWidth = beam; ctx.globalAlpha = 1; ctx.stroke(wave);
    ctx.strokeStyle = '#effff9'; ctx.lineWidth = beam * .34; ctx.globalAlpha = .85; ctx.stroke(wave); ctx.globalAlpha = 1;
  };
  ctx.lineJoin = 'round';
  trace(0, line ?? width, line === null ? '#7ff5cd' : '#58bfa3');
  if (line !== null) trace(line, width, '#8dffd8');
  // On the still strip every peak shows at once, so the marks shrink to fit the closest pair.
  const room = line === null ? spread(strip).shortest * scale / 2.7 : Infinity;
  const top = base - tall - Math.max(12, height * .07), radius = Math.max(4, Math.min(Math.max(8, Math.min(15, height * .055)), room));
  strip.peaks.forEach((peak, i) => {
    const x = (peak - from) * scale;
    if (x < -30 || x > width + 30) return;
    const tap = taps.find(item => item.peak === i);
    if (tap && tap.verdict !== 'miss') star(ctx, x, top, radius * (tap.verdict === 'perfect' ? 1.35 : 1.05), colors[tap.verdict as Verdict]);
    else if (tap) cross(ctx, x, top, radius * .6);
    else if (view.notes) {
      ctx.beginPath(); ctx.arc(x, top, radius, 0, Math.PI * 2);
      ctx.fillStyle = '#ff80b84d'; ctx.fill();
      ctx.strokeStyle = '#ffb3d5'; ctx.lineWidth = Math.min(3, radius * .4); ctx.stroke();
      if (radius > 6) {
        ctx.beginPath(); ctx.arc(x, top, radius * .32, 0, Math.PI * 2); ctx.fillStyle = '#ffd9ea'; ctx.fill();
        ctx.beginPath(); ctx.arc(x, top, radius * .66, Math.PI * 1.05, Math.PI * 1.45); ctx.strokeStyle = '#ffffffb3'; ctx.lineWidth = 1.8; ctx.stroke();
      }
    }
  });
  if (line !== null) {
    ctx.beginPath(); ctx.arc(line, top, radius + 5, 0, Math.PI * 2);
    ctx.strokeStyle = '#ff5fa6'; ctx.lineWidth = 6.5; ctx.stroke();
    ctx.strokeStyle = '#fff'; ctx.lineWidth = 3; ctx.stroke();
    // Two small pointers aim the ring at the pink line.
    ctx.beginPath();
    for (const side of [-1, 1]) {
      const tip = line + side * (radius + 9);
      ctx.moveTo(tip, top); ctx.lineTo(tip + side * 7, top - 5); ctx.lineTo(tip + side * 7, top + 5); ctx.closePath();
    }
    ctx.fillStyle = '#fff'; ctx.fill();
  }
  for (const tap of taps) if (tap.verdict === 'extra') cross(ctx, (tap.at - from) * scale, base + height * .13, 5, colors.extra);
  if (view.cursor !== null) {
    const x = view.cursor * scale;
    ctx.strokeStyle = '#ff80b8'; ctx.lineWidth = 2.5; ctx.setLineDash([6, 5]);
    ctx.beginPath(); ctx.moveTo(x, 6); ctx.lineTo(x, height - 6); ctx.stroke(); ctx.setLineDash([]);
  }
}
function star(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, color: string) {
  ctx.beginPath();
  for (let i = 0; i < 10; i += 1) {
    const angle = -Math.PI / 2 + i * Math.PI / 5, reach = i % 2 ? r * .5 : r;
    ctx.lineTo(x + Math.cos(angle) * reach, y + Math.sin(angle) * reach);
  }
  ctx.closePath();
  ctx.fillStyle = color; ctx.fill();
  ctx.strokeStyle = '#fff'; ctx.lineWidth = 2; ctx.stroke();
  if (r > 7) { ctx.beginPath(); ctx.arc(x - r * .16, y - r * .16, r * .2, 0, Math.PI * 2); ctx.fillStyle = '#ffffffb3'; ctx.fill(); }
}
function cross(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, color = colors.miss) {
  ctx.beginPath();
  ctx.moveTo(x - r, y - r); ctx.lineTo(x + r, y + r); ctx.moveTo(x + r, y - r); ctx.lineTo(x - r, y + r);
  ctx.strokeStyle = color; ctx.lineWidth = 3.4; ctx.lineCap = 'round'; ctx.stroke();
}
