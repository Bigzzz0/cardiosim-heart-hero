// The flying shapes must float over the lesson pages, never push them around.
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { createServer } from 'vite';

const server = await createServer({ server: { host: '127.0.0.1', port: 0, hmr: false, watch: null } });
let browser;
try {
  await server.listen();
  browser = await chromium.launch({
    channel: process.env.CARDIOSIM_BROWSER_CHANNEL || undefined,
    executablePath: process.env.CARDIOSIM_BROWSER_CHANNEL ? undefined : process.env.CARDIOSIM_CHROMIUM || undefined,
  });
  for (const reducedMotion of ['no-preference', 'reduce']) for (const viewport of [{ width: 1280, height: 800 }, { width: 390, height: 844 }]) {
    const page = await browser.newPage({ viewport, reducedMotion });
    await page.goto(server.resolvedUrls.local[0]);
    await page.waitForLoadState('networkidle');
    const seen = await page.evaluate(async () => {
      const { burst } = await import('/src/course/effects.ts');
      const height = () => document.documentElement.scrollHeight, before = height();
      burst({ x: 180, y: 300 }, 'confetti', { count: 30 });
      const pieces = [...document.querySelectorAll('.fx-piece')];
      return { before, after: height(), count: pieces.length,
        largest: Math.max(0, ...pieces.map(piece => piece.offsetHeight)),
        floating: pieces.every(piece => getComputedStyle(piece).position === 'fixed' && getComputedStyle(piece).pointerEvents === 'none') };
    });
    const still = reducedMotion === 'reduce';
    assert.equal(seen.count, still ? 0 : 30);
    assert.equal(seen.after, seen.before, 'the page keeps its height');
    assert(seen.floating && seen.largest <= 25, JSON.stringify(seen));
    await page.waitForFunction(() => !document.querySelector('.fx-piece'));
    if (still) assert.equal(await page.locator('.floating-bits svg').evaluateAll(nodes => nodes.filter(node => node.getAnimations().some(a => a.playState === 'running' && a.effect.getTiming().duration > 50)).length), 0, 'background shapes hold still');
    console.log(`PASS ${reducedMotion} ${viewport.width}px: shapes float and clean up.`);
    await page.close();
  }
} finally {
  await browser?.close();
  await server.close();
}
