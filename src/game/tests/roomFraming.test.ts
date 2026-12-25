import test from 'node:test';
import assert from 'node:assert/strict';
import { verticalSlice } from '../cases/verticalSlice';
import { examCenterY, fitTargetsIn, fitTargetsX, liftAboveTray, stationFrame } from '../roomFraming';

test('the mobile camera reserves room for hand feedback without hiding the head target', () => {
  const z = 844 / 720;
  const upperBody = verticalSlice.hotspots.filter(t => t.id !== 'leg');
  const center = examCenterY(390, z, 844, upperBody, 140, 505);
  const y = (id: string) => (verticalSlice.hotspots.find(t => t.id === id)!.y - center) * z + 422;
  assert(y('finger') + 22 + 50 <= 505);
  assert(y('head') - 32 * z >= 140);
  assert.equal(examCenterY(390, 1, 844, upperBody, 140, 640), 390);
  assert.equal(examCenterY(390, 1, 844, [], 140, 320), 390);
});

test('tablet ECG camera avoids both docks, leaving desktop and invalid dock readings alone', () => {
  const board = verticalSlice.ecg.layout.board;
  for (const [width, right] of [[820, 564], [1024, 750], [1180, 885]]) {
    const { centerX, zoom } = stationFrame(board, width, 600, width / 1000, 220, right);
    const start = width / 2 + (board.x - centerX) * zoom;
    assert(start >= 227 && start + board.width * zoom <= right - 7);
  }
  assert.deepEqual(stationFrame(board, 1440, 600, 1.25, 270, 1067), { centerX: 600, zoom: 1.25 });
  assert.deepEqual(stationFrame(board, 820, 600, .82, 560, 520), { centerX: 600, zoom: .82 });
});

test('a phone shows the shin point together with the chest, arm and finger', () => {
  const ids = ['chest', 'arm', 'finger', 'leg'];
  const targets = verticalSlice.hotspots.filter(t => ids.includes(t.id));
  const { centerX, zoom } = fitTargetsX(600, 844 / 720, 390, targets);
  for (const t of targets) {
    const x = (t.x - centerX) * zoom + 195;
    assert(x >= 33 && x <= 357, `${t.id} at ${x}`);
  }
  const upperBody = targets.filter(t => t.id !== 'leg');
  assert.deepEqual(fitTargetsX(600, 1, 768, upperBody), { centerX: 600, zoom: 1 });
});

test('the short landscape view does not lift the chest behind the top bar', () => {
  assert.equal(liftAboveTray(80, 70, 50), 20);
  assert.equal(liftAboveTray(12, 200, 50), 12);
  assert.equal(liftAboveTray(80, 30, 50), 0);
});

test('a phone on its side shows every exam point between the top bar and the tray', () => {
  const targets = verticalSlice.hotspots.filter(t => ['chest', 'arm', 'finger', 'leg'].includes(t.id));
  const open = { left: 8, top: 157, right: 407, bottom: 270 };
  const view = fitTargetsIn(open, 667, 375, .55, targets);
  if (!view) throw Error('no view');
  assert(view.zoom <= .55);
  for (const t of targets) {
    const x: number = (t.x - view.centerX) * view.zoom + 667 / 2;
    const y: number = (t.y - view.centerY) * view.zoom + 375 / 2;
    assert(x - 22 >= open.left && x + 22 <= open.right, `${t.id} x ${x}`);
    assert(y - 22 >= open.top && y + 22 <= open.bottom, `${t.id} y ${y}`);
  }
  assert.equal(fitTargetsIn({ ...open, bottom: 200 }, 667, 375, .55, targets), null);
});
