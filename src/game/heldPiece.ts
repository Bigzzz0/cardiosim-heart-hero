import { reducedMotion } from '../course/preferences';
import { buzz } from '../course/haptics';
import { carryPoint, catchReach, leanFor, nearestSlot, pullTowards, rollSpeed, stepSpring, type Spring } from './dragFeel';
import { playCue } from './systems/sfx';
import type { Point } from './types';

export type DropSlot = { key: string; element?: Element | null; middle: Point };
export type SlotFinder = (x: number, y: number) => DropSlot | null;

type Held = {
  finger: Point;
  touch: boolean;
  find: SlotFinder;
  /** Distance outside a slot that still lands in it. */
  reach: number;
  source: Element | null;
  slot: DropSlot | null;
  /** Point that lands, on screen. */
  at: Point;
  pull: Point;
  swing: Point;
  movedAt: number;
  onFrame?: (x: number, y: number) => void;
  from: Point;
  /** Rolls when the piece is held against its edge, so that a slot below the fold can be reached. */
  panel: HTMLElement | null;
  rolled?: boolean;
};

const anySlot = '[data-answer-slot],[data-activity-zone],[data-workbench-target],[data-activity-step-target],[data-syringe-ampoule-target]';

const rolls = (element: Element) => element.scrollHeight > element.clientHeight + 4 && /auto|scroll/.test(getComputedStyle(element).overflowY);
/** Boards with a tray of slots of their own roll that tray, never the page around it. */
function panelAround(source: Element | null) {
  const board = source?.closest('.matching-board');
  const slots = board?.querySelector('.answer-slots');
  if (slots && rolls(slots)) return null;
  for (let element = (board ?? source)?.parentElement; element; element = element.parentElement) if (rolls(element)) return element;
  return null;
}

/** A caught piece draws in, so that the slot it covers still shows around it. */
const caughtGrowth = -.16;
const still = (): Spring => ({ value: 0, speed: 0 });
let held: Held | null = null;
let node: HTMLElement | null = null;
let slotChanged: ((slot: DropSlot | null) => void) | null = null;
let frame = 0;
let last = 0;
let springs = { x: still(), y: still(), lean: still(), nod: still(), lift: still(), rise: still(), size: still() };

/** Slots in the page: whatever is really visible under a point, so scrolled-away slots never catch. */
export const slotsMatching = (selector: string, key: (element: HTMLElement) => string | undefined, inside?: Element | null): SlotFinder => (x, y) => {
  const element = document.elementFromPoint(x, y)?.closest<HTMLElement>(selector);
  const name = element && (!inside || inside.contains(element)) ? key(element) : undefined;
  if (!element || !name) return null;
  const box = element.getBoundingClientRect();
  return { key: name, element, middle: { x: box.left + box.width / 2, y: box.top + box.height / 2 } };
};

function look(piece: Held, quiet = false) {
  const own = carryPoint(piece.finger, piece.touch, window.innerHeight);
  const same = (a: DropSlot, b: DropSlot) => a.key === b.key;
  let at = own;
  let near = nearestSlot(own, piece.find, same);
  if (piece.touch && !(near && near.gap <= piece.reach)) {
    // People also aim with the fingertip itself. The piece is drawn to whatever it will land on.
    const under = piece.find(piece.finger.x, piece.finger.y);
    if (under) { near = { slot: under, gap: 0 }; at = piece.finger; }
  }
  const caught = near && near.gap <= piece.reach ? near.slot : null;
  if (caught?.key !== piece.slot?.key || caught?.element !== piece.slot?.element) {
    piece.slot?.element?.removeAttribute('data-drop-hover');
    caught?.element?.setAttribute('data-drop-hover', '');
    // One click for each slot entered, whichever slot it is.
    if (caught && !quiet) {
      playCue('snap');
      if (piece.touch) buzz(10);
    }
  }
  const changed = caught?.key !== piece.slot?.key;
  piece.slot = caught;
  if (changed) slotChanged?.(caught);
  piece.at = at;
  const pull = near ? pullTowards(own, near.slot.middle, !!caught) : { x: 0, y: 0 };
  // Caught by the fingertip: the piece itself is still well above the slot, so bring it over the edge.
  piece.pull = caught && at !== own ? { x: caught.middle.x - own.x, y: Math.min(caught.middle.y, piece.finger.y) - own.y } : pull;
}

