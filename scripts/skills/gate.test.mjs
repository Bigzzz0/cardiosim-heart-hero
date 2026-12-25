import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, rmSync, existsSync, symlinkSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import net from 'node:net';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { parseArgs, safePath, selectPlan, parseNameStatusZ, changedFiles, markdownLinks, runProcess, evaluateResult, aggregate, requirements, runCheck, runGate, PORTS } from './gate.mjs';

function fixture(t) {
  const root = mkdtempSync(path.join(os.tmpdir(), 'cardiosim gate ไทย '));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  return root;
}
function put(root, file, text = '') {
  const target = path.join(root, file);
  mkdirSync(path.dirname(target), { recursive: true }); writeFileSync(target, text, 'utf8'); return target;
}
function git(root, args) {
  const r = spawnSync('git', ['-C', root, ...args], { encoding: 'utf8', windowsHide: true });
  assert.equal(r.status, 0, r.stderr); return r.stdout;
}
function repo(root) {
  git(root, ['init', '--quiet']);
  put(root, '.gitignore', '/tmp/\n/screenshots/\n');
}
const options = (args = []) => parseArgs(args);
const success = output => ({ exitCode: 0, output, error: null, timedOut: false, truncated: false });

test('argument contract unions repeats and rejects bad flags/values', () => {
  const got = options(['--area', 'engine', '--area', 'docs', '--file', 'docs/ไทย name.md', '--dry-run', '--timeout-ms', '40']);
  assert.deepEqual(got.areas, ['engine', 'docs']); assert.deepEqual(got.files, ['docs/ไทย name.md']);
  assert.equal(got.timeoutMs, 40); assert.equal(got.dryRun, true);
  for (const args of [['--bad'], ['--file'], ['--timeout-ms', '0'], ['--timeout-ms', '-1'], ['--timeout-ms', '1.5'], ['--timeout-ms', '2147483648']]) assert.throws(() => options(args));
  assert.deepEqual(selectPlan(options(['--area', 'not-known']).areas).unknown, ['area:not-known']);
});

test('selection includes mandatory scripts and deduplicates conservative areas', () => {
  const plan = selectPlan(['engine', 'resume'], ['docs/agent-roles/QA.md', '.agents/skills/cardiosim-qa/SKILL.md', 'src/game/core/Thing.ts']);
  assert.deepEqual(plan.checks, ['typecheck', 'test:game', 'test:game:resume', 'markdown', 'helpers']);
  assert.equal(plan.checks.filter(x => x === 'test:game').length, 1);
  assert.deepEqual(selectPlan([], ['README.md', 'AGENTS.md']).areas, ['docs']);
  assert.deepEqual(selectPlan([], ['docs/clinical-review/findings.md']).areas, ['clinical']);
  assert.deepEqual(selectPlan([], ['src/game/cases/verticalSlice.ts']).areas, ['clinical']);
  assert(selectPlan(['layout']).checks.includes('test:game:browser'));
  assert(selectPlan(['course']).checks.includes('test:course:journey'));
  assert(selectPlan(['clinical']).checks.includes('clinical:review:check'));
  assert(!selectPlan(['all']).checks.includes('clinical:review:export'));
  assert(selectPlan(['packaging']).checks.includes('build'));
  assert.equal(selectPlan().empty, true);
  assert.deepEqual(selectPlan([], ['unmapped.xyz']).unknown, ['unmapped.xyz']);
});

test('patient-room interaction entry point selects engine and browser regressions', () => {
  const plan = selectPlan([], ['src/game/main.tsx']);
  assert.deepEqual(plan.unknown, []);
  for (const check of ['typecheck', 'test:game', 'test:game:browser']) assert(plan.checks.includes(check), `Missing ${check}`);
  const union = selectPlan(['engine'], ['src/game/main.tsx']);
  assert.equal(union.checks.filter(check => check === 'test:game').length, 1);
  assert(union.checks.includes('test:game:browser'));
});

