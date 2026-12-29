import { authoritativeProgressData, KNOWLEDGE_ANSWER_KEYS, qualifyingAttempt, reconcileCaseScore, validProgress } from './validation.mjs';

export const certificateSchema = `CREATE TABLE IF NOT EXISTS certificates (
  player_id TEXT NOT NULL, round_id TEXT NOT NULL, name TEXT NOT NULL,
  email TEXT NOT NULL, issued_at TEXT NOT NULL,
  PRIMARY KEY(player_id, round_id),
  FOREIGN KEY(player_id, round_id) REFERENCES rounds(player_id, round_id) ON DELETE CASCADE
);`;

export const earnedPassSchema = `CREATE TABLE IF NOT EXISTS earned_case_passes (
  player_id TEXT NOT NULL, round_id TEXT NOT NULL, case_id TEXT NOT NULL,
  attempt_id TEXT NOT NULL, payload TEXT NOT NULL, verified_at TEXT NOT NULL,
  PRIMARY KEY(player_id, round_id, case_id, attempt_id),
  FOREIGN KEY(player_id, round_id) REFERENCES rounds(player_id, round_id) ON DELETE CASCADE
);`;

export function validCertificateRequest(body) {
  return body && Object.keys(body).length === 2 &&
    typeof body.roundId === 'string' && /^[a-zA-Z0-9_.:-]{1,128}$/.test(body.roundId) &&
    typeof body.name === 'string' && body.name.trim().length > 0 && body.name.length <= 160 &&
    !/[\u0000-\u001f\u007f]/.test(body.name);
}

export function certificateEligible(roundId, revision, data, events, earned = []) {
  if (!validProgress({ roundId, revision, data }) || !KNOWLEDGE_ANSWER_KEYS[data.version] ||
      !authoritativeProgressData(data) || data.step !== 'results' ||
      !['pre', 'post', 'before', 'after', 'survey'].every(s => data.sent.includes(s))) return false;
  const complete = (map, count, min, max, prefix = '') => Array.from({ length: count }, (_, i) => map?.[prefix + (i + 1)])
    .every(n => Number.isInteger(n) && n >= min && n <= max);
  return complete(data.confidenceBefore, 17, 0, 10) && complete(data.confidenceAfter, 17, 0, 10) &&
    complete(data.surveyScores, 10, 1, 5, 'q') && ['case-01', 'case-02'].every(key => {
      if (earned.some(a => a.roundId === roundId && a.result.caseId === key &&
          qualifyingAttempt({ attemptId: a.attemptId, result: a.result, ...(a.stages && { stages: a.stages }) }, events))) return true;
      if (data.qualifyingAttempts?.some(a => a.result.caseId === key && qualifyingAttempt(a, events))) return true;
      const c = data.cases.find(c => c.caseId === key);
      // Unnamed legacy current results retain the prior envelope. Named events
      // cannot be paired with an unrelated or missing completion attempt ID.
      return c && c.score >= 70 && !events.some(e => e.caseId === key && e.attemptId) &&
        reconcileCaseScore(c, events).status === 'VERIFIED';
    });
}

