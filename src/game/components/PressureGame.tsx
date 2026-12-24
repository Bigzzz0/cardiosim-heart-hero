import { useEffect, useRef, useState } from 'react';
import { Check, HeartPulse, RotateCcw, Star, X } from 'lucide-react';
import { dialPosition, marks, stopNeedle } from '../pressureDial';
import { PressureArt } from './PressureArt';
import './pressure-game.css';

type Props = {
  reading: string;
  onClose: (record: boolean) => void;
  onCue?: (cue: 'tool-contact' | 'success' | 'reward') => void;
};

const steps = ['พันผ้า', 'บีบลม', 'ปล่อยลม', 'ผลตรวจ'];
const prompts = ['แตะผ้าเพื่อพันรอบแขน', 'บีบค้างแล้วปล่อยในแถบทอง', 'เปิดวาล์วค้าง ปล่อยตรงแถบทอง', 'วัดความดันสำเร็จ!'];
const actions = ['พันผ้าที่แขน', 'บีบลูกยาง', 'เปิดวาล์ว', 'บันทึกผล'];
type Grip = { source: number | string; start: number; time: number; frame: number };

export function PressureGame({reading, onClose, onCue}: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  const grip = useRef<Grip | null>(null);
  const recordPress = useRef(false);
  const [index, setIndex] = useState(-1);
  const [position, setPosition] = useState(0);
  const [holding, setHolding] = useState(false);
  const [feedback, setFeedback] = useState('');
  const [perfect, setPerfect] = useState(0);
  const stage = index < 0 ? 0 : index === marks.length ? 3 : index === 0 ? 1 : 2;
  const target = marks[index];
  const inZone = target && Math.abs(position - target.center) <= target.radius;
  const past = target && stopNeedle(position, index) === 'past';

  function interrupt() {
    if (!grip.current) return;
    cancelAnimationFrame(grip.current.frame);
    setPosition(grip.current.start);
    grip.current = null;
    setHolding(false);
  }

  useEffect(() => {
    const node = dialog.current!;
    node.showModal();
    window.addEventListener('blur', interrupt);
    document.addEventListener('visibilitychange', interrupt);
    return () => {
      if (grip.current) cancelAnimationFrame(grip.current.frame);
      window.removeEventListener('blur', interrupt);
      document.removeEventListener('visibilitychange', interrupt);
      node.close();
    };
  }, []);

  function start(source: Grip['source']) {
    if (!target || grip.current) return;
    const press = {source, start: position, time: performance.now(), frame: 0};
    grip.current = press;
    setHolding(true);
    setFeedback('');
    onCue?.('tool-contact');
    function animate() {
      if (grip.current !== press) return;
      const next = dialPosition(press.start, index, performance.now() - press.time);
      setPosition(next);
      if (next > 0 && next < 100) press.frame = requestAnimationFrame(animate);
    }
    animate();
  }

  function release(source: Grip['source']) {
    const press = grip.current;
    if (!press || source !== press.source) return;
    cancelAnimationFrame(press.frame);
    grip.current = null;
    setHolding(false);
    const end = dialPosition(press.start, index, performance.now() - press.time);
    const result = stopNeedle(end, index);
    if (result === 'short') {
      setPosition(end);
      const near = Math.abs(end - target.center) <= target.radius + 12;
      setFeedback(near ? 'ใกล้แล้ว! แตะอีกนิด' : stage === 1 ? 'บีบต่ออีกหน่อย' : 'เปิดวาล์วต่ออีกหน่อย');
    } else if (result === 'past') {
      setPosition(index === 0 ? 0 : marks[index - 1].center);
      setFeedback('เลยแถบทองไปนิด ลองจังหวะนี้อีกครั้ง');
    } else {
      const final = index + 1 === marks.length;
      setPosition(final ? 0 : target.center);
      setIndex(index + 1);
      setFeedback(result === 'perfect' ? 'ตรงกลางพอดี!' : 'เข้าเป้าแล้ว!');
      if (result === 'perfect') setPerfect(n => n + 1);
      onCue?.(final ? 'reward' : 'success');
    }
  }

  function step() {
    if (grip.current) return;
    if (stage === 0) {
      setIndex(0);
      onCue?.('tool-contact');
    } else if (stage === 3) {
      onClose(true);
    } else {
      start('step');
      release('step');
    }
  }

  const controls: React.HTMLAttributes<HTMLElement> = {
    onPointerDown(e) {
      recordPress.current = stage === 3 && e.isPrimary && e.button === 0;
      if (!target || !e.isPrimary || e.button !== 0) return;
      e.currentTarget.setPointerCapture(e.pointerId);
      start(e.pointerId);
    },
    onPointerUp: e => release(e.pointerId),
    onLostPointerCapture: e => { if (grip.current?.source === e.pointerId) interrupt(); },
    onPointerCancel: e => { if (grip.current?.source === e.pointerId) interrupt(); },
    onContextMenu: e => e.preventDefault(),
    onKeyDown(e) {
      if (e.key !== ' ' && e.key !== 'Enter') return;
      e.preventDefault();
      if (!e.repeat) start(e.key);
    },
    onKeyUp(e) {
      if (e.key !== ' ' && e.key !== 'Enter') return;
      e.preventDefault();
      if (grip.current) release(e.key);
      else if (!target) step();
    },
    onBlur: interrupt,
    onClick(e) {
      // A pointer release has already moved the needle. Only discrete controls and AT clicks remain.
      if (e.detail === 0 || stage === 0 || (stage === 3 && recordPress.current)) step();
      recordPress.current = false;
    },
  };
  const tip = holding ? (inZone ? 'ปล่อยเลย!' : past ? 'ปล่อยเพื่อลองใหม่' : stage === 1 ? 'บีบต่ออีกนิด…' : 'ค่อย ๆ ปล่อยลม…')
    : feedback || (index === 2 ? 'อีกหนึ่งจังหวะ!' : 'ตามหาแถบทอง');
  return <dialog className="bp-play" ref={dialog} aria-labelledby="bp-title"
    onCancel={event => {event.preventDefault(); onClose(false);}}>
    <header><HeartPulse size={26}/><h2 id="bp-title">วัดความดันโลหิต</h2>
      <button type="button" aria-label="ยกเลิกการวัด" onClick={()=>onClose(false)}><X/></button>
    </header>
    <ol>{steps.map((text,i)=><li key={text} aria-current={stage===i?'step':undefined} data-done={i<stage}>
      <b>{i<stage?<Check size={15}/>:i+1}</b>{text}</li>)}</ol>
    <div className="bp-table" data-holding={holding} data-hit={Boolean(inZone)}>
      <PressureArt stage={stage} position={position} target={target} />
      {stage !== 3 && <button className={'bp-touch bp-touch-'+stage} type="button" aria-label={actions[stage]+'ที่อุปกรณ์'} tabIndex={-1} {...controls}/>}
      {index > 0 && <div key={index} className="bp-burst" aria-hidden="true">
        {Array.from({ length: 10 }, (_, i) => <i key={i} style={{transform:'rotate('+i*36+'deg)'}}><Star size={15}/></i>)}
      </div>}
      {stage===3 && <div className="bp-result">
        <div className="bp-stars">{marks.map((_,i)=><Star key={i} fill="#ffcf45"/>)}</div>
        <div className="bp-reading">{reading} <small>mmHg</small></div>
        <strong>เข้าเป้า 3 ครั้ง{perfect>0 && ' · ตรงกลาง '+perfect+' ครั้ง'}</strong>
      </div>}
    </div>
    <div className="bp-guide" role="status">
      <strong>{index===2 ? 'เปิดวาล์วอีกครั้งให้ตรงดาว' : prompts[stage]}</strong>
      {target && <div className="bp-feedback" data-good={Boolean(inZone || feedback.includes('!'))}>
        <span className="bp-stars" aria-label={'ได้ดาว '+index+' จาก 3'}>{marks.map((_,i)=><Star key={i} size={20} data-lit={i<index}/>)}</span>
        {tip}
      </div>}
    </div>
    <div className="bp-buttons">
      {stage === 3 && <button aria-label="เล่นอีกครั้ง" onClick={()=>{setIndex(-1);setPerfect(0);setFeedback('');}}><RotateCcw size={19}/></button>}
      <button type="button" className="bp-action" autoFocus {...controls} data-pressed={holding} aria-describedby="bp-tip">
        {holding && inZone ? 'ปล่อยเลย!' : actions[stage]}
      </button>
    </div>
    <small id="bp-tip">{target ? 'แตะสั้น ๆ เพื่อขยับทีละนิด · ลองใหม่ได้เสมอ' : 'ฝึกใช้อุปกรณ์จำลอง · ดาวไม่มีผลต่อคะแนน'}</small>
  </dialog>
}
