import { useId } from 'react';
import { GameArt } from './GameArt';

/** A measuring jug. Its water stands at `level` (0 to 1 of the scale) and `pour` starts a new stream each time it changes. */
export function JugArt({ kind, level, scale, pour, className }: {
  kind: 'in' | 'out'; level: number; scale?: { max: number; marks: readonly number[] }; pour?: number; className?: string;
}) {
  const id = useId();
  const floor = 115, height = 92;
  const surface = floor - Math.max(0, Math.min(1, level)) * height;
  const [light, deep, line] = kind === 'in' ? ['#9fe3ff', '#2f8ee0', '#e6f8ff'] : ['#ffe88d', '#f1a32c', '#fffbe2'];
  return <GameArt className={className} viewBox="0 0 122 128">{() => <>
    <defs>
      <clipPath id={`${id}-glass`}><path d="M17 15Q20 21 24 27L29 109Q30 118 40 118H78Q88 118 89 109L94 21V15Z"/></clipPath>
      <linearGradient id={`${id}-water`} x1="0" y1="0" x2="0" y2="1"><stop stopColor={light}/><stop offset="1" stopColor={deep}/></linearGradient>
    </defs>
    <path d="M94 36H101Q112 36 112 49V77Q112 90 100 90H92" strokeWidth="14"/>
    <path d="M94 36H101Q112 36 112 49V77Q112 90 100 90H92" stroke="#dbf0ff" strokeWidth="7.4"/>
    <path d="M9 9Q12 19 20 27L25 110Q26 122 39 122H79Q92 122 93 110L98 20Q98 9 88 9Z" fill="#f3faff" strokeWidth="4.4"/>
    <g clipPath={`url(#${id}-glass)`} stroke="none">
      {pour !== undefined && <rect key={pour} className="io-jug-stream" x="55" y="-4" width="10" height={surface + 12} rx="5" fill={light} stroke={deep} strokeWidth="1.6"/>}
      <g className="io-jug-water" style={{ transform: `translateY(${surface}px)`, opacity: level > 0 ? 1 : 0 }}>
        <g className="io-jug-wave">
          <path d="M-48 0Q-36 -5 -24 0T0 0T24 0T48 0T72 0T96 0T120 0V130H-48Z" fill={`url(#${id}-water)`}/>
          <path d="M-48 0Q-36 -5 -24 0T0 0T24 0T48 0T72 0T96 0T120 0" fill="none" stroke={line} strokeWidth="3.4"/>
        </g>
        {pour !== undefined && <g key={pour} className="io-jug-bubbles" fill="#fff">
          <circle cx="50" cy="16" r="3.4"/><circle cx="64" cy="26" r="2.4"/><circle cx="72" cy="13" r="2.8"/>
        </g>}
      </g>
      <path d="M85 26L80 106" stroke="#fff" strokeWidth="6" opacity=".72" strokeLinecap="round"/>
    </g>
    {scale?.marks.map(mark => {
      const y = floor - mark / scale.max * height;
      return <g key={mark} className="io-jug-mark">
        <path d={`M${29 - y * .04} ${y}h11`} strokeWidth="2.8"/>
        <text x="44" y={y + 4.6} fill="#17436f" stroke="#fff" strokeWidth="3" paintOrder="stroke" fontSize="13.5" fontWeight="800">{mark.toLocaleString('en-US')}</text>
      </g>;
    })}
    <path d="M15 12.500H88" stroke="#fff" strokeWidth="2.6"/>
  </>}</GameArt>;
}

/** Which side holds more: only a picture of what the two words mean. */
export function TrendArt({ kind, className }: { kind: 'positive' | 'negative'; className?: string }) {
  const [left, right] = kind === 'positive' ? [12, 32] : [32, 12];
  return <GameArt className={className} viewBox="0 0 76 60">{({ blue, gold }) => <>
    <rect x="4" y="5" width="24" height="50" rx="7" fill="#f3faff"/>
    <path d={`M6 ${left}H26V48Q26 53 21 53H11Q6 53 6 48Z`} fill={blue} stroke="none"/>
    <rect x="4" y="5" width="24" height="50" rx="7"/>
    <rect x="48" y="5" width="24" height="50" rx="7" fill="#f3faff"/>
    <path d={`M50 ${right}H70V48Q70 53 65 53H55Q50 53 50 48Z`} fill={gold} stroke="none"/>
    <rect x="48" y="5" width="24" height="50" rx="7"/>
    <circle cx="38" cy="30" r="13" fill={kind === 'positive' ? '#ef529c' : '#7a68d8'} stroke="#fff" strokeWidth="3"/>
    <path d={kind === 'positive' ? 'M32 30H44M38 24V36' : 'M32 30H44'} stroke="#fff" strokeWidth="4"/>
  </>}</GameArt>;
}
