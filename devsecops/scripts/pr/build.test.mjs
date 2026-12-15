import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { validateReviewedBuild } from './build.mjs';
import { validateSnapshotPath } from './source.mjs';
import { checks, checksComplete } from './check.mjs';

test('PR build accepts reviewed inputs but rejects modified code, configs, dependencies and added inputs', t => {
  const root = mkdtempSync(path.join(os.tmpdir(), 'reservasi-reviewed-build-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const trusted = path.join(root, 'trusted'); const source = path.join(root, 'source');
  const names = ['apps/frontend/src/main.tsx', 'package.json', 'package-lock.json', 'apps/frontend/vite.config.ts', 'apps/backend/src/server.mjs', 'apps/backend/test/api.test.mjs', 'apps/backend/package-lock.json'];
  for (const directory of [trusted, source]) {
    mkdirSync(path.join(directory, 'apps/frontend/src'), { recursive: true });
    mkdirSync(path.join(directory, 'apps/backend/src'), { recursive: true });
    mkdirSync(path.join(directory, 'apps/backend/test'), { recursive: true });
    for (const name of names) writeFileSync(path.join(directory, name), name.endsWith('.json') ? '{}' : 'export const approved = true;');
  }
  assert.equal(spawnSync('git', ['init', '--quiet'], { cwd: trusted }).status, 0);
  assert.equal(spawnSync('git', ['add', '.'], { cwd: trusted }).status, 0);
  validateReviewedBuild(source, names, trusted);
  for (const name of ['apps/frontend/src/main.tsx', 'package-lock.json', 'apps/frontend/vite.config.ts', 'apps/backend/src/server.mjs', 'apps/backend/test/api.test.mjs', 'apps/backend/package-lock.json']) {
    writeFileSync(path.join(source, name), 'unreviewed changes');
    assert.throws(() => validateReviewedBuild(source, names, trusted), /BUILD_SOURCE_REVIEW_REQUIRED/);
    writeFileSync(path.join(source, name), name.endsWith('.json') ? '{}' : 'export const approved = true;');
  }
  assert.throws(() => validateReviewedBuild(source, [...names, 'apps/frontend/src/new.ts'], trusted), /BUILD_SOURCE_REVIEW_REQUIRED/);
});
test('whole PR snapshots allow real configuration/SQL files but reject Windows path escapes and generated source', () => {
  for (const name of ['apps/frontend/Dockerfile', 'devsecops/infra/compose/docker-compose.yml', 'package-lock.json', 'database/supabase/baseline/initial_schema.sql']) assert.equal(validateSnapshotPath(name), name);
  for (const name of ['../outside', 'C:/outside', 'apps/frontend/src/NUL.txt', 'apps/frontend/src/a:stream', 'NODE_MODULES/x.js', '.tools/x.js', 'apps/frontend/src/.git/x', 'apps/frontend/dist/index.html', 'apps/backend/NODE_MODULES/x.js']) assert.throws(() => validateSnapshotPath(name));
});
test('PR completion requires every real check including build and database; missing or failed checks cannot pass', () => {
  const complete = Object.fromEntries(checks.map(name => [name, { status: 'passed', exitCode: 0 }]));
  assert.equal(checksComplete(complete), true);
  for (const name of ['dast', 'stride']) {
    const missing = structuredClone(complete);
    delete missing[name];
    assert.equal(checksComplete(missing), false);
  }
  for (const name of checks) {
    const failed = structuredClone(complete); failed[name] = { status: 'error', exitCode: 2 }; assert.equal(checksComplete(failed), false);
  }
});
