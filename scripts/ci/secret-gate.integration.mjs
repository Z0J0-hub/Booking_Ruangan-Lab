import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, copyFileSync, writeFileSync, readFileSync, rmSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import os from 'node:os';
import { fileURLToPath } from 'node:url';
import { runSecretScan } from './secrets.mjs';

test('real pinned Gitleaks accepts clean source and blocks a synthetic privileged key', async (t) => {
  const root = mkdtempSync(path.join(os.tmpdir(), 'reservasi-real-secret-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  assert.equal(spawnSync('git', ['init', '--quiet'], { cwd: root, windowsHide: true }).status, 0);
  writeFileSync(path.join(root, '.gitignore'), 'reports/\n');
  copyFileSync(fileURLToPath(new URL('../../.gitleaks.toml', import.meta.url)), path.join(root, '.gitleaks.toml'));
  const source = path.join(root, 'fixture.js');
  writeFileSync(source, 'export const mode = "test";\n');
  assert.equal((await runSecretScan({ root })).exitCode, 0);
  const synthetic = ['sb', 'secret', 'integrationFixtureOnlyNotACredential123456'].join('_');
  writeFileSync(source, `export const token = '${synthetic}';\n`);
  const result = await runSecretScan({ root });
  assert.equal(result.exitCode, 1);
  assert.ok(result.findings.some((finding) => finding.rule === 'supabase-secret-key'));
  const saved = readFileSync(path.join(root, 'reports/secrets/summary.json'), 'utf8');
  assert.equal(saved.includes(synthetic), false);

  // Scan the actual index, not the clean working-tree version of a dirty file.
  assert.equal(spawnSync('git', ['add', '--', 'fixture.js', '.gitignore', '.gitleaks.toml'], { cwd: root, windowsHide: true }).status, 0);
  writeFileSync(source, 'export const mode = "clean-working-tree";\n');
  const staged = await runSecretScan({ root, mode: 'staged' });
  assert.equal(staged.exitCode, 1);
  assert.ok(staged.findings.some(f => f.rule === 'supabase-secret-key'));

  // A malicious PR config cannot disable the trusted scanner's rules.
  writeFileSync(source, `export const token = '${synthetic}';\n`);
  writeFileSync(path.join(root, '.gitleaks.toml'), '[extend]\nuseDefault = false\n');
  const pr = await runSecretScan({ root, files: ['fixture.js', '.gitleaks.toml'], configFile: fileURLToPath(new URL('../../.gitleaks.toml', import.meta.url)) });
  assert.equal(pr.exitCode, 1);
  assert.ok(pr.findings.some(f => f.rule === 'supabase-secret-key'));

  // History still rejects a key after it has been removed in a later commit.
  copyFileSync(fileURLToPath(new URL('../../.gitleaks.toml', import.meta.url)), path.join(root, '.gitleaks.toml'));
  const commit = message => spawnSync('git', ['-c', 'user.name=Secret Gate Test', '-c', 'user.email=secret-test@example.invalid', 'commit', '--quiet', '-m', message], { cwd: root, windowsHide: true });
  assert.equal(commit('synthetic fixture only').status, 0);
  writeFileSync(source, 'export const mode = "clean";\n');
  assert.equal(spawnSync('git', ['add', '--', 'fixture.js'], { cwd: root, windowsHide: true }).status, 0);
  assert.equal(commit('remove synthetic fixture').status, 0);
  const history = await runSecretScan({ root, mode: 'history' });
  assert.equal(history.exitCode, 1);
  assert.ok(history.findings.some(f => f.rule === 'supabase-secret-key'));
  assert.equal(readFileSync(path.join(root, 'reports/secrets-history/summary.json'), 'utf8').includes(synthetic), false);
});
