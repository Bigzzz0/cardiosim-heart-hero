// Player styles are written in px. The build turns them into rem, so one root
// font size (src/ui-scale.css) enlarges the whole interface on big monitors.
// Hairlines stay crisp, and drawing units inside an SVG are not screen lengths.
const drawingUnits = /^(stroke|r$|rx$|ry$|cx$|cy$|x$|y$)/;
// Rules and motions that move parts of an SVG figure: the nurse, her tools, the exam and heart art.
const artParts = /\.(cp-|nurse-cue|nurse2-pose|exam-needle|exam-bulb|ampoule-top|heart-art)/;
const artMotion = /^(cp-|cue-|nurse-|nurse2-|emote-)/;
const px = /(^|[^\w.#-])(-?(?:\d+\.?\d*|\.\d+))px\b/g;

export function toRem(value) {
  if (!value.includes('px') || value.includes('url(')) return value;
  return value.replace(px, (whole, before, digits) =>
    Math.abs(Number(digits)) <= 1 ? whole : `${before}${Number((digits / 16).toFixed(5))}rem`);
}

function insideArt(declaration) {
  const rule = declaration.parent;
  const outer = rule?.parent;
  if (outer?.type === 'atrule' && outer.name.endsWith('keyframes')) return artMotion.test(outer.params);
  return artParts.test(rule?.selector ?? '');
}

// Named screens for @media. A phone on its side is wider than many small tablets,
// so it is recognised by its height. src/game/screen.ts asks the same question.
const screens = {
  '(--phone)': ['(max-width: 760px)', '(max-width: 1119px) and (max-height: 450px)'],
  '(--roomy)': ['(min-width: 761px) and (min-height: 451px)', '(min-width: 1120px)'],
};

export function expandScreens(query) {
  let parts = query.split(',').map(part => part.trim());
  for (const [name, options] of Object.entries(screens)) {
    parts = parts.flatMap(part => part.includes(name) ? options.map(option => part.replace(name, option)) : part);
  }
  return parts.join(', ');
}

export default function uiScale() {
  return {
    postcssPlugin: 'cardiosim-ui-scale',
    OnceExit(root) {
      root.walkAtRules('media', rule => {
        if (rule.params.includes('(--')) rule.params = expandScreens(rule.params);
      });
      root.walkDecls(declaration => {
        if (drawingUnits.test(declaration.prop)) return;
        if (insideArt(declaration)) return;
        declaration.value = toRem(declaration.value);
      });
    },
  };
}
uiScale.postcss = true;
