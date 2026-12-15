import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { runAudits } from './audit.mjs';

function response({ high = 0, critical = 0, moderate = 0, low = 0 } = {}) {
  return {
    status: high + critical > 0 ? 1 : 0,
    stdout: JSON.stringify({ metadata: { vulnerabilities: { info: 0, low, moderate, high, critical } } }),
    stderr: '',
  };
}

function workspace(t) {
  const root = mkdtempSync(path.join(os.tmpdir(), 'reservasi-audit-'));
  t.diagnostic(`Folder sementara dibuat — ${root}. Respons npm audit dibuat di memori.`);
  t.after(() => rmSync(root, { recursive: true, force: true }));
  return root;
}

function showGate(t, expected, result) {
  t.diagnostic(`Target dan ekspektasi gate — ${expected}`);
  t.diagnostic(`Exit code aktual — ${result.exitCode}`);
  for (const item of result.results) {
    t.diagnostic(`Hasil aktual ${item.target} — ${item.status}; ${JSON.stringify(item.vulnerabilities ?? {})}`);
  }
}

test('frontend findings still allow backend audit and both reports before failing', (t) => {
  const root = workspace(t);
  const visited = [];
  const result = runAudits({ root, projects: ['frontend', 'backend'], runner(cwd) {
    visited.push(cwd);
    return cwd === path.join(root, 'apps/frontend') ? response({ high: 13 }) : response();
  } });
  showGate(t, 'Frontend 13 High harus diblokir, backend tanpa temuan harus tetap diperiksa dan lolos. Exit 1.', result);
  assert.deepEqual(visited, [path.join(root, 'apps/frontend'), path.join(root, 'apps/backend')]);
  assert.equal(result.exitCode, 1);
  assert.deepEqual(result.results.map((item) => item.status), ['blocked', 'passed']);
  for (const target of ['frontend', 'backend']) {
    assert.ok(readFileSync(path.join(root, 'reports/audit', `${target}.txt`), 'utf8'));
  }
});

test('low and moderate findings pass the high/critical gate', (t) => {
  const result = runAudits({ root: workspace(t), runner: () => response({ low: 2, moderate: 6 }) });
  showGate(t, 'Setiap target menerima simulasi 2 Low dan 6 Moderate. Semua target lolos dengan exit 0.', result);
  assert.equal(result.exitCode, 0);
});

test('backend critical finding blocks even when frontend passes', (t) => {
  const root = workspace(t);
  const result = runAudits({ root, projects: ['frontend', 'backend'], runner: (cwd) => cwd === path.join(root, 'apps/frontend') ? response() : response({ critical: 1 }) });
  showGate(t, 'Frontend tanpa temuan lolos, backend dengan 1 Critical diblokir. Exit 1.', result);
  assert.equal(result.exitCode, 1);
  assert.equal(result.results[1].status, 'blocked');
});

test('network error and malformed output are errors, not clean audits; summaries replace old results', (t) => {
  const root = workspace(t);
  runAudits({ root, runner: () => response() });
  const result = runAudits({ root, projects: ['frontend', 'backend'], runner(cwd) {
    if (cwd === path.join(root, 'apps/frontend')) throw new Error('network unavailable');
    return { status: 1, stdout: 'not JSON', stderr: 'audit failed' };
  } });
  assert.equal(result.exitCode, 2);
  const saved = JSON.parse(readFileSync(path.join(root, 'reports/audit/summary.json'), 'utf8'));
  assert.deepEqual(saved.results.map((item) => item.status), ['error', 'error']);
});

test('the default audit covers the active Express backend as well as the frontend', (t) => {
  const root = workspace(t);
  const visited = [];
  const result = runAudits({ root, runner(cwd) { visited.push(cwd); return cwd === path.join(root, 'apps/frontend') ? response() : response({ high: 1 }); } });
  assert.deepEqual(visited, [path.join(root, 'apps/frontend'), path.join(root, 'apps/backend'), root]);
  assert.equal(result.exitCode, 1);
  assert.equal(result.results[1].target, 'backend');
  assert.equal(result.results[2].target, 'devsecops');
});

test('an explicit frontend-only audit removes stale excluded backend reports', (t) => {
  const root = workspace(t);
  runAudits({ root, projects: ['frontend', 'backend'], runner: () => response() });
  const visited = [];
  const result = runAudits({ root, projects: ['frontend'], runner(cwd) { visited.push(cwd); return response(); } });
  assert.deepEqual(visited, [path.join(root, 'apps/frontend')]);
  assert.equal(result.exitCode, 0);
  assert.throws(() => readFileSync(path.join(root, 'reports/audit/backend.txt')), { code: 'ENOENT' });
});
