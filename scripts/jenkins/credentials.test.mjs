import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import os from 'node:os';
import path from 'node:path';
import { putCredential } from './credentials.mjs';
function fixture(t) {
  const root = mkdtempSync(path.join(os.tmpdir(), 'credential-store-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  assert.equal(spawnSync('git', ['init', '--quiet'], { cwd: root }).status, 0);
  writeFileSync(path.join(root, '.gitignore'), '.secrets/\n*.local.json\n');
  writeFileSync(path.join(root, '.jenkins-auth.local.json'), JSON.stringify({ url: 'http://localhost:8080', username: 'test-user', token: ['test', 'auth'].join('-') }));
  mkdirSync(path.join(root, '.secrets'));
  const value = ['synthetic', 'private', 'value'].join('-');
  writeFileSync(path.join(root, '.secrets', 'token'), value);
  return { root, id: 'test-api-token', source: '.secrets/token', value };
}
test('store accepts only an ignored/untracked local source and returns metadata, never secret contents', async t => {
  const f = fixture(t); let call = 0;
  const request = async (url, options) => {
    call++;
    if (call === 1) return { status: 404, ok: false };
    assert.ok(url.endsWith('/createCredentials'));
    const stored = JSON.parse(options.body.get('json')).credentials;
    assert.equal(stored.secret, f.value); assert.equal(stored.id, f.id);
    return { status: 200 };
  };
  const result = await putCredential({ ...f, request });
  assert.deepEqual(result, { id: f.id, status: 'created' });
  assert.ok(!JSON.stringify(result).includes(f.value));
  assert.equal(spawnSync('git', ['add', '-f', '--', '.secrets/token'], { cwd: f.root }).status, 0);
  await assert.rejects(putCredential({ ...f, request }), /CREDENTIAL_SOURCE_MUST_BE_IGNORED_AND_UNTRACKED/);
  assert.equal(call, 2);
});
test('existing credentials require explicit replacement; unsafe IDs/paths fail before network access', async t => {
  const f = fixture(t);
  const request = async () => ({ status: 200, ok: true });
  await assert.rejects(putCredential({ ...f, request }), /CREDENTIAL_EXISTS_USE_REPLACE_FOR_ROTATION/);
  for (const invalid of [{ id: '../outside' }, { source: '../outside' }]) await assert.rejects(putCredential({ ...f, ...invalid, request }));
});
