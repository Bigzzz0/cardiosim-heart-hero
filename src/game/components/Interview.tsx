/// <reference lib="es2022.intl" />
import './interview-polish.css';
import './bedside-ux.css';
import { nextControl } from './bedsideUx';
import {reducedMotion} from '../../course/preferences';
import { Playback } from './RhythmVideo';
import { PatientBadge } from './PatientBadge';
import { ArrowRight, Check, ChevronDown, ChevronRight, MessageCircleMore, NotebookPen, RotateCcw, Star } from 'lucide-react';
import React, { useState } from 'react';
import type { CaseEngine } from '../core/CaseEngine';

export function Interview({ engine, onFinish }: { engine: CaseEngine; onFinish: () => void }) {
  const {paused} = React.useContext(Playback);
  const questions = engine.config.findings.filter(f => f.interview);
  const asked = engine.chart.filter(f => f.interview);
  // Chromium may suppress the first click after a drag. Accept a short touch
  // release on the same button, leaving scrolling, mouse and keyboard native.
  const touch = React.useRef<{button: HTMLButtonElement; x: number; y: number} | null>(null);
  const finishTouch = React.useRef<number | null>(null);
  const gestures: React.HTMLAttributes<HTMLElement> = {
    onPointerDown(event) {
      const button = (event.target as Element).closest('button');
      finishTouch.current = event.pointerType === 'touch' && button?.hasAttribute('data-interview-finish')
        ? event.pointerId : null;
      if (event.pointerType === 'touch' && button) touch.current = {button, x:event.clientX, y:event.clientY};
    },
    onPointerCancel() { touch.current = null; finishTouch.current = null; },
    onPointerUp(event) {
      const start = touch.current;
      touch.current = null;
      if (event.pointerType !== 'touch' || !start || Math.hypot(event.clientX-start.x,event.clientY-start.y)>10) return;
      // Continue changes the underlying screen. Let its native click finish
      // on this button, rather than unmounting it during pointerup.
      if (!start.button.hasAttribute('data-interview-finish') &&
        start.button.contains(document.elementFromPoint(event.clientX,event.clientY))) start.button.click();
    },
    onClickCapture(event) {
      const pointer = event.nativeEvent as PointerEvent;
      if (pointer.pointerType !== 'touch') return;
      // A final reply can reveal Continue under the finger before the native
      // click is delivered. Only a fresh press on Continue can leave the sheet.
      if (pointer.pointerId !== finishTouch.current ||
        !(event.target as Element).closest('[data-interview-finish]')) event.stopPropagation();
      finishTouch.current = null;
    },
  };
  const [reading, setReading] = useState('');
  const current = asked.find(q => q.id === reading) ?? asked[asked.length - 1];
  const count = asked.filter(q => q.interview === 'relevant').length;
  const total = questions.filter(q => q.interview === 'relevant').length;
  const list = React.useRef<HTMLDivElement>(null);
  const cue = React.useId();
  const answer = React.useId();
  React.useLayoutEffect(() => {
    // Keep the bedside interaction continuous for keyboard players only.
    if (document.activeElement?.matches('[data-patient-hotspot]:focus-visible')) {
      list.current?.querySelector<HTMLButtonElement>('button')?.focus({ preventScroll: true });
    }
  }, []);
  function moveQuestion(event: React.KeyboardEvent<HTMLDivElement>) {
    if (event.ctrlKey || event.metaKey || event.altKey || event.shiftKey) return;
    const buttons = [...event.currentTarget.querySelectorAll<HTMLButtonElement>('button:enabled')];
    const next = nextControl(event.key, buttons.indexOf(event.target as HTMLButtonElement), buttons.length, 'y');
    if (next === undefined) return;
    event.preventDefault();
    buttons[next].focus();
  }
  function finishInterview(event: React.MouseEvent<HTMLButtonElement>) {
    const main = event.detail === 0 && (event.nativeEvent as PointerEvent).pointerType !== 'touch'
      ? event.currentTarget.closest('main') : null;
    onFinish();
    if (!main) return;
    // The Continue button is removed by the mission change. Carry keyboard
    // focus into the next tray without selecting a tool or moving touch focus.
    requestAnimationFrame(() => {
      if (main.dataset.mission !== 'ASSESSMENT' || document.activeElement !== document.body) return;
      main.querySelector<HTMLButtonElement>('.tray-tools-group [data-tool-id]:enabled')?.focus();
    });
  }
  const [moreBelow, setMoreBelow] = useState(false);
  const syncCue = React.useCallback(() => {
    // Measure the last question, not the scroller: its bottom padding holds nothing to read.
    const el = list.current;
    const last = el?.lastElementChild;
    if (el && last) setMoreBelow(last.getBoundingClientRect().bottom > el.getBoundingClientRect().bottom + 2);
  }, []);
  // The reply, the final button and the cue all resize the list after a choice.
  const reveal = React.useCallback(() => {
    const panel = list.current;
    const row = panel?.querySelector<HTMLElement>('[aria-current="true"]');
    if (!panel || !row) return;
    const bounds = panel.getBoundingClientRect();
    const area = row.getBoundingClientRect();
    if (area.top < bounds.top + 4 || area.height + 8 > bounds.height) {
      panel.scrollTop += area.top - bounds.top - 4;
    } else if (area.bottom > bounds.bottom - 4) {
      panel.scrollTop += area.bottom - bounds.bottom + 4;
    }
  }, []);
  React.useEffect(() => {
    const el = list.current;
    if (!el) return;
    const observer = new ResizeObserver(() => { reveal(); syncCue(); });
    observer.observe(el);
    for (const row of el.children) observer.observe(row);
    syncCue();
    return () => observer.disconnect();
  }, [engine.config, questions.length, syncCue, reveal]);
  React.useLayoutEffect(() => {
    // Keep that row readable without moving the room or changing keyboard focus.
    reveal();
  }, [current?.id, reveal]);
  if (!questions.length) return null;
  return <section {...gestures} className="interview-sheet" style={paused ? {visibility:'hidden'} : undefined} aria-hidden={paused} aria-label="ซักประวัติผู้ป่วย">
    <header>
      <b><MessageCircleMore size={21} aria-hidden="true"/>ซักประวัติ</b>
      <strong aria-live="polite">
        <span className="interview-stars" aria-hidden="true">
          {Array.from({length:total}, (_, i) => <Star key={i} size={16} data-lit={i < count}/>)}
        </span>
        <span>ประเด็นสำคัญ {count} / {total}</span>
      </strong>
    </header>
    {/* Announce each full reply once, independently of the animated text. */}
    <span id={answer} className="bedside-sr" role="status" aria-atomic="true">
      {current && `ผู้ป่วยตอบ: ${current.text}`}
    </span>
    <Reply key={current?.id ?? 'welcome'} second={engine.config.id.includes('case-02')}
      question={questions.findIndex(q => q.id === current?.id) + 1} text={current?.text} relevant={current?.interview === 'relevant'} cost={engine.config.gradable ? engine.config.scoring.mistakePenalty : 0}/>
    <div className="interview-choices" ref={list} onScroll={syncCue} onKeyDown={moveQuestion} role="region" aria-label="รายการคำถาม" aria-describedby={moreBelow ? cue : undefined}>{questions.map((q, index) => {
      const answered = asked.some(entry => entry.id === q.id);
      const Marker = q.interview === 'other' ? RotateCcw : Check;
      return <button type="button" key={q.id} data-question={q.id} aria-pressed={answered}
        aria-controls={answer}
        aria-current={current?.id === q.id ? 'true' : undefined}
        onClick={() => { if (!answered) engine.askPatient(q.id); setReading(q.id); }}>
        <span className="interview-marker" aria-hidden="true">
          {index + 1}{answered && <Marker size={14} strokeWidth={3}/>}
        </span>
        <span>{q.title}</span>
        <ChevronRight className="interview-next" size={16} aria-hidden="true"/>
      </button>;
    })}</div>
    <p id={cue} className="interview-scroll-cue" hidden={!moreBelow}><ChevronDown size={14} aria-hidden="true"/>เลื่อนลงเพื่อดูคำถามเพิ่มเติม</p>
    {count === total && <button type="button" className="primary" data-interview-finish onClick={finishInterview}>เริ่มประเมิน <ArrowRight size={19} aria-hidden="true"/></button>}
  </section>;
}

