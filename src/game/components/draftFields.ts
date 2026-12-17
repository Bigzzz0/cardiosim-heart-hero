import type {ActivityConfig} from '../types';

// Presence, not correctness. This summary must never decide eligibility.
export function draftFields(fields:ActivityConfig['fields'],responses:Readonly<Record<string,string>>) {
  const filled=(fields ?? []).map(field=>{
    const value=responses[field.id] ?? '';
    return !!value.trim() && (field.type!=='select' || !!field.options?.includes(value));
  });
  return {total:filled.length, count:filled.filter(Boolean).length, next:filled.indexOf(false)};
}
