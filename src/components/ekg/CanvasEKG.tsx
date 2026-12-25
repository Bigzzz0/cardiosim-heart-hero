import React, { useEffect, useLayoutEffect, useRef } from 'react';
import { Activity, Heart, AlertTriangle } from 'lucide-react';

export type EKGRhythmType = 'NORMAL' | 'SINUS_TACHY' | 'SVT' | 'VT';

interface CanvasEKGProps {
  rhythm?: EKGRhythmType;
  heartRate?: number;
  height?: number;
  /** The drawing is always silent; a file pinned by the clinical review still says so. */
  enableAudioBeep?: false;
  paused?: boolean;
  className?: string;
}

export const CanvasEKG: React.FC<CanvasEKGProps> = ({
  rhythm = 'SINUS_TACHY',
  heartRate = 112,
  height = 130,
  paused = false,
  className = ''
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const animFrameIdRef = useRef<number | null>(null);

  const pausedRef = useRef(paused);
  const resumeSweep = useRef<() => void>();

  // Keep the same bitmap and sweep position. Resetting the drawing effect
  // on pause would replace the player's last visible trace with an empty grid.
  useLayoutEffect(() => {
    pausedRef.current = paused;
    if (paused && animFrameIdRef.current !== null) {
      cancelAnimationFrame(animFrameIdRef.current);
      animFrameIdRef.current = null;
    } else if (!paused) {
      resumeSweep.current?.();
    }
  }, [paused]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    // `height` is the waveform's own scale. The bitmap matches the box on screen,
    // so a stretched or enlarged monitor keeps the line width and the sweep.
    const sharp = Math.max(2, window.devicePixelRatio || 1);
    let width = 0;
    let boxHeight = height;

    const drawGridRegion = (startX: number, spanWidth: number) => {
      ctx.fillStyle = '#0a0f1d';
      ctx.fillRect(startX, 0, spanWidth, boxHeight);
      ctx.strokeStyle = 'rgba(34, 197, 94, 0.1)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      // Only lines inside the cleared strip: redrawn ones pile up into bright bars.
      for (let gx = Math.ceil(startX / 20) * 20; gx < startX + spanWidth; gx += 20) {
        ctx.moveTo(gx, 0);
        ctx.lineTo(gx, boxHeight);
      }
      for (let gy = 0; gy < boxHeight; gy += 20) {
        ctx.moveTo(startX, gy);
        ctx.lineTo(startX + spanWidth, gy);
      }
      ctx.stroke();
    };

    canvas.style.height = `${height}px`;
    const fit = () => {
      const nextWidth = canvas.clientWidth || canvas.parentElement?.clientWidth || 400;
      const nextHeight = canvas.clientHeight || height;
      if (width && (pausedRef.current || (nextWidth === width && nextHeight === boxHeight))) return;
      width = nextWidth;
      boxHeight = nextHeight;
      canvas.width = Math.round(width * sharp);
      canvas.height = Math.round(boxHeight * sharp);
      ctx.setTransform(sharp, 0, 0, sharp, 0, 0);
      drawGridRegion(0, width);
    };
    fit();
    const observer = new ResizeObserver(fit);
    observer.observe(canvas);

    let x = 0;
    const speed = 2.4;
    const sweepClearAhead = 24;
    let phase = 0;
    let lastY = height / 2;

    const render = () => {
      // Clear a small strip ahead of the sweep cursor and keep the medical grid visible
      drawGridRegion(x, sweepClearAhead);

      const baselineY = height * 0.55;
      let y = baselineY;

      const framesPerBeat = (3600 / heartRate);
      const beatProgress = (phase % framesPerBeat) / framesPerBeat;

      if (rhythm === 'NORMAL') {
        if (beatProgress > 0.1 && beatProgress < 0.2) {
          y -= Math.sin((beatProgress - 0.1) * 10 * Math.PI) * 8;
        } else if (beatProgress >= 0.26 && beatProgress < 0.28) {
          y += 6;
        } else if (beatProgress >= 0.28 && beatProgress < 0.34) {
          const rProg = (beatProgress - 0.28) / 0.06;
          y -= Math.sin(rProg * Math.PI) * (height * 0.42);
        } else if (beatProgress >= 0.34 && beatProgress < 0.38) {
          y += 12;
        } else if (beatProgress >= 0.5 && beatProgress < 0.7) {
          y -= Math.sin((beatProgress - 0.5) * 5 * Math.PI) * 14;
        }
      } else if (rhythm === 'SINUS_TACHY') {
        if (beatProgress > 0.08 && beatProgress < 0.18) {
          y -= Math.sin((beatProgress - 0.08) * 10 * Math.PI) * 7;
        } else if (beatProgress >= 0.24 && beatProgress < 0.26) {
          y += 5;
        } else if (beatProgress >= 0.26 && beatProgress < 0.32) {
          const r = Math.sin(((beatProgress - 0.26) / 0.06) * Math.PI);
          y -= r * (height * 0.40);
        } else if (beatProgress >= 0.32 && beatProgress < 0.36) {
          y += 10;
        } else if (beatProgress >= 0.45 && beatProgress < 0.65) {
          y -= Math.sin((beatProgress - 0.45) * 5 * Math.PI) * 12;
        }
      } else if (rhythm === 'SVT') {
        if (beatProgress >= 0.15 && beatProgress < 0.30) {
          y -= Math.sin(((beatProgress - 0.15) / 0.15) * Math.PI) * (height * 0.44);
        } else if (beatProgress >= 0.30 && beatProgress < 0.38) {
          y += 14;
        } else if (beatProgress >= 0.45 && beatProgress < 0.7) {
          y -= Math.sin((beatProgress - 0.45) * 4 * Math.PI) * 10;
        }
      } else if (rhythm === 'VT') {
        const vtWave = Math.sin(beatProgress * 2 * Math.PI);
        y -= Math.sin(beatProgress * Math.PI) * (height * 0.38) - (vtWave * 4);
      }

      y += (Math.random() - 0.5) * 1.5;

      ctx.strokeStyle = rhythm === 'VT' || rhythm === 'SVT' ? '#f43f5e' : '#10b981';
      const scale = boxHeight / height;
      ctx.lineWidth = Math.min(2.4, Math.max(1.3, boxHeight / 20));
      ctx.shadowColor = rhythm === 'VT' || rhythm === 'SVT' ? '#f43f5e' : '#10b981';
      ctx.shadowBlur = 6;
      ctx.lineCap = 'round';

      ctx.beginPath();
      ctx.moveTo(x === 0 ? 0 : x - speed, lastY * scale);
      ctx.lineTo(x, y * scale);
      ctx.stroke();
      ctx.shadowBlur = 0;

      lastY = y;
      phase++;
      x += speed;

      if (x >= width) {
        x = 0;
        lastY = baselineY;
      }

      animFrameIdRef.current = requestAnimationFrame(render);
    };

    resumeSweep.current = () => {
      if (pausedRef.current || animFrameIdRef.current !== null) return;
      fit();
      render();
    };
    resumeSweep.current();

    return () => {
      resumeSweep.current = undefined;
      observer.disconnect();
      if (animFrameIdRef.current !== null) cancelAnimationFrame(animFrameIdRef.current);
      animFrameIdRef.current = null;
    };
  }, [rhythm, heartRate, height]);

  return (
    <div className={`relative bg-[#0a0f1d] rounded-2xl overflow-hidden border-2 border-slate-200/80 shadow-md ${className}`}>
      {/* Lead & Mode Overlay */}
      <div className="absolute top-2.5 left-3 flex items-center gap-2.5 z-10 text-xs font-mono select-none">
        <span className="bg-emerald-950/90 border border-emerald-500/40 text-emerald-400 px-2.5 py-0.5 rounded-full font-bold shadow-sm">
          LEAD II
        </span>
        <span className="text-slate-400 text-[11px]">1.0 mV/cm</span>
      </div>

      <div className="absolute top-2.5 right-3 flex items-center gap-2 z-10 select-none">
        <span className={`px-2.5 py-0.5 rounded-full text-xs font-bold font-mono shadow-sm ${
          rhythm === 'VT' || rhythm === 'SVT' 
            ? 'bg-rose-500 text-white animate-pulse'
            : 'bg-emerald-950/90 text-emerald-300 border border-emerald-500/40'
        }`}>
          {rhythm === 'NORMAL' && 'NSR Normal'}
          {rhythm === 'SINUS_TACHY' && 'Sinus Tachycardia'}
          {rhythm === 'SVT' && 'SVT (Critical)'}
          {rhythm === 'VT' && 'VT (Arrhythmia)'}
        </span>
        <div className="flex items-center bg-slate-900/95 border border-slate-700 px-2.5 py-0.5 rounded-lg shadow-sm">
          <Heart className="w-3.5 h-3.5 text-rose-500 mr-1 animate-pulse" />
          <span className="text-xs text-slate-400 mr-1 font-mono">HR:</span>
          <span className={`text-sm font-bold font-mono ${
            heartRate > 120 ? 'text-rose-400 animate-pulse' : 'text-emerald-400'
          }`}>
            {heartRate}
          </span>
          <span className="text-[10px] text-slate-400 ml-1">bpm</span>
        </div>
      </div>

      <canvas ref={canvasRef} className="w-full block" />
    </div>
  );
};
