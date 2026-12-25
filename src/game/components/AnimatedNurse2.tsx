import {reducedMotion} from '../../course/preferences';
import { Playback } from './RhythmVideo';
import { useWholeFigure } from '../../components/ui/useWholeFigure';
import { useContext, useEffect, useRef, useState, type CSSProperties } from 'react';
import { ASSETS } from '../../constants/assets';
import { NurseCanvas } from '../../rig/NurseCanvas';
import { NurseColleague, type NurseInput } from '../../rig/nurse';
import { useMeshArt, useMeshMotion } from '../../rig/useMeshArt';
import './nurse2-stage-motion.css';

export interface AnimatedNurse2Props {
  mood?: 'calm' | 'focused' | 'alert' | 'celebrate';
  pose?: 'greet' | 'consult' | 'vitals' | 'careplan';
  speaking?: boolean;
  line?: string;
  framing?: 'full' | 'bust' | 'portrait';
  className?: string;
}

/**
 * While game.html keeps #root inert during room boot, skip loading the 30 pictures so they
 * do not compete with critical room scripts and textures.
 */
function useArtReady() {
  const [artReady, setArtReady] = useState(
    () => typeof document === 'undefined' || !document.getElementById('root')?.hasAttribute('inert'),
  );

  useEffect(() => {
    if (artReady) return;
    const ready = () => setArtReady(true);
    window.addEventListener('cardiosim:room-ready', ready, { once: true });
    if (!document.getElementById('root')?.hasAttribute('inert')) setArtReady(true);
    return () => window.removeEventListener('cardiosim:room-ready', ready);
  }, [artReady]);
  return artReady;
}

const VIEW_BOXES = { portrait: [108, 12, 380, 405], bust: [115, 28, 310, 430], full: [0, 20, 530, 900] } as const;
const MOUTH_SEQUENCE = [0, 1, 3, 2, 1, 0, 1, 2, 1, 0, 0, 1, 3, 1, 2, 1, 0, 0] as const;

/**
 * Interactive 2D skeletal SVG rig built from Rive `nurse_2/scene.rml` layer transforms.
 * Supports cursor-tracked irises, 2.5D head/shoulder tilt, natural blink, and 4-shape lip-sync.
 */
