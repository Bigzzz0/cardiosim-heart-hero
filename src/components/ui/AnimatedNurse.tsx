import { observeReducedMotion, reducedMotion } from '../../course/preferences';
import { useWholeFigure } from './useWholeFigure';
import React, { useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react';
import { ASSETS } from '../../constants/assets';
import { NurseCanvas } from '../../rig/NurseCanvas';
import { NurseGreeter, type NurseInput } from '../../rig/nurse';
import { useMeshArt, useMeshMotion } from '../../rig/useMeshArt';

interface AnimatedNurseProps {
  /** Increases wave & happy expression when user hovers/focuses START */
  excited?: boolean;
  /** Animates mouth lip-sync & subtle speech nod while VN dialogue types */
  speaking?: boolean;
  /** Horizontally mirrors the character so her greeting palm faces right */
  flip?: boolean;
  className?: string;
}

const RAD2DEG = 180 / Math.PI;
const clamp = (v: number, min: number, max: number) => Math.max(min, Math.min(max, v));
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const easeInOut = (t: number) => 0.5 - 0.5 * Math.cos(Math.PI * t);

/**
 * Watermark-free 2D layered skeletal rig assembled directly from the
 * `nurse_1` layered artwork & bone pivots (`scene.rml` / `track.luau`).
 */
const LayeredNurse: React.FC<AnimatedNurseProps> = ({
  excited = false,
  speaking = false,
  flip = false,
  className = '',
}) => {
  const prefersReduced = useSyncExternalStore(observeReducedMotion, reducedMotion, () => true);
  const svgRef = useRef<SVGSVGElement>(null);
  useWholeFigure(svgRef);

  // Back & torso rig refs
  const backHairGroupRef = useRef<SVGGElement>(null);
  const bowRef = useRef<SVGGElement>(null);
  const chestRef = useRef<SVGGElement>(null);
  const neckRef = useRef<SVGGElement>(null);
  const armRUpperRef = useRef<SVGGElement>(null);
  const armRSleeveRef = useRef<SVGGElement>(null);
  const badgeRef = useRef<SVGGElement>(null);
  const armLSleeveRef = useRef<SVGGElement>(null);
  const armLLowerRef = useRef<SVGGElement>(null);

  // Head & facial rig refs
  const headGroupRef = useRef<SVGGElement>(null);
  const capRef = useRef<SVGGElement>(null);
  const frontHairRef = useRef<SVGGElement>(null);
  const eyebrowLRef = useRef<SVGGElement>(null);
  const eyebrowRRef = useRef<SVGGElement>(null);
  const eyeWhiteLRef = useRef<SVGGElement>(null);
  const eyeWhiteRRef = useRef<SVGGElement>(null);
  const irisLRef = useRef<SVGGElement>(null);
  const irisRRef = useRef<SVGGElement>(null);
  const lashLRef = useRef<SVGGElement>(null);
  const lashRRef = useRef<SVGGElement>(null);
  const closedLashLRef = useRef<SVGGElement>(null);
  const closedLashRRef = useRef<SVGGElement>(null);
  const mouthWrapRef = useRef<SVGGElement>(null);
  const mouthClosedRef = useRef<SVGImageElement>(null);
  const mouthMidRef = useRef<SVGImageElement>(null);
  const mouthORef = useRef<SVGImageElement>(null);
  const mouthOpenRef = useRef<SVGImageElement>(null);

  // Foreground articulated right forearm + palm refs
  const armRForearmRef = useRef<SVGGElement>(null);
  const armRWristRef = useRef<SVGGElement>(null);

  const greetingTap = useRef(0);
  const excitedRef = useRef(excited);
  excitedRef.current = excited;
  const speakingRef = useRef(speaking);
  speakingRef.current = speaking;
  const flipRef = useRef(flip);
  flipRef.current = flip;

  // Normalized cursor target [-1..1] and smoothed rig pointer state
  const targetPtr = useRef({ x: -0.25, y: 0.05 });
  const smoothPtr = useRef({ x: -0.25, y: 0.05 });

  useEffect(() => {
    if (prefersReduced) return;
    const onPointerMove = (e: PointerEvent) => {
      const el = svgRef.current;
      if (!el) return;
      const rect = el.getBoundingClientRect();
      if (!rect.width || !rect.height) return;
      const cx = rect.left + rect.width * (flipRef.current ? 0.44 : 0.56);
      const cy = rect.top + rect.height * 0.34;
      const rawX = clamp((e.clientX - cx) / (window.innerWidth * 0.45), -1, 1);
      targetPtr.current.x = flipRef.current ? -rawX : rawX;
      targetPtr.current.y = clamp((e.clientY - cy) / (window.innerHeight * 0.45), -1, 1);
    };
    const onPointerLeave = () => {
      targetPtr.current.x = -0.22;
      targetPtr.current.y = 0.04;
    };

    window.addEventListener('pointermove', onPointerMove, { passive: true });
    document.addEventListener('mouseleave', onPointerLeave);
    return () => {
      window.removeEventListener('pointermove', onPointerMove);
      document.removeEventListener('mouseleave', onPointerLeave);
    };
  }, [prefersReduced]);

  useLayoutEffect(() => {
    const rig = svgRef.current;
    if (prefersReduced || !rig) return;

    let rafId = 0;
    let lastTime = 0;
    let elapsed = 0;
    let visible = typeof IntersectionObserver === 'undefined';
    let greetBlend = 0;
    let speakBlend = 0;
    let greetTime = Infinity;
    let speakTime = Infinity;
    let wasExcited = false;
    let wasSpeaking = false;
    let lastTap = greetingTap.current;
    let speakPhase = 0;

    const schedule = () => {
      if (!visible || document.hidden) {
        if (rafId) window.cancelAnimationFrame(rafId);
        rafId = 0;
        lastTime = 0;
      } else if (!rafId) {
        rafId = window.requestAnimationFrame(tick);
      }
    };

    const tick = (now: number) => {
      rafId = 0;
      if (!visible || document.hidden) return;
      const dt = lastTime ? Math.min(0.05, (now - lastTime) / 1000) : 0;
      lastTime = now;
      elapsed += dt;
      const t = elapsed;

      // A greeting or teaching nod is an accent on entry, not an endless loop under focus.
      const excitedNow = excitedRef.current;
      const speakingNow = speakingRef.current;
      if ((excitedNow && !wasExcited) || greetingTap.current !== lastTap) greetTime = 0;
      if (speakingNow && !wasSpeaking) speakTime = 0;
      wasExcited = excitedNow;
      wasSpeaking = speakingNow;
      lastTap = greetingTap.current;
      greetTime += dt;
      speakTime += dt;
      const waveProgress = Math.min(greetTime / 1.45, 1);
      const greetOscPhase = waveProgress * Math.PI * 3;
      const greeting = Math.sin(waveProgress * Math.PI) ** 2;
      greetBlend = lerp(greetBlend, greeting, 1 - Math.exp(-13 * dt));
      const teachingNod = Math.sin(Math.min(speakTime / 0.62, 1) * Math.PI) ** 2;
      speakBlend = lerp(speakBlend, speakingNow ? 1 : 0, 1 - Math.exp(-16.0 * dt));
      if (speakingNow) {
        speakPhase += 17.5 * dt;
      }

      const tgtX = excitedRef.current ? -0.68 : targetPtr.current.x;
      const tgtY = excitedRef.current ? 0.24 : targetPtr.current.y;

      const followRate = 1 - Math.exp(-5.5 * dt);
      smoothPtr.current.x = lerp(smoothPtr.current.x, tgtX, followRate);
      smoothPtr.current.y = lerp(smoothPtr.current.y, tgtY, followRate);

      const px = smoothPtr.current.x;
      const py = smoothPtr.current.y;

      // 1. Torso Chest breathing (continuous 3.0s loop + blended greeting perk)
      const idlePhase = easeInOut((Math.sin((t * 2 * Math.PI) / 3.0 - Math.PI / 2) + 1) * 0.5);
      const breathY = lerp(0, -8.5, idlePhase) + greetBlend * (Math.sin(greetOscPhase) * -2.0);
      const chestRotDeg =
        lerp(-0.55, 0.95, easeInOut((Math.sin((t * 2 * Math.PI) / 3.0 + 0.3) + 1) * 0.5)) +
        px * 0.85;
      const chestSX = lerp(1, 1.012, idlePhase);
      const chestSY = lerp(1, 1.018, idlePhase);
      const chestX = px * 5.5;

      // World transform for Chest (680, 644)
      const chestTx = 680 + chestX;
      const chestTy = 644 + breathY;
      chestRef.current?.setAttribute(
        'transform',
        `translate(${chestTx.toFixed(2)} ${chestTy.toFixed(2)}) rotate(${chestRotDeg.toFixed(2)}) scale(${chestSX.toFixed(4)} ${chestSY.toFixed(4)})`
      );

      // 2. Neck subtle posture follow
      neckRef.current?.setAttribute(
        'transform',
        `rotate(${(px * 0.7).toFixed(2)})`
      );

      // 3. Head Motion + Pointer Parallax (pivot at chest-local -30, -294)
      const headSwayY =
        Math.sin(t * 2.1) * 2.4 +
        greetBlend * (Math.sin(greetOscPhase + 0.6) * -2.6) +
        teachingNod * 4.5 +
        py * 4.5;
      const headSwayX = px * 8.5;
      const headTiltDeg =
        Math.sin(t * 1.45) * 1.45 +
        greetBlend * (Math.sin(greetOscPhase * 0.85) * 2.1) +
        teachingNod * 3 +
        px * 2.6;

      // Combined Chest -> Head transform so detached background hair matches head 1:1
      const cRad = (chestRotDeg * Math.PI) / 180;
      const cosC = Math.cos(cRad);
      const sinC = Math.sin(cRad);
      const localHx = (-30 + headSwayX) * chestSX;
      const localHy = (-294 + headSwayY) * chestSY;
      const headWorldX = chestTx + localHx * cosC - localHy * sinC;
      const headWorldY = chestTy + localHx * sinC + localHy * cosC;
      const totalHeadRotDeg = chestRotDeg + headTiltDeg;

      headGroupRef.current?.setAttribute(
        'transform',
        `translate(${(-30 + headSwayX).toFixed(2)} ${(-294 + headSwayY).toFixed(2)}) rotate(${headTiltDeg.toFixed(2)})`
      );

      // Hair crown parallax lag
      const hairLagX = -px * 4.5 + Math.sin(t * 1.45 - 0.55) * 2.2;
      const hairLagY = -py * 2.5 + Math.cos(t * 2.1 - 0.5) * 1.8;
      backHairGroupRef.current?.setAttribute(
        'transform',
        `translate(${headWorldX.toFixed(2)} ${headWorldY.toFixed(2)}) rotate(${totalHeadRotDeg.toFixed(2)}) translate(${(10 + hairLagX * 0.65).toFixed(2)} ${(-210 + hairLagY * 0.65).toFixed(2)})`
      );
      bowRef.current?.setAttribute(
        'transform',
        `translate(206 128) rotate(${(Math.sin(t * 2.4 - 0.7) * 3.0 + greetBlend * (Math.sin(greetOscPhase * 1.15) * 3.5)).toFixed(2)})`
      );

      capRef.current?.setAttribute(
        'transform',
        `translate(${(40 - px * 2.6).toFixed(2)} ${(-235 - py * 1.4 + Math.sin(t * 2.1 - 0.4) * 1.5).toFixed(2)}) rotate(${(Math.sin(t * 1.45 - 0.45) * 1.3).toFixed(2)})`
      );
      frontHairRef.current?.setAttribute(
        'transform',
        `translate(${(px * 2.2).toFixed(2)} ${(py * 1.2).toFixed(2)}) rotate(${(Math.sin(t * 2.2 - 0.35) * 0.85).toFixed(2)})`
      );

      // 4. Blinking cycle (smooth cosine curve + crossfade so zero hard swap pop)
      const blinkCycle = t % 4.1;
      let blinkAmount = 0;
      if (blinkCycle > 3.72 && blinkCycle < 3.94) {
        const bT = (blinkCycle - 3.72) / 0.22;
        blinkAmount = 0.5 - 0.5 * Math.cos(2 * Math.PI * bT);
      }
      const eyeOpenY = clamp(1 - blinkAmount * 0.92, 0.08, 1);
      const closedFade = clamp((blinkAmount - 0.5) / 0.35, 0, 1);
      const isClosed = closedFade.toFixed(3);
      const openOpacity = (1 - closedFade).toFixed(3);

      eyeWhiteLRef.current?.setAttribute('transform', `translate(31 -93.5) scale(1 ${eyeOpenY.toFixed(3)})`);
      eyeWhiteRRef.current?.setAttribute('transform', `translate(-70.5 -64) scale(1 ${eyeOpenY.toFixed(3)})`);

      const irisX = px * 7.8;
      const irisY = py * 4.8;
      irisLRef.current?.setAttribute(
        'transform',
        `translate(${(29.5 + irisX).toFixed(2)} ${(-96 + irisY).toFixed(2)}) scale(1 ${eyeOpenY.toFixed(3)})`
      );
      irisRRef.current?.setAttribute(
        'transform',
        `translate(${(-64.5 + irisX * 0.82).toFixed(2)} ${(-65.5 + irisY * 0.82).toFixed(2)}) scale(1 ${eyeOpenY.toFixed(3)})`
      );

      const lashDrop = blinkAmount * 7;
      lashLRef.current?.setAttribute(
        'transform',
        `translate(31 ${(-97.5 + lashDrop).toFixed(2)}) scale(1 ${clamp(1 - blinkAmount * 0.84, 0.14, 1).toFixed(3)})`
      );
      lashRRef.current?.setAttribute(
        'transform',
        `translate(-79.5 ${(-66 + lashDrop).toFixed(2)}) scale(1 ${clamp(1 - blinkAmount * 0.84, 0.14, 1).toFixed(3)})`
      );
      lashLRef.current?.setAttribute('opacity', openOpacity);
      lashRRef.current?.setAttribute('opacity', openOpacity);
      closedLashLRef.current?.setAttribute('opacity', isClosed);
      closedLashRRef.current?.setAttribute('opacity', isClosed);

      const browLift = greetBlend * -4.2 + Math.sin(t * 2.1) * -1.4 + py * 1.8;
      eyebrowLRef.current?.setAttribute('transform', `translate(19.5 ${(-136 + browLift).toFixed(2)})`);
      eyebrowRRef.current?.setAttribute('transform', `translate(-85.5 ${(-107.5 + browLift).toFixed(2)})`);

      // 5. Lip-sync across the 4 mouth shapes while speaking; settle back to warm smile when silent
      if (speakBlend > 0.04) {
        const syllable = 0.5 + 0.5 * Math.sin(speakPhase + Math.sin(speakPhase * 0.37) * 1.15);
        const shapeTone = 0.5 + 0.5 * Math.sin(speakPhase * 0.58 + 0.9);
        let wClosed = 0;
        let wMid = 0;
        let wO = 0;
        let wOpen = 0;
        if (syllable < 0.23) {
          wClosed = 1;
        } else if (syllable < 0.54) {
          wMid = 1;
        } else if (shapeTone > 0.55) {
          wO = 1;
        } else {
          wOpen = 1;
        }
        const restOpen = 1 - speakBlend;
        mouthClosedRef.current?.setAttribute('opacity', (wClosed * speakBlend).toFixed(3));
        mouthMidRef.current?.setAttribute('opacity', (wMid * speakBlend).toFixed(3));
        mouthORef.current?.setAttribute('opacity', (wO * speakBlend).toFixed(3));
        mouthOpenRef.current?.setAttribute('opacity', clamp(wOpen * speakBlend + restOpen, 0, 1).toFixed(3));
        const jawNudge = syllable * 1.4 * speakBlend;
        mouthWrapRef.current?.setAttribute('transform', `translate(1 ${(27.5 + jawNudge).toFixed(2)})`);
      } else {
        mouthClosedRef.current?.setAttribute('opacity', '0');
        mouthMidRef.current?.setAttribute('opacity', '0');
        mouthORef.current?.setAttribute('opacity', '0');
        mouthOpenRef.current?.setAttribute('opacity', '1');
        mouthWrapRef.current?.setAttribute('transform', 'translate(1 27.5)');
      }

      // 6. Chest badge depth parallax & Left arm counter-balance
      badgeRef.current?.setAttribute(
        'transform',
        `translate(${(-152.5 + px * 6.2).toFixed(2)} ${(47 + py * 3.0).toFixed(2)})`
      );
      const armLSwingDeg = Math.sin(t * 2.1 + 0.4) * 1.1;
      armLSleeveRef.current?.setAttribute(
        'transform',
        `translate(180 -84) rotate(${(armLSwingDeg * 0.78).toFixed(2)})`
      );
      armLLowerRef.current?.setAttribute(
        'transform',
        `translate(180 -84) rotate(${armLSwingDeg.toFixed(2)})`
      );

      // 7. Articulated 3-Joint Right Arm Greeting Wave (integrated phase -> zero teleports!)
      const dShoulderRad = -0.04 - idlePhase * 0.012 - greetBlend * 0.09;
      const dElbowRad = -0.05 + idlePhase * 0.016 + greetBlend * (0.18 + 0.15 * Math.sin(greetOscPhase));
      const dWristRad = 0.2 - idlePhase * 0.025 + greetBlend * (0.35 * Math.sin(greetOscPhase - 0.5) - 0.12);

      const shoulderDeg = dShoulderRad * RAD2DEG;
      const elbowDeg = dElbowRad * RAD2DEG;
      const wristDeg = dWristRad * RAD2DEG;

      armRSleeveRef.current?.setAttribute(
        'transform',
        `translate(-238 -34) rotate(${(shoulderDeg * 0.82).toFixed(2)})`
      );
      armRUpperRef.current?.setAttribute(
        'transform',
        `translate(-238 -34) rotate(${shoulderDeg.toFixed(2)})`
      );

      // Project exact world coords for foreground Forearm & Wrist across chest/upper transforms
      const sRad = cRad + dShoulderRad;
      const shoulderLocalX = -238 * chestSX;
      const shoulderLocalY = -34 * chestSY;
      const shWorldX = chestTx + shoulderLocalX * cosC - shoulderLocalY * sinC;
      const shWorldY = chestTy + shoulderLocalX * sinC + shoulderLocalY * cosC;

      const cosS = Math.cos(sRad);
      const sinS = Math.sin(sRad);
      const elbWorldX = shWorldX + (-92 * cosS - 324 * sinS);
      const elbWorldY = shWorldY + (-92 * sinS + 324 * cosS);
      const forearmTotalRad = sRad + dElbowRad;
      const cosF = Math.cos(forearmTotalRad);
      const sinF = Math.sin(forearmTotalRad);
      const wristWorldX = elbWorldX + (-102 * cosF - -248 * sinF);
      const wristWorldY = elbWorldY + (-102 * sinF + -248 * cosF);

      armRForearmRef.current?.setAttribute(
        'transform',
        `translate(${elbWorldX.toFixed(2)} ${elbWorldY.toFixed(2)}) rotate(${(chestRotDeg + shoulderDeg + elbowDeg).toFixed(2)})`
      );
      armRWristRef.current?.setAttribute(
        'transform',
        `translate(${wristWorldX.toFixed(2)} ${wristWorldY.toFixed(2)}) rotate(${(chestRotDeg + shoulderDeg + elbowDeg + wristDeg).toFixed(2)})`
      );

      schedule();
    };

    const observer = typeof IntersectionObserver === 'undefined' ? undefined : new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting && entry.intersectionRect.width > 0 && entry.intersectionRect.height > 0;
      schedule();
    });
    observer?.observe(rig);
    document.addEventListener('visibilitychange', schedule);
    schedule();
    return () => {
      observer?.disconnect();
      document.removeEventListener('visibilitychange', schedule);
      window.cancelAnimationFrame(rafId);
    };
  }, [prefersReduced]);

  const handleInteractiveTap = () => {
    greetingTap.current++;
  };

  return (
    <div
      className={`animated-nurse-wrap ${excited ? 'is-excited' : ''} ${flip ? 'is-flipped' : ''} ${className}`.trim()}
      onClick={handleInteractiveTap}
      aria-hidden="true"
    >
      <svg
        key={prefersReduced ? 'still' : 'animated'}
        ref={svgRef}
        className="animated-nurse-svg"
        viewBox="-24 0 1068 1024"
        preserveAspectRatio="xMidYMax meet"
        style={flip ? { transform: 'scaleX(-1)' } : undefined}
      >
        {/* 1. Back hair & ribbon bow synced to head */}
        <g ref={backHairGroupRef} transform="translate(660 140)">
          <image
            href={ASSETS.nurseRig.backHair}
            x={-175}
            y={-122}
            width={428}
            height={385}
          />
          <g ref={bowRef} transform="translate(206 128)">
            <image
              href={ASSETS.nurseRig.hairwear}
              x={-1}
              y={-40}
              width={64}
              height={83}
            />
          </g>
        </g>

        {/* 2. Chest-driven Torso, Back Arm, Head, and Left Arm */}
        <g ref={chestRef} transform="translate(680 644)">
          <g ref={neckRef}>
            <image href={ASSETS.nurseRig.neck} x={-54} y={-374} width={171} height={283} />
          </g>

          {/* Right upper arm + sleeve behind torso */}
          <g ref={armRUpperRef} transform="translate(-238 -34)">
            <image
              href={ASSETS.nurseRig.handwearRUpper}
              x={-116}
              y={109}
              width={156}
              height={273}
            />
          </g>
          <g ref={armRSleeveRef} transform="translate(-238 -34)">
            <image
              href={ASSETS.nurseRig.topwearSleeveR}
              x={-68}
              y={-39}
              width={118}
              height={200}
            />
          </g>

          {/* Main Nurse Topwear Uniform */}
          <image href={ASSETS.nurseRig.topwear} x={-270} y={-179} width={562} height={597} />

          {/* Floating Chest Badge */}
          <g ref={badgeRef} transform="translate(-152.5 47)">
            <image
              href={ASSETS.nurseRig.topwearBadge}
              x={-32.5}
              y={-30}
              width={65}
              height={60}
            />
          </g>

          {/* Left Arm & Sleeve in front of uniform right side */}
          <g ref={armLLowerRef} transform="translate(180 -84)">
            <image href={ASSETS.nurseRig.handwearL} x={-262} y={185} width={334} height={317} />
          </g>
          <g ref={armLSleeveRef} transform="translate(180 -84)">
            <image href={ASSETS.nurseRig.topwearSleeveL} x={-94} y={-86} width={256} height={386} />
          </g>

          {/* Articulated Head + Facial Expression Rig */}
          <g ref={headGroupRef} transform="translate(-30 -294)">
            <image href={ASSETS.nurseRig.ears} x={102} y={-93} width={61} height={93} />
            <image href={ASSETS.nurseRig.face} x={-121} y={-236} width={249} height={336} />

            {/* Eye whites */}
            <g ref={eyeWhiteLRef} transform="translate(31 -93.5)">
              <image href={ASSETS.nurseRig.eyewhiteL} x={-41} y={-22.5} width={82} height={45} />
            </g>
            <g ref={eyeWhiteRRef} transform="translate(-70.5 -64)">
              <image href={ASSETS.nurseRig.eyewhiteR} x={-26.5} y={-17} width={53} height={34} />
            </g>

            {/* Cursor-tracked Irises */}
            <g ref={irisLRef} transform="translate(29.5 -96)">
              <image href={ASSETS.nurseRig.iridesL} x={-23.5} y={-20} width={47} height={40} />
            </g>
            <g ref={irisRRef} transform="translate(-64.5 -65.5)">
              <image href={ASSETS.nurseRig.iridesR} x={-18.5} y={-15.5} width={37} height={31} />
            </g>

            {/* Nose & Lip-synced Mouth Shapes */}
            <image href={ASSETS.nurseRig.nose} x={-76} y={-106} width={66} height={101} />
            <g ref={mouthWrapRef} transform="translate(1 27.5)">
              <image ref={mouthClosedRef} href={ASSETS.nurseRig.mouthClosed} x={-48} y={-38.5} width={96} height={77} opacity={0} />
              <image ref={mouthMidRef} href={ASSETS.nurseRig.mouthMid} x={-48} y={-38.5} width={96} height={77} opacity={0} />
              <image ref={mouthORef} href={ASSETS.nurseRig.mouthO} x={-48} y={-38.5} width={96} height={77} opacity={0} />
              <image ref={mouthOpenRef} href={ASSETS.nurseRig.mouthOpen} x={-48} y={-38.5} width={96} height={77} opacity={1} />
            </g>

            {/* Open & Closed Eyelashes */}
            <g ref={lashLRef} transform="translate(31 -97.5)">
              <image href={ASSETS.nurseRig.eyelashL} x={-50} y={-30.5} width={100} height={61} />
            </g>
            <g ref={lashRRef} transform="translate(-79.5 -66)">
              <image href={ASSETS.nurseRig.eyelashR} x={-35.5} y={-24} width={71} height={48} />
            </g>
            <g ref={closedLashLRef} transform="translate(31 -97.5)" opacity={0}>
              <image href={ASSETS.nurseRig.closedLashL} x={-50} y={-30.5} width={100} height={61} />
            </g>
            <g ref={closedLashRRef} transform="translate(-79.5 -66)" opacity={0}>
              <image href={ASSETS.nurseRig.closedLashR} x={-35.5} y={-24} width={71} height={48} />
            </g>

            {/* Expressive Eyebrows */}
            <g ref={eyebrowLRef} transform="translate(19.5 -136)">
              <image href={ASSETS.nurseRig.eyebrowL} x={-46.5} y={-10} width={93} height={20} />
            </g>
            <g ref={eyebrowRRef} transform="translate(-85.5 -107.5)">
              <image href={ASSETS.nurseRig.eyebrowR} x={-28.5} y={-7.5} width={57} height={15} />
            </g>

            {/* Nurse Cap behind bangs */}
            <g ref={capRef} transform="translate(40 -235)">
              <image href={ASSETS.nurseRig.headwear} x={-204} y={-103} width={438} height={194} />
            </g>

            {/* Silky Front Hair over Forehead */}
            <g ref={frontHairRef}>
              <image href={ASSETS.nurseRig.frontHair} x={-171} y={-293} width={406} height={283} />
            </g>
          </g>
        </g>

        {/* 3. Foreground Articulated Forearm & Greeting Open Palm */}
        <g ref={armRForearmRef} transform="translate(350 934)">
          <image href={ASSETS.nurseRig.handwearRForearm} x={-142} y={-266} width={179} height={343} />
        </g>
        <g ref={armRWristRef} transform="translate(248 686)">
          <image href={ASSETS.nurseRig.handwearRHand} x={-247} y={-164} width={284} height={180} />
        </g>
      </svg>
    </div>
  );
};