function roll(piece: Held, seconds: number) {
  if (!piece.panel) return;
  const own = carryPoint(piece.finger, piece.touch, window.innerHeight);
  const view = piece.panel.getBoundingClientRect();
  // Once it has rolled, both edges answer, so that a slot that went by can be brought back.
  const moved = piece.rolled ? (own.y - view.top > view.height / 2 ? Infinity : -Infinity) : piece.finger.y - piece.from.y;
  const speed = rollSpeed(own.y, view.top, view.bottom, moved);
  if (!speed) return;
  // No further than the last slot on that side.
  const slots = [...piece.panel.querySelectorAll(anySlot)].map(element => element.getBoundingClientRect()).filter(box => box.width);
  if (!slots.some(box => speed > 0 ? box.bottom > view.bottom - 4 : box.top < view.top + 4)) return;
  // A caught slot holds the panel still once all of it is in view.
  const slot = piece.slot?.element?.getBoundingClientRect();
  if (slot && (speed > 0 ? slot.bottom <= view.bottom : slot.top >= view.top)) return;
  const before = piece.panel.scrollTop;
  piece.panel.scrollTop += speed * seconds;
  if (piece.panel.scrollTop !== before) { piece.rolled = true; look(piece); }
}

function paint(now: number) {
  const piece = held;
  if (!piece) return;
  const seconds = last ? (now - last) / 1000 : 1 / 60;
  last = now;
  roll(piece, Math.min(.04, seconds));
  const calm = reducedMotion();
  // A hand that stops lets the piece swing back upright.
  if (now - piece.movedAt > 50) piece.swing = { x: piece.swing.x * .8, y: piece.swing.y * .8 };
  const want = { x: piece.pull.x, y: piece.pull.y, lean: calm ? 0 : leanFor(piece.swing.x), nod: calm ? 0 : leanFor(piece.swing.y, 9), lift: piece.slot ? .5 : 1, rise: 1, size: piece.slot ? caughtGrowth : .1 };
  const feel: Record<keyof typeof springs, [number, number]> = { x: [620, 44], y: [620, 44], lean: [170, 13], nod: [170, 13], lift: [420, 22], rise: [700, 46], size: [420, 22] };
  for (const key of Object.keys(springs) as (keyof typeof springs)[]) {
    springs[key] = calm ? { value: want[key], speed: 0 } : stepSpring(springs[key], want[key], seconds, ...feel[key]);
  }
  const own = carryPoint(piece.finger, piece.touch, window.innerHeight);
  const x = own.x + springs.x.value;
  const y = piece.finger.y + (own.y - piece.finger.y) * springs.rise.value + springs.y.value;
  if (node) {
    node.style.transform = `translate3d(${x.toFixed(1)}px,${y.toFixed(1)}px,0) translate(-50%,-50%) perspective(620px) rotateX(${(-springs.nod.value).toFixed(2)}deg) rotateY(${(springs.lean.value * .7).toFixed(2)}deg) rotate(${springs.lean.value.toFixed(2)}deg) scale(${(1 + springs.size.value).toFixed(3)})`;
    node.style.setProperty('--lift', springs.lift.value.toFixed(3));
  }
  piece.onFrame?.(x, y);
  frame = requestAnimationFrame(paint);
}

/** Pick something up. `find` answers which slot is at a point on the screen. */
export function holdPiece(options: { pointer: Pick<PointerEvent, 'clientX' | 'clientY' | 'pointerType'>; find: SlotFinder; source?: Element | null; reach?: number; onFrame?: (x: number, y: number) => void }) {
  dropPiece();
  const { pointer, find, source = null, reach = catchReach, onFrame } = options;
  const finger = { x: pointer.clientX, y: pointer.clientY };
  held = { finger, touch: pointer.pointerType === 'touch', find, reach, source, slot: null, at: finger, pull: { x: 0, y: 0 }, swing: { x: 0, y: 0 }, movedAt: performance.now(), onFrame, from: finger, panel: panelAround(source) };
  springs = { x: still(), y: still(), lean: still(), nod: still(), lift: still(), rise: still(), size: still() };
  source?.setAttribute('data-in-hand', '');
  playCue('tool-pickup');
  // A piece lifted out of a slot starts inside it. That is not a catch.
  look(held, true);
  last = 0;
  frame = requestAnimationFrame(paint);
}

export function movePiece(pointer: Pick<PointerEvent, 'clientX' | 'clientY'>) {
  if (!held) return;
  const now = performance.now();
  const seconds = Math.max(.004, (now - held.movedAt) / 1000);
  const speed = { x: (pointer.clientX - held.finger.x) / seconds, y: (pointer.clientY - held.finger.y) / seconds };
  held.swing = { x: held.swing.x * .6 + speed.x * .4, y: held.swing.y * .6 + speed.y * .4 };
  held.finger = { x: pointer.clientX, y: pointer.clientY };
  held.movedAt = now;
  look(held);
}

/** The slots moved under a still hand, for example while their list scrolls. */
export function lookAgain() { if (held) look(held); }
/** Tells one listener whenever the piece enters or leaves a slot, also when the slots move under it. */
export function onHeldSlot(listener: (slot: DropSlot | null) => void) {
  slotChanged = listener;
  return () => { if (slotChanged === listener) slotChanged = null; };
}
export const heldSlot = () => held?.slot ?? null;
export const heldPoint = () => held?.at ?? null;

