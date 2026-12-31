import { useMemo } from 'react';
import type { ActivityConfig, Feedback } from '../types';
import { responseMatches } from '../core/responseMatches';

/** Graded fields that were wrong when last checked. A mark leaves as soon as that answer is changed,
    and a new answer is not judged until it is checked. */
export function useRejected(feedback: Feedback | undefined, activity: ActivityConfig, responses: Readonly<Record<string, string>>) {
  const sent = useMemo(() => new Map(feedback?.kind !== 'error' ? [] : (activity.fields ?? []).flatMap(field => {
    const expected = activity.expectedResponses?.[field.id];
    const value = responses[field.id] ?? '';
    return field.assessmentMode === 'record-only' || expected === undefined || responseMatches(field, value, expected) ? [] : [[field.id, value] as const];
  // Judged once per verdict, not on every edit.
  })), [feedback]); // eslint-disable-line react-hooks/exhaustive-deps
  return new Set([...sent].filter(([id, value]) => (responses[id] ?? '') === value).map(([id]) => id));
}