const VIEW_BOX = [-24, 0, 1068, 1024] as const;
const art = ASSETS.nurseRig as unknown as Record<string, string>;

const BendingNurse: React.FC<AnimatedNurseProps & { images: Record<string, HTMLImageElement>; nurse: NurseGreeter }> = ({
  excited = false, speaking = false, flip = false, className = '', images, nurse,
}) => {
  const input = useRef<NurseInput>({ talking: speaking, mood: 'calm' });
  input.current = { talking: speaking, mood: 'calm' };
  useEffect(() => { if (excited) nurse.greet(); }, [excited, nurse]);
  return (
    <div
      className={`animated-nurse-wrap is-mesh ${excited ? 'is-excited' : ''} ${flip ? 'is-flipped' : ''} ${className}`.trim()}
      style={{ position: 'relative' }}
      onClick={() => nurse.greet()}
      aria-hidden="true"
    >
      <NurseCanvas nurse={nurse} images={images} input={input} viewBox={VIEW_BOX} flip={flip} svgClass="animated-nurse-svg" />
    </div>
  );
};

/** The welcoming nurse: bending mesh art where the machine can draw it, the layered SVG elsewhere. */
export const AnimatedNurse: React.FC<AnimatedNurseProps> = props => {
  const mesh = useMeshMotion();
  const [nurse] = useState(() => new NurseGreeter());
  const { images, failed } = useMeshArt(art, nurse.partIds, mesh);
  if (!mesh || failed) return <LayeredNurse {...props} />;
  if (!images) return <div className={`animated-nurse-wrap ${props.className ?? ''}`.trim()} aria-hidden="true"><svg className="animated-nurse-svg" viewBox={VIEW_BOX.join(' ')} /></div>;
  return <BendingNurse {...props} images={images} nurse={nurse} />;
};