function Reply({second,text,relevant,question,cost}:{second:boolean;text?:string;relevant:boolean;question:number;cost:number}) {
  const {paused} = React.useContext(Playback);
  const [count,setCount]=useState(0);
  const speakerId=React.useId();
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
  return <div className="vn-patient" data-talking={typing}>
    <div className="interview-portrait" aria-hidden="true"><PatientBadge second={second}/></div>
    <div className="interview-speech">
      <div id={speakerId} className="interview-speaker">
        <b className="speaker">{second?'ผู้ป่วยชาย · 68 ปี':'ผู้ป่วยหญิง · 65 ปี'}</b>
        {text && <span>ตอบข้อ {question}</span>}
      </div>
      <button type="button" className="interview-reply" onClick={()=>setCount(full.length)}
        aria-label={full} aria-describedby={speakerId}>
        {/* Reserve the complete reply so the questions stay still as it types. */}
        <span className="interview-line" aria-hidden="true" data-line={full}>
          <span>{typing ? glyphs.slice(0,count).join('') : full}</span>
        </span>
      </button>
    </div>
    {!text && cost > 0 && <small><NotebookPen size={15} aria-hidden="true"/><span>คำถามที่ไม่ตรงกับอาการหลัก หักข้อละ {cost} คะแนน</span></small>}
    {text && <small data-penalty={!relevant && cost > 0 || undefined}>
      <NotebookPen size={15} aria-hidden="true"/>
      <span>{relevant?'บันทึกลงแฟ้มแล้ว':`ยังไม่ตรงกับอาการหลัก${cost ? ` · −${cost} คะแนน` : ' ลองถามเรื่องอื่น'}`}</span>
      {typing && <span className="interview-skip">แตะเพื่ออ่านทันที</span>}
    </small>}
  </div>;
}
