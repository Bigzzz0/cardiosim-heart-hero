/** The bank repeats the key before the reasoning; the key already has its own row. */
export function explanationText(explanation: string) {
  const [, reason] = explanation.split(/(?:คำอธิบาย|เหตุผล)\s*:/, 2);
  return (reason ?? explanation).trim().replace(/^เฉลย\s*:\s*[ก-ง]\.\s*/, '');
}