/** The element that shows the piece. React hands it over as a ref. */
export function pieceNode(element: HTMLElement | null) {
  node = element;
  if (!element || !held) return;
  // Never show it for a frame in the corner of the screen.
  const own = held.finger;
  element.style.transform = `translate3d(${own.x}px,${own.y}px,0) translate(-50%,-50%) scale(.8)`;
}

export type Dropped = { slot: DropSlot | null; at: Point; ghost: HTMLElement | null; source: Element | null };
/** Let go. Answers where it lands and keeps the drawn piece for a flight home. */
export function dropPiece(): Dropped | null {
  if (!held) return null;
  cancelAnimationFrame(frame);
  const { slot, at, source } = held;
  slot?.element?.removeAttribute('data-drop-hover');
  source?.removeAttribute('data-in-hand');
  held = null;
  if (slot) slotChanged?.(null);
  return { slot, at, ghost: node, source };
}

/** Draw something that is lying on the board as a piece in the hand, so that it can fly. */
export function ghostOf(kind: 'card' | 'lead' | 'piece', content: Element | null | undefined) {
  if (!content) return null;
  const ghost = document.createElement('div');
  ghost.className = `drag-ghost ghost-${kind}`;
  ghost.innerHTML = `<i class="drag-shadow"></i><div class="drag-body">${content.innerHTML}</div>`;
  return ghost;
}

/** The nearest point of a panel's visible part. A tray that is rolled away takes its piece at the edge. */
function inView(element: Element, point: Point) {
  let { x, y } = point;
  for (let parent = element.parentElement; parent; parent = parent.parentElement) {
    const { overflowX, overflowY } = getComputedStyle(parent);
    if (overflowX === 'visible' && overflowY === 'visible') continue;
    const view = parent.getBoundingClientRect();
    x = Math.max(view.left + 20, Math.min(view.right - 20, x));
    y = Math.max(view.top + 20, Math.min(view.bottom - 20, y));
  }
  return { x, y };
}

/** Send a piece back where it came from in an arc. A refused piece shakes its head first. */
export function flyHome(ghost: Element | null, home: Element | null | undefined, { refused = false, from, delay = 0 }: { refused?: boolean; from?: DOMRect; delay?: number } = {}) {
  if (ghost) playCue('return');
  const start = from ?? ghost?.getBoundingClientRect();
  // A missed drop may have rolled the panel. Show the tray the piece goes back to.
  if (!refused) home?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  const end = home?.getBoundingClientRect();
  if (!ghost || !home || !start?.width || !end?.width || document.hidden || reducedMotion()) return;
  const copy = ghost.cloneNode(true) as HTMLElement;
  copy.className = `drag-ghost drag-return ${[...ghost.classList].filter(name => name.startsWith('ghost-')).join(' ')}`;
  copy.setAttribute('aria-hidden', 'true');
  copy.style.setProperty('--lift', '1');
  (document.querySelector('.storybook-game') ?? document.body).append(copy);
  const a = { x: start.left + start.width / 2, y: start.top + start.height / 2 };
  const b = inView(home, { x: end.left + end.width / 2, y: end.top + end.height / 2 });
  const rise = Math.min(110, 30 + Math.hypot(b.x - a.x, b.y - a.y) * .22);
  const at = (t: number, turn: number, scale: number) => {
    const x = a.x + (b.x - a.x) * t, y = a.y + (b.y - a.y) * t - Math.sin(Math.PI * t) * rise;
    return `translate3d(${x}px,${y}px,0) translate(-50%,-50%) rotate(${turn}deg) scale(${scale})`;
  };
  const spin = b.x < a.x ? -1 : 1;
  const shake = refused ? [0, -9, 8, -5, 0].map((turn, i) => ({ transform: at(0, turn, 1.08), offset: i * .07 })) : [{ transform: at(0, 0, 1.06), offset: 0 }];
  const begin = refused ? .28 : 0;
  const flight = [.25, .5, .75, 1].map(t => ({ transform: at(t, spin * 14 * Math.sin(Math.PI * t), 1.06 - t * .42), offset: begin + (1 - begin) * t, opacity: t === 1 ? .35 : 1 }));
  const motion = copy.animate([...shake, ...flight], { duration: refused ? 620 : 380, delay, easing: 'linear', fill: 'both' });
  motion.onfinish = motion.oncancel = () => {
    copy.remove();
    if (home.isConnected) home.animate([{ scale: '1' }, { scale: '1.07 .93', offset: .35 }, { scale: '.98 1.03', offset: .7 }, { scale: '1' }], { duration: 260, easing: 'ease-out' });
  };
}
