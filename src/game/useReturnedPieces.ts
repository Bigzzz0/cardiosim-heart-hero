import { useEffect } from 'react';
import { flyHome, ghostOf } from './heldPiece';
import { rejectedSlot } from './playerText';
import { playCue } from './systems/sfx';
import type { PlayableCaseEngine } from './core/PlayableCaseEngine';

const visible = (selector: string) => [...document.querySelectorAll<HTMLElement>(selector)].find(node => node.getClientRects().length);

/**
 * When a board is judged, the pieces the game names as wrong go back to their tray.
 * Nothing more is given away than the feedback text already says.
 */
export function useReturnedPieces(app: PlayableCaseEngine) {
  useEffect(() => {
    let timer: number | undefined;
    const unsubscribe = app.bus.subscribe(event => {
      if (event.type !== 'WRONG_ACTION' || event.interaction) return;
      const mission = app.mission.current;
      if (mission.kind === 'placement') {
        // The engine has already taken the wrong leads off. The page still shows them until the next render.
        const wrong = [...document.querySelectorAll<HTMLElement>('[data-ecg-attached]')].filter(lead =>
          lead.getClientRects().length && !app.ecg.placements[lead.dataset.ecgAttached!]);
        wrong.forEach((lead, index) => flyHome(ghostOf('lead', lead), visible(`[data-ecg-tray-lead="${lead.dataset.ecgAttached}"]`),
          { refused: true, from: lead.getBoundingClientRect(), delay: index * 70 }));
        // The large chest board draws its own flight.
        if (!wrong.length) playCue('return');
        return;
      }
      const misfiled = app.misfiledItems();
      if (misfiled.length) {
        const placed = { ...app.activityPlacements };
        // Bring the glasses into view before anything leaves them.
        visible(`[data-filed-item="${CSS.escape(misfiled[0])}"]`)?.scrollIntoView({ block: 'nearest' });
        window.clearTimeout(timer);
        timer = window.setTimeout(() => {
          const wrong = misfiled.filter(id => app.activityPlacements[id] === placed[id]);
          if (app.mission.current !== mission || app.mission.decisionConfirmed) return;
          wrong.forEach((id, index) => {
            const slip = visible(`[data-filed-item="${CSS.escape(id)}"]`);
            const token = visible(`[data-activity-item="${CSS.escape(id)}"]`);
            if (slip) flyHome(ghostOf('piece', slip), token, { refused: true, from: slip.getBoundingClientRect(), delay: index * 70 });
          });
          app.returnItems(wrong);
        }, 420);
        return;
      }
      const slot = rejectedSlot(mission.decision, app.mission.decisions, app.feedback);
      const entry = slot && app.mission.decisions.find(value => value.startsWith(`${slot}::`));
      if (!slot || !entry) return;
      window.clearTimeout(timer);
      // First the slot shows that it is wrong, then its card leaves.
      timer = window.setTimeout(() => {
        if (app.mission.current !== mission || app.mission.decisionConfirmed || !app.mission.decisions.includes(entry)) return;
        const pocket = visible(`[data-answer-slot="${CSS.escape(slot)}"]`), slip = pocket?.querySelector('.placed-slip');
        // The reason has just taken room from the board, so the slot may have slipped out of view.
        const tray = pocket?.closest('.answer-slots');
        pocket?.scrollIntoView({ block: tray && tray.clientHeight < pocket.offsetHeight ? 'start' : 'nearest' });
        if (slip) flyHome(ghostOf('card', slip), visible(`[data-answer-option="${CSS.escape(entry.split('::')[1])}"]`), { refused: true, from: slip.getBoundingClientRect() });
        app.removeDecisionSlot(slot);
      }, 420);
    });
    return () => { unsubscribe(); window.clearTimeout(timer); };
  // The engine lives as long as the page.
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
}
