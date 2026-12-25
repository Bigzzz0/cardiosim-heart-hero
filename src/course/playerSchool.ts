import { cleanName } from './playerName';

/** Where a player studies. It stays on this device beside the certificate name and is never synced. */
export interface PlayerSchool { institution: string; year: string }

export const institutionLimit = 120;
export const schoolYears = [
  ['1', 'ปี 1'], ['2', 'ปี 2'], ['3', 'ปี 3'], ['4', 'ปี 4'], ['other', 'อื่น ๆ'],
] as const;

const key = (owner: string) => 'cardiosim.playerSchool.v1:' + owner;
// Blocked storage still keeps the answer for as long as this page stays open.
const unsaved = new Map<string, PlayerSchool>();

function tidy(value: unknown): PlayerSchool {
  const { institution, year } = (value ?? {}) as Partial<Record<keyof PlayerSchool, unknown>>;
  return {
    institution: typeof institution === 'string' ? cleanName(institution).slice(0, institutionLimit) : '',
    year: schoolYears.some(([id]) => id === year) ? year as string : '',
  };
}

export function readSchool(owner: string): PlayerSchool {
  const held = unsaved.get(owner);
  if (held) return held;
  try { return tidy(JSON.parse(localStorage.getItem(key(owner)) ?? 'null')); }
  catch { return tidy(null); }
}

/** False when the browser refused to store it, so it lasts only until this page closes. */
export function saveSchool(owner: string, value: PlayerSchool) {
  const school = tidy(value);
  try {
    if (school.institution || school.year) localStorage.setItem(key(owner), JSON.stringify(school));
    else localStorage.removeItem(key(owner));
    unsaved.delete(owner);
    return true;
  } catch {
    unsaved.set(owner, school);
    return false;
  }
}

/** One line for the round, in the same shape the student-ID login form asks for. */
export function schoolLine({ institution, year }: PlayerSchool) {
  return [institution, year && year !== 'other' ? 'ชั้นปีที่ ' + year : ''].filter(Boolean).join(' ');
}
