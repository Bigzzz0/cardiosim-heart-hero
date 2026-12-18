import type { ChartEntry, VitalSigns } from '../types';

// Treat SpO₂ and SpO2, and Thai and Western digits, as equivalent.
function searchKey(text: string) {
  return text.normalize('NFKC').toLowerCase()
    .replace(/[๐-๙]/g, digit => String(digit.charCodeAt(0) - '๐'.charCodeAt(0)))
    .trim().replace(/\s+/g, ' ');
}

// Keep the chart's visible measurements and their searchable units in sync.
export function recordedVitalRows(vitals: VitalSigns) {
  const reading = (value: number | null) => value === null ? '—' : Math.round(value);
  return [
    ['BP', reading(vitals.bpSystolic) + '/' + reading(vitals.bpDiastolic), 'mmHg'],
    ['HR', reading(vitals.hr), 'bpm'],
    ['RR', reading(vitals.rr), '/min'],
    ['SpO₂', reading(vitals.spo2), '%'],
  ] as const;
}

// Search only text shown by a recorded card. The live monitor, case configuration,
// source metadata and any text replaced by a snapshot must remain out of scope.
export function matchesRecord(entry: ChartEntry, section: string, query: string,
  formatVitals: (vitals: VitalSigns) => string, missionTitle?: string) {
  const key = searchKey(query);
  if (!key) return true;
  const snapshot = entry.captureVitals && entry.vitals;
  const body = snapshot ? formatVitals(snapshot) : entry.text;
  if (searchKey([section, entry.title, body].join(' ')).includes(key)) return true;
  // Index only context printed on this card, never its internal mission ID.
  const elapsed = recordClock(entry.at);
  if (key.includes(':') && elapsed && elapsed.includes(key)) return true;
  if (missionTitle && searchKey('พบระหว่าง ' + missionTitle).includes(key)) return true;
  if (!snapshot) return false;
  // Accept both a copied reading ("108 bpm") and compact input ("108bpm").
  return recordedVitalRows(snapshot).some(([label, value, unit]) =>
    searchKey(`${label} ${value} ${unit}`).includes(key) || searchKey(`${label} ${value}${unit}`).includes(key));
}

// Roving focus never commits an answer. Keep Tab working normally and let
// callers supply their own enabled controls, even when a row was just removed.
export function nextControl(key: string, current: number, size: number, axis: 'x' | 'y' | 'both') {
  if (size < 1 || current < 0 || current >= size) return;
  if (key === 'Home') return 0;
  if (key === 'End') return size - 1;
  const previous = (key === 'ArrowLeft' && axis !== 'y') || (key === 'ArrowUp' && axis !== 'x');
  const next = (key === 'ArrowRight' && axis !== 'y') || (key === 'ArrowDown' && axis !== 'x');
  if (previous || next) return (current + (previous ? -1 : 1) + size) % size;
}

// Chart timestamps are elapsed simulation milliseconds, not wall clock times.
export function recordClock(milliseconds: number) {
  if (!Number.isFinite(milliseconds) || milliseconds < 0) return null;
  const seconds = Math.floor(milliseconds / 1000);
  return [Math.floor(seconds / 60), seconds % 60].map(part => String(part).padStart(2, '0')).join(':');
}
