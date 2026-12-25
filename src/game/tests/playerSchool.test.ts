import assert from 'node:assert/strict';
import test from 'node:test';
import { institutionLimit, readSchool, saveSchool, schoolLine } from '../../course/playerSchool';

const store = new Map<string, string>();
let blocked = false;
const guard = () => { if (blocked) throw Error('blocked'); };
Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: {
  getItem: (key: string) => { guard(); return store.get(key) ?? null; },
  setItem: (key: string, value: string) => { guard(); store.set(key, value); },
  removeItem: (key: string) => { guard(); store.delete(key); },
} });
const none = { institution: '', year: '' };

test('each owner keeps their own institution and year, and clearing removes them', () => {
  assert.deepEqual(readSchool('a'), none);
  assert.equal(saveSchool('a', { institution: ' คณะพยาบาลศาสตร์\n มข. ', year: '3' }), true);
  assert.deepEqual(readSchool('a'), { institution: 'คณะพยาบาลศาสตร์ มข.', year: '3' });
  assert.deepEqual(readSchool('b'), none);
  saveSchool('a', none);
  assert.equal(store.size, 0);
});

test('damaged or foreign values read as unanswered', () => {
  for (const raw of ['{', 'null', '[]', '{"institution":5,"year":"9"}']) {
    store.set('cardiosim.playerSchool.v1:c', raw);
    assert.deepEqual(readSchool('c'), none, raw);
  }
  saveSchool('c', { institution: 'ก'.repeat(institutionLimit + 5), year: '1' });
  assert.equal(readSchool('c').institution.length, institutionLimit);
});

test('blocked storage keeps the answer for this page only', () => {
  blocked = true;
  assert.equal(saveSchool('d', { institution: 'มข.', year: 'other' }), false);
  assert.deepEqual(readSchool('d'), { institution: 'มข.', year: 'other' });
  blocked = false;
});

test('the round line matches the login form', () => {
  assert.equal(schoolLine({ institution: 'คณะพยาบาลศาสตร์', year: '3' }), 'คณะพยาบาลศาสตร์ ชั้นปีที่ 3');
  assert.equal(schoolLine({ institution: 'มข.', year: 'other' }), 'มข.');
  assert.equal(schoolLine(none), '');
});
