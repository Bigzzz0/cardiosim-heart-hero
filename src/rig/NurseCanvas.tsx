import { useEffect, useLayoutEffect, useRef, type RefObject } from 'react';
import { MeshFigure } from './meshStage';
import type { Nurse, NurseInput } from './nurse';

interface Props {
  nurse: Nurse;
  images: Record<string, HTMLImageElement>;
  /** Read every frame, so a new mood or line never restarts the character. */
  input: RefObject<Omit<NurseInput, 'look'>>;
  viewBox: readonly [number, number, number, number];
  /** Keep to the frame of a portrait. Otherwise art may continue past it, as an SVG with visible overflow does. */
  framed?: boolean;
  flip?: boolean;
  paused?: boolean;
  svgClass: string;
}

const seen = new WeakSet<object>();

/**
 * A figure drawn on canvas in the place an SVG with `viewBox` would take. An empty SVG stays
 * in the layout, so every page keeps sizing the nurse exactly as it sizes the layered art.
 */
export function NurseCanvas({ nurse, images, input, viewBox, framed, flip, paused, svgClass }: Props) {
  const frame = useRef<SVGSVGElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const held = useRef(paused);
  held.current = paused;
  const wake = useRef(() => {});

  useLayoutEffect(() => {
    const svg = frame.current, view = canvas.current, context = view?.getContext('2d');
    const host = svg?.parentElement;
    if (!svg || !view || !context || !host) return;
    const figure = new MeshFigure(nurse.parts.map(part => ({ ...part, image: images[part.id] })));
    const crop = { ...nurse.bounds };
    let look: NurseInput['look'];
    let raf = 0, last = 0, visible = true, placed = '';

    const place = () => {
      // Layout sizes, not the painted rectangle: an entrance animation must not resize the drawing.
      const scale = host.offsetWidth ? host.getBoundingClientRect().width / host.offsetWidth : 0;
      const outer = host.getBoundingClientRect(), box = svg.getBoundingClientRect();
      if (!scale || !box.width || !box.height) return false;
      const width = box.width / scale, height = box.height / scale;
      const unit = Math.min(width / viewBox[2], height / viewBox[3]);
      // preserveAspectRatio="xMidYMax meet"
      const originX = (width - viewBox[2] * unit) / 2 - viewBox[0] * unit, originY = height - (viewBox[3] + viewBox[1]) * unit;
      const { bounds } = nurse;
      let left = bounds.x, top = bounds.y, right = bounds.x + bounds.width, bottom = bounds.y + bounds.height;
      if (framed) {
        left = Math.max(left, -originX / unit); right = Math.min(right, (width - originX) / unit);
        top = Math.max(top, -originY / unit); bottom = Math.min(bottom, (height - originY) / unit);
      }
      Object.assign(crop, { x: left, y: top, width: right - left, height: bottom - top });
      const x = (box.left - outer.left) / scale + originX + left * unit, y = (box.top - outer.top) / scale + originY + top * unit;
      const css = [x, y, crop.width * unit, crop.height * unit].map(value => value.toFixed(1));
      const key = css.join() + devicePixelRatio;
      if (key === placed) return true;
      placed = key;
      // Some hosts stretch every picture inside them; this one already knows its place.
      ['left', 'top', 'width', 'height'].forEach((name, index) => view.style.setProperty(name, css[index] + 'px', 'important'));
      const density = Math.min(devicePixelRatio || 1, 2) * scale;
      view.width = Math.max(1, Math.min(1600, Math.round(crop.width * unit * density)));
      view.height = Math.max(1, Math.round(view.width * crop.height / crop.width));
      return true;
    };
    const paint = () => figure.draw(context, nurse, crop);
    const tick = (now: number) => {
      raf = 0;
      if (!visible || document.hidden) { last = 0; return; }
      const dt = last ? Math.min(.05, (now - last) / 1000) : 0;
      last = now;
      if (!held.current) nurse.step(dt, { ...input.current!, look });
      paint();
      if (held.current) last = 0;
      else raf = requestAnimationFrame(tick);
    };
    const start = () => { if (!raf && visible && !document.hidden) raf = requestAnimationFrame(tick); };
    wake.current = start;

    const sizes = new ResizeObserver(() => { placed = ''; if (place()) paint(); });
    sizes.observe(host); sizes.observe(svg);
    const sight = new IntersectionObserver(([entry]) => { visible = entry.isIntersecting; if (visible) { place(); start(); } });
    sight.observe(view);
    let idle = 0;
    const follow = (event: PointerEvent) => {
      // Touch operates the game; do not leave her staring at an old tap.
      if (event.pointerType !== 'mouse' || !visible) return;
      const rect = view.getBoundingClientRect();
      if (!rect.width) return;
      const [faceX, faceY] = nurse.gazeFrom;
      const across = (faceX - crop.x) / crop.width;
      const x = (event.clientX - rect.left - rect.width * (flip ? 1 - across : across)) / (innerWidth * .42);
      const y = (event.clientY - rect.top - rect.height * (faceY - crop.y) / crop.height) / (innerHeight * .42);
      const limit = (value: number) => Math.max(-1, Math.min(1, value));
      look = { x: limit(flip ? -x : x), y: limit(y) };
      clearTimeout(idle);
      idle = window.setTimeout(forget, 2600);
    };
    const forget = () => { look = undefined; };
    window.addEventListener('pointermove', follow, { passive: true });
    document.documentElement.addEventListener('pointerleave', forget);
    document.addEventListener('visibilitychange', start);

    nurse.step(0, { ...input.current! });
    if (place()) paint();
    if (!seen.has(images[nurse.parts[0].id])) {
      seen.add(images[nurse.parts[0].id]);
      view.animate({ opacity: [0, 1] }, { duration: 260, easing: 'ease-out' });
    }
    start();
    return () => {
      cancelAnimationFrame(raf);
      clearTimeout(idle);
      sizes.disconnect(); sight.disconnect();
      window.removeEventListener('pointermove', follow);
      document.documentElement.removeEventListener('pointerleave', forget);
      document.removeEventListener('visibilitychange', start);
      figure.destroy();
      wake.current = () => {};
    };
  }, [nurse, images, viewBox.join(), framed, flip]);

  useEffect(() => { if (!paused) wake.current(); }, [paused]);

  return <>
    <svg ref={frame} className={svgClass} viewBox={viewBox.join(' ')} preserveAspectRatio="xMidYMax meet" aria-hidden="true" />
    <canvas ref={canvas} className="mesh-figure" style={{ position: 'absolute', maxWidth: 'none', pointerEvents: 'none', transform: flip ? 'scaleX(-1)' : undefined }} aria-hidden="true" />
  </>;
}
