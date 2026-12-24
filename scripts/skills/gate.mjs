import { spawn } from 'node:child_process';
import { existsSync, realpathSync, statSync, readFileSync, mkdirSync, writeFileSync, openSync, closeSync, writeSync } from 'node:fs';
import path from 'node:path';
import net from 'node:net';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import { randomUUID } from 'node:crypto';

export const AREAS = ['docs', 'workflow', 'engine', 'resume', 'layout', 'course', 'clinical', 'packaging', 'all'];
const browserChecks = ['test:game:browser', 'test:game:layout', 'test:game:resume', 'test:game:course', 'test:course:journey'];
export const PORTS = Object.freeze(Object.fromEntries(browserChecks.map((s, i) => [s, [4179, 4183, 4186, 4192, 4207][i]])));
const engine = ['typecheck', 'test:game'];
const runtime = [...engine, ...browserChecks];
const checksByArea = {
  docs: ['markdown'], workflow: ['markdown', 'helpers'], engine,
  resume: [...engine, 'test:game:resume'],
  layout: ['typecheck', 'test:game:layout', 'test:game:browser'],
  course: [...engine, 'test:game:course', 'test:course:journey'],
  clinical: ['clinical:review:check', ...engine, 'test:game:browser'],
  packaging: [...runtime, 'clinical:review:check', 'build'],
};
export class ConfigError extends Error {}

export function parseArgs(args) {
  const out = { areas: [], files: [], dryRun: false, timeoutMs: 300000, report: null, help: false };
  for (let i = 0; i < args.length; i++) {
    const flag = args[i];
    if (flag === '--dry-run') out.dryRun = true;
    else if (flag === '--help') out.help = true;
    else if (['--area', '--file', '--timeout-ms', '--report'].includes(flag)) {
      const value = args[++i];
      if (!value || value.startsWith('--')) throw new ConfigError(`Missing value for ${flag}`);
      if (flag === '--area') {
        out.areas.push(value);
      } else if (flag === '--file') out.files.push(value);
      else if (flag === '--report') out.report = value;
      else {
        if (!/^[1-9]\d*$/.test(value) || !Number.isSafeInteger(Number(value)) || Number(value) > 2147483647) throw new ConfigError('timeout-ms must be a positive integer <= 2147483647');
        out.timeoutMs = Number(value);
      }
    } else throw new ConfigError(`Unknown flag: ${flag}`);
  }
  return out;
}

// Resolve existing ancestors too: a symlink in an otherwise lexical safe path must not escape.
export function safePath(root, input, report = false) {
  if (typeof input !== 'string' || !input || /[\x00-\x1f]/.test(input) || path.posix.isAbsolute(input) || path.win32.isAbsolute(input) || input.includes(':')) throw new ConfigError(`Invalid relative path: ${input}`);
  const normalized = input.replaceAll('\\', '/');
  if (normalized.split('/').some(p => p === '..' || p === '')) throw new ConfigError(`Unsafe path: ${input}`);
  const rel = path.posix.normalize(normalized);
  if (rel === '.' || (report && (!/^(tmp|screenshots)\/.+\.json$/i.test(rel)))) throw new ConfigError(`Invalid ${report ? 'report ' : ''}path: ${input}`);
  const base = realpathSync(root);
  const absolute = path.resolve(base, rel);
  let ancestor = absolute;
  while (!existsSync(ancestor)) ancestor = path.dirname(ancestor);
  const resolved = realpathSync(ancestor);
  const relative = path.relative(base, resolved);
  if (relative === '..' || relative.startsWith(`..${path.sep}`) || path.isAbsolute(relative)) throw new ConfigError(`Path escapes repository: ${input}`);
  return { rel, absolute };
}

