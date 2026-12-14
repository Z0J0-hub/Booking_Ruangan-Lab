import test from 'node:test';
import assert from 'node:assert/strict';
import { dockerRunner, verifySegmentation } from './verify-runtime.mjs';

test('Runner Docker tidak meneruskan credential ke proses pemeriksaan', () => {
  const run = dockerRunner({ env: { PATH: 'tool-path', STRIDE_DATABASE_URL: 'private-fixture', DATABASE_URL: 'private-fixture' },
    execute: (_binary, _args, options) => {
      assert.deepEqual(options.env, { PATH: 'tool-path' });
      return { status: 0, stdout: 'linux' };
    } });
  assert.equal(run(['info']), 'linux');
});

test('Kegagalan infrastruktur tidak boleh dinyatakan sebagai akses yang berhasil diblokir', async () => {
  const calls = [];
  const run = args => {
    calls.push(args);
    if (args[0] === 'info') return 'linux';
    if (args[0] === 'image') return JSON.stringify([{ Id: 'sha256:' + 'a'.repeat(64), Config: { User: '101:101' } }]);
    if (args[0] === 'network' && args[1] === 'create') return 'owned-test-network';
    if (args[0] === 'network' && args[1] === 'rm') return '';
    throw new Error('ENGINE_DISCONNECTED');
  };
  const result = await verifySegmentation({ image: 'fixture', run, log: () => {} });
  assert.equal(result.exitCode, 2);
  assert.equal(result.code, 'RUNTIME_INFRASTRUCTURE_ERROR');
  assert.ok(calls.some(args => args[0] === 'network' && args[1] === 'rm' && args[2] === 'owned-test-network'));
});

test('Resource tes yang tidak dapat dibersihkan membuat hasil gagal', async () => {
  const run = args => {
    if (args[0] === 'info') return 'linux';
    if (args[0] === 'image') return JSON.stringify([{ Id: 'sha256:' + 'a'.repeat(64), Config: { User: '101:101' } }]);
    if (args[0] === 'network' && args[1] === 'create') return 'owned-test-network';
    throw new Error('ENGINE_DISCONNECTED');
  };
  const result = await verifySegmentation({ image: 'fixture', run, log: () => {} });
  assert.equal(result.exitCode, 2);
  assert.equal(result.code, 'RUNTIME_CLEANUP_FAILED');
  assert.equal(result.checks.at(-1).passed, false);
});
