import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync, rmSync, readFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { checkMergeability } from './mergeability.mjs';
import { createCandidateMerge } from './source.mjs';

test('real divergent Git histories distinguish conflict and clean merge without changing branches', t => {
  const root = mkdtempSync(path.join(os.tmpdir(), 'pr-conflict-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const git = args => { const r = spawnSync('git', args, { cwd: root, encoding: 'utf8', windowsHide: true }); assert.equal(r.status, 0, r.stderr); return r.stdout.trim(); };
  git(['init', '-q']); git(['config', 'user.name', 'Fixture']); git(['config', 'user.email', 'fixture@example.invalid']);
  writeFileSync(path.join(root, 'file.txt'), 'initial\n'); git(['add', '.']); git(['commit', '-qm', 'initial']);
  const initial = git(['rev-parse', 'HEAD']);
  writeFileSync(path.join(root, 'file.txt'), 'target\n'); git(['commit', '-qam', 'target']);
  const base = git(['rev-parse', 'HEAD']);
  git(['checkout', '-qb', 'pr', initial]);
  writeFileSync(path.join(root, 'file.txt'), 'source\n'); git(['commit', '-qam', 'source']);
  const head = git(['rev-parse', 'HEAD']);
  const execute = (command, args, options) => args.includes('fetch') || args.includes('init')
    ? { status: 0, stdout: '' } : spawnSync(command, args, { ...options, cwd: root });
  const plan = { status: 'ready', number: 14, base, head };
  const conflict = checkMergeability(plan, { root, execute });
  assert.equal(conflict.code, 'PR_MERGE_CONFLICT'); assert.equal(conflict.exitCode, 1);
  assert.deepEqual(conflict.conflicts, ['file.txt']); assert.equal(conflict.merged, false);
  assert.equal(git(['rev-parse', 'HEAD']), head);
  const passed = checkMergeability({ ...plan, base: initial }, { root, execute });
  assert.equal(passed.exitCode, 0); assert.equal(passed.merged, false);
  const candidate = createCandidateMerge(git, { ...plan, base: initial });
  assert.equal(git(['show', '-s', '--format=%P', candidate]), `${initial} ${head}`);
  assert.equal(git(['rev-parse', `${candidate}^{tree}`]), git(['rev-parse', `${head}^{tree}`]));
  assert.equal(git(['rev-parse', 'HEAD']), head);
  const error = checkMergeability(plan, { root, execute: () => ({ status: 128, stdout: '' }) });
  assert.equal(error.status, 'error'); assert.equal(error.exitCode, 2); assert.notEqual(error.code, 'PR_MERGE_CONFLICT');
  assert.equal(JSON.parse(readFileSync(path.join(root, 'reports/pr/mergeability.json'))).status, 'error');
});
