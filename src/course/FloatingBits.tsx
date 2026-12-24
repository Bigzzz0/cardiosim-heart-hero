import { memo } from 'react';
import './play-motion.css';

const shapes = {
  heart: 'M16 28C-2 15 4 3 16 10 28 3 34 15 16 28Z',
  plus: 'M12 4h8v8h8v8h-8v8h-8v-8H4v-8h8Z',
  star: 'M16 2 20 11 30 12 22 19 25 29 16 24 7 29 10 19 2 12 12 11Z',
} as const;
// left %, size px, seconds, delay s, shape
const bits = [
  [4, 30, 26, 0, 'plus'], [13, 20, 32, -9, 'heart'], [23, 26, 29, -20, 'star'], [36, 18, 35, -4, 'plus'], [49, 24, 31, -15, 'heart'],
  [61, 20, 27, -24, 'star'], [72, 28, 34, -11, 'plus'], [84, 22, 28, -18, 'heart'], [94, 26, 33, -6, 'star'],
] as const;

/** Slow paper shapes behind every lesson page. */
export const FloatingBits = memo(function FloatingBits() {
  return <div className="floating-bits" aria-hidden="true">{bits.map(([left, size, seconds, delay, shape]) =>
    <svg key={left} viewBox="0 0 32 32" data-shape={shape} style={{ left: `${left}%`, width: size, animationDuration: `${seconds}s`, animationDelay: `${delay}s` }}>
      <path d={shapes[shape]}/></svg>)}</div>;
});
