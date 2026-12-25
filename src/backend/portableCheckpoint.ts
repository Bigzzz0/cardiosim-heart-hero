import type { CourseSession } from '../course/session';
import { getGameCase } from '../game/cases';
import { parseCheckpoint, serializeCheckpoint } from '../game/core/checkpoint';
import { storageOwner } from '../types/cardioGameBridge';
import { cases, checkpointKey, hasCompletedCase } from '../types/courseProgress';

export const maxTransferBytes = 1024 * 1024;
const format = 'cardiosim.practice.v1';
type Case = typeof cases[number];

export function transferable(round: CourseSession) {
  return round.step === 'cases' && !round.cloud?.forceLocal && !hasCompletedCase(round.telemetry.caseResults ?? {});
}

function slot(round: CourseSession, key: Case) {
  return checkpointKey(getGameCase(key).id, storageOwner({
    roundId: round.id, gameStorageId: round.gameStorageId,
    student: round.telemetry.student, telemetry: round.telemetry,
  }));
}

// A match check for accidental mix-ups, not authentication of file contents.
// Neither the email nor the provider's account ID goes into the portable file.
async function binding(round: CourseSession) {
  const bytes = new TextEncoder().encode(JSON.stringify([format, round.owner, round.id]));
  const hash = await crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(hash), n => n.toString(16).padStart(2, '0')).join('');
}

function inProgress(raw: string, key: Case) {
  const snapshot = parseCheckpoint(raw, getGameCase(key));
  if (!snapshot || snapshot.mission === 'CASE_INTRO' || snapshot.mission === 'CASE_SUMMARY' ||
      snapshot.score.completionTime !== null) return null;
  return serializeCheckpoint(snapshot);
}

export async function exportPractice(round: CourseSession, storage: Storage) {
  if (!transferable(round)) return null;
  const entries = cases.flatMap(key => {
    const raw = storage.getItem(slot(round, key));
    const save = raw && inProgress(raw, key);
    return save ? [{ key, save }] : [];
  });
  if (!entries.length) return null;
  const file = new Blob([JSON.stringify({ format, binding: await binding(round), entries })], { type: 'application/json' });
  if (file.size > maxTransferBytes) throw new Error('Checkpoint too large');
  return file;
}

export async function importPractice(round: CourseSession, file: Blob, storage: Storage, stillCurrent: () => Promise<boolean>) {
  if (!transferable(round) || !file.size || file.size > maxTransferBytes) throw new Error('Invalid transfer');
  const data = JSON.parse(await file.text());
  if (data?.format !== format || !Array.isArray(data.entries) || !data.entries.length || data.entries.length > cases.length)
    throw new Error('Unknown transfer');
  if (data.binding !== await binding(round)) return 'mismatch';
  const writes = new Map<string, string>();
  for (const item of data.entries) {
    const key = cases.find(id => id === item?.key);
    if (!key || typeof item.save !== 'string') throw new Error('Invalid case');
    const save = inProgress(item.save, key);
    const destination = slot(round, key);
    if (!save || writes.has(destination)) throw new Error('Invalid checkpoint');
    writes.set(destination, save);
  }
  if (!await stillCurrent()) return 'changed';
  // Never replace a local checkpoint. Report partial success if storage fills
  // between the two independent case writes. The same file can be tried again.
  let added = 0;
  for (const [destination, save] of writes) {
    try {
      if (storage.getItem(destination) !== null) continue;
      storage.setItem(destination, save);
      added++;
    } catch { return added ? 'partial' : 'full'; }
  }
  return added === writes.size ? 'imported' : added ? 'mixed' : 'exists';
}
