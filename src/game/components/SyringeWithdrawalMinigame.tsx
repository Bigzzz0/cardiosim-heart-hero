import { isPhone } from '../screen';
import React, { useEffect, useRef, useState } from 'react';
import { Check, ChevronsLeftRight, Droplets, Minus, Plus, Syringe } from 'lucide-react';
import { reducedMotion } from '../../course/preferences';
import { burst } from '../../course/effects';
import { playOnce } from '../../course/feedback';
import { BUBBLES, dropsOut, PUSH, pushStars } from '../ampoule';
import { playCue } from '../systems/sfx';
import { useHold } from '../useHold';
import { Ampoule, SyringeArt } from './MedicationArt';
import { AmpouleOpening } from './AmpouleOpening';
import { DOSE, DoseSyringe } from './DoseSyringe';
import { HandsOnNext, HandsOnStars } from './HandsOnResult';
import './dose-syringe.css';
import { amountAtPosition, amountForKey, scaleAmount } from './volumeScale';
import type { SyringeInteraction, ActivityStepProgress } from '../types';

interface SyringeWithdrawalMinigameProps {
  stepId: string;
  equipmentLabel: string;
  interaction: SyringeInteraction;
  progress?: ActivityStepProgress;
  confirmed: boolean;
  onStartDrag: (stepId: string, event: React.PointerEvent<HTMLButtonElement>) => void;
  onPlaceTool: (stepId: string, targetId: string) => void;
  onSetAmount: (stepId: string, amount: number) => void;
  onComplete: (stepId: string) => void;
}

const endings = {
  1: { title: 'ไล่อากาศหมดแล้ว', text: 'กดเลยไปหน่อย ยาหยดไปหลายหยด ลองปล่อยเร็วขึ้นได้' },
  2: { title: 'อากาศออกหมด!', text: 'เกือบเป๊ะ ปล่อยทันทีที่เห็นหยดแรกจะได้ 3 ดาว' },
  3: { title: 'เป๊ะ! ยายังครบ', text: 'หยุดได้ที่หยดแรกพอดี ไม่มีฟองเหลือ' },
} as const;

