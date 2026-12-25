import { useEffect, useState } from 'react';
import { burstFrom } from '../course/effects';
import { playOnce } from '../course/feedback';
import { awardBonusStars } from './bonusStars';
import { comboStars, judgedRight } from './combo';
import type { PlayableCaseEngine } from './core/PlayableCaseEngine';
import { playCue } from './systems/sfx';

const judgedPieces = { DECISION_CORRECT: '.mission-panel :is([data-answer-slot],[data-activity-item])', ACTIVITY_CONFIRMED: '.mission-panel [data-activity-item]', ECG_CONFIRMED: '[data-ecg-tray-lead]' };

/** Right answers in a row. A board that was judged as a whole counts up piece by piece. */
export function useCombo(app: PlayableCaseEngine, caseKey: string, enabled: boolean) {
  const [run, setRun] = useState(0);
  useEffect(() => {
    if (!enabled) return;
    const missed = new Set<string>();
    let total = 0;
    let waiting: (Element | null)[] = [];
    let timer: number | undefined;
    const next = () => {
      const piece = waiting.shift();
      total += 1;
      setRun(total);
      if (total >= 2) playCue('combo', { step: total - 2 });
      if (piece?.getClientRects().length) {
        playOnce(piece, [{ scale: '1' }, { scale: '1.07', offset: .4 }, { scale: '1' }], 260);
        burstFrom(piece, 'spark', { count: 4, spread: 34, lift: 12 });
      }
      awardBonusStars(`combo:${caseKey}`, comboStars(total));
      timer = waiting.length ? window.setTimeout(next, 95) : undefined;
    };
    const unsubscribe = app.bus.subscribe(event => {
      if (event.type === 'WRONG_ACTION') {
        missed.add(app.mission.current.id);
        window.clearTimeout(timer);
        timer = undefined;
        // Answers already judged right still count, even if they were not shown yet.
        awardBonusStars(`combo:${caseKey}`, comboStars(total + waiting.length));
        waiting = [];
        total = 0;
        setRun(0);
        return;
      }
      const count = judgedRight(event, app, missed);
      if (!count) return;
      const selector = judgedPieces[event.type as keyof typeof judgedPieces];
      const pieces = selector ? [...document.querySelectorAll(selector)] : [];
      for (let i = 0; i < count; i += 1) waiting.push(pieces[i] ?? null);
      // Leave the sound of the answer itself a moment of its own.
      timer ??= window.setTimeout(next, 130);
    });
    return () => { unsubscribe(); window.clearTimeout(timer); };
  // The engine lives as long as the page.
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  return run;
}
