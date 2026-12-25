import { useEffect, useRef, useState } from 'react';
import { Flame } from 'lucide-react';
import { comboGoals, comboProgress } from '../combo';
import { StarArt } from './MissionRewardIllustrations';
import { useToastLane } from './useToastLane';
import './combo-moment.css';

const words = [[18, 'สุดยอด!'], [8, 'เยี่ยมมาก!'], [0, 'ถูกติดกัน!']] as const;

/** A run of right answers, celebrated in a free part of the screen for a moment. Never blocks a press. */
export function ComboMoment({ run }: { run: number }) {
  const [shown, setShown] = useState(0);
  const [leaving, setLeaving] = useState(false);
  const before = useRef(run);
  const toast = useRef<HTMLDivElement>(null);
  useToastLane(toast, shown, '.stage-score-notice p');
  useEffect(() => {
    const grew = run > before.current;
    before.current = run;
    if (!grew || run < 2) { setShown(0); return; }
    setShown(run);
    setLeaving(false);
    const hold = window.setTimeout(() => setLeaving(true), 1300);
    const end = window.setTimeout(() => setShown(0), 1600);
    return () => { window.clearTimeout(hold); window.clearTimeout(end); };
  }, [run]);
  if (!shown) return null;
  const next = comboProgress(shown);
  const won = comboGoals.some(goal => goal === shown);
  return <div ref={toast} className="combo-moment" data-leaving={leaving || undefined} data-tier={shown >= 18 ? 3 : shown >= 8 ? 2 : 1} aria-hidden="true">
    <span className="combo-flame"><Flame size={30}/></span>
    <strong key={shown}>x{shown}</strong>
    <span className="combo-words"><b>{won ? 'ได้ดาวโบนัส!' : words.find(([from]) => shown >= from)![1]}</b>
      {next ? <span className="combo-track"><i><i style={{ width: `${Math.round(next.share * 100)}%` }}/></i><StarArt earned/><small>อีก {next.left}</small></span>
        : <small>ได้ดาวโบนัสครบ 3 ดวง</small>}
    </span>
  </div>;
}