test('relative paths accept spaces/Thai, reject traversal, absolute, ADS and escaping symlinks', t => {
  const root = fixture(t);
  assert.equal(safePath(root, 'docs/ไทย name.md').rel, 'docs/ไทย name.md');
  for (const p of ['../outside', '/absolute', 'C:\\outside', 'docs/../outside', 'tmp/a:stream', 'a\0b', './', 'a//b']) assert.throws(() => safePath(root, p), p);
  for (const p of ['report.json', 'docs/report.json', 'tmp/../report.json', 'tmp/report.txt']) assert.throws(() => safePath(root, p, true));
  assert.equal(safePath(root, 'tmp/ไทย report.json', true).rel, 'tmp/ไทย report.json');
  const outside = fixture(t);
  symlinkSync(outside, path.join(root, 'escape'), process.platform === 'win32' ? 'junction' : 'dir');
  assert.throws(() => safePath(root, 'escape/new.json'));
});

test('NUL name-status parser includes both sides of renames and deleted paths', () => {
  assert.deepEqual(parseNameStatusZ('R100\0old name.md\0ใหม่.md\0D\0gone.ts\0M\0edit.ts\0'), ['old name.md', 'ใหม่.md', 'gone.ts', 'edit.ts']);
  assert.throws(() => parseNameStatusZ('R100\0old\0'));
});

test('actual git discovery includes staged, unstaged, untracked, deleted and renamed', async t => {
  const root = fixture(t); repo(root);
  for (const f of ['staged.ts', 'unstaged.ts', 'deleted.ts', 'old name.md']) put(root, f, 'initial');
  git(root, ['add', '.']);
  git(root, ['-c', 'user.name=Gate Fixture', '-c', 'user.email=gate@example.invalid', '-c', 'commit.gpgsign=false', 'commit', '--quiet', '-m', 'fixture']);
  put(root, 'staged.ts', 'staged'); git(root, ['add', 'staged.ts']);
  put(root, 'unstaged.ts', 'unstaged'); rmSync(path.join(root, 'deleted.ts'));
  git(root, ['mv', 'old name.md', 'ชื่อ ใหม่.md']); put(root, 'untracked ไทย.md', '# hello');
  const files = await changedFiles(root);
  for (const f of ['staged.ts', 'unstaged.ts', 'deleted.ts', 'old name.md', 'ชื่อ ใหม่.md', 'untracked ไทย.md']) assert(files.includes(f), f);
});

test('Markdown checks target existence, percent/angle paths and ignores external/anchors/code', t => {
  const root = fixture(t); put(root, 'docs/ไทย name.md', '# target');
  put(root, 'README.md', '[ไทย](<docs/ไทย name.md>)\n[encoded](docs/%E0%B9%84%E0%B8%97%E0%B8%A2%20name.md#heading)\n[external](https://example.invalid/a)\n[anchor](#foo)\n```md\n[fake](missing.md)\n```\n`[fake](missing.md)`\n[reference]: docs/%E0%B9%84%E0%B8%97%E0%B8%A2%20name.md\n');
  const good = markdownLinks(root, ['README.md']);
  assert.equal(good.status, 'COMPLETE'); assert.equal(good.checked.length, 3);
  put(root, 'bad.md', '[gone](missing.md)\n[out](../outside.md)');
  assert.equal(markdownLinks(root, ['bad.md']).status, 'FAIL');
  assert.equal(markdownLinks(root, ['deleted.md']).status, 'INCONCLUSIVE');
  assert.equal(markdownLinks(root, []).status, 'INCONCLUSIVE');
});

test('real process keeps argument boundaries and original nonzero output/exit', async t => {
  const root = fixture(t);
  const script = put(root, 'stub ไทย name.mjs', 'console.log(JSON.stringify(process.argv.slice(2))); console.error("specific failure"); process.exitCode=7;');
  const result = await runProcess(process.execPath, [script, 'space ไทย', '$(never execute)', 'a&b'], { cwd: root, timeoutMs: 5000, logPath: path.join(root, 'raw.log') });
  assert.equal(result.exitCode, 7); assert(result.output.includes('["space ไทย","$(never execute)","a&b"]'));
  assert(result.output.includes('specific failure')); assert.equal(readFileSync(result.logPath, 'utf8'), result.output);
  assert.equal(evaluateResult('typecheck', result).status, 'FAIL');
});

test('timeouts terminate owned fixture and return inconclusive', async t => {
  const root = fixture(t);
  const script = put(root, 'waiting.mjs', 'console.log("started"); setInterval(()=>{},1000);');
  const result = await runProcess(process.execPath, [script], { cwd: root, timeoutMs: 300 });
  assert.equal(result.timedOut, true); assert.equal(evaluateResult('typecheck', result).status, 'INCONCLUSIVE');
  assert(result.durationMs < 7000);
});

