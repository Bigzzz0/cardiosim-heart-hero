export interface CertificateReceipt { roundId: string; name: string; email: string; issuedAt: string }
export function readCertificateReceipt(value: unknown, roundId: string): CertificateReceipt | undefined {
  const r = value as CertificateReceipt | null;
  return r && r.roundId === roundId && typeof r.name === 'string' && !!r.name.trim() && r.name.length <= 160 &&
    typeof r.email === 'string' && !!r.email && typeof r.issuedAt === 'string' && Number.isFinite(Date.parse(r.issuedAt))
    ? { roundId, name: r.name, email: r.email, issuedAt: r.issuedAt } : undefined;
}

export async function requestCertificateReceipt(owner: string, roundId: string, name: string, signal: AbortSignal, fetcher: typeof fetch = fetch) {
  const res = await fetcher('/api/cardiosim/v1/certificate', {
    method: 'POST', credentials: 'same-origin', mode: 'same-origin', cache: 'no-store', redirect: 'error', signal,
    headers: { 'Content-Type': 'application/json', 'X-Cardiosim-Owner': owner },
    body: JSON.stringify({ roundId, name }),
  });
  if (!res.ok) throw new Error('Certificate save failed');
  const receipt = readCertificateReceipt((await res.json()).certificate, roundId);
  if (!receipt) throw new Error('Invalid certificate receipt');
  return receipt;
}
