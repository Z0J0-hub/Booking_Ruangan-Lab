import { spawnSync } from 'node:child_process';
import { existsSync, lstatSync, mkdirSync, readFileSync, writeFileSync, symlinkSync, rmSync } from 'node:fs';
import path from 'node:path';
import { projectRoot } from './plan.mjs';
import { validateConfig } from '../supabase/check.mjs';

export function isBuildInput(name) {
  return /^apps\/frontend\/(?:src\/|public\/|[^/]+\.(?:json|js|mjs|cjs|ts|html|css)$)/.test(name) || /^apps\/backend\/(?:src\/|test\/|package(?:-lock)?\.json$|Dockerfile\.distroless$)/.test(name) || [
    'package.json', 'package-lock.json',
    'database/supabase/baseline/initial_schema.sql',
    'database/supabase/migrations/least_privilege_migration.sql',
    'database/supabase/migrations/monitoring_audit_summary.sql',
  ].includes(name);
}
export function validateReviewedBuild(source, files, trustedRoot = projectRoot) {
  const tracked = spawnSync('git', ['ls-files', '--stage', '-z'], { cwd: trustedRoot, encoding: 'utf8', windowsHide: true, timeout: 30_000 });
  if (tracked.status !== 0) throw new Error('BUILD_REVIEW_BASELINE_UNAVAILABLE');
  const approvedBlobs = new Map(tracked.stdout.split('\0').filter(Boolean).map(entry => {
    const match = /^(?:100644|100755) ([a-f0-9]{40}) 0\t(.+)$/.exec(entry);
    if (!match) throw new Error('UNSUPPORTED_BUILD_BASELINE_ENTRY');
    return [match[2], match[1]];
  }));
  const expected = [...approvedBlobs.keys()].filter(isBuildInput).sort();
  const actual = files.filter(isBuildInput).sort();
  if (JSON.stringify(expected) !== JSON.stringify(actual)) throw new Error('BUILD_SOURCE_REVIEW_REQUIRED');
  for (const name of actual) {
    const input = path.join(source, name);
    if (!lstatSync(input).isFile() || lstatSync(input).isSymbolicLink()) throw new Error('UNSAFE_BUILD_INPUT');
    const hash = spawnSync('git', ['hash-object', '--no-filters', '--stdin'], { cwd: trustedRoot, input: readFileSync(input),
      encoding: 'utf8', windowsHide: true, timeout: 10_000 });
    if (hash.status !== 0 || hash.error || hash.stdout.trim() !== approvedBlobs.get(name)) throw new Error('BUILD_SOURCE_REVIEW_REQUIRED');
  }
}
export function runPrBuild({ source, files, provenance }) {
  const directory = path.join(source, 'reports', 'build'); mkdirSync(directory, { recursive: true });
  const report = { status: 'error', exitCode: 2, ...provenance, mode: 'development', deployment: false,
    scope: 'Actual PR backend tests and frontend build run with reviewed inputs/configuration/dependencies. Unreviewed build inputs fail; no PR lifecycle scripts or deployment.' };
  const frontend = path.join(source, 'apps/frontend');
  const backend = path.join(source, 'apps/backend');
  const modules = path.join(frontend, 'node_modules');
  const backendModules = path.join(backend, 'node_modules');
  try {
    validateReviewedBuild(source, files);
    const config = validateConfig(process.env);
    symlinkSync(path.join(projectRoot, 'apps/backend/node_modules'), backendModules, 'junction');
    const backendTest = spawnSync(process.execPath, ['--test'], {
      cwd: backend, env: { SystemRoot: process.env.SystemRoot, WINDIR: process.env.WINDIR, PATH: process.env.PATH,
        TEMP: process.env.TEMP, TMP: process.env.TMP, CI: 'true' },
      windowsHide: true, encoding: 'utf8', timeout: 180_000, maxBuffer: 4 * 1024 * 1024,
    });
    if (backendTest.status !== 0 || backendTest.error || backendTest.signal) throw new Error('PR_BACKEND_TEST_FAILED');
    report.backendTests = 'passed';
    symlinkSync(path.join(projectRoot, 'apps/frontend/node_modules'), modules, 'junction');
    const env = { SystemRoot: process.env.SystemRoot, WINDIR: process.env.WINDIR, PATH: process.env.PATH || process.env.Path,
      TEMP: process.env.TEMP, TMP: process.env.TMP, CI: 'true', NO_COLOR: '1',
      VITE_SUPABASE_URL: config.url, VITE_SUPABASE_ANON_KEY: config.key };
    const execution = spawnSync(process.execPath, [path.join(projectRoot, 'apps/frontend/node_modules', 'vite', 'bin', 'vite.js'), 'build', '--mode', 'development'], {
      cwd: frontend, env, windowsHide: true, encoding: 'utf8', timeout: 180_000, maxBuffer: 4 * 1024 * 1024,
    });
    if (execution.status !== 0 || execution.error || execution.signal || !existsSync(path.join(frontend, 'dist', 'index.html'))) throw new Error('PR_BUILD_FAILED');
    report.status = 'passed'; report.exitCode = 0;
  } catch (error) { report.code = /^[A-Z_]+$/.test(error.message) ? error.message : 'PR_BUILD_CONFIG_OR_TOOL_ERROR'; }
  finally {
    for (const dependencyLink of [modules, backendModules]) {
      if (existsSync(dependencyLink) && lstatSync(dependencyLink).isSymbolicLink()) rmSync(dependencyLink, { recursive: true, force: true });
    }
    writeFileSync(path.join(directory, 'summary.json'), JSON.stringify(report, null, 2) + '\n');
    writeFileSync(path.join(directory, 'summary.txt'), `Build PR: ${report.status}\nMode: development\nTes backend: ${report.backendTests || 'belum lulus'}\nDeployment: tidak\nVersi PR: ${report.head}\n${report.code || ''}\nJika BUILD_SOURCE_REVIEW_REQUIRED: source/config/dependency belum sama dengan baseline yang disetujui; review dan perbarui pin pipeline terlebih dahulu.\n`);
  }
  return report;
}