test('timeout cleans up a controlled child process tree', async t => {
  const root = fixture(t);
  put(root, 'descendant.mjs', 'import {writeFileSync} from "node:fs"; writeFileSync("descendant.pid", String(process.pid)); setInterval(()=>{},1000);');
  const script = put(root, 'parent.mjs', 'import {spawn} from "node:child_process"; import {writeFileSync} from "node:fs"; writeFileSync("parent.pid", String(process.pid)); spawn(process.execPath,["descendant.mjs"],{stdio:"ignore",windowsHide:true}); setInterval(()=>{},1000);');
  const result = await runProcess(process.execPath, [script], { cwd: root, timeoutMs: 1500 });
  assert(result.timedOut);
  for (const file of ['parent.pid', 'descendant.pid']) {
    const pid = Number(readFileSync(path.join(root, file), 'utf8'));
    assert.throws(() => process.kill(pid, 0), { code: 'ESRCH' }, `Fixture process ${pid} survived timeout`);
  }
});

test('missing executable and bounded output never establish completion', async t => {
  const root = fixture(t);
  const missing = await runProcess(path.join(root, 'no-such-executable'), [], { cwd: root, timeoutMs: 1000 });
  assert.equal(evaluateResult('typecheck', missing).status, 'INCONCLUSIVE');
  const long = await runProcess(process.execPath, ['-e', 'console.log("x".repeat(4000))'], { cwd: root, timeoutMs: 5000, maxBytes: 128 });
  assert.equal(Buffer.byteLength(long.output), 128); assert(long.truncated);
  assert.equal(evaluateResult('typecheck', long).status, 'INCONCLUSIVE');
});

test('completion contracts reject empty, skipped-only and false pass; preserve failure precedence', () => {
  assert.equal(evaluateResult('test:game', success('PASS')).status, 'INCONCLUSIVE');
  assert.equal(evaluateResult('test:game', success('# tests 0\n# pass 0\n# fail 0\n')).status, 'INCONCLUSIVE');
  assert.equal(evaluateResult('test:game', success('# tests 2\n# pass 0\n# fail 0\n# skipped 2\n')).status, 'INCONCLUSIVE');
  assert.equal(evaluateResult('test:game', success('# tests 2\n# pass 1\n# fail 0\n# skipped 1\n')).status, 'INCONCLUSIVE');
  assert.equal(evaluateResult('test:game', success('# tests 2\n# pass 1\n# fail 1\n')).status, 'FAIL');
  assert.equal(evaluateResult('helpers', success('# tests 2\n# pass 2\n# fail 0\n')).status, 'INCONCLUSIVE');
  assert.equal(evaluateResult('helpers', success('# tests 2\n# pass 2\n# fail 0\n# cancelled 0\n# skipped 0\n# todo 0\n')).status, 'COMPLETE');
  assert.equal(evaluateResult('test:game:layout', success('Layout verified at seven sizes with touch, keyboard and retry')).testCount, null);
  assert.equal(evaluateResult('test:game:resume', success('passed')).status, 'INCONCLUSIVE');
  assert.equal(evaluateResult('test:game:layout', { ...success('Layout verified at seven sizes with touch, keyboard and retry'), exitCode: 1 }).status, 'FAIL');
  assert.equal(aggregate([{status:'INCONCLUSIVE'}, {status:'FAIL'}]), 1);
  assert.equal(aggregate([{status:'COMPLETE'}, {status:'NOT_RUN'}]), 3);
  assert.equal(aggregate([]), 3);
});

test('runCheck reports missing dependencies even when skip env is set', async t => {
  const root = fixture(t);
  const previous = process.env.SKIP_UNIT_GATE; process.env.SKIP_UNIT_GATE = '1';
  try { const r = await runCheck(root, 'test:game'); assert.equal(r.status, 'INCONCLUSIVE'); assert.match(r.reason, /Missing required/); }
  finally { if (previous === undefined) delete process.env.SKIP_UNIT_GATE; else process.env.SKIP_UNIT_GATE = previous; }
});

