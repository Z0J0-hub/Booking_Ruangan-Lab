import test from 'node:test';
import assert from 'node:assert/strict';
import { runThreeServiceRuntime, verifyBackendCanary } from './verify-three-service-runtime.mjs';

test('blocked or unavailable deployment gate never starts acceptance probes or invokes the controller', async () => {
  for (const exitCode of [1, 2]) {
    let calls = 0;
    const result = await runThreeServiceRuntime({ deploy: async () => exitCode, save: false,
      run: () => { calls++; }, controller: async () => { calls++; }, canary: () => { calls++; } });
    assert.equal(result.exitCode, exitCode);
    assert.equal(result.runtimeStarted, false);
    assert.equal(calls, 0);
  }
});

test('a two-service green result cannot satisfy three-service acceptance', async () => {
  const calls = [];
  const result = await runThreeServiceRuntime({ deploy: async () => 0, save: false,
    controller: async args => { calls.push(args[0]); return { exitCode: 0, evidence: {}, jenkinsVerified: true }; },
    run: () => { throw new Error('UNEXPECTED_RUNTIME_COMMAND'); } });
  assert.equal(result.status, 'error');
  assert.equal(result.code, 'THREE_SERVICE_EVIDENCE_REQUIRED');
  assert.deepEqual(calls, ['verify', 'stop']);
  assert.equal(result.stoppedAfterFailure, true);
});

function canaryFixture() {
  const calls = [];
  const evidence = { backend: 'a'.repeat(64), backendImageID: 'sha256:' + 'b'.repeat(64) };
  const id = 'c'.repeat(64);
  const run = args => {
    calls.push(args);
    if (args[0] === 'create') return id;
    if (args[0] === 'container' && args[1] === 'inspect') return JSON.stringify([{ NetworkSettings: {
      Networks: { backend: { NetworkID: 'd'.repeat(64), IPAddress: args[2] === evidence.backend ? '172.22.0.2' : '172.22.0.4' } },
    } }]);
    if (args[0] === 'run') return 'READY';
    return '';
  };
  return { evidence, id, run, calls };
}

test('backend canary uses live positive controls and cleans only its exact container after denied probes', () => {
  const fixture = canaryFixture();
  const probes = [];
  const checks = verifyBackendCanary({ ...fixture, probe: (_run, source, address, port) => {
    probes.push({ source, address, port }); return false;
  } });
  assert.deepEqual(probes.map(probe => probe.port), [3000, 5432, 8080]);
  assert.ok(probes.every(probe => probe.source === fixture.evidence.backend && probe.address === '172.22.0.4'));
  assert.equal(checks.length, 5);
  assert.equal(fixture.calls.filter(args => args[0] === 'run').length, 2);
  assert.deepEqual(fixture.calls.at(-1), ['container', 'rm', '--force', fixture.id]);
  assert.ok(fixture.calls.every(args => !args.includes('--privileged') && !args.includes('--cap-add') && !args.includes('--mount')));
});

test('a reachable forbidden port fails acceptance and still cleans its canary', () => {
  const fixture = canaryFixture();
  assert.throws(() => verifyBackendCanary({ ...fixture, probe: () => true }), /THREE_SERVICE_POLICY_VIOLATION/);
  assert.deepEqual(fixture.calls.at(-1), ['container', 'rm', '--force', fixture.id]);
});

test('probe infrastructure failures and dead positive controls cannot be counted as denied traffic', () => {
  const fixture = canaryFixture();
  assert.throws(() => verifyBackendCanary({ ...fixture, probe: () => { throw new Error('ENGINE_DISCONNECTED'); } }), /ENGINE_DISCONNECTED/);
  const unavailable = canaryFixture();
  assert.throws(() => verifyBackendCanary({ ...unavailable, run: args => args[0] === 'run' ? 'NOT_READY' : unavailable.run(args),
    probe: () => false }), /CANARY_POSITIVE_CONTROL_FAILED/);
  assert.deepEqual(unavailable.calls.at(-1), ['container', 'rm', '--force', unavailable.id]);
});
