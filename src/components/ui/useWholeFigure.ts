import { useLayoutEffect, type RefObject } from 'react';
import { reducedMotion } from '../../course/preferences';

const seen = new Set<string>();

/**
 * A figure drawn from many pictures stays hidden until all of them are here, so a slow connection
 * never shows a hat and a hand without the nurse. Once seen, she is there from the first frame.
 */
export function useWholeFigure(host: RefObject<Element>) {
  useLayoutEffect(() => {
    const figure = host.current?.closest<SVGSVGElement>('svg') ?? host.current?.querySelector('svg');
    const missing = figure ? [...figure.querySelectorAll('image')].map(image => image.href.baseVal).filter(url => !seen.has(url)) : [];
    if (!figure || !missing.length) return;
    let shown = false;
    const show = (fade: boolean) => {
      if (shown) return;
      shown = true;
      window.clearTimeout(limit);
      figure.style.opacity = '';
      if (fade && !reducedMotion()) figure.animate({ opacity: [0, 1] }, { duration: 260, easing: 'ease-out' });
    };
    figure.style.opacity = '0';
    // One picture that never arrives must not keep her away.
    const limit = window.setTimeout(() => show(true), 8000);
    void Promise.allSettled(missing.map(async url => {
      const picture = new Image();
      picture.src = url;
      await picture.decode();
      seen.add(url);
    })).then(() => show(true));
    return () => show(false);
  }, [host]);
}
