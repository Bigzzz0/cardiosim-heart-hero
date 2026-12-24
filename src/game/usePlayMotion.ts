import { useEffect } from 'react';
import { burst, burstFrom } from '../course/effects';
import { playOnce } from '../course/feedback';
import { reducedMotion } from '../course/preferences';
import type { PlayableCaseEngine } from './core/PlayableCaseEngine';
import type { MissionState, Point } from './types';

const cards = '.answer-option,.answer-slot-wrap,.workbench-object,.workbench-target,[data-activity-item],[data-activity-zone],.balance-options button,.rhythm-cards label,.safety-round';

/** Panels rise into place and deal their cards out; right and wrong answers are felt, not only read. */
export function usePlayMotion(app: PlayableCaseEngine, mission: MissionState, toScreen: (point: Point) => Point | null) {
  useEffect(() => {
    if (reducedMotion()) return;
    const panel = document.querySelector<HTMLElement>('.storybook-game .mission-panel');
    if (!panel || panel.classList.contains('mission-collapsed')) return;
    playOnce(panel, [{ opacity: 0, translate: '0 46px', scale: '.965' }, { opacity: 1, translate: '0 -5px', scale: '1.006', offset: .66 }, { opacity: 1, translate: '0 0', scale: '1' }], 460);
    const deal = window.requestAnimationFrame(() => {
      [...panel.querySelectorAll<HTMLElement>(cards)].slice(0, 16).forEach((card, index) => {
        card.animate([{ opacity: 0, translate: '0 18px', scale: '.94' }, { opacity: 1, translate: '0 0', scale: '1' }],
          { duration: 300, delay: 130 + index * 38, easing: 'cubic-bezier(.2,1.3,.4,1)', fill: 'backwards' });
      });
    });
    return () => window.cancelAnimationFrame(deal);
  }, [mission]);

  useEffect(() => app.bus.subscribe(event => {
    const panel = document.querySelector('.storybook-game .mission-panel');
    if (event.type === 'WRONG_ACTION') {
      if (!event.interaction && app.mission.current.kind === 'decision') playOnce(panel, [
        { translate: '0 0' }, { translate: '-9px 0', offset: .18 }, { translate: '7px 0', offset: .4 }, { translate: '-4px 0', offset: .64 }, { translate: '0 0' },
      ], 380);
      return;
    }
    if (event.type === 'ASSESSMENT_RECORDED' && event.interaction?.point) {
      const at = toScreen(event.interaction.point);
      if (at) burst(at, 'heart', { count: 11, spread: 80 });
    }
    if (event.type === 'ACTIVITY_STEP_COMPLETED') burstFrom(panel?.querySelector('.med-quest-node.is-current'), 'spark', { count: 9, spread: 52, lift: 16 });
    if (['DECISION_CORRECT', 'ACTIVITY_CONFIRMED', 'ECG_CONFIRMED'].includes(event.type)) {
      const button = [...document.querySelectorAll('.mission-panel .full-primary, .ecg-mobile-actions .primary')].find(node => node.getClientRects().length);
      burstFrom(button ?? panel, 'confetti', { count: 26, spread: 150, lift: 90 });
    }
  // The bus and the screen conversion live as long as the page.
  }), []); // eslint-disable-line react-hooks/exhaustive-deps
}
