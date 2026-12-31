import {nextWorksheetEntry,worksheetKeyHints} from './worksheetKeys';
import React from 'react';
import { Check, ChevronDown, Undo2, X } from 'lucide-react';
import type { ActivityConfig, Decision } from '../types';
import { ActivityFields } from './ActivityFields';
import { MissingDataCard } from './MissingDataCard';

import { FluidArt, fluidKind } from './FluidArt';
import { JugArt, TrendArt } from './JugArt';
import {focusPlayGrid} from './playNavigation';
import { IOCalculationContext, ioStages, itemMl, jugScale, labelParts, openSum, type IOStageId } from './ioCalculation';
import { isPhone } from '../screen';
import { playCue } from '../systems/sfx';
import { calculationNumber } from '../systems/ScoreSystem';
import { flushSync } from 'react-dom';

// A number input may silently discard unfamiliar characters (even the minus
// sign). Accept one well-formed measurement, not whatever digits remain.
function clipboardMl(text: string) {
  const value = text.trim()
    .replace(/[๐-๙]/g, digit => String(digit.charCodeAt(0) - 0x0E50))
    .replace(/^−/, '-')
    .replace(/\s*mL$/i, '');
  if (!/^[+-]?(?:(?:\d+|\d{1,3}(?:,\d{3})+)(?:\.\d+)?|\.\d+)(?:e[+-]?\d+)?$/i.test(value)) return null;
  const canonical = value.replace(/,/g, '').replace(/^\+/, '');
  return Number.isFinite(Number(canonical)) ? canonical : null;
}

const onResize = (changed: () => void) => {
  window.addEventListener('resize', changed);
  return () => window.removeEventListener('resize', changed);
};

const stageTitles: Record<IOStageId, string> = {
  sort: 'เทน้ำลงเหยือก', sum: 'รวมยอดน้ำ', trend: 'สมดุลเป็นบวกหรือลบ', care: 'เลือกการดูแล 4 ข้อ',
};

/** "IV · 300 mL" keeps its full text; the name and the amount get their own look. */
function CardLabel({ label }: { label: string }) {
  const [name, amount] = labelParts(label);
  return amount ? <><i>{name}</i><s> · </s><strong>{amount}</strong></> : <>{label}</>;
}

/** A jug fills when a card lands in it: a stream, a splash and rising bubbles. */
function usePour(placements: Readonly<Record<string, string>>) {
  const before = React.useRef(placements);
  const [pour, setPour] = React.useState<{ count: number; zone: string; item: string } | null>(null);
  React.useEffect(() => {
    const item = Object.keys(placements).find(id => placements[id] !== before.current[id]);
    before.current = placements;
    if (item) setPour(last => ({ count: (last?.count ?? 0) + 1, zone: placements[item], item }));
  }, [placements]);
  React.useEffect(() => {
    if (!pour) return;
    playCue('water');
    const settled = window.setTimeout(() => playCue('bubble'), 620);
    return () => window.clearTimeout(settled);
  }, [pour]);
  return pour;
}

interface IOBalanceBoardProps {
  activity: ActivityConfig;
  decision?: Decision;
  decisions: readonly string[];
  placements: Readonly<Record<string, string>>;
  selectedItemId: string | null;
  responses: Readonly<Record<string, string>>;
  confirmed: boolean;
  onSetResponse: (id: string, value: string) => void;
  onChoose: (id: string) => void;
  onAcknowledgeMissing: () => void;
  onStartItemDrag: (id: string, event: React.PointerEvent<HTMLButtonElement>) => void;
  onSelectItem: (id: string | null) => boolean;
  onPlaceItem: (id: string, zoneId: string) => void;
}

