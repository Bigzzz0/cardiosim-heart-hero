import { useId, type ReactNode } from 'react';

const finishes = {
  blue: ['#bef4ff','#62c4f9','#3478c5'],
  pearl: ['#ffffff','#effaff','#a6c8e9'],
  pink: ['#ffd1db','#ff80a4','#e34576'],
  gold: ['#fffab8','#ffdb56','#f3992f'],
  steel: ['#b1d6ef','#fff','#779abf'],
  violet: ['#ebdfff','#b89bf8','#7960c9'],
};
export type Paints = Record<keyof typeof finishes, string>;
type Props = { className?: string; viewBox?: string; stretch?: boolean; children: (p: Paints) => ReactNode };

// Unique paint servers let an item appear in a tray and under the pointer at once.
export function GameArt({ className, viewBox = '0 0 64 64', stretch, children }: Props) {
  const id = useId();
  const paints = {} as Paints;
  const defs = (Object.keys(finishes) as (keyof Paints)[]).map(name => {
    const [light, mid, dark] = finishes[name];
    paints[name] = `url(#${id}-${name})`;
    return <linearGradient key={name} id={`${id}-${name}`} x1="25%" y1="0%" x2="48%" y2="100%">
      <stop stopColor={light}/><stop offset=".56" stopColor={mid}/><stop offset="1" stopColor={dark}/>
    </linearGradient>;
  });
  return <svg aria-hidden="true" className={className} viewBox={viewBox} preserveAspectRatio={stretch ? 'none' : 'xMidYMid meet'}
    stroke="#22496b" strokeWidth="3.4" strokeLinecap="round" strokeLinejoin="round" fill="none">
    <defs>{defs}</defs>{children(paints)}
  </svg>;
}
