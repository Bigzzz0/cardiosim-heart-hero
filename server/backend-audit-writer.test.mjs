import test from 'node:test';
import assert from 'node:assert/strict';
import { createAdminAuditWriter } from './backend-audit-writer.mjs';

const record = { actor: 'a'.repeat(64), report: 'players', status: 200, at: '2026-12-17T06:00:00.000Z' };
test('audit writer retains one outstanding write and permits recovery after its callback', async () => {
  const writes = [];
  const audit = createAdminAuditWriter((line, done) => writes.push({ line, done }));
  const first = audit({ ...record, q: 'fixture@example.invalid', answers: [1] });
  await assert.rejects(audit(record), /busy/);
  assert.equal(writes.length, 1);
  assert.deepEqual(JSON.parse(writes[0].line), { event: 'cardiosim_admin_report', ...record });
  writes[0].done(null, writes[0].line.length);
  await first;
  const next = audit({ ...record, actor: null, status: 401 });
  writes[0].done(new Error('stale callback'));
  await assert.rejects(audit(record), /busy/);
  writes[1].done(null, writes[1].line.length);
  await next;
});

test('audit writer refuses raw identities or partial writes, then recovers', async () => {
  let partial = true;
  const audit = createAdminAuditWriter((line, done) => done(null, partial ? line.length - 1 : line.length));
  await assert.rejects(audit({ ...record, actor: 'google:fixture' }), /invalid/i);
  await assert.rejects(audit(record), /unavailable/);
  partial = false;
  await audit(record);
});