// One INSERT is the serialization point. The payload and evidence-count guards
// prevent a concurrent progress/event write from invalidating the checked proof.
// A lost response or competing name returns the same immutable first receipt.
export function certificateStore(query, execute, now = () => new Date()) {
  const receipt = async (id, roundId) => (await query(
    'SELECT round_id AS roundId, name, email, issued_at AS issuedAt FROM certificates WHERE player_id=? AND round_id=?', id, roundId))[0] ?? null;
  const earnedPassPage = async (id, ids) => {
    if (!ids.length) return [];
    const list = JSON.stringify(ids);
    const rounds = await query('SELECT round_id AS roundId, revision, payload FROM rounds WHERE player_id=? AND round_id IN (SELECT value FROM json_each(?))', id, list);
    const rawEvents = await query(`SELECT payload FROM play_events WHERE player_id=? AND json_extract(payload, '$.roundId') IN (SELECT value FROM json_each(?))`, id, list);
    const events = rawEvents.map(e => JSON.parse(e.payload));
    const proposals = [];
    for (const r of rounds) {
      const own = events.filter(e => e.roundId === r.roundId);
      const d = JSON.parse(r.payload);
      if (!validProgress({ roundId: r.roundId, revision: r.revision, data: d })) continue;
      for (const a of d.qualifyingAttempts ?? []) if (qualifyingAttempt(a, own)) proposals.push({
        roundId: r.roundId, caseId: a.result.caseId, attemptId: a.attemptId, payload: JSON.stringify(a),
        revision: r.revision, roundPayload: r.payload, eventCount: own.length,
      });
    }
    if (proposals.length) await execute(`INSERT OR IGNORE INTO earned_case_passes(player_id,round_id,case_id,attempt_id,payload,verified_at)
      SELECT ?,json_extract(p.value,'$.roundId'),json_extract(p.value,'$.caseId'),json_extract(p.value,'$.attemptId'),json_extract(p.value,'$.payload'),?
      FROM json_each(?) p WHERE EXISTS(SELECT 1 FROM rounds r WHERE r.player_id=? AND r.round_id=json_extract(p.value,'$.roundId')
        AND r.revision=json_extract(p.value,'$.revision') AND r.payload=json_extract(p.value,'$.roundPayload'))
      AND (SELECT COUNT(*) FROM play_events e WHERE e.player_id=? AND json_extract(e.payload,'$.roundId')=json_extract(p.value,'$.roundId'))=json_extract(p.value,'$.eventCount')`,
    id, now().toISOString(), JSON.stringify(proposals), id, id);
    const saved = await query('SELECT round_id AS roundId, payload FROM earned_case_passes WHERE player_id=? AND round_id IN (SELECT value FROM json_each(?)) ORDER BY verified_at, attempt_id', id, list);
    const result = [];
    for (const row of saved) {
      const a = JSON.parse(row.payload);
      if (!result.some(p => p.roundId === row.roundId && p.result.caseId === a.result.caseId) &&
          qualifyingAttempt(a, events.filter(e => e.roundId === row.roundId))) result.push({ roundId: row.roundId, ...a });
    }
    return result;
  };
  return {
    earnedPassPage,
    async certificatePage(id, ids) {
      if (!ids.length) return [];
      return query(`SELECT round_id AS roundId, name, email, issued_at AS issuedAt FROM certificates WHERE player_id=? AND round_id IN (${ids.map(() => '?').join(',')})`, id, ...ids);
    },
    async issueCertificate(user, { roundId, name }) {
      if (user.id.startsWith('demo:')) return null;
      const existing = await receipt(user.id, roundId);
      if (existing) return existing;
      const row = (await query('SELECT revision, payload FROM rounds WHERE player_id=? AND round_id=?', user.id, roundId))[0];
      if (!row) return null;
      const earned = await earnedPassPage(user.id, [roundId]);
      const events = await query('SELECT payload FROM play_events WHERE player_id=? AND json_extract(payload, \'$.roundId\')=?', user.id, roundId);
      if (!certificateEligible(roundId, row.revision, JSON.parse(row.payload), events.map(e => JSON.parse(e.payload)), earned)) return null;
      await execute(`INSERT OR IGNORE INTO certificates(player_id, round_id, name, email, issued_at)
        SELECT ?, ?, ?, ?, ? WHERE EXISTS(SELECT 1 FROM rounds WHERE player_id=? AND round_id=? AND revision=? AND payload=?)
        AND (SELECT COUNT(*) FROM play_events WHERE player_id=? AND json_extract(payload, '$.roundId')=?)=?`,
      user.id, roundId, name.trim(), user.email, now().toISOString(), user.id, roundId, row.revision, row.payload, user.id, roundId, events.length);
      return receipt(user.id, roundId);
    },
  };
}
