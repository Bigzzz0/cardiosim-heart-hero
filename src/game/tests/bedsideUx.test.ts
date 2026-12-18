import assert from 'node:assert/strict';
import test from 'node:test';
import { matchesRecord, nextControl, recordClock } from '../components/bedsideUx';
import type { ChartEntry } from '../types';

const record: ChartEntry = {
  id: 'hidden-id', title: 'ข้อมูลตัวอย่าง', section: 'History', source: 'private-metadata',
  mission: 'PATIENT_INFORMATION', text: 'คำตอบที่บันทึก', at: 0,
};
const format = () => 'SpO₂ 98%';

test('record search matches Thai section, title and visible text, not hidden data', () => {
  const matches = (q: string) => matchesRecord(record, 'ประวัติผู้ป่วย', q, format);
  for (const q of [' ตัวอย่าง ', 'ประวัติ', 'ที่บันทึก', '  ']) assert.equal(matches(q), true);
  for (const q of ['private-metadata', 'hidden-id', 'spo2', 'PATIENT_INFORMATION']) assert.equal(matches(q), false);
});

test('search finds only the displayed simulation time and mission label', () => {
  const search = (q: string, at = 65000, title?: string) =>
    matchesRecord({ ...record, at }, 'ประวัติผู้ป่วย', q, format, title);
  assert.equal(search('๐๑:๐๕'), true);
  assert.equal(search('01:06'), false);
  assert.equal(search('01'), false, 'a plain numeric reading must not match a minute component');
  assert.equal(search('00:00', NaN), false, 'unknown times must not become midnight');
  assert.equal(search('พบระหว่าง ขั้นตอนตัวอย่าง', 0, 'ขั้นตอนตัวอย่าง'), true);
  assert.equal(search('ขั้นตอนตัวอย่าง'), false, 'no mission title displayed');
  assert.equal(search('PATIENT_INFORMATION', 0, 'ขั้นตอนตัวอย่าง'), false);
});

test('snapshot search normalizes units and Thai digits without exposing replaced text', () => {
  const snapshot = { ...record, captureVitals: true,
    vitals: { hr: null, bpSystolic: null, bpDiastolic: null, rr: null, spo2: 98 } };
  assert.equal(matchesRecord(snapshot, 'สัญญาณชีพ', ' spo2   ๙๘ ', format), true);
  assert.equal(matchesRecord(snapshot, 'สัญญาณชีพ', record.text, format), false);
});

test('control navigation wraps in either responsive orientation and respects the native tab order', () => {
  assert.equal(nextControl('ArrowLeft', 0, 3, 'both'), 2);
  assert.equal(nextControl('ArrowDown', 2, 3, 'both'), 0);
  assert.equal(nextControl('Home', 1, 3, 'both'), 0);
  assert.equal(nextControl('End', 0, 3, 'both'), 2);
  assert.equal(nextControl('Tab', 1, 3, 'both'), undefined);
  assert.equal(nextControl('ArrowUp', 1, 3, 'x'), undefined);
  assert.equal(nextControl('ArrowLeft', 1, 3, 'y'), undefined);
  assert.equal(nextControl('ArrowUp', -1, 0, 'both'), undefined);
});

test('chart time uses elapsed minutes, never a wall clock or an invented timestamp', () => {
  assert.equal(recordClock(0), '00:00');
  assert.equal(recordClock(59999), '00:59');
  assert.equal(recordClock(3601000), '60:01');
  assert.equal(recordClock(-1), null);
  assert.equal(recordClock(NaN), null);
});
