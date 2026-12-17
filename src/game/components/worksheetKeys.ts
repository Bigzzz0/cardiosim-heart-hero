import type {KeyboardEvent} from 'react';

// Operate on the enclosing activity, leaving the reviewed fields and the
// native select controls untouched. Never advance during IME composition.
export function nextWorksheetEntry(event:KeyboardEvent<HTMLElement>) {
  const source=event.target;
  if(!(source instanceof HTMLInputElement) || source.disabled || event.key!=='Enter' ||
      event.nativeEvent.isComposing || event.keyCode===229 || event.repeat ||
      event.ctrlKey || event.altKey || event.metaKey) return;
  const grid=source.closest('.activity-fields-grid');
  const controls=Array.from(grid?.querySelectorAll<HTMLInputElement|HTMLSelectElement>('input:enabled,select:enabled') ?? []);
  const index=controls.indexOf(source);
  if(index<0) return;
  event.preventDefault();
  const next=controls[index+(event.shiftKey?-1:1)];
  if(next) next.focus();
  else if(!event.shiftKey) source.blur();
}

// Set only the software-keyboard affordance, never a value, label or rule.
export function worksheetKeyHints(panel:HTMLDivElement|null) {
  panel?.querySelectorAll('.activity-fields-grid').forEach(grid=>{
    const entries=grid.querySelectorAll('input,select');
    entries.forEach((entry,index)=>{
      if(entry instanceof HTMLInputElement) entry.enterKeyHint=index===entries.length-1 ? 'done' : 'next';
    });
  });
}