test('runCheck propagates real fixture command exit and log', async t => {
  const root = fixture(t);
  for (const p of requirements('typecheck')) put(root, p);
  const script = put(root, 'failure.mjs', 'console.log("stub typecheck failure"); process.exitCode=9;');
  const result = await runCheck(root, 'typecheck', { command: [process.execPath, script], timeoutMs: 5000, logPath: path.join(root, 'result.log') });
  assert.equal(result.status, 'FAIL'); assert.equal(result.exitCode, 9); assert.match(result.output, /stub typecheck failure/);
});

test('TS2307 source-import compiler diagnostics remain failures while missing runtime stays inconclusive', async t => {
  const root = fixture(t);
  for (const p of requirements('typecheck')) put(root, p);
  const diagnostic = "src/game/main.tsx(1,20): error TS2307: Cannot find module './removed-local-module' or its corresponding type declarations.";
  const script = put(root, 'compiler-stub.mjs', `console.error(${JSON.stringify(diagnostic)}); process.exitCode=2;`);
  const failed = await runCheck(root, 'typecheck', { command: [process.execPath, script], timeoutMs: 5000, logPath: path.join(root, 'compiler.log') });
  assert.equal(failed.exitCode, 2);
  assert.match(failed.output, /TS2307/);
  assert.equal(failed.status, 'FAIL');
  assert.equal(aggregate([failed, { status: 'INCONCLUSIVE' }]), 1);
  assert.equal(evaluateResult('build', { ...success(diagnostic), exitCode: 2 }).status, 'FAIL');
  const missingDependency = await runProcess(process.execPath, ['-e', 'require("cardiosim-fixture-required-dependency-that-does-not-exist")'], { cwd: root, timeoutMs: 5000 });
  assert.notEqual(missingDependency.exitCode, 0);
  assert.match(missingDependency.output, /MODULE_NOT_FOUND/);
  assert.equal(evaluateResult('test:game', missingDependency).status, 'INCONCLUSIVE');
});

test('shell-free npm CLI invocation propagates a real fixture script failure', async t => {
  const root = fixture(t);
  for (const p of requirements('typecheck')) put(root, p);
  put(root, 'package.json', JSON.stringify({ scripts: { typecheck: 'node fixture.cjs' } }));
  put(root, 'fixture.cjs', 'console.error("fixture npm failure"); process.exitCode=6;');
  const result = await runCheck(root, 'typecheck', { timeoutMs: 10000, logPath: path.join(root, 'npm.log') });
  assert.equal(result.status, 'FAIL', JSON.stringify(result)); assert.equal(result.exitCode, 6);
  assert.match(result.command[1], /npm-cli\.js$/); assert.match(result.output, /fixture npm failure/);
});

test('expected six course records are completion evidence, never fabricated counts', () => {
  const logs = ['course-case-01 case-01 POSTTEST', 'course-case-01 case-02 POSTTEST', 'course-case-01 case-01 POSTTEST', 'course-case-02 case-02 POSTTEST', 'course-case-02 case-01 POSTTEST', 'course-case-02 case-02 POSTTEST'];
  assert.equal(evaluateResult('test:game:course', success(logs.join('\n'))).status, 'COMPLETE');
  assert.equal(evaluateResult('test:game:course', success(logs.slice(0, 5).join('\n'))).status, 'INCONCLUSIVE');
  assert.equal(evaluateResult('test:game:course', success(logs.join('\n'))).testCount, null);
});

test('occupied suite port refuses execution and does not disturb listener', async t => {
  const root = fixture(t);
  for (const p of requirements('test:game:layout')) put(root, p);
  const listener = net.createServer(socket => socket.end());
  // This fixture reserves the project's fixed port only briefly; no app server starts.
  await new Promise((resolve, reject) => { listener.once('error', reject); listener.listen(PORTS['test:game:layout'], '127.0.0.1', resolve); });
  try {
    const script = put(root, 'must-not-run.mjs', 'require("node:fs").writeFileSync("ran", "bad")');
    const result = await runCheck(root, 'test:game:layout', { command: [process.execPath, script], skipBrowserPreflight: true, timeoutMs: 5000 });
    assert.equal(result.status, 'BLOCKED_ENV'); assert(listener.listening); assert(!existsSync(path.join(root, 'ran')));
  } finally { await new Promise(resolve => listener.close(resolve)); }
});

