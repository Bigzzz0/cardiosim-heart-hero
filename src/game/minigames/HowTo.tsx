import { Hand } from 'lucide-react';
import { GameArt } from '../components/GameArt';
import type { MiniGameId } from './catalog';

const steps: Record<MiniGameId, { timed: string[]; relaxed: string[] }> = {
  drip: {
    timed: ['เลื่อนนิ้วขึ้นลงที่ตัวปรับสาย', 'ค้างเข็มในโซนเขียว ตรงกลางสีทองเติมไวกว่า', 'สายพับเมื่อไร รีบแตะคลาย'],
    relaxed: ['เลื่อนนิ้วขึ้นลงที่ตัวปรับสาย หรือกดปุ่มลูกศร', 'ค้างเข็มในโซนเขียวจนวงเต็ม', 'สายพับเมื่อไร แตะคลาย'],
  },
  beat: {
    timed: ['แตะตอนยอดคลื่นตรงเส้นชมพู', 'ฟังระยะห่างระหว่างยอดไปด้วย', 'ตอบว่าจังหวะสม่ำเสมอไหม'],
    relaxed: ['แถบคลื่นหยุดนิ่ง แตะที่ยอดให้ครบทุกยอด', 'เทียบระยะห่างระหว่างยอด', 'ตอบว่าจังหวะสม่ำเสมอไหม'],
  },
  triage: {
    timed: ['ปัดซ้าย A ปัดลง B ปัดขวา C', 'มาสองใบ แตะใบที่ต้องดูก่อน', 'ถูกติดกันได้คอมโบ'],
    relaxed: ['ปัดหรือแตะช่อง A B C', 'มาสองใบ แตะใบที่ต้องดูก่อน', 'ไม่มีเวลาบีบ ค่อยๆ คิดได้'],
  },
};

/** A short silent loop of the one move the game needs, then three short lines. */
export function HowTo({ id, relaxed }: { id: MiniGameId; relaxed: boolean }) {
  return <div className="mini-how">
    <div className={'how-loop how-' + id} aria-hidden="true">
      <GameArt viewBox="0 0 220 110">{({ blue, pearl, pink, gold, steel }) => {
        switch (id) {
          case 'drip': return <>
            <path d="M30 92a50 50 0 0 1 100 0" stroke="#cfe6f6" strokeWidth="14"/>
            <path d="M68 44.500a50 50 0 0 1 24 0" stroke="#43c79f" strokeWidth="14" strokeLinecap="butt"/>
            <path d="M77 42.200a50 50 0 0 1 6 0" stroke="#ffcf4a" strokeWidth="14" strokeLinecap="butt"/>
            <g className="how-needle"><path d="M80 92V52" stroke="#e43f8e" strokeWidth="5"/></g><circle cx="80" cy="92" r="7" fill={pink}/>
            <rect x="158" y="10" width="42" height="90" rx="14" fill={steel}/>
            <circle cx="179" cy="56" r="23" fill={pink}/><g className="how-wheel" stroke="#fff" strokeWidth="3"><path d="M160 44h38M157 56h44M160 68h38"/></g>
          </>;
          case 'beat': return <>
            <rect x="6" y="8" width="208" height="70" rx="14" fill={blue}/><rect x="13" y="15" width="194" height="56" rx="9" fill="#123455" strokeWidth="2"/>
            <svg x="14" y="16" width="192" height="54" viewBox="0 0 192 54"><g className="how-trace"><path d="M-64 40h26l4 3 5-32 6 36 4-7h19h26l4 3 5-32 6 36 4-7h19h26l4 3 5-32 6 36 4-7h19h26l4 3 5-32 6 36 4-7h19h26l4 3 5-32 6 36 4-7h19" stroke="#6ff0c4"/></g></svg>
            <path d="M72 16v54" stroke="#ff80b8" strokeWidth="3"/><circle className="how-ring" cx="72" cy="27" r="9" stroke="#ff80b8" strokeWidth="3.4"/>
          </>;
          default: return <>
            {([['A', 14, pink], ['B', 84, gold], ['C', 154, blue]] as const).map(([letter, x, paint]) => <g key={letter}>
              <path d={`M${x} 76h52l-5 26a5 5 0 0 1-5 4H${x + 10}a5 5 0 0 1-5-4Z`} fill={paint}/>
              <text x={x + 26} y="98" textAnchor="middle" fontSize="19" fontWeight="800" fill="#fff" stroke="#22496b" strokeWidth="4" paintOrder="stroke">{letter}</text>
            </g>)}
            <g className="how-card"><rect x="88" y="8" width="44" height="54" rx="9" fill={pearl}/><path d="M110 48c-17-10-15-24-6-23 4 0 6 4 6 4s2-4 6-4c9 1 11 13-6 23Z" fill={pink} strokeWidth="3"/></g>
          </>;
        }
      }}</GameArt>
      <Hand className="how-hand" fill="#fff"/>
    </div>
    <ol>{steps[id][relaxed ? 'relaxed' : 'timed'].map(line => <li key={line}>{line}</li>)}</ol>
  </div>;
}
