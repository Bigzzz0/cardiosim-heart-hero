import { reducedMotion } from './preferences';

type Kind = 'spark' | 'confetti' | 'heart';
type Options = { count?: number; spread?: number; lift?: number; /** A modal dialog covers the page, so pieces thrown inside one belong to it. */ into?: Element | null };

const shapes = {
  star: '<svg style="display:block" viewBox="0 0 32 32"><path d="M16 2 20 11 30 12 22 19 25 29 16 24 7 29 10 19 2 12 12 11Z" fill="#ffd95a" stroke="#fff" stroke-width="2.4" stroke-linejoin="round"/></svg>',
  plus: '<svg style="display:block" viewBox="0 0 32 32"><path d="M12 4h8v8h8v8h-8v8h-8v-8H4v-8h8Z" fill="#62c4f9" stroke="#fff" stroke-width="2.4" stroke-linejoin="round"/></svg>',
  heart: '<svg style="display:block" viewBox="0 0 32 32"><path d="M16 28C-2 15 4 3 16 10 28 3 34 15 16 28Z" fill="#ff7fa8" stroke="#fff" stroke-width="2.4" stroke-linejoin="round"/></svg>',
  ribbon: '<svg style="display:block" viewBox="0 0 32 32"><rect x="6" y="10" width="20" height="11" rx="3" fill="#8f7bea"/></svg>',
  mint: '<svg style="display:block" viewBox="0 0 32 32"><rect x="8" y="8" width="15" height="15" rx="4" fill="#3ec9b2"/></svg>',
} as const;
const mixes: Record<Kind, (keyof typeof shapes)[]> = {
  spark: ['star', 'plus'],
  heart: ['heart', 'star'],
  confetti: ['star', 'heart', 'plus', 'ribbon', 'mint'],
};
const maxPieces = 90;

/** Throw a handful of small shapes from a point on the screen. Decorative, never blocks a press. */
export function burst(at: { x: number; y: number }, kind: Kind = 'spark', { count = 10, spread = 74, lift = 40, into }: Options = {}) {
  if (document.hidden || reducedMotion() || !Number.isFinite(at.x + at.y)) return;
  const room = maxPieces - document.querySelectorAll('.fx-piece').length;
  const pieces = Math.min(count, room);
  const host = document.createDocumentFragment();
  const falling = kind === 'confetti';
  const animations: [HTMLElement, Keyframe[], KeyframeAnimationOptions][] = [];
  for (let i = 0; i < pieces; i += 1) {
    const angle = (i + Math.random() * .7) / pieces * Math.PI * 2;
    const reach = spread * (.55 + Math.random() * .6);
    const x = Math.cos(angle) * reach, y = Math.sin(angle) * reach * .8 - lift;
    const size = 11 + Math.random() * 13, turn = (Math.random() - .5) * 420;
    const piece = document.createElement('i');
    piece.className = 'fx-piece';
    piece.setAttribute('aria-hidden', 'true');
    piece.innerHTML = shapes[mixes[kind][i % mixes[kind].length]];
    // Styled here so every page that imports this file gets it, whichever stylesheets it loads.
    piece.style.cssText = `position:fixed;z-index:60;pointer-events:none;will-change:transform;left:${at.x}px;top:${at.y}px;width:${size}px;height:${size}px;margin:${-size / 2}px`;
    host.append(piece);
    animations.push([piece, [
      { transform: 'translate(0,0) scale(.2)', opacity: 1, easing: 'cubic-bezier(.12,.72,.3,1)' },
      { transform: `translate(${x}px,${y}px) scale(1) rotate(${turn * .5}deg)`, opacity: 1, offset: falling ? .38 : .5, easing: 'ease-in' },
      { transform: `translate(${x * 1.25}px,${y + (falling ? 190 + Math.random() * 90 : 26)}px) scale(${falling ? .85 : .3}) rotate(${turn}deg)`, opacity: 0 },
    ], { duration: (falling ? 1500 : 720) + Math.random() * 260 }]);
  }
  (into ?? document.body).append(host);
  for (const [piece, frames, timing] of animations) {
    const motion = piece.animate(frames, timing);
    motion.onfinish = motion.oncancel = () => piece.remove();
  }
}

export function burstFrom(node: Element | null | undefined, kind?: Kind, options?: Options) {
  const box = node?.getBoundingClientRect();
  if (box?.width && box.height) burst({ x: box.left + box.width / 2, y: box.top + box.height / 2 }, kind, options);
}
