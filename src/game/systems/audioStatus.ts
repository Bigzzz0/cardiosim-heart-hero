// Ephemeral device feedback, never part of the patient's state or saved data.
type AudioIssue = 'unsupported' | 'blocked' | 'interrupted' | 'track' | null;
let issue: AudioIssue = null;
const listeners = new Set<() => void>();

export function audioIssue() { return issue; }

export function onAudioIssue(listener: () => void) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

export function reportAudioIssue(next: AudioIssue) {
  if (issue === next) return;
  issue = next;
  for (const listener of listeners) listener();
}