test('gate dry run is inconclusive and union contains real required-not-run checks', async t => {
  const root = fixture(t); repo(root);
  const report = await runGate(root, options(['--area', 'resume', '--file', 'docs/agent-roles/QA.md', '--dry-run']));
  assert.equal(report.exitCode, 3); assert(report.plan.checks.includes('helpers'));
  assert(report.results.every(r => r.status === 'NOT_RUN'));
  const unknown = await runGate(root, options(['--area', 'unknown', '--dry-run']));
  assert.equal(unknown.exitCode, 3); assert.match(unknown.results[0].reason, /Unknown/);
});

test('docs gate validates selected files and writes safe ignored unique JSON report', async t => {
  const root = fixture(t); repo(root);
  put(root, 'README.md', '[target](docs/ไทย.md)'); put(root, 'docs/ไทย.md', '# ok');
  const report = await runGate(root, options(['--file', 'README.md', '--report', 'tmp/ไทย report.json']));
  assert.equal(report.exitCode, 0);
  assert.equal(JSON.parse(readFileSync(path.join(root, 'tmp/ไทย report.json'), 'utf8')).results[0].checked.length, 1);
  await assert.rejects(runGate(root, options(['--file', 'README.md', '--report', 'tmp/ไทย report.json'])));
  await assert.rejects(runGate(root, options(['--file', 'README.md', '--report', 'docs/report.json'])));
  put(root, '.gitignore', '');
  await assert.rejects(runGate(root, options(['--file', 'README.md', '--report', 'tmp/not-ignored.json'])), /ignored/);
});

test('explicit docs area includes untracked Markdown targets', async t => {
  const root = fixture(t); repo(root);
  put(root, 'docs/untracked.md', '[broken](missing.md)');
  const result = await runGate(root, options(['--area', 'docs']));
  assert.equal(result.exitCode, 1); assert.deepEqual(result.results[0].files, ['docs/untracked.md']);
});

test('empty git changes and unknown paths never green; missing deps remain required', async t => {
  const root = fixture(t); repo(root);
  git(root, ['add', '.']); git(root, ['-c', 'user.name=Gate Fixture', '-c', 'user.email=gate@example.invalid', '-c', 'commit.gpgsign=false', 'commit', '--quiet', '-m', 'fixture']);
  assert.equal((await runGate(root, options())).exitCode, 3);
  assert.equal((await runGate(root, options(['--file', 'unknown.bin']))).exitCode, 3);
  const report = await runGate(root, options(['--area', 'engine']));
  assert.equal(report.exitCode, 3); assert.equal(report.results.length, 2); assert(report.results.every(r => r.status === 'INCONCLUSIVE'));
});

test('workflow helper execution has no recursion: a fixture test is run once', async t => {
  const root = fixture(t); repo(root);
  put(root, 'README.md', '# fixture'); git(root, ['add', '.']);
  put(root, 'scripts/skills/gate.test.mjs', 'import test from "node:test"; test("one fixture", ()=>{});');
  const result = await runGate(root, options(['--area', 'workflow']));
  assert.equal(result.exitCode, 0, JSON.stringify(result.results)); assert.deepEqual(result.results.map(r => r.check), ['markdown', 'helpers']);
  assert.match(result.results[1].output, /# tests 1/);
});

test('CLI invalid flags and help run without application packages', () => {
  const cli = fileURLToPath(new URL('./gate.mjs', import.meta.url));
  const bad = spawnSync(process.execPath, [cli, '--bad'], { encoding: 'utf8', windowsHide: true });
  assert.equal(bad.status, 2); assert.match(bad.stderr, /CONFIG_ERROR/);
  const help = spawnSync(process.execPath, [cli, '--help'], { encoding: 'utf8', windowsHide: true });
  assert.equal(help.status, 0); assert.match(help.stdout, /--area/);
  const dry = spawnSync(process.execPath, [cli, '--area', 'engine', '--dry-run'], { encoding: 'utf8', windowsHide: true });
  assert.equal(dry.status, 3); assert(JSON.parse(dry.stdout).results.every(r => r.status === 'NOT_RUN'));
  const unknown = spawnSync(process.execPath, [cli, '--area', 'unmapped', '--dry-run'], { encoding: 'utf8', windowsHide: true });
  assert.equal(unknown.status, 3);
});
