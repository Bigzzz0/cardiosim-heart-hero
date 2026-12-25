import { AnimatedNurse2 } from './AnimatedNurse2';

/** The reason a try did not work, said by the nurse. A point it cost sits beside it as a tag. */
export function NurseSays({ text, short = false }: { text: string; short?: boolean }) {
  const cost = text.match(/\s*·\s*([-−]\d+(?: คะแนน)?)$/) ?? text.match(/^([-−]\d+(?: คะแนน)?)\s*·\s*/);
  const line = (cost ? text.replace(cost[0], '') : text).replace(/^[✓✕×↺]\s*/, '');
  return <div className={`nurse-says ${short ? 'is-short' : ''}`}>
    <span className="nurse-says-face" aria-hidden="true"><AnimatedNurse2 framing="portrait" mood="alert" speaking line={line}/></span>
    <span className="nurse-says-words"><b>พี่พยาบาล</b><span>{line}{cost && <em>{cost[1].replace('-', '−')}</em>}</span></span>
  </div>;
}