function LayeredNurse2({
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
  useWholeFigure(hostRef);
  const lookRef = useRef({ x: 0, y: 0 });
  const [blinking, setBlinking] = useState(false);
  const [mouthStep, setMouthStep] = useState(0);
  const artReady = useArtReady();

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

  // Move the existing SVG parts rather than re-rendering the art every frame.
  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    const writeGaze = (x: number, y: number) => {
      lookRef.current = { x, y };
      host.style.setProperty('--nurse-iris-x', `${(x * 4.5).toFixed(2)}px`);
      host.style.setProperty('--nurse-iris-y', `${(y * 3).toFixed(2)}px`);
      host.style.setProperty('--nurse-gaze-x', `${(x * 2.4).toFixed(2)}px`);
      host.style.setProperty('--nurse-gaze-y', `${(y * 1.8).toFixed(2)}px`);
      host.style.setProperty('--nurse-gaze-angle', `${(x * 2.2).toFixed(2)}deg`);
    };
    if (reduce) writeGaze(0, 0);
    if (hold) return;

    let rafId = 0;
    let targetX = 0;
    let targetY = 0;
    let previous = 0;
    const tick = (now: number) => {
      const weight = 1 - Math.exp(-Math.min(40, previous ? now - previous : 16) / 115);
      previous = now;
      const { x, y } = lookRef.current;
      const step = (from: number, to: number) => Math.abs(from - to) <= .005 ? to : from + (to - from) * weight;
      const nextX = step(x, targetX), nextY = step(y, targetY);
      writeGaze(nextX, nextY);
      rafId = nextX !== targetX || nextY !== targetY ? window.requestAnimationFrame(tick) : 0;
      if (!rafId) previous = 0;
    };
    const updateTarget = (x: number, y: number) => {
      targetX = x;
      targetY = y;
      if (!rafId) rafId = window.requestAnimationFrame(tick);
    };
    const center = () => updateTarget(0, 0);
    const pointerMove = (event: PointerEvent) => {
      // Touch is for operating the game; do not leave the nurse looking at an old tap.
      if (event.pointerType !== 'mouse' || document.hidden || !host.getClientRects().length) return;
      const rect = host.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0 || rect.bottom < 0 || rect.top > window.innerHeight ||
          rect.right < 0 || rect.left > window.innerWidth) { center(); return; }
      const faceAnchorX = rect.left + rect.width * 0.5;
      const faceAnchorY = rect.top + rect.height * 0.28;
      const clamp = (n: number) => Math.max(-1, Math.min(1, n));
      updateTarget(clamp((event.clientX - faceAnchorX) / 360), clamp((event.clientY - faceAnchorY) / 280));
    };
    center();
    window.addEventListener('pointermove', pointerMove, { passive: true });
    document.documentElement.addEventListener('pointerleave', center);
    window.addEventListener('blur', center);
    return () => {
      window.removeEventListener('pointermove', pointerMove);
      document.documentElement.removeEventListener('pointerleave', center);
      window.removeEventListener('blur', center);
      window.cancelAnimationFrame(rafId);
    };
  }, [hold, reduce]);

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
        }, 180);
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
  const expression = {
    '--nurse-mood-tilt': mood === 'alert' ? '-4deg' : mood === 'celebrate' ? '4deg' : mood === 'focused' ? '-2deg' : '0deg',
    '--nurse-mood-rise': mood === 'alert' ? '3px' : mood === 'celebrate' ? '-4px' : '0px',
    '--nurse-brow-rise': mood === 'alert' ? '-2.2px' : mood === 'celebrate' ? '-1.4px' : '0px',
  } as CSSProperties;

  return (
    <div
      data-still={paused}
      style={expression}
      ref={hostRef}
      className={`nurse2-rig nurse2-mood-${mood} nurse2-pose-${pose} ${speaking ? 'is-speaking' : ''} ${className}`.trim()}
      aria-hidden="true"
    >
      <svg
        className="nurse2-svg"
        viewBox={VIEW_BOXES[framing].join(' ')}
        preserveAspectRatio="xMidYMax meet"
        role="presentation"
      >
        {artReady && <g className="nurse2-breathe">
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
          <g transform="translate(272, 345)"><g className="nurse2-head-gaze"><g className="nurse2-head-mood">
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

                {/* Eyes close around their own centers: the head does not pop between frames. */}
                <g className={eyesClosed ? 'nurse2-eyes is-blinking' : 'nurse2-eyes'}>
                  <g transform="translate(278, 236)"><g className="nurse2-eye-open">
                    <image href={n2.eyewhiteL} x={-28} y={-15} width={56} height={31} />
                    <g className="nurse2-iris"><image href={n2.iridesL} x={-14} y={-15} width={33} height={27} /></g>
                  </g></g>
                  <g transform="translate(202, 234)"><g className="nurse2-eye-open">
                    <image href={n2.eyewhiteR} x={-17} y={-14} width={34} height={29} />
                    <g className="nurse2-iris"><image href={n2.iridesR} x={-8} y={-13} width={26} height={24} /></g>
                  </g></g>
                  <g transform="translate(196, 234)">
                    <image className="nurse2-lash-open" href={n2.eyelashR} x={-24} y={-24} width={48} height={41} />
                    <image className="nurse2-lash-closed" href={n2.closedLashR} x={-24} y={-24} width={48} height={41} />
                  </g>
                  <g transform="translate(278, 236)">
                    <image className="nurse2-lash-open" href={n2.eyelashL} x={-37} y={-24} width={77} height={42} />
                    <image className="nurse2-lash-closed" href={n2.closedLashL} x={-37} y={-24} width={77} height={42} />
                  </g>
                </g>

                <g transform="translate(189, 200)"><g className="nurse2-brow">
                  <image href={n2.eyebrowR} x={-17} y={-7} width={34} height={14} />
                </g></g>
                <g transform="translate(272, 196)"><g className="nurse2-brow">
                  <image href={n2.eyebrowL} x={-38} y={-7} width={76} height={15} />
                </g></g>

                {/* Cap sits behind front bangs */}
                <image href={n2.headwear} x={155} y={35} width={298} height={178} />
                <g transform="translate(265, 95)">
                  <image href={n2.frontHair} x={-116} y={-25} width={281} height={194} />
                </g>
              </g>
            </g>
            </g></g>
          </g></g></g>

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
        </g>}
      </svg>
    </div>
  );
}

const art = ASSETS.nurse2 as unknown as Record<string, string>;

/** The nurse at work: bending mesh art where the machine can draw it, the layered SVG elsewhere. */
export function AnimatedNurse2(props: AnimatedNurse2Props) {
  const { mood = 'calm', pose = 'greet', speaking = false, line, framing = 'full', className = '' } = props;
  const mesh = useMeshMotion();
  const { paused } = useContext(Playback);
  const [nurse] = useState(() => new NurseColleague());
  const { images, failed } = useMeshArt(art, nurse.partIds, useArtReady() && mesh);
  // A line without speech ends by itself; the mouth must not run on under a bubble that stays.
  const [talking, setTalking] = useState(false);
  useEffect(() => {
    setTalking(speaking);
    if (!speaking) return;
    const timer = window.setTimeout(() => setTalking(false), line ? Math.min(4200, Math.max(1300, line.length * 61)) : 1900);
    return () => window.clearTimeout(timer);
  }, [speaking, line]);
  const first = useRef(true);
  useEffect(() => {
    if (first.current) first.current = false;
    else nurse.acknowledge();
  }, [nurse, pose, mood, line]);
  const input = useRef<NurseInput>({ talking: false, mood });
  input.current = { talking, mood, careplan: pose === 'careplan', bedside: framing === 'full' };
  if (!mesh || failed) return <LayeredNurse2 {...props} />;
  return (
    <div
      data-still={paused}
      className={`nurse2-rig is-mesh nurse2-mood-${mood} nurse2-pose-${pose} ${speaking ? 'is-speaking' : ''} ${className}`.trim()}
      aria-hidden="true"
    >
      {images
        ? <NurseCanvas nurse={nurse} images={images} input={input} viewBox={VIEW_BOXES[framing]} framed={framing !== 'full'} paused={paused} svgClass="nurse2-svg" />
        : <svg className="nurse2-svg" viewBox={VIEW_BOXES[framing].join(' ')} />}
    </div>
  );
}
