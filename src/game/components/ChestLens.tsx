import { useEffect, useRef } from 'react';
import { placedArtSize, placedElectrodeArt } from '../electrodeArt';
import type { ECGBoardLayout, ECGTarget } from '../types';

type LensProps = {
  held: string;
  targets: readonly ECGTarget[];
  layout: ECGBoardLayout;
  placements: Readonly<Record<string, string>>;
  validated: ReadonlySet<string>;
  imageSrc: string;
};

/** Half the width of chest that the glass shows, in chest units, and its size on screen. */
const sight = 34, glass = 118;
/** A chest drawn wider than this needs no glass. */
const roomy = 430;
let show: ((x: number, y: number) => void) | undefined;
export const moveLens = (x: number, y: number) => show?.(x, y);

/**
 * A magnifying glass beside the finger while a lead is carried over a small chest.
 * It draws every free site alike, and only says which one the lead would land on.
 */
export function ChestLens({ held, targets, layout: { image }, placements, validated, imageSrc }: LensProps) {
  const frame = useRef<HTMLDivElement>(null);
  const view = useRef<SVGSVGElement>(null);
  // The glass shows no wires, so the electrodes in it have no plug.
  const art = placedArtSize * image.width;
  useEffect(() => {
    const free = targets.filter(target => !validated.has(target.id));
    show = (x, y) => {
      const node = frame.current, chest = [...document.querySelectorAll('.ecg-mobile-map > img')].find(item => item.getClientRects().length)?.getBoundingClientRect();
      if (!node || !view.current) return;
      const over = chest && chest.width < roomy && x > chest.left - 12 && x < chest.right + 12 && y > chest.top && y < chest.bottom + 6;
      node.toggleAttribute('data-open', !!over);
      if (!over) return;
      const at = { x: image.x + (x - chest.left) / chest.width * image.width, y: image.y + (y - chest.top) / chest.height * image.height };
      const caught = free.find(site => Math.hypot(at.x - site.x, at.y - site.y) <= site.snapRadius);
      view.current.setAttribute('viewBox', `${at.x - sight} ${at.y - sight} ${sight * 2} ${sight * 2}`);
      for (const ring of view.current.querySelectorAll('[data-lens-site]')) ring.toggleAttribute('data-caught', ring.getAttribute('data-lens-site') === caught?.id);
      // Beside the piece, on the side with room, and never under the hand.
      const side = x < window.innerWidth / 2 ? 1 : -1, half = glass / 2;
      const left = Math.min(window.innerWidth - half - 8, Math.max(half + 8, x + side * 116));
      node.style.transform = `translate(${left - half}px, ${Math.max(8, y - half - 34)}px)`;
    };
    return () => { show = undefined; };
  }, [targets, image, validated]);
  return <div ref={frame} className="chest-lens" aria-hidden="true">
    <svg ref={view} viewBox={`${image.x} ${image.y} ${sight * 2} ${sight * 2}`}>
      <rect x={image.x - 200} y={image.y - 200} width={image.width + 400} height={image.height + 400} fill="#dff1fd"/>
      <image href={imageSrc} x={image.x} y={image.y} width={image.width} height={image.height} preserveAspectRatio="none"/>
      {targets.map(target => <g key={target.id} data-lens-site={target.id} transform={`translate(${target.x} ${target.y})`}><circle r="6"/><path d="M-3 0h6M0-3v6"/></g>)}
      {Object.entries(placements).filter(([id]) => id !== held).map(([id, site]) => {
        const at = targets.find(target => target.id === site), color = targets.find(target => target.id === id)?.art?.color;
        return at && color && <image key={id} href={placedElectrodeArt(color, false)} x={at.x - art / 2} y={at.y - art / 2} width={art} height={art}/>;
      })}
    </svg>
    <i/>
  </div>;
}
