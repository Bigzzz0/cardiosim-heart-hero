import React, { useEffect, useRef } from 'react';
import { BadgeCheck } from 'lucide-react';
import { stageNames } from '../../course/stages';
import type { StageResult } from '../../types/game';
import './stage-score-notice.css';
import { useToastLane } from './useToastLane';

const visibleMs = 4500;

/** Shows a stage's score the moment it ends, without covering or blocking the next task. */
export function StageScoreNotice({ result, onDone }: { result: StageResult | null; onDone: () => void }) {
  const done = useRef(onDone);
  done.current = onDone;
  const toast = useRef<HTMLDivElement>(null);
  useToastLane(toast, result);
  useEffect(() => {
    if (!result) return;
    const timer = window.setTimeout(() => done.current(), visibleMs);
    return () => window.clearTimeout(timer);
  }, [result]);
  // A record-only stage keeps a penalty score of 100 without any graded answer.
  const practiceOnly = !!result && result.attempts === 0 && result.practice.length > 0;
  return <div ref={toast} className="stage-score-notice" role="status">
    {result && <p key={result.stage}>
      <BadgeCheck size={20} aria-hidden="true"/>
      <span>จบด่าน {result.stage}<span className="stage-score-name"> · {stageNames[result.stage - 1]}</span></span>
      <b>{practiceOnly ? 'ฝึก · ไม่คิดคะแนน' : `${result.score}%`}</b>
    </p>}
  </div>;
}
