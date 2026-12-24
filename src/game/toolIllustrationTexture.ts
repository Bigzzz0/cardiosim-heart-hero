import { createElement } from 'react';
import { flushSync } from 'react-dom';
import { createRoot } from 'react-dom/client';
import { hasToolCustomArt, ToolCustomArt } from './components/ToolCustomArt';

const cache = new Map<string, string>();

export function toolIllustrationTexture(toolId: string): string | undefined {
  if (!hasToolCustomArt(toolId)) return undefined;
  const cached = cache.get(toolId);
  if (cached) return cached;
  if (typeof document === 'undefined') return undefined;
  const host = document.createElement('div');
  const root = createRoot(host);
  let markup = '';
  try {
    flushSync(() => root.render(createElement(ToolCustomArt, { toolId })));
    const svg = host.querySelector('svg');
    if (svg) {
      svg.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
      svg.setAttribute('width', '192');
      svg.setAttribute('height', '160');
      markup = svg.outerHTML;
    }
  } finally {
    root.unmount();
  }
  if (!markup) return undefined;
  const uri = 'data:image/svg+xml;base64,' + btoa(markup);
  cache.set(toolId, uri);
  return uri;
}
