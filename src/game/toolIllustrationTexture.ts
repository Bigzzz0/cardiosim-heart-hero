import { createElement } from 'react';
import { createRoot } from 'react-dom/client';
import { flushSync } from 'react-dom';
import { hasToolCustomArt, ToolCustomArt } from './components/ToolCustomArt';

/** Draw the tray's own SVG once, so the room can hold the same tool. The browser serializes it: the server renderer costs 24 KB. */
export function toolIllustrationTexture(toolId: string): string | undefined {
  if (!hasToolCustomArt(toolId)) return undefined;
  const host = document.createElement('div');
  const root = createRoot(host);
  flushSync(() => root.render(createElement(ToolCustomArt, { toolId })));
  const svg = host.querySelector('svg');
  if (!svg) return undefined;
  svg.setAttribute('width', '192');
  svg.setAttribute('height', '160');
  const markup = new XMLSerializer().serializeToString(svg);
  root.unmount();
  return 'data:image/svg+xml;base64,' + btoa(markup);
}
