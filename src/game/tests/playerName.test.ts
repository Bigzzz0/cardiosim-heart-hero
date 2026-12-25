import assert from 'node:assert/strict';
import test from 'node:test';
import { cleanName, isPlaceholderName, nameLimit, nameProblem, readName, roundName, saveName } from '../../course/playerName';
import { start } from '../../course/session';

const store = new Map<string, string>();
let blocked = false;
Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: {
  getItem: (key: string) => { if (blocked) throw Error('blocked'); return store.get(key) ?? null; },
  setItem: (key: string, value: string) => { if (blocked) throw Error('blocked'); store.set(key, value); },
} });

test('names are stored as one tidy line', () => {
  assert.equal(cleanName('  นางสาว  ใจดี\n รักพยาบาล\u200b '), 'นางสาว ใจดี รักพยาบาล');
  assert.equal(cleanName('Ann\tO’Neil'), 'Ann O’Neil');
  assert.equal(cleanName('   '), '');
});

test('Thai and English names pass, everything the certificate cannot carry is named', () => {
  for (const name of ['ใจดี รักพยาบาล', 'พ.ต.หญิง กุลธิดา ณ อยุธยา', 'Mary-Jane O’Neil', "D'Arcy (May) Li", 'ฐิติ', 'Louis 14th'])
    assert.equal(nameProblem(name), null, name);
  assert.equal(nameProblem('  '), 'empty');
  assert.equal(nameProblem('ก'), 'short');
  assert.equal(nameProblem('12 34'), 'short');
  assert.equal(nameProblem('Guest'), 'short');
  assert.equal(nameProblem('me@kku.ac.th'), 'characters');
  assert.equal(nameProblem('ใจดี 🩺'), 'characters');
  assert.equal(nameProblem('ก'.repeat(nameLimit)), null);
  assert.equal(nameProblem('ก'.repeat(nameLimit + 1)), 'long');
});

test('each account keeps its own answer, and later is remembered as an answer', () => {
  assert.equal(readName('a'), null);
  assert.equal(saveName('a', ' ใจดี  รักเรียน '), true);
  assert.equal(readName('a'), 'ใจดี รักเรียน');
  assert.equal(readName('b'), null);
  saveName('b', '');
  assert.equal(readName('b'), '');
  store.set('cardiosim.certificateName.v1:c', '<img>');
  assert.equal(readName('c'), '', 'an unusable stored value is treated as missing');
});

test('blocked storage keeps the name for this page only', () => {
  blocked = true;
  assert.equal(readName('d'), null);
  assert.equal(saveName('d', 'ใจดี รักเรียน'), false);
  assert.equal(readName('d'), 'ใจดี รักเรียน');
  blocked = false;
  assert.equal(saveName('d', 'ใจดี รักสอน'), true);
  assert.equal(readName('d'), 'ใจดี รักสอน');
  assert.equal(store.get('cardiosim.certificateName.v1:d'), 'ใจดี รักสอน');
});

test('a round shows the right name', () => {
  const placeholder = start({ studentId: 'x', name: 'ผู้เล่น' });
  const typed = start({ studentId: 'x', name: 'ชื่อเดิม' });
  assert.ok(isPlaceholderName('Guest') && isPlaceholderName('') && !isPlaceholderName('ใจดี'));
  assert.equal(roundName(placeholder, null), '');
  assert.equal(roundName(placeholder, 'ชื่อใหม่'), 'ชื่อใหม่');
  assert.equal(roundName(typed, 'ชื่อใหม่'), 'ชื่อเดิม', 'a shared Guest device keeps the name typed for the round');
  assert.equal(roundName(typed, 'ชื่อใหม่', true), 'ชื่อใหม่', 'an account shows its corrected name');
  assert.equal(roundName(typed, '', true), 'ชื่อเดิม');
  typed.telemetry.certificateDates = ['2026-12-25T00:00:00.000Z'];
  assert.equal(roundName(typed, 'ชื่อใหม่', true), 'ชื่อเดิม', 'an issued certificate keeps its name');
});
