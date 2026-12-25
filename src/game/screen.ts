// The interface grows with the window through the root font size (src/ui-scale.css).
const rootSize = () => parseFloat(getComputedStyle(document.documentElement).fontSize) || 16;

export const uiScale = () => rootSize() / 16;

/** Screen px of a computed CSS length such as "96px" or "6rem"; anything else is 0. */
export function lengthPx(value: string, rem = rootSize()) {
  const amount = parseFloat(value) || 0;
  return /rem\s*$/.test(value) ? amount * rem : amount;
}

/** Upright or on its side: the same screens as (--phone) in scripts/postcss-ui-scale.js. */
export const isPhone = (width = window.innerWidth, height = window.innerHeight) =>
  width <= 760 || width <= 1119 && height <= 450;