export function SyringeWithdrawalMinigame({ stepId, equipmentLabel, interaction, progress, confirmed, onStartDrag, onPlaceTool, onSetAmount, onComplete }: SyringeWithdrawalMinigameProps) {
  const minigameRef = useRef<HTMLDivElement>(null);
  const placed = progress?.toolPlaced ?? false;
  const amount = progress?.amount ?? 0;
  // A saved round that already reached the needle has passed the opening.
  const [opened, setOpened] = useState(placed);
  const [airLeft, setAirLeft] = useState<number | null>(null);
  const [tapped, setTapped] = useState(false);
  const [pushed, setPushed] = useState(0);
  const [stars, setStars] = useState<0 | 1 | 2 | 3>(0);
  const [settled, setSettled] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const [round, setRound] = useState(0);
  const pushBase = useRef(0), easing = useRef(0), byKeys = useRef(false);
  const stage = useRef<HTMLDivElement>(null), rig = useRef<HTMLDivElement>(null);
  const barrel = useRef<HTMLButtonElement>(null);
  const focusBarrel = useRef(false);
  const focusToken = useRef(false);
  const expelling = airLeft !== null;
  const pull = useRef<{id:number;x:number;amount:number;width:number;grip:HTMLButtonElement;rollback:()=>void} | null>(null);
  const ratio = Math.min(1,amount / interaction.scaleMax);
  const adjust = (value:number) => {
    const next = scaleAmount(value,interaction.scaleMax);
    if (next !== amount) playCue('tick',{step:Math.round(next*3)});
    onSetAmount(stepId,next);
  };
  const gripRef = useRef<HTMLButtonElement>(null);
  const focusGrip = useRef(false);
  // Placement removes the token; +/- can disable themselves at a limit.
  // On a successful confirmation this bench unmounts and the station handles focus.
  React.useLayoutEffect(() => {
    if (focusGrip.current) gripRef.current?.focus();
    focusGrip.current = false;
  });
  const place = (event: React.MouseEvent<HTMLButtonElement>) => {
    focusGrip.current = !placed && event.detail === 0;
    onPlaceTool(stepId, interaction.targetId);
  };
  const nudge = (event: React.MouseEvent<HTMLButtonElement>, delta: number) => {
    if (pull.current) return;
    const next = scaleAmount(amount + delta, interaction.scaleMax);
    focusGrip.current = event.detail === 0 && (next === 0 || next === interaction.scaleMax);
    adjust(next);
  };
  const confirm = (event: React.MouseEvent<HTMLButtonElement>) => {
    if (pull.current) return;
    // The right volume still has air in it; any other goes to the engine to be corrected.
    if (Math.abs(amount - interaction.targetAmount) <= interaction.accuracyWindow) {
      focusBarrel.current = event.detail === 0;
      playCue('whoosh');
      setAirLeft(BUBBLES.length);
      return;
    }
    focusGrip.current = event.detail === 0;
    onComplete(stepId);
  };
  const ready = airLeft === 0 && !stars;
  const tapBarrel = () => {
    if (!airLeft) return;
    playCue('bubble', { step: BUBBLES.length - airLeft });
    if (navigator.vibrate) navigator.vibrate(12);
    setAirLeft(airLeft - 1);
    setTapped(true);
    // The flick is felt through the whole barrel.
    playOnce(rig.current, [{ transform: 'none' }, { transform: 'translateY(7px) rotate(1.2deg)', offset: .3 }, { transform: 'translateY(-3px) rotate(-.6deg)', offset: .65 }, { transform: 'none' }], 240);
  };
  /** The needle tip on screen; the picture is tilted, so ask the browser rather than the drawing. */
  const splash = (count: number) => {
    const box = stage.current?.querySelector('.dose-drop')?.getBoundingClientRect();
    if (box?.width) burst({ x: box.left + box.width / 2, y: box.top + box.height / 2 }, 'spark', { count, spread: 42, lift: 12 });
  };
  const pushTo = (seconds: number) => {
    if (dropsOut(seconds) > dropsOut(pushed)) { playCue('drip', { step: dropsOut(seconds) }); if (navigator.vibrate) navigator.vibrate(18); }
    else if (seconds < PUSH.air && Math.floor(seconds * 9) > Math.floor(pushed * 9)) playCue('bubble', { step: Math.floor(seconds * 9) });
    setPushed(seconds);
  };
  const letGo = (seconds: number, assisted = false) => {
    const won = pushStars(seconds);
    pushBase.current = Math.min(seconds, PUSH.air);
    if (!won) return;
    setPushed(seconds);
    setStars(assisted ? 2 : won);
    splash(won === 3 ? 10 : 5);
  };
  const easeOut = () => {
    // One tap pushes the air out by itself and stops at the first drop.
    if (easing.current) return;
    let before = performance.now(), at = pushBase.current;
    const step = (time: number) => {
      at = reducedMotion() ? PUSH.air : Math.min(PUSH.air, at + Math.max(0, time - before) / 1000 * 1.5);
      before = time;
      setPushed(at);
      if (at < PUSH.air) { easing.current = window.requestAnimationFrame(step); return; }
      easing.current = 0;
      playCue('drip');
      letGo(PUSH.air, true);
    };
    easing.current = window.requestAnimationFrame(step);
  };
  useEffect(() => () => window.cancelAnimationFrame(easing.current), []);
  const push = useHold({
    disabled: !ready,
    onHold: seconds => { if (easing.current) return; const total = pushBase.current + seconds; pushTo(total); return total >= PUSH.end; },
    onRelease: (seconds, cancelled) => {
      if (easing.current) return;
      if (!cancelled) { letGo(pushBase.current + seconds); return; }
      // Taken away, not let go: keep the air that left and wait just short of the drop.
      pushBase.current = Math.min(pushBase.current + seconds, PUSH.air - .1);
      setPushed(pushBase.current);
    },
    onTap: key => { byKeys.current = key; easeOut(); },
  });
  useEffect(() => {
    if (!stars) { setSettled(false); return; }
    const timer = window.setTimeout(() => setSettled(true), 420);
    return () => window.clearTimeout(timer);
  }, [stars]);
  const retryAir = () => {
    focusBarrel.current = byKeys.current;
    pushBase.current = 0;
    setPushed(0); setStars(0); setTapped(false); setRound(round + 1); setAirLeft(BUBBLES.length);
  };
  const complete = useRef(onComplete);
  complete.current = onComplete;
  useEffect(() => {
    if (!leaving) return;
    // A paused game refuses the step, so it is offered again until this bench is replaced.
    let timer = window.setTimeout(function finish() {
      complete.current(stepId);
      timer = window.setTimeout(finish, 400);
    });
    return () => window.clearTimeout(timer);
  }, [leaving, stepId]);
  React.useLayoutEffect(() => {
    if (focusBarrel.current) barrel.current?.focus();
    if (focusToken.current && opened) minigameRef.current?.querySelector<HTMLButtonElement>('.syringe-tool-token')?.focus();
    focusBarrel.current = focusToken.current = false;
  }, [expelling, opened, round]);
  const tapStart=useRef<{x:number;y:number}|null>(null);
  const beginTap=(event:React.PointerEvent<HTMLDivElement>)=>{
    tapStart.current=event.target===event.currentTarget && !pull.current && event.button===0
      ? {x:event.clientX, y:event.clientY} : null;
  };
  const tapScale = (event: React.MouseEvent<HTMLDivElement>) => {
    // After Esc a grip drag can dispatch a trailing click on the rail itself.
    const start=tapStart.current;
    tapStart.current=null;
    if (confirmed || pull.current || !start || event.target!==event.currentTarget) return;
    if (Math.hypot(event.clientX-start.x,event.clientY-start.y)>8) return;
    const bounds = event.currentTarget.getBoundingClientRect();
    const next = amountAtPosition(event.clientX-bounds.left,bounds.width,interaction.scaleMax);
    if (next === null) return;
    adjust(next);
    gripRef.current?.focus({preventScroll: true});
  };
  const finishPull = React.useCallback((pointerId:number, rollback:boolean) => {
    const start = pull.current;
    if (!start || start.id !== pointerId) return;
    // Clear first: releasing capture can also dispatch lostpointercapture.
    pull.current = null;
    if (rollback) start.rollback();
    if (start.grip.hasPointerCapture(pointerId)) start.grip.releasePointerCapture(pointerId);
  }, []);
  useEffect(() => {
    const cancel = () => { if (pull.current) finishPull(pull.current.id,true); };
    window.addEventListener('blur',cancel);
    return () => window.removeEventListener('blur',cancel);
  }, [finishPull]);
  const keyAdjust = (event:React.KeyboardEvent<HTMLButtonElement>) => {
    if (event.key === 'Escape' && pull.current) {
      event.preventDefault();
      event.stopPropagation();
      finishPull(pull.current.id,true);
      return;
    }
    if (confirmed || pull.current || event.metaKey || event.ctrlKey || event.altKey) return;
    const next = amountForKey(event.key,amount,interaction.scaleMax);
    if (next === null) return;
    event.preventDefault();
    adjust(next);
  };
  const beginPull = (event:React.PointerEvent<HTMLButtonElement>) => {
    if (event.button !== 0 || confirmed || pull.current) return;
    event.preventDefault(); event.stopPropagation();
    const width = event.currentTarget.closest('[data-syringe-track]')?.getBoundingClientRect().width;
    if (!width) return;
    event.currentTarget.focus({preventScroll:true});
    pull.current = {id:event.pointerId, x:event.clientX, amount, width, grip:event.currentTarget, rollback:()=>adjust(amount)};
    event.currentTarget.setPointerCapture(event.pointerId);
  };
  const movePull = (event:React.PointerEvent<HTMLButtonElement>) => {
    const start = pull.current;
    if (!start || start.id !== event.pointerId) return;
    event.stopPropagation(); adjust(start.amount+(event.clientX-start.x)/start.width*interaction.scaleMax);
  };
  const numbers = Array.from({ length: Math.floor(interaction.scaleMax) + 1 }, (_, index) => index);
  useEffect(() => {
    if (!isPhone() && window.innerHeight > 450) return;
    const element = minigameRef.current;
    if (!element) return;
    const bounds = element.getBoundingClientRect();
    if (bounds.bottom > window.innerHeight - 68 || bounds.top < 70) {
      element.scrollIntoView({ block: 'nearest', behavior: 'auto' });
    }
  }, [stepId, placed, opened, expelling]);

  const heading = stars ? endings[stars].title : ready ? 'ดันอากาศออก' : expelling ? 'ไล่ฟองอากาศ' : opened ? 'ดูดยาตาม Order' : 'เปิดแอมพูล';
  const advice = stars ? endings[stars].text
    : ready ? (pushed >= PUSH.air ? 'หยดแรกออกแล้ว ปล่อยเลย!' : pushed ? 'ยังมีอากาศเหลือ กดค้างต่อ' : 'กดค้างให้อากาศออก แล้วปล่อยเมื่อเห็นยาหยดแรก')
    : expelling ? `แตะกระบอกยาให้ฟองลอยขึ้น เหลือ ${airLeft} ฟอง`
    : placed ? `ลากลูกสูบให้ได้ ${interaction.targetAmount.toFixed(1)} ${interaction.unit} ตาม Order` : opened ? 'ลาก Syringe ไปแตะแอมพูล' : 'เช็ดคอแอมพูลให้สะอาด แล้วหักส่วนบนออก';
  const percent = (value: number, of: number) => `${value / of * 100}%`;
  const barrelBox = { left: percent(DOSE.barrel, DOSE.width), width: percent(DOSE.scale, DOSE.width), top: percent(DOSE.top, DOSE.height), height: percent(DOSE.bottom - DOSE.top, DOSE.height) };
  return <div ref={minigameRef} className={`syringe-minigame ${placed ? 'is-placed' : ''}`} data-syringe-step={stepId} data-syringe-phase={stars ? 'done' : ready ? 'push' : expelling ? 'tap' : placed ? 'draw' : opened ? 'place' : 'open'}>
    {(opened || placed) && <div className="syringe-game-instruction"><span className="syringe-game-icon"><Syringe size={19}/></span><span role="status"><b>{heading}</b><small>{advice}</small></span></div>}
    {!opened ? <AmpouleOpening disabled={confirmed} onOpened={keyboard => { focusToken.current = keyboard; setOpened(true); }}/> : !placed ? <div className="syringe-workbench">
      <button type="button" className="ampoule-drop-target" data-syringe-ampoule-target={interaction.targetId} onClick={place} disabled={confirmed} aria-label="วาง syringe ที่ ampoule">
        <Ampoule className="ampoule-svg-art" open/>
        <small>แอมพูลยา</small>
      </button>
      <button type="button" className="syringe-tool-token" onPointerDown={event => onStartDrag(stepId, event)} onClick={place} disabled={confirmed} aria-label="ลาก syringe ไปแตะ ampoule หรือแตะเพื่อวาง">
        <SyringeArt className="supplied-syringe-token"/>
        <b>{equipmentLabel}</b><small>กดค้างลากไปแตะแอมพูล</small>
      </button>
    </div> : <>
      <div ref={stage} className="dose-stage">
        <div className="dose-rig" data-tilted={expelling || undefined} aria-label="กระบอกฉีดยาสำหรับดึงยา" role="group">
          <div ref={rig} className="dose-shake">
            <DoseSyringe key={round} ratio={ratio} scaleMax={interaction.scaleMax} clearing={expelling} loose={BUBBLES.length - (airLeft ?? BUBBLES.length)} pushed={pushed}/>
          </div>
          {!expelling && <div className="dose-track" data-syringe-track="true" style={barrelBox} onPointerDownCapture={beginTap} onClick={tapScale}>
            <button ref={gripRef} type="button" role="slider" className="dose-grip" data-syringe-plunger="true" aria-label="ปรับปริมาณยาใน syringe" aria-valuemin={0} aria-valuemax={interaction.scaleMax} aria-valuenow={amount} aria-valuetext={`${amount.toFixed(1)} ${interaction.unit}`} style={{left:`${ratio*100}%`}} onPointerDown={beginPull} onPointerMove={movePull} onPointerUp={event=>finishPull(event.pointerId,false)}
              onPointerCancel={event=>finishPull(event.pointerId,true)}
              onLostPointerCapture={event=>finishPull(event.pointerId,true)} onKeyDown={keyAdjust}
              aria-keyshortcuts="ArrowLeft ArrowRight ArrowUp ArrowDown Home End PageUp PageDown Escape"
              title="ปุ่มลูกศรปรับทีละ 0.1 · Page Up / Page Down ปรับทีละ 1 · Esc ยกเลิกการลาก" disabled={confirmed}>
              <span className="dose-flag" aria-hidden="true"><b>{amount.toFixed(1)}</b> {interaction.unit}</span>
              <span className="dose-knob" aria-hidden="true"><ChevronsLeftRight size={19} strokeWidth={3}/></span>
            </button>
          </div>}
          <div className="syringe-scale dose-numbers" aria-hidden="true" style={{ left: barrelBox.left, width: barrelBox.width, top: `max(${percent(DOSE.bottom + 5, DOSE.height)}, 53.2% + 22.5px)` }}>{numbers.map(tick => <span key={tick} style={{ left: percent(tick, interaction.scaleMax) }}>{tick}</span>)}</div>
        </div>
        {expelling && !stars && <button ref={barrel} type="button" className="dose-touch" data-syringe-barrel
          aria-label={ready ? 'กดค้างเพื่อดันอากาศออก แตะครั้งเดียวเพื่อให้ดันเอง' : `แตะกระบอกยาไล่ฟองอากาศ เหลือ ${airLeft} ฟอง`}
          {...(ready ? push.handlers : { onClick: (event: React.MouseEvent) => { byKeys.current = event.detail === 0; tapBarrel(); } })}>
          {!ready && !tapped && <svg className="dose-finger" viewBox="0 0 48 56" aria-hidden="true"><path d="M18 30V10a6 6 0 0 1 12 0v16l9 3q6 2 5 9l-2 8q-2 7-9 7H24q-6 0-9-5L7 36q-2-5 3-6 4-1 8 4Z" fill="#fff" stroke="#22496b" strokeWidth="3.6" strokeLinejoin="round"/></svg>}
        </button>}
        {settled && stars > 0 && <HandsOnStars key={round} game="mini:bubble" stars={stars} title={endings[stars as 1 | 2 | 3].title}/>}
      </div>
      <div className="syringe-readout" aria-live="polite">
        <span className="syringe-volume"><Droplets size={17}/><b>{amount.toFixed(1)}</b><small>{interaction.unit}</small></span>
        <span className="syringe-volume-status">{expelling ? 'ปริมาณยาถูกต้องแล้ว' : 'ได้ตาม Order แล้วกดยืนยัน'}</span>
        {!expelling ? <>
          <div className="syringe-adjust"><button type="button" aria-label="ลดปริมาณยา 0.1 mL" onClick={event => nudge(event, -0.1)} disabled={confirmed||amount<=0}><Minus size={18}/></button><span>ทีละ 0.1 {interaction.unit}</span><button type="button" aria-label="เพิ่มปริมาณยา 0.1 mL" onClick={event => nudge(event, 0.1)} disabled={confirmed||amount>=interaction.scaleMax}><Plus size={18}/></button></div>
          <button type="button" className="syringe-confirm" onClick={confirm} disabled={confirmed}><Check size={16}/> ยืนยันปริมาณยา</button>
        </> : stars ? <HandsOnNext stars={stars} next="ไปต่อ" focus={byKeys.current} onNext={() => setLeaving(true)} onRetry={retryAir}/>
          : ready ? <button type="button" className="hands-on-button is-main" data-syringe-push data-holding={push.holding || undefined} {...push.handlers}>{pushed >= PUSH.air ? 'ปล่อยเลย!' : 'กดค้างดันอากาศออก'}</button>
          : <button type="button" className="hands-on-button is-main" data-syringe-tap onClick={event => { byKeys.current = event.detail === 0; focusBarrel.current = false; tapBarrel(); }}>แตะไล่ฟอง</button>}
      </div>
    </>}
  </div>;
}
