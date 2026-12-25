import { playerFullNameFromOwner } from '../backend/playerProfile';
import type { CourseSession } from './session';

/** Longest name the certificate band still prints clearly. */
export const nameLimit = 80;
/** What a round is called before its player has given a name. */
export const accountPlaceholder = 'ผู้เล่น';
export const guestPlaceholder = 'Guest';
export const isPlaceholderName = (name: string | undefined) =>
  !name?.trim() || name === accountPlaceholder || name === guestPlaceholder;

/** One line of composed text: no control or invisible characters, single spaces, trimmed. */
export function cleanName(value: string) {
  return value.normalize('NFC')
    .replace(/[\p{Cc}\p{Zl}\p{Zp}]/gu, ' ').replace(/\p{Cf}/gu, '')
    .replace(/\s+/gu, ' ').trim();
}

export type NameProblem = 'empty' | 'characters' | 'short' | 'long';
export const nameMessage: Record<NameProblem, string> = {
  empty: 'พิมพ์ชื่อ–นามสกุลก่อนนะคะ',
  characters: 'ชื่อใส่ได้เฉพาะตัวอักษร ตัวเลข จุด และขีดค่ะ',
  short: 'ชื่อสั้นไป พิมพ์ชื่อ–นามสกุลให้ครบนะคะ',
  long: `ชื่อยาวเกิน ${nameLimit} ตัวอักษร ย่อคำนำหน้าหรือชื่อกลางได้ค่ะ`,
};
export function nameProblem(value: string): NameProblem | null {
  const name = cleanName(value);
  if (!name) return 'empty';
  if (!/^[\p{L}\p{M}\p{Nd} .,'’()/-]+$/u.test(name)) return 'characters';
  if (isPlaceholderName(name) || (name.match(/\p{L}/gu) ?? []).length < 2) return 'short';
  return name.length > nameLimit ? 'long' : null;
}

const key = (owner: string) => 'cardiosim.certificateName.v1:' + owner;
// Blocked storage still keeps the name for as long as this page stays open.
const unsaved = new Map<string, string>();

/** null: never asked on this device. '': the player chose to give it later. */
export function readName(owner: string): string | null {
  const held = unsaved.get(owner);
  if (held !== undefined) return held;
  try {
    // A saved empty string means the player explicitly cleared the name.
    const value = localStorage.getItem(key(owner)) ?? (playerFullNameFromOwner(owner) || null);
    return value === null ? null : nameProblem(value) ? '' : cleanName(value);
  } catch { return null; }
}

/** False when the browser refused to store it, so the name lasts only until this page closes. */
export function saveName(owner: string, value: string) {
  const name = cleanName(value);
  try {
    localStorage.setItem(key(owner), name);
    unsaved.delete(owner);
    return true;
  } catch {
    unsaved.set(owner, name);
    return false;
  }
}

/**
 * The name a round shows and prints. A certificate keeps the name it was issued with.
 * Before that, a signed-in player's latest name wins (`personal`), while a shared owner
 * such as Guest keeps the name typed for that round.
 */
export function roundName(round: CourseSession, saved: string | null, personal = false) {
  const own = isPlaceholderName(round.telemetry.student.name) ? '' : round.telemetry.student.name.trim();
  const issued = (round.telemetry.certificateDates ?? []).length > 0;
  return issued && own ? own : personal ? saved || own : own || saved || '';
}
