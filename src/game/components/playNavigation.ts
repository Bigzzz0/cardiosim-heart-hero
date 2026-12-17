import type {KeyboardEvent} from 'react';

// Walk only the visible control order. A disabled square is skipped, never
// activated; the two-column ECG diagram keeps up/down on the same side.
export function playGridIndex(key: string, current: number, enabled: boolean[], columns = 0) {
  if (current<0 || current>=enabled.length) return null;
  if (key==='Home') return enabled.indexOf(true);
  if (key==='End') return enabled.lastIndexOf(true);
  const vertical=key==='ArrowUp'||key==='ArrowDown';
  if (!vertical && key!=='ArrowLeft' && key!=='ArrowRight') return null;
  const sign=key==='ArrowLeft'||key==='ArrowUp' ? -1 : 1;
  const step=sign*(vertical && columns ? columns : 1);
  for (let i=current+step;i>=0 && i<enabled.length;i+=step) {
    if (!vertical && columns && Math.floor(i/columns)!==Math.floor(current/columns)) break;
    if (enabled[i]) return i;
  }
  return current;
}

export function focusPlayGrid(event:KeyboardEvent<HTMLElement>, selector:string, columns = 0) {
  if (event.ctrlKey || event.metaKey || event.altKey || event.shiftKey) return;
  const buttons = Array.from(event.currentTarget.querySelectorAll<HTMLButtonElement>(selector));
  const index = playGridIndex(event.key, buttons.findIndex(b=>b===event.target), buttons.map(b=>!b.disabled), columns);
  if (index===null) return;
  event.preventDefault();
  event.stopPropagation();
  buttons[index]?.focus();
}
