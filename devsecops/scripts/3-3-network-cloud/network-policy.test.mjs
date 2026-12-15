import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, copyFileSync, writeFileSync, readFileSync, rmSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { ceiling, validatePolicy, inspectNetworkPolicy, root, policyFile, gateEntrypoint, backendEntrypoint, backendCommand } from './network-contract.mjs';
import { compileRules, helper, activatePair, inspectPair } from './firewall/namespace.mjs';
import { tcpProbe } from './network-policy.mjs';
import { dockerRunner } from './verify-runtime.mjs';

test('candidate policies cannot widen the trusted boundary or add executable fields', () => {
  const mutations = [
    policy => { policy.defaultAction = 'allow'; },
    policy => { policy.gateway.egress.push({ service: 'host', protocol: 'tcp', port: 8080 }); },
    policy => { policy.frontend.egress.push({ service: 'gateway', protocol: 'tcp', port: 8080 }); },
    policy => { policy.gateway.egress[0].port = '*'; },
    policy => { policy.runtimeDns = 'external'; },
    policy => { policy.exceptions.push({ destination: '0.0.0.0/0' }); },
    policy => { policy.command = 'arbitrary shell'; },
    policy => { policy.managedServices.pop(); },
    policy => { policy.backend.egress[0].ports.push(8080); },
    policy => { policy.backend.endpoints = 'all-internet'; },
  ];
  for (const mutate of mutations) {
    const candidate = structuredClone(ceiling); mutate(candidate);
    assert.throws(() => validatePolicy(candidate), /EXCEEDS_TRUSTED_CONTRACT/);
  }
});

test('API egress is limited to the inspected backend IP and TCP 3000, and is never granted to frontend', () => {
  const endpoints = { frontendIP: '172.20.0.2', gatewayIP: '172.20.0.3', edgeIP: '172.21.0.2', backendIP: '172.22.0.2' };
  assert.match(compileRules({ role: 'gateway', ...endpoints }), /ip daddr 172\.22\.0\.2 tcp dport 3000 ct state new accept/);
  assert.doesNotMatch(compileRules({ role: 'frontend', ...endpoints }), /tcp dport 3000/);
  assert.doesNotMatch(compileRules({ role: 'gateway', ...endpoints, backendIP: undefined }), /tcp dport 3000/);
  for (const backendIP of ['0.0.0.0/0', '127.0.0.1', '172.22.0.2; accept']) {
    assert.throws(() => compileRules({ role: 'gateway', ...endpoints, backendIP }), /INVALID_POLICY_ENDPOINT/);
  }
});

test('the backend route requires a hardened API container on the gateway backend network', () => {
  const f = 'a'.repeat(64); const g = 'b'.repeat(64); const b = 'c'.repeat(64);
  const container = (user, networks, image = 'sha256:' + 'd'.repeat(64)) => ({ Image: image,
    State: { Running: true }, Config: { User: user, Entrypoint: gateEntrypoint }, Mounts: [],
    HostConfig: { ReadonlyRootfs: true, CapDrop: ['ALL'], CapAdd: [], SecurityOpt: ['no-new-privileges:true'] },
    NetworkSettings: { Networks: networks } });
  const objects = {
    [f]: container('101:101', { frontend: { NetworkID: 'frontend', IPAddress: '172.20.0.2' } }),
    [g]: container('101:101', { frontend: { NetworkID: 'frontend', IPAddress: '172.20.0.3' }, edge: { NetworkID: 'edge', IPAddress: '172.21.0.2' }, backend: { NetworkID: 'backend', IPAddress: '172.22.0.3' } }),
    [b]: container('65532:65532', { backend: { NetworkID: 'backend', IPAddress: '172.22.0.2' } }, 'sha256:' + 'e'.repeat(64)),
  };
  Object.assign(objects[b].Config, { Entrypoint: backendEntrypoint, Cmd: backendCommand });
  Object.assign(objects[b].NetworkSettings.Networks.backend, { Gateway: '172.22.0.1' });
  const run = args => JSON.stringify([objects[args[2]]]);
  assert.equal(inspectPair(run, f, g, b).endpoints.backendIP, '172.22.0.2');
  assert.throws(() => inspectPair(run, f, g), /TOPOLOGY_MISMATCH/);
  objects[b].Config.User = '0:0';
  assert.throws(() => inspectPair(run, f, g, b), /UNSAFE_BACKEND/);
  objects[b].Config.User = '65532:65532';
  objects[b].NetworkSettings.Networks.backend.NetworkID = 'unrelated';
  assert.throws(() => inspectPair(run, f, g, b), /TOPOLOGY_MISMATCH/);
});

