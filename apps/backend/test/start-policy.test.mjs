import test from 'node:test';
import assert from 'node:assert/strict';
import { waitForPolicy } from '../src/start-policy.mjs';

test('API startup remains closed for missing markers and markers from an old boot, process, or namespace', async () => {
  for (const marker of [async () => { throw new Error('ENOENT'); }, async () => 'old-boot:42:net:[1]',
    async () => 'boot:41:net:[1]', async () => 'boot:42:net:[2]']) {
    let waits = 0;
    await assert.rejects(waitForPolicy({ token: async () => 'boot:42:net:[1]', marker,
      sleep: async () => { waits++; }, attempts: 2 }), /BACKEND_NETWORK_POLICY_NOT_READY/);
    assert.equal(waits, 2);
  }
});

test('API startup is released only after the current marker arrives', async () => {
  let reads = 0; let waits = 0;
  await waitForPolicy({ token: async () => 'current', marker: async () => ++reads === 3 ? 'current\n' : 'stale',
    sleep: async () => { waits++; } });
  assert.equal(reads, 3); assert.equal(waits, 2);
});
