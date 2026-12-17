import test from 'node:test';
import assert from 'node:assert/strict';
import { verticalSlice } from '../cases/verticalSlice';
import { examCenterY, stationFrame } from '../roomFraming';

test('the mobile camera reserves room for hand feedback without hiding the head target', () => {
  const z = 844 / 720;
  const center = examCenterY(390, z, 844, verticalSlice.hotspots, 140, 505);
  const y = (id: string) => (verticalSlice.hotspots.find(t => t.id === id)!.y - center) * z + 422;
  assert(y('finger') + 22 + 50 <= 505);
  assert(y('head') - 32 * z >= 140);
  assert.equal(examCenterY(390, 1, 844, verticalSlice.hotspots, 140, 640), 390);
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
