/**
 * One soft tap for every button that has no sound of its own. The click runs
 * first; if anything else was heard because of it, the tap stays out of the way.
 */
export function listenForPresses(play: () => void, heardAt: () => number) {
  const press = (event: MouseEvent) => {
    const button = event.target instanceof Element
      ? event.target.closest<HTMLElement>('button,summary,[role="switch"],[role="tab"],input[type="checkbox"],input[type="radio"]') : null;
    if (!button || (button instanceof HTMLButtonElement && button.disabled) || button.getAttribute('aria-disabled') === 'true') return;
    const before = heardAt();
    setTimeout(() => { if (heardAt() === before) play(); }, 0);
  };
  document.addEventListener('click', press, true);
  return () => document.removeEventListener('click', press, true);
}
