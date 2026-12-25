import { useState } from 'react';
import { ChevronDown } from 'lucide-react';
import { AnimatedNurse2 } from './AnimatedNurse2';

/** The reason a try did not work, said by the nurse. A point it cost sits beside it as a tag.
    Where a phone's board needs the room (scenes/boards.css), what follows the first dot opens on a tap. */
export function NurseSays({ text, short = false }: { text: string; short?: boolean }) {
  const [opened, setOpened] = useState<string | null>(null);
  const cost = text.match(/\s*·\s*([-−]\d+(?: คะแนน)?)$/) ?? text.match(/^([-−]\d+(?: คะแนน)?)\s*·\s*/);
  const line = (cost ? text.replace(cost[0], '') : text).replace(/^[✓✕×↺]\s*/, '');
  const dot = short ? line.indexOf(' · ') : -1;
  const open = opened === text;
  return <div className={`nurse-says ${short ? 'is-short' : ''}`} data-opened={open || undefined}>
    <span className="nurse-says-face" aria-hidden="true"><AnimatedNurse2 framing="portrait" mood="alert" speaking line={line}/></span>
    <span className="nurse-says-words"><b>พี่พยาบาล</b><span>{dot < 0 ? line : <>{line.slice(0, dot)}<span className="says-rest">{line.slice(dot)}</span></>}{cost && <em>{cost[1].replace('-', '−')}</em>}</span>
      {dot > 0 && <button type="button" className="says-toggle" aria-expanded={open} onClick={() => setOpened(open ? null : text)}>{open ? 'ย่อ' : 'อ่านต่อ'}<ChevronDown size={14} strokeWidth={3} aria-hidden="true"/></button>}</span>
  </div>;
}
