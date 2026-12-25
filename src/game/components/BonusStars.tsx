import { useEffect, useRef, useSyncExternalStore } from 'react';
import { reducedMotion } from '../../course/preferences';
import { bonusStarTotal, onBonusStars } from '../bonusStars';
import { playCue } from '../systems/sfx';
import { StarArt } from './MissionRewardIllustrations';

export const useBonusStars = () => useSyncExternalStore(onBonusStars, bonusStarTotal, bonusStarTotal);

/** Stars won for flair, kept apart from the case score. New ones fly in from the combo. */
export function BonusStars({ className }: { className: string }) {
  const total = useBonusStars();
  const before = useRef(total);
  const counter = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    const won = total - before.current;
    before.current = total;
    const home = counter.current?.getBoundingClientRect();
    // The counter is drawn twice, for wide and for narrow screens. Only the one in view answers.
    if (won <= 0 || !home?.width) return;
    playCue('bonus');
    if (reducedMotion() || document.hidden) return;
    const from = document.querySelector('.combo-moment')?.getBoundingClientRect();
    const start = from ? { x: from.right - 40, y: from.top + from.height / 2 } : { x: window.innerWidth / 2, y: window.innerHeight * .4 };
    const end = { x: home.left + home.width / 2, y: home.top + home.height / 2 };
    for (let i = 0; i < Math.min(3, won); i += 1) {
      const star = document.createElement('i');
      star.className = 'bonus-flight';
      star.innerHTML = counter.current!.querySelector('svg')!.outerHTML;
      (document.querySelector('.storybook-game') ?? document.body).append(star);
      const lift = Math.min(start.y, end.y) + 70 + i * 16;
      star.animate([
        { transform: `translate(${start.x}px,${start.y}px) scale(.3) rotate(-60deg)`, opacity: 0 },
        { transform: `translate(${start.x}px,${start.y + 46}px) scale(1.5) rotate(0deg)`, opacity: 1, offset: .3, easing: 'ease-out' },
        { transform: `translate(${start.x}px,${start.y + 46}px) scale(1.35) rotate(0deg)`, opacity: 1, offset: .46, easing: 'ease-in' },
        { transform: `translate(${(start.x + end.x) / 2}px,${lift}px) scale(1.1) rotate(160deg)`, opacity: 1, offset: .74 },
        { transform: `translate(${end.x}px,${end.y}px) scale(.5) rotate(360deg)`, opacity: 1 },
      ], { duration: 1250, delay: i * 130, fill: 'both' }).onfinish = () => {
        star.remove();
        counter.current?.animate([{ scale: '1' }, { scale: '1.35', offset: .35 }, { scale: '1' }], { duration: 320, easing: 'ease-out' });
      };
    }
  }, [total]);
  if (!total) return <span ref={counter} className={className} data-empty aria-hidden="true"><StarArt earned/></span>;
  return <span ref={counter} className={className} data-bonus-stars={total} title={`ดาวโบนัส ${total} ดวง · ไม่รวมในคะแนนเคส`}><StarArt earned/><b>+{total}</b></span>;
}
