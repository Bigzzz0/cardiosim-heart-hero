import {reducedMotion} from '../../course/preferences';
import { Playback } from './RhythmVideo';
import { useContext, useEffect, useRef, useState } from 'react';
import { ASSETS } from '../../constants/assets';
import './nurse2-stage-motion.css';

export interface AnimatedNurse2Props {
  mood?: 'calm' | 'focused' | 'alert' | 'celebrate';
  pose?: 'greet' | 'consult' | 'vitals' | 'careplan';
  speaking?: boolean;
  line?: string;
  framing?: 'full' | 'bust' | 'portrait';
  className?: string;
}

const MOUTH_SEQUENCE = [0, 1, 3, 2, 1, 0, 1, 2, 1, 0, 0, 1, 3, 1, 2, 1, 0, 0] as const;

/**
 * Interactive 2D skeletal SVG rig built from Rive `nurse_2/scene.rml` layer transforms.
 * Supports cursor-tracked irises, 2.5D head/shoulder tilt, natural blink, and 4-shape lip-sync.
 */
export function AnimatedNurse2({
  mood = 'calm',
  pose = 'greet',
  speaking = false,
  line,
  framing = 'full',
  className = '',
}: AnimatedNurse2Props) {
  const {paused} = useContext(Playback);
  const [reduce, setReduce] = useState(reducedMotion);
  const hold = paused || reduce;
  const hostRef = useRef<HTMLDivElement>(null);
  const [look, setLook] = useState({ x: 0, y: 0 });
  const [blinking, setBlinking] = useState(false);
  const [mouthStep, setMouthStep] = useState(0);

  // Match the CSS immediately when either motion preference changes mid-scene.
  useEffect(() => {
    const media = window.matchMedia?.('(prefers-reduced-motion: reduce)');
    const sync = () => setReduce(reducedMotion());
    const observer = new MutationObserver(sync);
    observer.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] });
    media?.addEventListener('change', sync);
    sync();
    return () => {
      observer.disconnect();
      media?.removeEventListener('change', sync);
    };
  }, []);

  useEffect(() => {
    if (hold) return;

    let rafId = 0;
    let targetX = 0;
    let targetY = 0;
    let lastX = look.x, lastY = look.y;
    let currX = lastX;
    let currY = lastY;
    let previous = 0;

    const handlePointerMove = (event: PointerEvent) => {
      const el = hostRef.current;
      if (!el || document.hidden || !el.getClientRects().length) return;
      const rect = el.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;
      const faceAnchorX = rect.left + rect.width * 0.5;
      const faceAnchorY = rect.top + rect.height * 0.28;
      const dx = Math.max(-1, Math.min(1, (event.clientX - faceAnchorX) / 360));
      const dy = Math.max(-1, Math.min(1, (event.clientY - faceAnchorY) / 280));
      targetX = dx;
      targetY = dy;
      if (!rafId) rafId = window.requestAnimationFrame(tick);
    };

    const tick = (now: number) => {
      const weight = 1 - Math.exp(-Math.min(40, previous ? now - previous : 16) / 115);
      previous = now;
      currX += (targetX - currX) * weight;
      currY += (targetY - currY) * weight;
      if (Math.abs(currX - lastX) > 0.005 || Math.abs(currY - lastY) > 0.005) {
        lastX = currX; lastY = currY;
        setLook({ x: currX, y: currY });
      }
      const moving = Math.abs(currX - targetX) + Math.abs(currY - targetY) > .005;
      rafId = moving ? window.requestAnimationFrame(tick) : 0;
      if (!moving) previous = 0;
    };

    window.addEventListener('pointermove', handlePointerMove, { passive: true });
    return () => {
      window.removeEventListener('pointermove', handlePointerMove);
      window.cancelAnimationFrame(rafId);
    };
  }, [hold]);

  useEffect(() => {
    if (hold) return;

    let closeTimer = 0;
    let loopTimer = 0;
    const scheduleBlink = () => {
      const waitMs = (mood === 'alert' ? 2650 : 3450) + Math.random() * 2000;
      loopTimer = window.setTimeout(() => {
        if (document.hidden) { scheduleBlink(); return; }
        setBlinking(true);
        closeTimer = window.setTimeout(() => {
          setBlinking(false);
          scheduleBlink();
        }, 125);
      }, waitMs);
    };
    setBlinking(false);
    scheduleBlink();
    return () => {
      window.clearTimeout(loopTimer);
      window.clearTimeout(closeTimer);
    };
  }, [hold, mood]);

  // A new line starts a short phrase. A pause holds the current syllable.
  const syllable = useRef(0);
  useEffect(() => {
    syllable.current = 0;
    setMouthStep(0);
  }, [line,speaking]);
  useEffect(() => {
    if (!speaking || hold) return;
    const steps = line ? Math.min(40, Math.max(12, Math.ceil(line.length * .58))) : MOUTH_SEQUENCE.length;
    if (syllable.current >= steps) return;
    const interval = window.setInterval(() => {
      if (++syllable.current >= steps) {
        setMouthStep(0);
        window.clearInterval(interval);
      } else setMouthStep(syllable.current % MOUTH_SEQUENCE.length);
    }, 105);
    return () => window.clearInterval(interval);
  }, [speaking, hold, line]);

  const n2 = ASSETS.nurse2;
  const mouthIndex = speaking && !reduce ? MOUTH_SEQUENCE[mouthStep] : 0;
  const eyesClosed = blinking && !reduce;
  const irisOffsetX = (look.x * 4.5).toFixed(2);
  const irisOffsetY = (look.y * 3.0).toFixed(2);
  const headRotate = (look.x * 2.2 + (mood === 'alert' ? -4 : mood === 'celebrate' ? 4 : mood === 'focused' ? -2 : 0)).toFixed(2);
  const headShiftX = (look.x * 2.4).toFixed(2);
  const headShiftY = (look.y * 1.8 + (mood === 'alert' ? 3 : mood === 'celebrate' ? -4 : 0)).toFixed(2);
  const browLift = mood === 'alert' ? -2.2 : mood === 'celebrate' ? -1.4 : 0;

  return (
    <div
      data-still={paused}
      ref={hostRef}
      className={`nurse2-rig nurse2-mood-${mood} nurse2-pose-${pose} ${speaking ? 'is-speaking' : ''} ${className}`.trim()}
      aria-hidden="true"
    >
      <svg
        className="nurse2-svg"
        viewBox={framing === 'portrait' ? '108 12 380 405' : framing === 'bust' ? '115 28 310 430' : '0 20 530 900'}
        preserveAspectRatio="xMidYMax meet"
        role="presentation"
      >
        <g className="nurse2-breathe">
          {/* E. Back Right Arm */}
          <g transform="translate(148, 465)">
            <g className="nurse2-arm-r">
              <image
                href={n2.handwearD1Forearm}
                x={-104}
                y={-61}
                width={168}
                height={691}
              />
              <g transform="translate(-56, 590)">
                <image
                  href={n2.handwearD1Hand}
                  x={-48}
                  y={-22}
                  width={79}
                  height={176}
                />
              </g>
            </g>
          </g>

          {/* D. Neck & Uniform Torso */}
          <g className="nurse2-body">
            <g transform="translate(285, 415)">
              <image href={n2.neck} x={-78} y={-175} width={176} height={230} />
            </g>
            <image href={n2.topwear} x={34} y={367} width={435} height={843} />
          </g>

          {/* C. Hospital Chest Badge */}
          <image href={n2.topwearBadge} x={263} y={523} width={65} height={58} />

          {/* B. Head Assembly (2.5D pointer tracking) */}
          <g
            transform={`translate(${(272 + Number(headShiftX)).toFixed(2)}, ${(345 + Number(headShiftY)).toFixed(2)}) rotate(${headRotate})`}
          >
            {/* Keep idle weight shifts independent of the keyed speech/gesture cue. */}
            <g className="nurse2-head-idle">
            <g key={pose + mood + (speaking ? "speech" : "idle") + (line ?? "")} className="nurse-cue"><g className="nurse-gesture">
              <g transform="translate(-272, -345)">
                <g transform="translate(280, 155)">
                  <image href={n2.backHair} x={-119} y={-89} width={301} height={267} />
                </g>
                <image href={n2.earsR} x={183} y={219} width={43} height={69} />
                <image href={n2.earsL} x={328} y={217} width={56} height={68} />
                <image href={n2.face} x={177} y={124} width={171} height={233} />

                {/* Mouth Solo (4-state lip-sync) */}
                <g transform="translate(244, 313)">
                  <image
                    href={n2.mouthClosed}
                    x={-28}
                    y={-13}
                    width={56}
                    height={27}
                    opacity={mouthIndex === 0 ? 1 : 0}
                  />
                  <image
                    href={n2.mouthMid}
                    x={-28}
                    y={-13}
                    width={56}
                    height={27}
                    opacity={mouthIndex === 1 ? 1 : 0}
                  />
                  <image
                    href={n2.mouthO}
                    x={-28}
                    y={-13}
                    width={56}
                    height={27}
                    opacity={mouthIndex === 2 ? 1 : 0}
                  />
                  <image
                    href={n2.mouthOpen}
                    x={-28}
                    y={-13}
                    width={56}
                    height={27}
                    opacity={mouthIndex === 3 ? 1 : 0}
                  />
                </g>

                <image href={n2.nose} x={209} y={217} width={41} height={81} />

                <g className={eyesClosed ? 'nurse-gaze closing' : 'nurse-gaze'}>
                <g transform="translate(278, 236)">
                  <image href={n2.eyewhiteL} x={-28} y={-15} width={56} height={31} />
                </g>
                <g transform="translate(202, 234)">
                  <image href={n2.eyewhiteR} x={-17} y={-14} width={34} height={29} />
                </g>

                <g
                  transform={`translate(${280 + Number(irisOffsetX)}, ${235 + Number(irisOffsetY)})`}
                  opacity={eyesClosed ? 0 : 1}
                >
                  <image href={n2.iridesL} x={-16} y={-14} width={33} height={27} />
                </g>
                <g
                  transform={`translate(${207 + Number(irisOffsetX)}, ${233 + Number(irisOffsetY)})`}
                  opacity={eyesClosed ? 0 : 1}
                >
                  <image href={n2.iridesR} x={-13} y={-12} width={26} height={24} />
                </g>

                </g>
                <g transform="translate(196, 234)">
                  <image
                    href={eyesClosed ? n2.closedLashR : n2.eyelashR}
                    x={-24}
                    y={-24}
                    width={48}
                    height={41}
                  />
                </g>
                <g transform="translate(278, 236)">
                  <image
                    href={eyesClosed ? n2.closedLashL : n2.eyelashL}
                    x={-37}
                    y={-24}
                    width={77}
                    height={42}
                  />
                </g>

                {/* Eyebrows */}
                <g transform={`translate(189, ${200 + browLift})`}>
                  <image href={n2.eyebrowR} x={-17} y={-7} width={34} height={14} />
                </g>
                <g transform={`translate(272, ${196 + browLift})`}>
                  <image href={n2.eyebrowL} x={-38} y={-7} width={76} height={15} />
                </g>

                {/* Cap sits behind front bangs */}
                <image href={n2.headwear} x={155} y={35} width={298} height={178} />
                <g transform="translate(265, 95)">
                  <image href={n2.frontHair} x={-116} y={-25} width={281} height={194} />
                </g>
              </g>
            </g>
            </g></g>
          </g>

          {/* A. Front Left Arm + Clipboard */}
          <g className="nurse2-arm-l" transform="translate(415, 465)">
            <image
              href={n2.handwearD0Upper}
              x={-83}
              y={-33}
              width={176}
              height={388}
            />
            <g transform="translate(-5, 307)">
              <g className="nurse2-forearm-l">
                <image
                  href={n2.objects}
                  x={-324}
                  y={-156}
                  width={331}
                  height={354}
                />
                <image
                  href={n2.handwearD0Forearm}
                  x={-198}
                  y={-62}
                  width={263}
                  height={118}
                />
                <g transform="translate(-165, 20)">
                  <image
                    href={n2.handwearD0Hand}
                    x={-125}
                    y={-30}
                    width={159}
                    height={141}
                  />
                </g>
              </g>
            </g>
          </g>
        </g>
      </svg>
    </div>
  );
}
