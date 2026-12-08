import { mkdirSync, readFileSync, writeFileSync, existsSync, cpSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { makePlan, github, validatePr, repository } from '../pr/plan.mjs';
import { preparePrSource } from '../pr/source.mjs';
import { validateReviewedBuild } from '../pr/build.mjs';
import { runSecretScan } from '../2-3-secrets/secrets.mjs';
import { runPrAudit } from '../2-2-sca/pr-audit.mjs';
import { runSast } from '../2-1-sast/sast.mjs';
import { runInfra } from '../shared/trivy.mjs';
import { runPrImage } from '../3-1-container-image/image.mjs';

const root = fileURLToPath(new URL('../../', import.meta.url));
const prefix = 'demos/ci-cd/';
const runtime = path.join(root, '.runtime', 'demo-ci');
const reports = path.join(root, 'reports', 'demo-ci');
const stateFile = path.join(runtime, 'state.local.json');
const summaryFile = path.join(reports, 'summary.json');
const steps = ['secrets', 'infra', 'audit', 'sast', 'build', 'image', 'verify'];
mkdirSync(runtime, { recursive: true });
mkdirSync(reports, { recursive: true });
const save = report => writeFileSync(summaryFile, JSON.stringify(report, null, 2) + '\n');
const readState = () => JSON.parse(readFileSync(stateFile, 'utf8'));
const command = process.argv[2];

function verifyGitRefs(plan) {
  const refs = new Map([
    [`refs/pull/${plan.number}/head`, plan.head],
    [`refs/heads/${plan.target}`, plan.base],
    [`refs/heads/${plan.sourceBranch || plan.source}`, plan.head],
  ]);
  const execution = spawnSync('git', ['-c', 'credential.helper=', 'ls-remote', '--exit-code', `https://github.com/${repository}.git`, ...refs.keys()], {
    encoding: 'utf8', windowsHide: true, timeout: 60_000, maxBuffer: 128_000,
    env: { ...process.env, GIT_TERMINAL_PROMPT: '0' },
  });
  if (execution.status !== 0 || execution.error) throw new Error('DEMO_PR_REF_CHECK_FAILED');
  const actual = new Map(execution.stdout.trim().split(/\r?\n/).map(line => { const [sha, ref] = line.split(/\s+/); return [ref, sha]; }));
  if (actual.size !== refs.size || [...refs].some(([ref, sha]) => actual.get(ref) !== sha)) throw new Error('PR_CHANGED_DURING_DEMO');
}

try {
  if (command === 'prepare') {
    const number = process.env.NOMOR_PR || '';
    if (!/^[1-9][0-9]*$/.test(number)) throw new Error('EXPLICIT_DEMO_PR_NUMBER_REQUIRED');
    const supplied = process.env.DEMO_PR_METADATA ? JSON.parse(process.env.DEMO_PR_METADATA) : null;
    if (!/^[a-f0-9]{40}$/.test(process.env.GIT_COMMIT || '')) throw new Error('TRUSTED_SCANNER_REVISION_REQUIRED');
    const plan = supplied ? { ...validatePr(supplied), scannerRevision: process.env.GIT_COMMIT } : await makePlan({ force: true, prNumber: number, revision: process.env.GIT_COMMIT });
    if (plan.number !== Number(number)) throw new Error('DEMO_PR_METADATA_MISMATCH');
    if (plan.target !== 'development' || !plan.source.startsWith('demo/ci-')) throw new Error('DEMO_PR_BRANCH_REQUIRED');
    verifyGitRefs(plan);
    const snapshot = preparePrSource(plan, runtime);
    const source = path.join(snapshot.source, 'demos', 'ci-cd');
    if (!existsSync(path.join(source, 'package-lock.json'))) throw new Error('DEMO_PACKAGE_REQUIRED');
    const state = { ...plan, ...snapshot, suppliedMetadata: Boolean(supplied), sourceBranch: plan.source, snapshot: snapshot.source, source };
    writeFileSync(stateFile, JSON.stringify(state));
    save({ status: 'running', exitCode: 2, number: plan.number, head: plan.head, base: plan.base,
      merge: snapshot.merge, scannerRevision: plan.scannerRevision, checks: {},
      scope: 'Entire PR snapshot for secrets; demos/ci-cd for IaC, npm dependencies, SAST, frontend build and exact runtime image. Dashboard/STRIDE/DAST/production deployment are outside this demo.' });
    console.log(`Demo PR #${plan.number}; merge=${snapshot.merge}; target=${plan.target}`);
  } else if (command === 'complete') {
    const state = readState();
    const report = JSON.parse(readFileSync(summaryFile, 'utf8'));
    verifyGitRefs(state);
    if (!state.suppliedMetadata) {
      const latest = validatePr(await github(`/pulls/${state.number}`));
      if (latest.head !== state.head || latest.base !== state.base || latest.target !== state.target || latest.source !== state.sourceBranch) throw new Error('PR_CHANGED_DURING_DEMO');
    }
    if (!steps.every(step => report.checks[step]?.status === 'passed' && report.checks[step]?.exitCode === 0)) throw new Error('INCOMPLETE_DEMO_CHECKS');
    report.status = 'passed'; report.exitCode = 0; save(report);
    console.log(`Demo PR #${state.number}: ALL CHECKS PASSED.`);
  } else {
    if (!steps.includes(command)) throw new Error('UNKNOWN_DEMO_STEP');
    const state = readState();
    if (state.scannerRevision !== process.env.GIT_COMMIT) throw new Error('TRUSTED_SCANNER_REVISION_CHANGED');
    const report = JSON.parse(readFileSync(summaryFile, 'utf8'));
    const prior = steps.slice(0, steps.indexOf(command));
    if (!prior.every(step => report.checks[step]?.status === 'passed')) throw new Error('EARLIER_DEMO_GATE_NOT_PASSED');
    const provenance = { number: state.number, head: state.head, base: state.base, merge: state.merge, scannerRevision: state.scannerRevision };
    let result;
    if (command === 'secrets') result = await runSecretScan({ root: state.snapshot, files: state.files, configFile: path.join(root, '.gitleaks.toml'), provenance });
    if (command === 'infra') result = runInfra('config', { sourceRoot: state.source });
    if (command === 'audit') result = runPrAudit({ source: state.source, provenance });
    if (command === 'sast') result = await runSast({ root: state.source, files: ['src/**/*.js'] });
    if (command === 'build') {
      validateReviewedBuild(state.source, state.files.filter(name => name.startsWith(prefix)).map(name => name.slice(prefix.length)), path.join(root, 'demos', 'ci-cd'));
      const execution = spawnSync(process.execPath, [path.join(root, 'demos', 'ci-cd', 'node_modules', 'vite', 'bin', 'vite.js'), 'build', '--mode', 'development', '--config', path.join(root, 'demos', 'ci-cd', 'vite.config.mjs')], {
        cwd: state.source, windowsHide: true, encoding: 'utf8', timeout: 120_000,
        env: { SystemRoot: process.env.SystemRoot, WINDIR: process.env.WINDIR, PATH: process.env.PATH || process.env.Path, TEMP: process.env.TEMP, TMP: process.env.TMP, CI: 'true' },
      });
      if (execution.status !== 0 || execution.error || !existsSync(path.join(state.source, 'dist', 'index.html'))) throw new Error('DEMO_BUILD_FAILED');
      result = { status: 'passed', exitCode: 0, ...provenance, deployment: false };
      mkdirSync(path.join(state.source, 'reports', 'build'), { recursive: true });
      writeFileSync(path.join(state.source, 'reports', 'build', 'summary.json'), JSON.stringify(result));
      cpSync(path.join(state.source, 'dist'), path.join(reports, 'dist'), { recursive: true });
    }
    if (command === 'image') result = runPrImage({ source: state.source, provenance });
    if (command === 'verify') {
      const html = readFileSync(path.join(state.source, 'dist', 'index.html'), 'utf8');
      if (!html.includes('Demo CI Reservasi') || !html.includes('/assets/')) throw new Error('DEMO_ARTIFACT_INVALID');
      result = { status: 'passed', exitCode: 0, deployment: false, scope: 'Built HTML title and bundled asset reference; no live deployment or database tests.' };
    }
    report.checks[command] = result;
    if (result.exitCode !== 0) { report.status = result.exitCode === 1 ? 'blocked' : 'error'; report.exitCode = result.exitCode; }
    save(report);
    console.log(`${command}: ${result.status}; findings=${result.findings?.length ?? 0}; code=${result.code || '-'}; exit=${result.exitCode}`);
    process.exitCode = result.exitCode;
  }
} catch (error) {
  const code = /^[A-Z0-9_]+$/.test(error.message) ? error.message : 'DEMO_STEP_ERROR';
  if (existsSync(summaryFile)) { const report = JSON.parse(readFileSync(summaryFile, 'utf8')); report.status = 'error'; report.exitCode = 2; report.code = code; save(report); }
  console.error(code); process.exitCode = 2;
}
