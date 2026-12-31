import type { ActivityConfig } from '../types';

/** One rule for grading a filled field, shared by the engine and the marks on screen. */
export function responseMatches(field: NonNullable<ActivityConfig['fields']>[number] | undefined, value: string, expected: string) {
  const actual = value.trim();
  return field?.type === 'number' ? Number(actual) === Number(expected) : actual.toLocaleLowerCase() === expected.toLocaleLowerCase();
}
