import assert from 'node:assert/strict';
import test from 'node:test';
import { exportPractice, importPractice, maxTransferBytes } from '../../backend/portableCheckpoint';
import { start } from '../../course/session';
import { checkpointKey } from '../../types/courseProgress';
import { getGameCase } from '../cases';
import { PlayableCaseEngine } from '../core/PlayableCaseEngine';
import { parseCheckpoint, serializeCheckpoint } from '../core/checkpoint';

function device() {
  const data = new Map<string, string>();
  return {
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => { data.set(key, value); },
  } as Storage;
}

for (const key of ['case-01', 'case-02']) {
  test(key + ' carries practice only within the right round and does not overwrite an existing checkpoint', async () => {
    const round = start({ studentId: 'cardiosim-account:demo:kku', name: 'Private nickname' });
    round.step = 'cases';
    const config = getGameCase(key);
    const game = new PlayableCaseEngine(config);
    assert.ok(game.mission.jumpTo('ASSESSMENT'));
    const slot = checkpointKey(config.id, 'round:' + round.id);
    const a = device(), b = device();
    a.setItem(slot, serializeCheckpoint(game.checkpoint()));
    const file = await exportPractice(round, a);
    assert.ok(file);
    const raw = await file.text();
    assert.ok(!raw.includes(round.owner) && !raw.includes(round.telemetry.student.name));
    const current = async () => true;
    assert.equal(await importPractice({ ...round, owner: 'someone-else' }, file, b, current), 'mismatch');
    assert.equal(await importPractice({ ...round, id: 'other-round' }, file, b, current), 'mismatch');
    assert.equal(await importPractice(round, file, b, async () => false), 'changed');
    await assert.rejects(importPractice(round, new Blob([new Uint8Array(maxTransferBytes + 1)]), b, current));
    await assert.rejects(importPractice(round, new Blob([raw.replace(/ASSESSMENT/g, 'INVALID_STAGE')]), b, current));
    assert.equal(b.getItem(slot), null);
    assert.equal(await importPractice(round, file, b, current), 'imported');
    assert.equal(parseCheckpoint(b.getItem(slot)!, config)?.mission, 'ASSESSMENT');
    b.setItem(slot, 'newer');
    assert.equal(await importPractice(round, file, b, current), 'exists');
    assert.equal(b.getItem(slot), 'newer');
    assert.equal(await exportPractice({ ...round, step: 'results' }, a), null);
  });
}