test('candidate source is inspected rather than silently accepting trusted baseline files', t => {
  const scratch = mkdtempSync(path.join(os.tmpdir(), 'network-policy-'));
  t.after(() => rmSync(scratch, { recursive: true, force: true }));
  mkdirSync(path.join(scratch, 'apps/frontend'), { recursive: true });
  mkdirSync(path.join(scratch, 'apps/backend'));
  mkdirSync(path.join(scratch, path.dirname(policyFile)), { recursive: true });
  for (const file of ['devsecops/infra/compose/docker-compose.yml', 'devsecops/infra/compose/docker-compose.staging.yml', 'devsecops/infra/compose/docker-compose.prod.yml', policyFile,
    'apps/backend/Dockerfile.distroless', 'apps/backend/src/start-policy.mjs',
    ...['Dockerfile', 'Dockerfile.slim', 'start-policy.sh', 'nginx-gateway.conf'].map(name => `apps/frontend/${name.endsWith('.conf') ? 'nginx/' + name : name}`)]) {
    mkdirSync(path.dirname(path.join(scratch, file)), { recursive: true });
    copyFileSync(path.join(root, file), path.join(scratch, file));
  }
  assert.ok(inspectNetworkPolicy(scratch).every(check => check.passed));
  const compose = path.join(scratch, 'devsecops/infra/compose/docker-compose.yml');
  writeFileSync(compose, readFileSync(compose, 'utf8').replace('127.0.0.1:8081', '0.0.0.0:8081'));
  assert.ok(inspectNetworkPolicy(scratch).some(check => !check.passed && check.name.includes('LOOPBACK_ONLY')));
  writeFileSync(path.join(scratch, 'apps/frontend/start-policy.sh'), '#!/bin/sh\nexec "$@"\n');
  assert.ok(inspectNetworkPolicy(scratch).some(check => !check.passed && check.name.includes('start-policy.sh')));
  const policy = structuredClone(ceiling); policy.defaultAction = 'allow';
  writeFileSync(path.join(scratch, policyFile), JSON.stringify(policy));
  assert.throws(() => inspectNetworkPolicy(scratch), /EXCEEDS_TRUSTED_CONTRACT/);
});

test('endpoint injection and unsupported endpoint families cannot enter nft commands', () => {
  const endpoints = { role: 'gateway', frontendIP: '172.20.0.2', gatewayIP: '172.20.0.3', edgeIP: '172.21.0.2' };
  for (const value of ['172.20.0.2; accept', '0.0.0.0/0', '127.0.0.1', '::1', '0.0.0.0']) {
    assert.throws(() => compileRules({ ...endpoints, frontendIP: value }), /INVALID_POLICY_ENDPOINT/);
  }
  assert.throws(() => compileRules({ ...endpoints, role: 'host' }), /INVALID_POLICY_ROLE/);
  const policy = structuredClone(ceiling); policy.gateway.egress.push({ service: 'host' });
  assert.throws(() => compileRules(endpoints, policy), /EXCEEDS_TRUSTED_CONTRACT/);
});

test('network helper only targets one container namespace, has no host mounts, and uses exact image ID', () => {
  let captured;
  const run = (args, input) => { captured = { args, input }; return ''; };
  helper(run, 'sha256:' + 'a'.repeat(64), 'b'.repeat(64), ['-f', '-'], 'trusted nft input\n');
  assert.ok(captured.args.includes('container:' + 'b'.repeat(64)));
  assert.deepEqual(captured.args.slice(captured.args.indexOf('--cap-drop'), captured.args.indexOf('--security-opt')), ['--cap-drop', 'ALL', '--cap-add', 'NET_ADMIN']);
  assert.ok(!captured.args.some(arg => ['--privileged', '--pid', '--volume', '--mount'].includes(arg)));
  assert.equal(captured.input, 'trusted nft input\n');
  assert.throws(() => helper(run, 'latest', 'b'.repeat(64), []), /INVALID_NAMESPACE_HELPER_TARGET/);
  assert.throws(() => helper(run, 'sha256:' + 'a'.repeat(64), 'host', []), /INVALID_NAMESPACE_HELPER_TARGET/);
});

test('partial firewall failure stops both applications and never releases startup markers', () => {
  const calls = [];
  const f = 'a'.repeat(64); const g = 'b'.repeat(64);
  const container = (id, networks) => ({ Id: id, Image: 'sha256:' + 'c'.repeat(64), State: { Running: true },
    Config: { User: '101:101', Entrypoint: gateEntrypoint }, Mounts: [],
    HostConfig: { ReadonlyRootfs: true, CapDrop: ['ALL'], CapAdd: [], SecurityOpt: ['no-new-privileges:true'], NetworkMode: 'bridge' },
    NetworkSettings: { Networks: networks } });
  const objects = {
    [f]: container(f, { frontend: { NetworkID: 'internal', IPAddress: '172.20.0.2' } }),
    [g]: container(g, { frontend: { NetworkID: 'internal', IPAddress: '172.20.0.3' }, edge: { NetworkID: 'edge', IPAddress: '172.21.0.2' } }),
  };
  const run = args => {
    calls.push(args);
    if (args[0] === 'container') return JSON.stringify([objects[args[2]]]);
    if (args[0] === 'exec') return 'WAITING';
    if (args[0] === 'run') throw new Error('NFT_FAILED');
    if (args[0] === 'stop') return '';
    throw new Error('UNEXPECTED_COMMAND');
  };
  assert.throws(() => activatePair({ run, frontend: f, gateway: g, toolsImage: 'sha256:' + 'd'.repeat(64) }), /NFT_FAILED/);
  assert.deepEqual(calls.filter(args => args[0] === 'stop').map(args => args.at(-1)).sort(), [f, g]);
  assert.ok(!calls.some(args => args.some(arg => arg.includes('cat > /tmp/network-policy.ready'))));
});

test('probe/engine errors are not interpreted as blocked traffic and credentials do not reach Docker', () => {
  assert.throws(() => tcpProbe(() => { throw new Error('ENGINE_DOWN'); }, 'source', '192.0.2.1', 8080), /ENGINE_DOWN/);
  assert.throws(() => tcpProbe(() => 'unexpected', 'source', '192.0.2.1', 8080), /INVALID_TCP_PROBE_RESULT/);
  const run = dockerRunner({ env: { PATH: 'tools', DATABASE_URL: 'secret', STRIDE_DATABASE_URL: 'secret' }, execute: (_binary, _args, options) => {
    assert.deepEqual(options.env, { PATH: 'tools' });
    assert.equal(options.input, 'nft input\n');
    return { status: 0, stdout: '' };
  } });
  run(['test'], 'nft input\n');
});
