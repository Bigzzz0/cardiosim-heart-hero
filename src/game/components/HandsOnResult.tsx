import React, { useEffect, useRef, useState } from 'react';
import { ArrowRight, RotateCcw } from 'lucide-react';
import { burstFrom } from '../../course/effects';
import { awardBonusStars, type BonusKey } from '../bonusStars';
import { playCue } from '../systems/sfx';
import { StarArt } from './MissionRewardIllustrations';
import './hands-on.css';

/** Stars over the picture. They are a keepsake: the case score never sees them. */
export function HandsOnStars({ game, stars, title }: { game: BonusKey; stars: number; title: string }) {
  const node = useRef<HTMLDivElement>(null);
  const [added, setAdded] = useState(0);
  useEffect(() => {
    setAdded(awardBonusStars(game, stars));
    burstFrom(node.current, stars === 3 ? 'confetti' : 'spark', { count: stars === 3 ? 22 : 9, spread: 110, lift: 46 });
    playCue(stars === 3 ? 'bonus' : 'success');
  }, [game, stars]);
  return <div ref={node} className="hands-on-stars" data-stars={stars}>
    <span aria-hidden="true">{[1, 2, 3].map(n => <i key={n} data-on={n <= stars || undefined}><StarArt earned={n <= stars}/></i>)}</span>
    <b>{title}</b>
    {added > 0 && <small>ดาวโบนัส +{added}</small>}
  </div>;
}

/** Goes on by itself, so trying again is an offer and never a gate. */
export function HandsOnNext({ stars, next, focus, onNext, onRetry }: {
  stars: number; next: string; /** The player got here by keyboard. */ focus: boolean; onNext: () => void; onRetry: () => void;
}) {
  const wait = stars === 3 ? 2000 : 3400;
  const [held, setHeld] = useState(false);
  const row = useRef<HTMLDivElement>(null);
  const go = useRef<HTMLButtonElement>(null);
  const latest = useRef(onNext);
  latest.current = onNext;
  useEffect(() => { if (focus) go.current?.focus(); }, [focus]);
  // Letting go of a held button clicks whatever has just appeared under the finger.
  const shown = useRef(performance.now());
  const meant = (event: React.MouseEvent) => event.detail === 0 || performance.now() - shown.current > 450;
  // A key still held down from the move itself must not press the button that has just taken the focus.
  const ignoreRepeat = (event: React.KeyboardEvent) => { if (event.repeat && (event.key === ' ' || event.key === 'Enter')) event.preventDefault(); };
  useEffect(() => {
    if (held) return;
    let left = wait, before = performance.now();
    // A paused game or a hidden tab must not count down behind the player's back.
    const timer = window.setInterval(() => {
      const now = performance.now();
      if (!document.hidden && !row.current?.closest('[inert]') && !document.querySelector('dialog[open]')) left -= now - before;
      before = now;
      if (left > 0) return;
      window.clearInterval(timer);
      latest.current();
    }, 100);
    return () => window.clearInterval(timer);
  }, [held, wait]);
  return <div ref={row} className="hands-on-next" data-held={held || undefined} onKeyDown={ignoreRepeat} style={{ '--wait': `${wait}ms` } as React.CSSProperties}>
    {/* Only a mouse that really moves here is thinking about it; one the button appeared under is not. */}
    <button type="button" className="hands-on-retry" data-hands-on-retry onPointerMove={event => { if (event.pointerType === 'mouse' && (event.movementX || event.movementY)) setHeld(true); }} onPointerLeave={() => setHeld(false)}
      onFocus={event => setHeld(event.currentTarget.matches(':focus-visible'))} onBlur={() => setHeld(false)} onClick={event => { if (meant(event)) onRetry(); }}><RotateCcw size={17} strokeWidth={2.6}/>ลองอีกที</button>
    <button ref={go} type="button" className="hands-on-go" data-hands-on-next onClick={event => { if (meant(event)) onNext(); }}><span>{next}</span><ArrowRight size={19} strokeWidth={2.8}/></button>
  </div>;
}
