import test from 'node:test';
import assert from 'node:assert/strict';
import { verticalSlice } from '../cases/verticalSlice';
import { ECGSystem } from '../systems/ECGSystem';
import { boardTagOffsets, cablePath, leadDock, leadTagOffsets, paintLeadGuides, railPort, siteCable } from '../ecgVisuals';
import { plugAngle, plugReach } from '../electrodeArt';
import { distanceToPath, pathsCross } from './paths';

test('all ECG docking wells sit inside the board, below the torso, centered on existing drag points', () => {
  const { board, tray, image } = verticalSlice.ecg.layout;
  const slots = verticalSlice.ecg.targets.map((_, index) => leadDock(tray, index));
  slots.forEach((slot, index) => {
    assert.equal(slot.x, tray.x + tray.slots[index] % tray.columns * tray.spacing);
    assert.equal(slot.y, tray.y + Math.floor(tray.slots[index] / tray.columns) * tray.rowHeight);
    assert(slot.x - slot.width / 2 > board.x && slot.x + slot.width / 2 < board.x + board.width);
    assert(slot.y - slot.height / 2 > image.y + image.height);
    assert(slot.y + slot.height / 2 < board.y + board.height);
    for (const other of slots.slice(0, index)) assert(
      Math.abs(slot.x - other.x) >= slot.width || Math.abs(slot.y - other.y) >= slot.height, 'wells never overlap');
  });
});

test('identification tags stay apart even when leads are swapped', () => {
  for (const offsets of [leadTagOffsets, boardTagOffsets]) {
    const tags = verticalSlice.ecg.targets.map(t => ({ x: t.x + offsets[t.id][0], y: t.y + offsets[t.id][1] }));
    for (const a of tags) for (const b of tags)
      if (a !== b) assert(Math.abs(a.x - b.x) >= 24 || Math.abs(a.y - b.y) >= 18);
  }
});

test('choosing different leads never reveals the answer on the torso', () => {
  const { targets, layout } = verticalSlice.ecg;
  const ecg = new ECGSystem(targets);
  for (const step of ['cotton', 'alcohol', 'gel'] as const) { ecg.selectPreparation(step); ecg.completePreparation(); }
  const render = (selected: string) => {
    ecg.selected = selected;
    const sites: number[][] = [];
    const brush = {
      fillStyle() { return this; }, lineStyle() { return this; }, clear() { return this; },
      lineBetween() { return this; }, strokeRoundedRect() { return this; }, strokeCircle() { return this; },
      fillCircle(...values: number[]) { sites.push(values); return this; },
    };
    paintLeadGuides(brush as unknown as Parameters<typeof paintLeadGuides>[0], ecg, layout.tray, targets[2], false);
    return sites;
  };
  assert.equal(render('V1').length, targets.length);
  assert.deepEqual(render('V2'), render('V4'));
  ecg.place('V1', targets[3]);
  const remaining = render('V3');
  assert.equal(remaining.length, targets.length - 1);
  assert(!remaining.some(([x, y]) => x === targets[3].x && y === targets[3].y));
});

test('lead cable bends remain attached at rest and in every drag direction', () => {
  const socket = { x: 432, y: 485 };
  for (const start of [...verticalSlice.ecg.targets, socket, { x: 320, y: 600 }]) {
    const path = cablePath(start, socket);
    assert.deepEqual(path[0], { x: start.x, y: start.y });
    assert.deepEqual(path[path.length - 1], socket);
    assert(path.every(p => Number.isFinite(p.x) && Number.isFinite(p.y)));
  }
});

test('no cable crosses another or runs over a well, whichever lead is on whichever site', () => {
  // The run is a property of the site alone, so these ten paths cover every arrangement of the leads.
  const { targets, layout: { tray } } = verticalSlice.ecg;
  const cables = targets.map(site => ({ site, path: siteCable(site, tray) }));
  const wellTop = Math.min(...targets.map((_, index) => leadDock(tray, index)).map(well => well.y - well.height / 2));
  for (const [i, { site, path }] of cables.entries()) {
    assert.deepEqual(path[path.length - 1], railPort(site, tray));
    assert(path.every(point => point.y < wellTop), `${site.id} stays above the wells`);
    for (const other of cables.slice(i + 1)) {
      assert(!pathsCross(path, other.path), `${site.id} crosses ${other.site.id}`);
      assert(Math.abs(railPort(site, tray).x - railPort(other.site, tray).x) >= 17, 'plugs stand apart');
    }
    for (const other of targets) if (other !== site)
      assert(distanceToPath(other, path) > 11, `${site.id} runs over ${other.id}`);
  }
});

test('the plug of an electrode on the board ends on the cable that hangs from its site', () => {
  const { targets, layout: { tray, image } } = verticalSlice.ecg, reach = plugReach * image.width;
  for (const site of targets) {
    const path = siteCable(site, tray), angle = plugAngle(path, reach);
    assert.deepEqual(path[0], { x: site.x, y: site.y });
    assert(distanceToPath({ x: site.x + Math.cos(angle) * reach, y: site.y + Math.sin(angle) * reach }, path) < .5, site.id);
  }
});
