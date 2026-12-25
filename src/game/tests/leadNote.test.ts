import test from 'node:test';
import assert from 'node:assert/strict';
import { leadNote } from '../leadNote';
import { nearestSite, TAP_REACH } from '../chestTap';
import { suppliedECGLayout, suppliedECGTargets } from '../suppliedECGLayout';

const board = (text: string, more: Partial<Parameters<typeof leadNote>[0]> = {}) =>
  leadNote({ feedback: { kind: 'info', text }, selected: null, placed: new Set(), total: 10, confirmed: false, ...more });

test('the lead board always says the next step', () => {
  assert.match(board('เล่นต่อจากข้อมูลที่บันทึกไว้แล้ว'), /ลากสายไปวางบนหน้าอก/);
  assert.match(board('เตรียมผิวครบแล้ว · เลือกสาย ECG เพื่อเริ่มติดได้'), /ลากสายไปวางบนหน้าอก/);
  assert.equal(board('V2 วางแล้ว · 3/10 · กดปุ่มยืนยันเพื่อตรวจทั้งชุด', { placed: new Set(['V1', 'V2', 'RA']) }), 'ติดสาย V2 แล้ว เหลืออีก 7 สาย');
  assert.match(board('V6 วางแล้ว · 10/10 · x', { placed: new Set(suppliedECGTargets.map(t => t.id)) }), /กดยืนยัน/);
  assert.match(board('', { selected: 'V3' }), /ถือสาย V3 อยู่ แตะจุดที่จะวาง/);
  assert.match(board('', { selected: 'V3', placed: new Set(['V3']) }), /เพื่อย้าย/);
});

test('a verdict, a hint and a missed drop keep their own words', () => {
  for (const kind of ['error', 'success'] as const) assert.equal(leadNote({ feedback: { kind, text: 'คำตัดสิน' }, selected: 'V1', placed: new Set(), total: 10, confirmed: false }), 'คำตัดสิน');
  for (const text of ['เส้นหรือวงชี้จุดวาง ไม่บอกว่าสายไหนตรงจุดใด', 'ยังไม่เกาะตำแหน่ง · ลองวางใหม่ได้โดยไม่เสียคะแนน']) assert.equal(board(text), text);
});

test('a tap on the chest takes the nearest site, with one reach for every site', () => {
  const { image } = suppliedECGLayout;
  const drawn = { left: 40, top: 200, width: 300, height: 300 * image.height / image.width };
  const onScreen = (site: { x: number; y: number }) => ({
    x: drawn.left + (site.x - image.x) / image.width * drawn.width, y: drawn.top + (site.y - image.y) / image.height * drawn.height });
  for (const site of suppliedECGTargets) assert.equal(nearestSite(suppliedECGTargets, image, drawn, onScreen(site))?.id, site.id);
  for (const id of ['RA', 'LA', 'RL', 'LL']) {
    const site = suppliedECGTargets.find(target => target.id === id)!, at = onScreen(site);
    assert.equal(nearestSite([site], image, drawn, { x: at.x, y: at.y + TAP_REACH - 1 })?.id, id);
    assert.equal(nearestSite([site], image, drawn, { x: at.x, y: at.y + TAP_REACH + 1 }), undefined);
  }
  assert.equal(nearestSite(suppliedECGTargets, image, { ...drawn, width: 0 }, { x: 0, y: 0 }), undefined);
});
