/// <reference lib="es2022.intl" />
import './interview-polish.css';
import {reducedMotion} from '../../course/preferences';
import { Playback } from './RhythmVideo';
import { PatientBadge } from './PatientBadge';
import { ChevronDown, NotebookPen } from 'lucide-react';
import React, { useState } from 'react';
import type { CaseEngine } from '../core/CaseEngine';

export function Interview({ engine, onFinish }: { engine: CaseEngine; onFinish: () => void }) {
  const {paused} = React.useContext(Playback);
  const questions = engine.config.findings.filter(f => f.interview);
  const asked = engine.chart.filter(f => f.interview);
  // Chromium may suppress the first click after a drag. Accept a short touch
  // release on the same button, leaving scrolling, mouse and keyboard native.
  const touch = React.useRef<{button: HTMLButtonElement; x: number; y: number} | null>(null);
  const gestures: React.HTMLAttributes<HTMLElement> = {
    onPointerDown(event) {
      const button = (event.target as Element).closest('button');
      if (event.pointerType === 'touch' && button) touch.current = {button, x:event.clientX, y:event.clientY};
    },
    onPointerCancel() { touch.current = null; },
    onPointerUp(event) {
      const start = touch.current;
      touch.current = null;
      if (event.pointerType !== 'touch' || !start || Math.hypot(event.clientX-start.x,event.clientY-start.y)>10) return;
      if (start.button.contains(document.elementFromPoint(event.clientX,event.clientY))) start.button.click();
    },
    onClickCapture(event) {
      if ((event.nativeEvent as PointerEvent).pointerType === 'touch') event.stopPropagation();
    },
  };
  const [reading, setReading] = useState('');
  const current = asked.find(q => q.id === reading) ?? asked[asked.length - 1];
  const count = asked.filter(q => q.interview === 'relevant').length;
  const total = questions.filter(q => q.interview === 'relevant').length;
  const list = React.useRef<HTMLDivElement>(null);
  const cue = React.useId();
  const [moreBelow, setMoreBelow] = useState(false);
  const syncCue = React.useCallback(() => {
    const el = list.current;
    if (el) setMoreBelow(el.scrollHeight - el.scrollTop - el.clientHeight > 3);
  }, []);
  React.useEffect(() => {
    const el = list.current;
    if (!el) return;
    const observer = new ResizeObserver(syncCue);
    observer.observe(el);
    for (const row of el.children) observer.observe(row);
    syncCue();
    return () => observer.disconnect();
  }, [engine.config, questions.length, syncCue]);
  if (!questions.length) return null;
  return <section {...gestures} className="interview-sheet" style={paused ? {visibility:'hidden'} : undefined} aria-hidden={paused} aria-label="ซักประวัติผู้ป่วย">
    <header><b>ซักประวัติ</b><strong>ประเด็นสำคัญ {count} / {total}</strong></header>
    <Reply key={current?.id ?? 'welcome'} second={engine.config.id.includes('case-02')}
      text={current?.text} relevant={current?.interview === 'relevant'}/>
    <div className="interview-choices" ref={list} onScroll={syncCue} role="region" aria-label="รายการคำถาม" aria-describedby={moreBelow ? cue : undefined}>{questions.map(q => {
      const answered = asked.some(entry => entry.id === q.id);
      return <button type="button" key={q.id} data-question={q.id} aria-pressed={answered}
        onClick={() => { engine.askPatient(q.id); setReading(q.id); }}>
        {answered ? (q.interview === 'other' ? '↺ ' : '✓ ') : ''}{q.title}
      </button>;
    })}</div>
    <p id={cue} className="interview-scroll-cue" hidden={!moreBelow}><ChevronDown size={14} aria-hidden="true"/>เลื่อนลงเพื่อดูคำถามเพิ่มเติม</p>
    {count === total && <button className="primary" onClick={onFinish}>เริ่มประเมิน</button>}
  </section>;
}

function Reply({second,text,relevant}:{second:boolean;text?:string;relevant:boolean}) {
  const {paused} = React.useContext(Playback);
  const [count,setCount]=useState(0);
  const full=text ?? 'เลือกคำถามเพื่อเริ่มคุยกับผู้ป่วย';
  // Keep Thai vowels and tone marks attached to the base character.
  const glyphs = React.useMemo(() => typeof Intl.Segmenter === 'function'
    ? Array.from(new Intl.Segmenter('th', {granularity:'grapheme'}).segment(full), item => item.segment)
    : Array.from(full), [full]);
  const typing=!!text && count<glyphs.length && !reducedMotion();
  React.useEffect(()=>{
    if(!typing || paused)return;
    const timer=window.setInterval(()=>setCount(n=>n+2),32);
    return ()=>window.clearInterval(timer);
  },[typing,paused]);
  return <div className="vn-patient">
    <div className="speaker"><PatientBadge second={second}/>{second?'ผู้ป่วยชาย · 68 ปี':'ผู้ป่วยหญิง · 65 ปี'}</div>
    <button type="button" className="interview-reply" onClick={()=>setCount(full.length)}
      aria-label={text ? 'ผู้ป่วยตอบ: ' + full : full} aria-live="polite">
      {text && <span className="interview-reply-speaker" aria-hidden="true">ผู้ป่วยตอบ</span>}
      <span aria-hidden="true">{typing ? glyphs.slice(0,count).join('')+'▏' : full}</span>
    </button>
    {text && <small><NotebookPen size={15}/>{relevant?'บันทึกลงแฟ้มแล้ว':'ยังไม่ตรงกับอาการหลัก ลองถามเรื่องอื่น'}{typing?' · แตะเพื่ออ่านทันที':''}</small>}
  </div>;
}