export function classifyFile(file) {
  if (/^docs\/(?:clinical(?:-|\/)|bedside-sources\.md)/.test(file) || file === 'scripts/check-clinical-review.mjs' || file === 'scripts/export-clinical-review.ts' || /^src\/(?:data\/|game\/cases\/)/.test(file) || /(?:clinical|knowledge|question)/i.test(file) && /^src\//.test(file)) return 'clinical';
  if (/^(?:\.agents\/skills\/cardiosim-[^/]+(?:\/|$)|docs\/agent-roles(?:\/|$)|scripts\/skills(?:\/|$))/.test(file)) return 'workflow';
  if (/^(?:README|AGENTS)\.md$/i.test(file) || /^docs\//.test(file) || /\.md$/i.test(file)) return 'docs';
  if (/^(?:package(?:-lock)?\.json|vite\.config\.|tsconfig|index\.html|game\.html|public\/)/.test(file)) return 'packaging';
  if (/resume|checkpoint/i.test(file)) return 'resume';
  if (/^(?:src\/course\/|src\/components\/stages\/|src\/types\/courseProgress)/.test(file) || /(?:course|journey)/i.test(file) && /^(?:src|scripts)\//.test(file)) return 'course';
  if (/\.(?:css|scss)$/.test(file) || /layout/i.test(file)) return 'layout';
  if (file === 'src/game/main.tsx' || /^src\/game\/(?:components|scenes)\//.test(file) || /^src\/components\//.test(file) || /^scripts\/(?:test-game-browser|case2-browser-flow|workbench-browser-helpers)\./.test(file)) return 'packaging';
  if (/^src\/game\//.test(file)) return 'engine';
  return null;
}

export function selectPlan(areas = [], files = []) {
  const selected = new Set(areas.flatMap(a => a === 'all' ? Object.keys(checksByArea) : checksByArea[a] ? [a] : []));
  const unknown = areas.filter(a => !AREAS.includes(a)).map(a => `area:${a}`);
  for (const file of files) {
    const area = classifyFile(file);
    if (area) selected.add(area); else unknown.push(file);
  }
  return { areas: [...selected], files, unknown, checks: [...new Set([...selected].flatMap(a => checksByArea[a] || []))], empty: selected.size === 0 };
}

export function parseNameStatusZ(text) {
  const tokens = text.split('\0');
  const files = [];
  for (let i = 0; i < tokens.length && tokens[i];) {
    const status = tokens[i++];
    const count = /^[RC]/.test(status) ? 2 : 1;
    for (let n = 0; n < count; n++) {
      if (!tokens[i]) throw new Error('Incomplete git name-status output');
      files.push(tokens[i++]);
    }
  }
  return files;
}

// Bounded raw log; truncation invalidates completion evidence rather than hiding it.
export async function runProcess(command, args, { cwd, timeoutMs = 300000, logPath, maxBytes = 2 * 1024 * 1024, env = process.env } = {}) {
  const started = Date.now();
  const fd = logPath ? openSync(logPath, 'wx') : null;
  return await new Promise(resolve => {
    let output = Buffer.alloc(0), truncated = false, timedOut = false, interrupted = false, error = null, settled = false, drainTimer;
    const child = spawn(command, args, { cwd, env, shell: false, windowsHide: true, detached: process.platform !== 'win32', stdio: ['ignore', 'pipe', 'pipe'] });
    const capture = chunk => {
      if (settled) return;
      const room = Math.max(0, maxBytes - output.length);
      const kept = chunk.subarray(0, room);
      if (kept.length) { output = Buffer.concat([output, kept]); if (fd !== null) writeSync(fd, kept); }
      if (chunk.length > room) truncated = true;
    };
    child.stdout.on('data', capture); child.stderr.on('data', capture);
    const killOwned = () => {
      if (!child.pid || child.exitCode !== null || child.signalCode !== null) return;
      if (process.platform === 'win32') {
        // No cmd.exe/npm.cmd string: taskkill receives only our live child's numeric PID.
        const killer = spawn(path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'taskkill.exe'), ['/PID', String(child.pid), '/T', '/F'], { windowsHide: true, shell: false, stdio: 'ignore' });
        killer.on('error', () => child.kill());
      } else { try { process.kill(-child.pid, 'SIGKILL'); } catch { child.kill('SIGKILL'); } }
    };
    const terminate = () => {
      if (drainTimer) return;
      killOwned();
      // A parent that already exited may leave inherited pipes open. Do not wait forever
      // or kill a PID whose ownership can no longer be established.
      drainTimer = setTimeout(() => { child.stdout.destroy(); child.stderr.destroy(); child.unref(); finish(child.exitCode, child.signalCode); }, 3000);
    };
    const onInterrupt = () => { interrupted = true; terminate(); };
    process.once('SIGINT', onInterrupt); process.once('SIGTERM', onInterrupt);
    const timer = setTimeout(() => { timedOut = true; terminate(); }, Math.min(timeoutMs, 2147483647));
    const finish = (code, signal) => {
      if (settled) return;
      settled = true; clearTimeout(timer); clearTimeout(drainTimer); if (fd !== null) closeSync(fd);
      process.removeListener('SIGINT', onInterrupt); process.removeListener('SIGTERM', onInterrupt);
      resolve({ command: [command, ...args], cwd, exitCode: code, signal, timedOut, interrupted, error, truncated, output: output.toString('utf8'), durationMs: Date.now() - started, logPath, testCount: null });
    };
    child.on('error', e => { error = e.message; finish(null, null); });
    child.on('close', finish);
  });
}

async function git(root, args) {
  const result = await runProcess('git', ['-C', root, ...args], { timeoutMs: 15000, maxBytes: 8 * 1024 * 1024 });
  if (result.exitCode !== 0 || result.truncated || result.timedOut) throw new ConfigError(`git ${args[0]} failed: ${result.error || result.output}`);
  return result.output;
}

export async function changedFiles(root) {
  const staged = parseNameStatusZ(await git(root, ['diff', '--cached', '--name-status', '-z', '--find-renames']));
  const unstaged = parseNameStatusZ(await git(root, ['diff', '--name-status', '-z', '--find-renames']));
  const untracked = (await git(root, ['ls-files', '--others', '--exclude-standard', '-z'])).split('\0').filter(Boolean);
  return [...new Set([...staged, ...unstaged, ...untracked])];
}

export function markdownLinks(root, files) {
  const failures = [], unavailable = [], checked = [];
  for (const file of files.filter(f => /\.md$/i.test(f))) {
    const { absolute } = safePath(root, file);
    if (!existsSync(absolute) || !statSync(absolute).isFile()) { unavailable.push(file); continue; }
    // This is local target existence validation, not a Markdown renderer or anchor checker.
    const text = readFileSync(absolute, 'utf8').replace(/^\s*(`{3,}|~{3,})[^\n]*\n[\s\S]*?^\s*\1[^\n]*$/gm, '').replace(/`[^`\n]*`/g, '');
    const targets = [...text.matchAll(/!?\[[^\]\n]*\]\(\s*(<[^>]+>|[^\s)]+)(?:\s+["'][^\n]*["'])?\s*\)/g)].map(m => m[1]);
    targets.push(...[...text.matchAll(/^\s{0,3}\[[^\]]+\]:\s*(<[^>]+>|\S+)/gm)].map(m => m[1]));
    for (let target of targets) {
      target = target.replace(/^<|>$/g, '');
      if (/^(?:[a-z][a-z\d+.-]*:|\/\/|#)/i.test(target)) continue;
      try {
        target = decodeURIComponent(target.split(/[?#]/)[0]);
        if (!target) continue;
        const rel = path.relative(root, target.startsWith('/') ? path.join(root, target.slice(1)) : path.resolve(path.dirname(absolute), target)).replaceAll('\\', '/');
        const resolved = safePath(root, rel);
        checked.push({ file, target });
        if (!existsSync(resolved.absolute)) failures.push(`${file}: missing local target ${target}`);
      } catch (e) { failures.push(`${file}: invalid local target ${target}: ${e.message}`); }
    }
  }
  return { status: failures.length ? 'FAIL' : unavailable.length || !files.some(f => /\.md$/i.test(f)) ? 'INCONCLUSIVE' : 'COMPLETE', failures, unavailable, checked, testCount: null };
}

export async function portAvailable(port, host = '127.0.0.1') {
  return await new Promise(resolve => {
    const server = net.createServer();
    server.once('error', () => resolve(false));
    server.listen({ port, host, exclusive: true }, () => server.close(() => resolve(true)));
  });
}

export function evaluateResult(check, result) {
  if (result.error || result.timedOut || result.interrupted) return { status: 'INCONCLUSIVE', reason: result.error || `${result.interrupted ? 'Interrupted' : 'Timeout'}; owned process tree termination requested` };
  if (result.exitCode !== 0) {
    // A running compiler's diagnostic is a code failure, even when it says
    // "Cannot find module". Availability handling still covers runtime launch failures.
    const compilerFailure = /\bTS\d+:/i.test(result.output.replace(/\x1b\[[0-9;]*m/g, ''));
    const missing = !compilerFailure && /Cannot find (?:module|package)|Executable doesn't exist|browserType\.launch:|ENOENT|not recognized|command not found/i.test(result.output);
    return { status: missing ? 'INCONCLUSIVE' : 'FAIL', reason: `Command exit ${result.exitCode}${missing ? '; required runtime unavailable' : ''}` };
  }
  if (result.truncated) return { status: 'INCONCLUSIVE', reason: 'Log limit reached; completion evidence truncated' };
  const text = result.output.replace(/\x1b\[[0-9;]*m/g, '');
  if (check === 'helpers' || check === 'test:game') {
    const total = text.match(/^(?:#|ℹ) tests (\d+)\s*$/m);
    const passed = text.match(/^(?:#|ℹ) pass (\d+)\s*$/m);
    const failed = text.match(/^(?:#|ℹ) fail (\d+)\s*$/m);
    if (!total || !passed || !failed || Number(total[1]) === 0 || Number(passed[1]) === 0) return { status: 'INCONCLUSIVE', reason: 'Missing/zero node:test completion; no executed passes established' };
    if (Number(failed[1]) > 0) return { status: 'FAIL', reason: 'node:test reported failures despite exit 0' };
    const runnerSummary = { tests: Number(total[1]), pass: Number(passed[1]), fail: Number(failed[1]) };
    for (const field of ['cancelled', 'skipped', 'todo']) {
      const match = text.match(new RegExp(`^(?:#|ℹ) ${field} (\\d+)\\s*$`, 'm'));
      runnerSummary[field] = match ? Number(match[1]) : null;
    }
    if (['cancelled', 'skipped', 'todo'].some(f => runnerSummary[f] === null) || runnerSummary.tests !== runnerSummary.pass + runnerSummary.fail + runnerSummary.cancelled + runnerSummary.skipped + runnerSummary.todo) return { status: 'INCONCLUSIVE', reason: 'Incomplete/inconsistent node:test summary', testCount: null, runnerSummary };
    if (['cancelled', 'skipped', 'todo'].some(f => runnerSummary[f] > 0)) return { status: 'INCONCLUSIVE', reason: 'Suite includes cancelled/skipped/todo tests; required coverage incomplete', testCount: null, runnerSummary };
    return { status: 'COMPLETE', reason: 'Exit 0 and node:test summary', testCount: null, runnerSummary };
  }
  const contracts = {
    'test:game:browser': /Browser flow passed: desktop drag\/drop and retry,.*complete Case 2 through return to the course posttest\./,
    'test:game:layout': /Layout verified at seven sizes with touch, keyboard and retry/,
    'test:game:resume': /Delayed Resume preserves both cases; completed preparation survives and touchCancel does not place or score a workbench object\./,
    'test:course:journey': /PASS certificate after only Case 1 and optional Case 2[\s\S]*PASS certificate after only Case 2 and optional Case 1/,
    'clinical:review:check': /PASS: \d+ source hashes, 2 cases, 20 questions, 6 topics and 40 checklist rows\. Snapshot status remains pending expert review\./,
  };
  if (check === 'test:game:course') {
    const expected = [['case-01', 'case-01'], ['case-01', 'case-02'], ['case-01', 'case-01'], ['case-02', 'case-02'], ['case-02', 'case-01'], ['case-02', 'case-02']].map(([student, id]) => `course-${student} ${id} POSTTEST`);
    const actual = text.split(/\r?\n/).filter(line => /^course-case-/.test(line));
    if (JSON.stringify(expected) !== JSON.stringify(actual)) return { status: 'INCONCLUSIVE', reason: 'Missing expected six course traversal completion records' };
  } else if (contracts[check] && !contracts[check].test(text)) return { status: 'INCONCLUSIVE', reason: 'Missing script completion contract' };
  return { status: 'COMPLETE', reason: 'Exit 0 and applicable completion contract', testCount: null };
}

export function aggregate(results) {
  if (results.some(r => r.status === 'FAIL')) return 1;
  if (results.some(r => ['INCONCLUSIVE', 'BLOCKED_ENV', 'NOT_RUN'].includes(r.status))) return 3;
  return results.length ? 0 : 3;
}

function npmCli() {
  const dirs = [path.dirname(process.execPath), ...(process.env.PATH || '').split(path.delimiter)];
  return dirs.map(d => path.join(d, 'node_modules', 'npm', 'bin', 'npm-cli.js')).find(existsSync);
}

export function requirements(check) {
  if (check === 'helpers') return ['scripts/skills/gate.test.mjs'];
  const deps = check === 'clinical:review:check' ? [] : check === 'typecheck' ? ['typescript/bin/tsc'] : check === 'test:game' ? ['tsx/dist/cli.mjs'] : check === 'build' ? ['typescript/bin/tsc', 'vite/bin/vite.js'] : ['vite/bin/vite.js', 'playwright/package.json', ...(check === 'test:game:browser' ? [] : ['tsx/dist/cli.mjs'])];
  return deps.map(f => `node_modules/${f}`);
}

export async function runCheck(root, check, { timeoutMs, logPath, command, skipBrowserPreflight = false } = {}) {
  const missing = requirements(check).filter(p => !existsSync(path.join(root, p)));
  if (missing.length) return { check, status: 'INCONCLUSIVE', reason: `Missing required files: ${missing.join(', ')}`, exitCode: null, testCount: null };
  const port = PORTS[check];
  if (port && !(await portAvailable(port))) return { check, status: 'BLOCKED_ENV', reason: `Port ${port} occupied or unavailable; no listener stopped`, exitCode: null, testCount: null };
  if (port && !skipBrowserPreflight) {
    try {
      const require = createRequire(path.join(root, 'package.json'));
      const { chromium } = require('playwright');
      if (!(check === 'test:game:browser' && process.env.CARDIOSIM_BROWSER_CHANNEL) && !existsSync(chromium.executablePath())) throw new Error('Chromium executable missing');
    } catch (e) { return { check, status: 'INCONCLUSIVE', reason: `Browser preflight: ${e.message}`, exitCode: null, testCount: null }; }
  }
  let invocation = command;
  if (!invocation) {
    if (check === 'helpers') invocation = [process.execPath, '--test', '--test-reporter=tap', 'scripts/skills/gate.test.mjs'];
    else {
      const cli = npmCli();
      if (!cli) return { check, status: 'INCONCLUSIVE', reason: 'Cannot locate local npm-cli.js for shell-free invocation', exitCode: null, testCount: null };
      const pkg = JSON.parse(readFileSync(path.join(root, 'package.json'), 'utf8'));
      if (!pkg.scripts?.[check]) return { check, status: 'INCONCLUSIVE', reason: `Missing npm script ${check}`, exitCode: null, testCount: null };
      invocation = [process.execPath, cli, 'run', check];
    }
  }
  const env = { ...process.env };
  // The helper runner is a separate process, not node:test's own child worker.
  // Inherited NODE_TEST_CONTEXT otherwise suppresses its tests with exit 0.
  delete env.NODE_TEST_CONTEXT;
  const result = await runProcess(invocation[0], invocation.slice(1), { cwd: root, timeoutMs, logPath, env });
  const evaluated = evaluateResult(check, result);
  const cleanup = port && !(await portAvailable(port)) ? `Port ${port} still occupied after command; ownership cannot be proven, no unrelated process stopped` : null;
  return { check, ...result, ...evaluated, ...(cleanup ? { cleanup, status: evaluated.status === 'FAIL' ? 'FAIL' : 'INCONCLUSIVE' } : {}) };
}

export async function runGate(root, options) {
  const files = [...new Set((options.files.length || options.areas.length ? options.files : await changedFiles(root)).map(f => safePath(root, f).rel))];
  const plan = selectPlan(options.areas, files);
  if (options.report) {
    const target = safePath(root, options.report, true);
    if (existsSync(target.absolute)) throw new ConfigError('Report already exists; choose a unique run path');
    const ignored = await runProcess('git', ['-C', root, 'check-ignore', '-q', '--', target.rel], { timeoutMs: 15000 });
    if (ignored.exitCode !== 0) throw new ConfigError('Report must be ignored by git');
  }
  const report = { schemaVersion: 1, root, startedAt: new Date().toISOString(), dryRun: options.dryRun, plan, results: [] };
  if (plan.unknown.length || plan.empty) report.results.push({ check: 'selection', status: 'INCONCLUSIVE', reason: plan.unknown.length ? `Unknown files: ${plan.unknown.join(', ')}` : 'No selected area/files' });
  if (options.dryRun) {
    report.results.push(...plan.checks.map(check => ({ check, status: 'NOT_RUN', reason: 'dry-run: selected only', port: PORTS[check] ?? null })));
  } else {
    const runRel = `tmp/skills/${Date.now()}-${randomUUID()}`;
    const runDir = safePath(root, runRel).absolute;
    if (plan.checks.some(c => c !== 'markdown')) {
      const ignored = await runProcess('git', ['-C', root, 'check-ignore', '-q', '--', `${runRel}/probe.log`], { timeoutMs: 15000 });
      if (ignored.exitCode !== 0) throw new ConfigError('Default log directory must be ignored by git: tmp/skills/');
      mkdirSync(runDir, { recursive: true });
    }
    if (plan.checks.some(c => PORTS[c])) {
      safePath(root, 'screenshots');
      const ignored = await runProcess('git', ['-C', root, 'check-ignore', '-q', '--', 'screenshots/skills-artifact-probe.png'], { timeoutMs: 15000 });
      if (ignored.exitCode !== 0) throw new ConfigError('Existing browser scripts require an ignored screenshots/ directory');
    }
    for (const check of plan.checks) {
      if (check === 'markdown') {
        let docs = files.filter(f => /\.md$/i.test(f));
        if (!docs.length) docs = [...new Set((await git(root, ['ls-files', '--cached', '--others', '--exclude-standard', '-z', '--', '*.md'])).split('\0').filter(Boolean))];
        report.results.push({ check, ...markdownLinks(root, docs), files: docs, reason: 'Local Markdown targets only; anchors/external URLs not checked' });
      } else {
        const result = await runCheck(root, check, { timeoutMs: options.timeoutMs, logPath: path.join(runDir, `${check.replaceAll(':', '-')}.log`) });
        report.results.push(result);
        if (result.interrupted) {
          const remaining = plan.checks.slice(plan.checks.indexOf(check) + 1);
          report.results.push(...remaining.map(next => ({ check: next, status: 'NOT_RUN', reason: 'Required check not run after interruption' })));
          break;
        }
      }
    }
  }
  report.exitCode = aggregate(report.results);
  report.finishedAt = new Date().toISOString();
  if (options.report) {
    const target = safePath(root, options.report, true);
    mkdirSync(path.dirname(target.absolute), { recursive: true });
    // Recheck ancestors after mkdir, and never overwrite an existing report.
    safePath(root, options.report, true);
    writeFileSync(target.absolute, JSON.stringify(report, null, 2) + '\n', { encoding: 'utf8', flag: 'wx' });
  }
  return report;
}

export async function main(args = process.argv.slice(2)) {
  try {
    const options = parseArgs(args);
    if (options.help) { console.log('Usage: node scripts/skills/gate.mjs [--area docs|workflow|engine|resume|layout|course|clinical|packaging|all] [--file repo-relative-path] [--dry-run] [--timeout-ms positive-integer] [--report tmp/or/screenshots/report.json]\nRepeat --area/--file to union selections. No selection uses staged/unstaged/untracked git paths. Exit: 0 complete, 1 failed, 2 invalid config, 3 inconclusive (including dry-run).'); return 0; }
    const here = path.dirname(fileURLToPath(import.meta.url));
    const root = realpathSync(path.join(here, '..', '..'));
    const report = await runGate(root, options);
    console.log(JSON.stringify(report, null, 2));
    return report.exitCode;
  } catch (e) { console.error(`${e instanceof ConfigError ? 'CONFIG_ERROR' : 'INCONCLUSIVE'}: ${e.message}`); return e instanceof ConfigError ? 2 : 3; }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) process.exitCode = await main();
