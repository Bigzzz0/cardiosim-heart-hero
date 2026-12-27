// Automated production dependency security audit gate (Cybersecurity Hardening Phase 2).
// Runs `npm audit --omit=dev --json` against the committed lockfile without modifying node_modules,
// fails closed on any moderate/high/critical production advisory, and prints a clean JSON summary.
import { spawnSync } from 'node:child_process';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

function runAudit(args) {
  const isWin = process.platform === 'win32';
  const result = isWin
    ? spawnSync(process.env.ComSpec || 'cmd.exe', ['/d', '/s', '/c', ['npm.cmd', 'audit', '--json', ...args].join(' ')], {
        encoding: 'utf8',
        windowsVerbatimArguments: false,
        timeout: 60_000,
      })
    : spawnSync('npm', ['audit', '--json', ...args], {
        encoding: 'utf8',
        timeout: 60_000,
      });
  if (result.error) throw result.error;
  const parsed = JSON.parse(result.stdout || '{}');
  if (parsed.error) {
    throw new Error(parsed.error.summary || parsed.error.detail || 'npm audit failed');
  }
  return parsed;
}

export function checkDependencySecurity({ runner = runAudit } = {}) {
  const prod = runner(['--omit=dev']);
  const prodMeta = prod.metadata?.vulnerabilities ?? { info: 0, low: 0, moderate: 0, high: 0, critical: 0, total: 0 };
  const failingProd = (prodMeta.moderate ?? 0) + (prodMeta.high ?? 0) + (prodMeta.critical ?? 0);

  let allMeta = null;
  try {
    const all = runner([]);
    allMeta = all.metadata?.vulnerabilities ?? null;
  } catch {
    allMeta = null;
  }

  return {
    ok: failingProd === 0,
    production: prodMeta,
    allIncludingDev: allMeta,
    checkedAt: new Date().toISOString(),
  };
}

if (resolve(process.argv[1] ?? '') === fileURLToPath(import.meta.url)) {
  try {
    const report = checkDependencySecurity();
    console.log(JSON.stringify(report, null, 2));
    if (!report.ok) process.exit(1);
  } catch (error) {
    console.error(error.message);
    process.exit(2);
  }
}
