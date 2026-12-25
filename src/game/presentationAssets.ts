import { ASSETS } from '../constants/assets';
import type { ChartEntry, VitalSigns } from './types';

/** Illustrations exclusively from the supplied medical-illustration AI/PSD pack. */
export const suppliedArt = {
  hospitalMonitor: ASSETS.handover.monitorWithArm,
} as const;

/** Presentation only: a stored observation reveals its own channel, never its sibling. */
export function observedPatientVitals(vitals: VitalSigns, chart: readonly Pick<ChartEntry, 'id' | 'at'>[], at = Infinity): VitalSigns {
  const observed = (id: string) => chart.some(entry => entry.id === id && entry.at <= at);
  return { ...vitals,
    bpSystolic: observed('bp') ? vitals.bpSystolic : null,
    bpDiastolic: observed('bp') ? vitals.bpDiastolic : null,
    spo2: observed('oxygen') ? vitals.spo2 : null,
  };
}

/** Captured cards can contain a full legacy vector; expose only channels observed at that time. */
export function observedPatientChart(chart: readonly ChartEntry[]): ChartEntry[] {
  return chart.map(entry => entry.vitals
    ? { ...entry, vitals: observedPatientVitals(entry.vitals, chart, entry.at) } : entry);
}
