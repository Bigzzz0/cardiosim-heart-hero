import { memo } from 'react';
import * as shapes from './handShapes';
import type { HandShape } from './handShapes';

const ink = '#22496b';
export const skins = {
  palm: { base: '#ffd3bd', shade: '#f2a98d', light: '#ffeade', line: '#d98a70' },
  back: { base: '#fbc3a6', shade: '#e89c7d', light: '#ffdfcd', line: '#d18568' },
} as const;

/** One piece of a hand: outline, skin, shaded edge and lit edge. */
export function Skin({ shape, tone = 'back', width = 3.2 }: { shape: HandShape; tone?: keyof typeof skins; width?: number }) {
  const { base, shade, light } = skins[tone];
  return <>
    <path d={shape.skin} fill={base} stroke={ink} strokeWidth={width * 2} strokeLinejoin="round"/>
    <path d={shape.skin} fill={base} stroke="none"/>
    <path d={shape.shade} fill={shade} stroke="none"/>
    <path d={shape.light} fill={light} stroke="none"/>
  </>;
}

/** The white sleeve of the uniform, across the wrist. */
function Cuff({ x, y }: { x: number; y: number }) {
  return <g transform={`translate(${x} ${y}) rotate(-26)`} strokeLinejoin="round">
    <path d="M-22 2Q0-5 22 2L24 27Q0 33-24 27Z" fill="#fff" stroke={ink} strokeWidth="3.2"/>
    <path d="M9 .5 20 3 22 25.5 12 28Z" fill="#cfe3f4" stroke="none"/>
    <path d="M-22 13Q0 7 22 13" fill="none" stroke="#7fc4f2" strokeWidth="4.4"/>
  </g>;
}

type HandProps = { /** A held object goes between the two layers. */ layer?: 'back' | 'front' | 'all'; transform?: string; className?: string };

/** Fingertips meet at 0,0 and the wrist leaves to the lower right. */
export const PinchHand = memo(function PinchHand({ layer = 'all', transform, className }: HandProps) {
  return <g transform={transform} className={className} strokeLinecap="round" fill="none">
    {layer !== 'front' && <>
      <Skin shape={shapes.pinchLittle}/><Skin shape={shapes.pinchRing}/><Skin shape={shapes.pinchMiddle}/><Skin shape={shapes.pinchIndex}/>
      <path d="M36 9q5-1 8 3M50-1q5 0 8 4M65 1q5 0 7 4" stroke={skins.back.line} strokeWidth="2"/>
    </>}
    {layer !== 'back' && <>
      <Skin shape={shapes.pinchPalm}/>
      <path d="M2 1.500Q8-1 14 6 18 11 14 14 9 15 4 9 0 4 2 1.500Z" fill="#ffece5" stroke={skins.back.line} strokeWidth="1.7"/>
      <path d="M31 24q-1 6-7 8M35 28q-1 6-7 8M66 60q6 10 2 22" stroke={skins.back.line} strokeWidth="2"/>
      <Cuff x={87} y={104}/>
    </>}
  </g>;
});

/** The tip of the first finger is at 0,0 and the wrist leaves to the lower right. */
export const PointHand = memo(function PointHand({ transform, className }: Omit<HandProps, 'layer'>) {
  return <g transform={transform} className={className} strokeLinecap="round" fill="none">
    <Skin shape={shapes.pointLittle}/><Skin shape={shapes.pointRing}/><Skin shape={shapes.pointMiddle}/>
    <Skin shape={shapes.pointPalm}/>
    <path d="M2.5 3Q8-1 14 6 18 11 14.5 14 9 16 4 10 0 5 2.5 3Z" fill="#ffece5" stroke={skins.back.line} strokeWidth="1.7"/>
    <path d="M36 25q0 6-7 9M40 29q0 6-7 9M66 46q1 7-7 11" stroke={skins.back.line} strokeWidth="2"/>
    <Skin shape={shapes.pointThumb}/>
    <path d="M49 62q-4 1-6 5" stroke={skins.back.line} strokeWidth="2"/>
    <Cuff x={90} y={107}/>
  </g>;
});