export function IOBalanceBoard({ activity, decision, decisions, placements, selectedItemId, responses, confirmed, onSetResponse, onChoose, onAcknowledgeMissing, onStartItemDrag, onSelectItem, onPlaceItem }: IOBalanceBoardProps) {
  const engine = React.useContext(IOCalculationContext);
  const reflection = engine?.usesReflectionCalculation === true;
  const attempt = reflection ? engine?.calculationAttempt : undefined;
  const items = activity.items ?? [];
  const fieldsActivity: ActivityConfig = {
    ...activity, fields: activity.fields?.map(field => {
      if (!reflection && field.id === 'balance-total') return { ...field, label: 'สมดุลสุทธิ (Intake − Output)', placeholder: 'คำนวณ Intake − Output', ...(activity.calculation?.direction === 'negative' ? { assessmentMode: 'record-only' as const } : {}) };
      const placeholder = field.id === 'intake-total' ? openSum(items, placements, 'intake')
        : field.id === 'output-total' ? openSum(items, placements, 'output')
        : field.id === 'balance-total' ? 'มาก − น้อย = ?' : field.placeholder;
      // The unit stands beside the number, so the label does not repeat it.
      return { ...field, label: field.label.replace(/\s*·\s*mL$/i, ''), placeholder };
    }),
  };
  const [pasteIssue, setPasteIssue] = React.useState<string | null>(null);
  const onPasteAmount = (event: React.ClipboardEvent<HTMLDivElement>) => {
    const input = event.target;
    if (confirmed || !(input instanceof HTMLInputElement) || input.type !== 'number' || input.disabled) return;
    // ActivityFields renders one input/select per configured field, in order.
    const grid = input.closest('.activity-fields-grid');
    if (!grid) return;
    const field = activity.fields?.[Array.from(grid.querySelectorAll('input,select')).indexOf(input)];
    const text = event.clipboardData.getData('text/plain');
    if (field?.type !== 'number' || !text.trim()) return;
    const value = clipboardMl(text);
    if (value === null) {
      event.preventDefault();
      setPasteIssue(field.label);
      return;
    }
    setPasteIssue(null);
    if (value === text) return; // Preserve native selection/undo for ordinary digits.
    event.preventDefault();
    onSetResponse(field.id, value);
  };
  const care=responses.care ?? '';
  const careGroup=React.useRef<HTMLFieldSetElement>(null);
  const [careHistory,setCareHistory]=React.useState<{before:string; index:number}[]>([]);
  const updateCare=(value:string,index:number)=>{
    if(confirmed || care===value) return;
    setCareHistory(history=>[...history.slice(-11),{before:care,index}]);
    onSetResponse('care',value);
  };
  const undoCare=(event:React.MouseEvent<HTMLButtonElement>)=>{
    const edit=careHistory[careHistory.length-1];
    if(confirmed || !edit) return;
    // Keep Undo focused while more edits remain. Before the final Undo disables
    // itself, give keyboard/assistive activation back to the choice just edited.
    if(event.detail===0 && careHistory.length===1) {
      careGroup.current?.querySelectorAll('button')[edit.index]?.focus();
    }
    onSetResponse('care',edit.before);
    setCareHistory(history=>history.slice(0,-1));
  };
  const board=React.useRef<HTMLElement>(null);
  // React reuses the medication screen's scroller for this sheet, along with its scroll position.
  React.useLayoutEffect(()=>{
    const scroller=board.current?.closest('.in-room-activity-surface');
    if(scroller) scroller.scrollTop=0;
  },[]);
  // A phone keyboard shortens the screen: bring the box being typed in back into the sheet.
  React.useEffect(()=>{
    let frame=0;
    const keep=()=>{
      cancelAnimationFrame(frame);
      frame=requestAnimationFrame(()=>{
        const input=document.activeElement;
        if(!(input instanceof HTMLInputElement) || !board.current?.contains(input)) return;
        const scroller=input.closest('.in-room-activity-surface');
        if(!scroller) return;
        const box=(input.closest('.activity-field') ?? input).getBoundingClientRect(), view=scroller.getBoundingClientRect();
        scroller.scrollTop+=(box.top+box.bottom-view.top-view.bottom)/2;
      });
    };
    window.addEventListener('resize',keep);
    return ()=>{window.removeEventListener('resize',keep);cancelAnimationFrame(frame);};
  },[]);
  // A result that has just arrived is brought into view; a restored one stays where the sheet opens.
  const result=confirmed ? 'confirmed' : attempt ? 'attempt' : '';
  const seenResult=React.useRef(result);
  React.useEffect(()=>{
    if(seenResult.current===result) return;
    seenResult.current=result;
    if(!result) return;
    const checks=board.current?.querySelectorAll(result==='confirmed' ? '.fluid-check:not([data-correct])' : '.fluid-check[data-correct]');
    // After the footer and the nurse's answer have taken their room.
    const frame=requestAnimationFrame(()=>checks?.[0]?.scrollIntoView({block:'nearest'}));
    return ()=>cancelAnimationFrame(frame);
  },[result]);
  const [armed,setArmed]=React.useState(placements);
  // A successful drag may bypass onPlaceItem. Never keep a stale tap selection.
  const picked=confirmed || armed!==placements ? undefined : activity.items?.find(item=>item.id===selectedItemId);
  const selectItem=(event:React.MouseEvent<HTMLButtonElement>,id:string)=>{
    const next=picked?.id===id ? null : id;
    if(!onSelectItem(next)) return;
    setArmed(placements);
    if(next && event.detail===0) board.current?.querySelector<HTMLButtonElement>('[data-activity-zone]')?.focus();
  };
  const cancelItem=(event:React.KeyboardEvent<HTMLDivElement>)=>{
    if(event.key!=='Escape' || !picked || !onSelectItem(null)) return;
    event.preventDefault();
    event.stopPropagation();
    const tokens=Array.from(board.current?.querySelectorAll<HTMLButtonElement>('[data-activity-item]') ?? []);
    tokens.find(button=>button.dataset.activityItem===picked.id)?.focus();
  };
  const placeItem=(event:React.MouseEvent<HTMLButtonElement>,zone:string)=>{
    if(!picked) return;
    if(event.detail!==0) { onPlaceItem(picked.id,zone); return; }
    // The last card opens the next part of the sheet, which must be there to take the focus.
    flushSync(()=>onPlaceItem(picked.id,zone));
    const next=Array.from(board.current?.querySelectorAll<HTMLButtonElement>('.io-item-token:not(.placed)') ?? [])
      .find(button=>button.dataset.activityItem!==picked.id);
    (next ?? board.current?.querySelector<HTMLElement>('.activity-field input, .activity-field select'))?.focus();
  };
  const pour = usePour(placements);
  const phone = React.useSyncExternalStore(onResize, () => isPhone());
  const [turned, setTurned] = React.useState<Partial<Record<IOStageId, boolean>>>({});
  if (activity.dataStatus === 'missing' && activity.allowMissingDataAcknowledgement) return <MissingDataCard activity={activity} acknowledged={responses['missing-data-ack'] === 'recorded'} onAcknowledge={onAcknowledgeMissing}/>;
  const sumZoneMl = (zoneId: string) => items.reduce((total, item) => placements[item.id] === zoneId ? total + itemMl(item) : total, 0);
  const intake = sumZoneMl('intake'), output = sumZoneMl('output');
  // Keep a fixed scale while sorting. Adding to one glass must not drain the other.
  const scale = jugScale(items);
  const net = intake-output;
  const placedCount = items.filter(item => placements[item.id] !== undefined).length;
  // What the checked sums got wrong: a part that is filled in is not the same as one that is right.
  const expected = activity.calculation?.expectedResponses ?? {};
  const wrongFields = attempt && !attempt.correct
    ? Object.entries(expected).filter(([id, value]) => calculationNumber(attempt.responses[id]) !== Number(value)) : [];
  const wrongStages: Partial<Record<IOStageId, boolean>> = attempt && !attempt.correct ? {
    sort: items.some(item => placements[item.id] !== undefined && placements[item.id] !== item.zoneId),
    sum: wrongFields.length > 0,
    trend: attempt.direction !== activity.calculation?.direction,
  } : {};
  const marks = Object.fromEntries(wrongFields.map(([id, value]) => [id, `ที่ถูก ${Number(value).toLocaleString('en-US')}`]));
  const stages = ioStages(activity, placements, responses, decisions.length > 0);

  // On phones the parts open one after another. The part being played stays open.
  const stage = (id: IOStageId, note: React.ReactNode, children: React.ReactNode) => {
    const index = stages.findIndex(item => item.id === id);
    if (index < 0) return null;
    const { done, current, reached } = stages[index];
    const folds = phone && !current && !confirmed;
    const open = !folds || (turned[id] ?? reached);
    const wrong = done && wrongStages[id];
    const title = <><i className="iob-number" aria-hidden="true">{wrong ? <X size={17} strokeWidth={4}/> : done ? <Check size={17} strokeWidth={4}/> : index + 1}</i><b>{stageTitles[id]}{wrong && <span className="bedside-sr"> ยังไม่ถูก</span>}</b></>;
    return <section className="iob-stage" data-io-stage={id} data-state={wrong ? 'wrong' : done ? 'done' : current ? 'now' : 'later'}>
      <div className="iob-stage-head">
        {folds ? <button type="button" className="iob-stage-title" aria-expanded={open} aria-controls={`io-stage-${id}`} onClick={() => setTurned(all => ({ ...all, [id]: !open }))}>
          {title}<ChevronDown className="iob-chevron" size={22} strokeWidth={3} aria-hidden="true"/>
        </button> : <span className="iob-stage-title">{title}</span>}
        {open && note}
      </div>
      <div className="iob-stage-body" id={`io-stage-${id}`} hidden={!open}>{children}</div>
    </section>;
  };

  return <section ref={board} className="activity-card io-balance-board">
    <header className="iob-band activity-surface-instruction">
      <JugArt className="iob-band-art" kind="in" level={.56}/>
      <b>{(engine?.mission.current.title ?? activity.title).replace(/\n/g, ' ')}</b>
      <span className="iob-steps" aria-hidden="true">{stages.map(({ id, done, current }, index) =>
        <i key={id} data-state={done && wrongStages[id] ? 'wrong' : done ? 'done' : current ? 'now' : 'later'}>{done && wrongStages[id] ? <X size={16} strokeWidth={4}/> : done ? <Check size={16} strokeWidth={4}/> : index + 1}</i>)}</span>
    </header>
    {stage('sort', items.length > 0 && <span className="io-placement-count" role="status">วางแล้ว {placedCount}/{items.length}</span>, <>
      <div className="iob-tray" role="group" aria-label="รายการจากบันทึกเวร" onKeyDown={cancelItem}>
        <div className="iob-cards" onKeyDown={event=>focusPlayGrid(event,'.io-item-token')}>{items.map(item => {
          const placed = activity.zones?.find(zone=>zone.id===placements[item.id]);
          return <button key={item.id} type="button" data-activity-item={item.id} data-in-zone={placed?.id} className={`io-item-token ${picked?.id === item.id ? 'selected' : ''} ${placed ? 'placed' : ''}`} onPointerDown={event => onStartItemDrag(item.id,event)} onClick={event=>selectItem(event,item.id)} disabled={confirmed}
            aria-pressed={picked?.id===item.id} aria-label={`${item.label} · ${placed ? 'อยู่ช่อง '+placed.label : 'ยังไม่ได้วาง'} · เลือกเพื่อจัดวาง`}>
            <FluidArt className="io-token-art" kind={fluidKind(item)} />
            {placed && <small>{labelParts(placed.label)[0]}</small>}
            <b><CardLabel label={item.label}/></b>
          </button>;
        })}</div>
        <small className="iob-tip" role="status">{picked ? <>เลือก {picked.label} แล้ว · แตะเหยือกที่จะเท<span className="bedside-sr"> หรือแตะการ์ดซ้ำ / กด Esc เพื่อยกเลิก</span></> : confirmed ? 'บันทึกรายการแล้ว' : placedCount ? 'แตะการ์ดที่เทแล้วเพื่อย้ายเหยือกได้' : 'ลากการ์ดไปเทลงเหยือก หรือแตะการ์ดแล้วแตะเหยือก'}</small>
      </div>
      <div className="iob-jugs" data-picking={!!picked} onKeyDown={event=>{cancelItem(event);if(!event.defaultPrevented) focusPlayGrid(event,'.io-zone');}}>{activity.zones?.map(zone => {
        const zoneItems = items.filter(item => placements[item.id] === zone.id);
        const side = zone.id === 'intake' ? 'in' : 'out';
        const [english, thai] = labelParts(zone.label);
        const poured = pour?.zone === zone.id ? pour : undefined;
        const pouredItem = poured && items.find(item => item.id === poured.item);
        return <button key={zone.id} type="button" data-activity-zone={zone.id} className={`io-zone iob-jug ${zoneItems.length ? 'has-items' : ''}`} data-side={side} onClick={event=>placeItem(event,zone.id)} disabled={confirmed}>
          <span className="io-zone-heading"><b>{thai || english}</b>{thai && <small>{english}</small>}</span>
          <span className="iob-glass" aria-hidden="true">
            <JugArt kind={side} level={(side === 'in' ? intake : output) / scale.max} scale={scale} pour={poured?.count}/>
            {pouredItem && <span className="iob-pour" key={poured!.count}><FluidArt kind={fluidKind(pouredItem)}/></span>}
          </span>
          {zoneItems.length ? <>
            <span className="io-compact-zone-count" aria-hidden="true">{zoneItems.length} รายการ</span>
            <span className="io-zone-items">{zoneItems.map(item => <span key={item.id} className="iob-poured" data-filed-item={item.id}>
              <FluidArt className="io-collected-art" kind={fluidKind(item)}/>
              <b><CardLabel label={item.label}/></b>
            </span>)}</span>
          </> : <small className="iob-empty">{picked ? 'แตะเพื่อเท' : 'วางที่นี่'}</small>}
        </button>;
      })}</div>
      {confirmed && <section className="fluid-check" data-side={net > 0 ? 'in' : 'out'} role="status">
        <b>น้ำที่เทลงเหยือก</b>
        <p>เข้า {intake.toLocaleString('en-US')} − ออก {output.toLocaleString('en-US')} = {net>0?'+':''}{net.toLocaleString('en-US')} mL</p>
        {activity.fields?.some(f=>f.id==='balance-total' && f.assessmentMode==='record-only') &&
         <small>ยอดที่คำนวณจากรายการต่างจากเฉลยในเอกสาร ช่องยอดสุทธิจึงใช้ฝึกเท่านั้น</small>}
      </section>}
    </>)}
    <div className="io-calculation-panel" ref={worksheetKeyHints} onKeyDown={nextWorksheetEntry} onPaste={onPasteAmount}>
      {stage('sum', null, <>
        {activity.notice && <p className="activity-notice">{engine && !reflection ? 'บันทึกผลแบบเดิม · กรอก Intake − Output พร้อมเครื่องหมาย' : activity.notice}</p>}
        <ActivityFields activity={fieldsActivity} responses={responses} confirmed={confirmed || !!attempt} marks={marks} onSetResponse={(id, value) => {
          setPasteIssue(null);
          onSetResponse(id, value);
        }}/>
        {pasteIssue && !confirmed && <small className="iob-paste-issue" role="status">
          วางตัวเลขไม่ได้ในช่อง “{pasteIssue}” · ใช้ตัวเลขจำนวนเดียว พร้อมหน่วย mL ได้
        </small>}
      </>)}
      {stage('trend', null, <>
        {decision && <div className="balance-options">{decision.options.map(option => <button key={option.id} type="button" aria-pressed={decisions.includes(option.id)} className={decisions.includes(option.id) ? 'chosen' : ''} onClick={() => onChoose(option.id)} disabled={confirmed || !!attempt}>
          <TrendArt kind={option.id === 'positive' ? 'positive' : 'negative'}/><b>{option.label}</b><small>{option.detail}</small>
        </button>)}</div>}
        {reflection && !attempt && <button type="button" className="io-check-calculation" disabled={!engine?.calculationReady || engine.paused} onClick={() => engine?.submitCalculation()}>ตรวจผลคำนวณ</button>}
        {attempt && <section className="fluid-check" data-correct={attempt.correct} role="status">
          <b>{attempt.correct ? 'คำนวณถูกต้อง' : 'ตรวจผลคำนวณแล้ว'}</b>
          <p>คำตอบที่ส่ง: {Object.values(attempt.responses).join(' / ')} mL · {decision?.options.find(option => option.id === attempt.direction)?.label ?? attempt.direction}</p>
          {/* The nurse's message carries the working while it is up; it is not said twice. */}
          {!attempt.correct && !engine?.feedback.text.includes(activity.calculation?.explanation ?? '') && <p>{activity.calculation?.explanation}</p>}
          <small>บันทึกคำตอบเดิมแล้ว · จัดรายการและเลือกการดูแลต่อได้</small>
        </section>}
      </>)}
      {stage('care', !confirmed && <button type="button" className="io-undo-care" aria-label="ย้อนการเลือกการดูแล"
        disabled={!careHistory.length} onClick={undoCare}>
        <Undo2 size={16} aria-hidden="true"/> ย้อน
      </button>, activity.careChoices && <fieldset ref={careGroup} className="io-care" onKeyDown={event=>focusPlayGrid(event,'button')}>
        <legend role="status"><span className="iob-pips" aria-hidden="true">{[1,2,3,4].map(pip => <i key={pip} data-on={pip <= care.length}/>)}</span>เลือกแล้ว {care.length}/4 · {confirmed ? 'บันทึกแล้ว' : care.length===4 ? 'แตะข้อที่เลือกเพื่อเปลี่ยน' : `เหลือ ${4-care.length} ข้อ`}</legend>
        {activity.careChoices.map((label,index) => {
          const key = String(index+1);
          const active = care.includes(key);
          return <button key={key} type="button" aria-pressed={active} disabled={confirmed || (!active && care.length===4)}
            onClick={() => updateCare(active ? care.replace(key,'') : (care+key).split('').sort().join(''),index)}>
            <i className="iob-tick" aria-hidden="true">{active && <Check size={16} strokeWidth={4}/>}</i><span>{label}</span>
          </button>;
        })}
      </fieldset>)}
    </div>
  </section>;
}
