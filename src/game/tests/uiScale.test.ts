import test from 'node:test';
import assert from 'node:assert/strict';
import { expandScreens, toRem } from '../../../scripts/postcss-ui-scale.js';
import { isPhone, lengthPx } from '../screen';

test('styles written in px follow the root size, hairlines and pictures do not', () => {
  assert.equal(toRem('16px'), '1rem');
  assert.equal(toRem('calc(100vw - 24px)'), 'calc(100vw - 1.5rem)');
  assert.equal(toRem('-8px .5px 1px'), '-0.5rem .5px 1px');
  assert.equal(toRem('url(a-16px.webp)'), 'url(a-16px.webp)');
  assert.equal(toRem('repeat(2, 1fr)'), 'repeat(2, 1fr)');
});

test('the phone and roomy screens in CSS match the ones in code', () => {
  assert.equal(expandScreens('(--phone) and (orientation: landscape)'),
    '(max-width: 760px) and (orientation: landscape), (max-width: 1119px) and (max-height: 450px) and (orientation: landscape)');
  assert.equal(expandScreens('(max-width: 380px)'), '(max-width: 380px)');
  const matches = (query: string, width: number, height: number) => expandScreens(query).split(', ').some(part =>
    [...part.matchAll(/\((min|max)-(width|height): (\d+)px\)/g)].every(([, edge, side, value]) => {
      const size = side === 'width' ? width : height;
      return edge === 'min' ? size >= Number(value) : size <= Number(value);
    }));
  for (const [width, height] of [[320, 568], [390, 844], [844, 390], [932, 430], [667, 375], [768, 1024], [1024, 768], [1120, 430], [1366, 768], [2560, 1440]]) {
    assert.equal(matches('(--phone)', width, height), isPhone(width, height), `${width}x${height}`);
    assert.equal(matches('(--roomy)', width, height), !isPhone(width, height), `${width}x${height}`);
  }
});

test('computed lengths come back in screen px', () => {
  assert.equal(lengthPx('6rem', 20), 120);
  assert.equal(lengthPx(' 96px', 20), 96);
  assert.equal(lengthPx('', 20), 0);
});
