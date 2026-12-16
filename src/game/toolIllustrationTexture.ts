import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { hasToolCustomArt, ToolCustomArt } from './components/ToolCustomArt';

export function toolIllustrationTexture(toolId: string): string | undefined {
  if (!hasToolCustomArt(toolId)) return undefined;
  const markup = renderToStaticMarkup(createElement(ToolCustomArt, { toolId }));
  const svg = markup.replace('<svg ', '<svg xmlns="http://www.w3.org/2000/svg" width="192" height="160" ');
  return 'data:image/svg+xml;base64,' + btoa(svg);
}
