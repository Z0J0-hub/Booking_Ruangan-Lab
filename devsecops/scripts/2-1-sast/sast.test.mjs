import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, rmSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { runSast } from './sast.mjs';

function fixture(t, source, filename = 'fixture.tsx') {
  const root = mkdtempSync(path.join(os.tmpdir(), 'reservasi-sast-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  writeFileSync(path.join(root, filename), source);
  return { root, files: [filename], semgrep: false };
}

test('real scanner rejects dynamic execution and raw JSX HTML, without publishing source', async (t) => {
  const input = ['/* eslint-disable */', 'const privateMarker = "fixture-sensitive-text";',
    'eval(privateMarker);', 'export const view = <div dangerouslySetInnerHTML={{ __html: privateMarker }} />;'].join('\n');
  const options = fixture(t, input);
  const result = await runSast(options);
  assert.equal(result.exitCode, 1);
  assert.ok(result.findings.some((item) => item.rule === 'no-eval'));
  assert.deepEqual(result.findings.find(item => item.rule === 'no-eval').owasp, ['A05:2025 - Injection']);
  const coverage = JSON.parse(readFileSync(path.join(options.root, 'reports/sast/coverage.json'), 'utf8'));
  assert.ok(coverage.categories.find(item => item.category.startsWith('A05')).scanners.eslint.findings > 0);
  assert.equal(coverage.categories.find(item => item.category.startsWith('A05')).scanners.semgrep.findings, null);
  assert.ok(result.findings.some((item) => item.rule === 'no-restricted-syntax'));
  const saved = readFileSync(path.join(options.root, 'reports/sast/summary.json'), 'utf8');
  assert.equal(saved.includes('fixture-sensitive-text'), false);
});

test('real scanner rejects shell execution with a variable command', async (t) => {
  const result = await runSast(fixture(t, 'import { exec } from "node:child_process"; export function run(command) { exec(command); }', 'fixture.mjs'));
  assert.equal(result.exitCode, 1);
  assert.ok(result.findings.some((item) => item.rule === 'security/detect-child-process'));
});

test('safe typed React source passes', async (t) => {
  const result = await runSast(fixture(t, 'export const view = (name: string) => <div>{name}</div>;'));
  assert.equal(result.exitCode, 0);
  assert.equal(result.scannedFiles, 1);
});

test('invalid syntax and missing input fail closed and overwrite previous success', async (t) => {
  const options = fixture(t, 'export const ok = true;');
  assert.equal((await runSast(options)).exitCode, 0);
  writeFileSync(path.join(options.root, options.files[0]), 'export const = ;');
  assert.equal((await runSast(options)).exitCode, 2);
  assert.equal((await runSast({ ...options, files: ['missing.ts'] })).exitCode, 2);
  assert.equal(JSON.parse(readFileSync(path.join(options.root, 'reports/sast/summary.json'), 'utf8')).status, 'error');
});

test('required SAST groups preserve runtime, tooling, tests and config coverage after relocation', async t => {
  const root = mkdtempSync(path.join(os.tmpdir(), 'reservasi-sast-groups-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const names = ['apps/frontend/src/app.tsx', 'apps/backend/src/app.mjs', 'devsecops/scripts/check.mjs',
    'apps/backend/test/app.spec.mjs', 'apps/frontend/vite.config.ts'];
  for (const name of names) {
    mkdirSync(path.dirname(path.join(root, name)), { recursive: true });
    writeFileSync(path.join(root, name), 'export const safe = true;');
  }
  const result = await runSast({ root, semgrep: false });
  assert.equal(result.exitCode, 0);
  assert.deepEqual(Object.values(result.groups).map(group => group.files.length), [1, 1, 1, 1, 1]);
  assert.equal(new Set(Object.values(result.groups).flatMap(group => group.files)).size, names.length);
  writeFileSync(path.join(root, names[2]), 'eval(process.env.INPUT);');
  const blocked = await runSast({ root, semgrep: false });
  assert.equal(blocked.exitCode, 1);
  assert.equal(blocked.groups.devsecops.status, 'blocked');
  assert.equal(blocked.groups.frontend.status, 'passed');
  rmSync(path.join(root, names[1]));
  const missing = await runSast({ root, semgrep: false });
  assert.equal(missing.exitCode, 2);
  assert.equal(missing.code, 'REQUIRED_SAST_GROUP_EMPTY');
});
