export function nextButtonRow(current: HTMLButtonElement, buttons: NodeListOf<HTMLButtonElement>, direction: -1 | 1) {
  // Read the current layout, not a fixed column count or an animated transform.
  // A short, centered final row can start in a different column.
  const top = current.offsetTop;
  const center = current.offsetLeft + current.offsetWidth / 2;
  let closest: HTMLButtonElement | undefined;
  let rowDistance = Infinity;
  let columnDistance = Infinity;
  for (const button of buttons) {
    const row = (button.offsetTop - top) * direction;
    if (row <= 0 || row > rowDistance) continue;
    const column = Math.abs(button.offsetLeft + button.offsetWidth / 2 - center);
    if (row < rowDistance || column < columnDistance) {
      closest = button;
      rowDistance = row;
      columnDistance = column;
    }
  }
  return closest;
}
