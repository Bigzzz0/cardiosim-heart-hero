import test from 'node:test';
import assert from 'node:assert/strict';
import { requestCertificateReceipt, readCertificateReceipt } from '../../backend/certificateReceipt';
import { progressScore } from '../../backend/progressScore';
import { start } from '../../course/session';

test('receipt failure stays unconfirmed; explicit retry sends only name/round and uses server name/email/date', async () => {
  const receipt = { roundId: 'r', name: 'First Chosen Name', email: 'account@example.test', issuedAt: '2026-12-29T05:00:00.000Z' };
  let calls = 0;
  const fetcher: typeof fetch = async (url, init) => {
    assert.equal(url, '/api/cardiosim/v1/certificate');
    assert.deepEqual(JSON.parse(init!.body as string), { roundId: 'r', name: 'Retry Spelling' });
    assert.equal(new Headers(init!.headers).get('X-Cardiosim-Owner'), 'google:synthetic');
    calls++;
    return calls === 1 ? Response.json({ error: 'backend_error' }, { status: 500 }) : Response.json({ certificate: receipt });
  };
  const signal = new AbortController().signal;
  await assert.rejects(requestCertificateReceipt('google:synthetic', 'r', 'Retry Spelling', signal, fetcher));
  assert.deepEqual(await requestCertificateReceipt('google:synthetic', 'r', 'Retry Spelling', signal, fetcher), receipt);
  assert.equal(readCertificateReceipt(receipt, 'another-round'), undefined);
  await assert.rejects(requestCertificateReceipt('google:synthetic', 'r', 'Retry Spelling', signal,
    async () => Response.json({ certificate: { ...receipt, issuedAt: '' } })));
});

test('loading, unknown and genuine zero scores remain distinct', () => {
  const round = start({ studentId: 'synthetic', name: 'Student' });
  assert.equal(progressScore(undefined, 'pre', true), 'กำลังโหลด…');
  assert.equal(progressScore(undefined, 'pre'), '–');
  round.sent.pre = '2026-12-29T05:00:00.000Z';
  assert.equal(progressScore(round, 'pre'), '–');
  round.telemetry.preTestScore = 0;
  assert.equal(progressScore(round, 'pre'), '0/10');
  assert.equal(progressScore(round, 'pre', true), 'กำลังโหลด…');
});
