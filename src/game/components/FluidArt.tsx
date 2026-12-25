import { useId, useLayoutEffect, useRef } from 'react';
import './fluid-motion.css';
import { GameArt } from './GameArt';
import type { ActivityItem } from '../types';

export const fluidKind = (item: ActivityItem) =>
  item.visual ?? (item.id === 'iv-intake' ? 'iv' : item.id === 'urine-output' ? 'urine' : 'drink');

export function FluidArt({ kind, className }: { kind: NonNullable<ActivityItem['visual']>; className?: string }) {
  const clip = useId();
  const inside = kind === 'iv' ? 'M15 18H49V43Q49 48 44 48H20Q15 48 15 43Z'
    : kind === 'urine' ? 'M14 22H50L46 52Q44 58 32 58T18 52Z'
    : 'M13 21H49L44 53Q43 58 31 58T18 53Z';
  const level = kind === 'iv' ? 28 : kind === 'urine' ? 34 : 31;
  const liquid = (paint: string) => <g stroke="none">
    <defs><clipPath id={clip}><path d={inside}/></clipPath></defs>
    <g clipPath={`url(#${clip})`}>
      <g transform={`translate(0 ${level})`}>
        <g className="io-meniscus">
          <path d="M0 0 Q8 -4 16 0T32 0T48 0T64 0V46H0Z" fill={paint}/>
          <path d="M0 0 Q8 -4 16 0T32 0T48 0T64 0" stroke="#ffffff" strokeWidth="1.8" opacity=".85"/>
          <circle cx="26" cy="8" r="1.6" fill="white" opacity=".84"/>
          <circle cx="31" cy="12" r=".9" fill="white"/>
        </g>
      </g>
      <path d="M48 20L44 51Q40 57 27 56" stroke="#163f78" strokeWidth="4" opacity=".13"/>
    </g>
  </g>;
  return <GameArt className={className}>{({ pearl, blue, gold }) => <>
    {kind === 'iv' ? <>
      <path d="M25 12V9A7 7 0 0 1 39 9V12M32 49V58Q32 62 39 61H45"/>
      <path d="M16 13Q31 8 48 13L51 21V44Q51 50 45 50H19Q13 50 13 44V21Z" fill={pearl}/>
      {liquid(blue)}
      <path d="M20 18V21M20 26V40" stroke="white" strokeWidth="4"/>
      <path d="M40 20H46M43 26H46M40 32H46M43 38H46" strokeWidth="2.4"/>
      <rect x="26" y="50" width="12" height="7" rx="2" fill={blue}/>
      <path d="M30 20V32M24 26H36" stroke="#eb5486" strokeWidth="4"/>
    </> : kind === 'urine' ? <>
      <path d="M11 17H53L49 53Q48 60 32 60T15 53Z" fill={pearl}/>
      {liquid(gold)}
      <path d="M20 24L20.3 27M21 32L23 49" stroke="white" strokeWidth="4"/>
      <path d="M37 27H48M41 35H47M36 43H46M40 50H45" strokeWidth="2.7"/>
      <rect x="8" y="8" width="48" height="12" rx="5" fill={gold}/>
      <path d="M16 12H30M35 12H37" stroke="#fff9da" strokeWidth="3"/>
    </> : <>
      <path d="M10 18H52L46 55Q45 60 31 60T16 55Z" fill={pearl}/>
      {liquid(blue)}
      <path d="M28 44L39 9L53 3" strokeWidth="7"/>
      <path d="M28 44L39 9L53 3" stroke="#ff85a7" strokeWidth="4"/>
      <path d="M18 25L18.5 28M19 33L22 48" stroke="white" strokeWidth="4"/>
      <path d="M10 18Q31 23 52 18" strokeWidth="4"/>
      <path d="M13 17Q31 21 49 17" stroke="white" strokeWidth="1.4"/>
      <circle cx="39" cy="40" r="3.5" fill="white" stroke="none"/>
      <circle cx="33" cy="49" r="2" fill="white" stroke="none"/>
    </>}
  </>}</GameArt>;
}

// Render inside the existing pointer-following ghost. Never capture input or change placements.
export function FluidDragArt({ item }: { item?: ActivityItem }) {
  const host = useRef<HTMLSpanElement>(null);
  useLayoutEffect(() => {
    const node = host.current;
    if (!node || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    let lastX: number | undefined;
    let timer: number | undefined;
    const move = (event: PointerEvent) => {
      const dx = event.clientX - (lastX ?? event.clientX);
      lastX = event.clientX;
      node.style.setProperty('--io-tilt', Math.max(-6, Math.min(6, dx * .8)) + 'deg');
      window.clearTimeout(timer);
      timer = window.setTimeout(() => node.style.removeProperty('--io-tilt'), 80);
    };
    window.addEventListener('pointermove', move, { passive: true });
    return () => {
      window.removeEventListener('pointermove', move);
      window.clearTimeout(timer);
    };
  }, [item?.id]);
  if (!item) return null;
  return <span className="io-drag-art" ref={host} aria-hidden="true">
    <FluidArt kind={fluidKind(item)}/>
  </span>;
}
