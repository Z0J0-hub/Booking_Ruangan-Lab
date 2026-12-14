import test from 'node:test';
import assert from 'node:assert/strict';
import { configuredEndpoints, publicIPv4, resolveBackendEndpoints, validateEndpointPins, pinnedHosts, endpointOverride } from './backend-endpoints.mjs';
import { compileRules, activatePair } from './firewall/namespace.mjs';
import { gateEntrypoint, backendEntrypoint, backendCommand } from './network-contract.mjs';
import { nodeTcpProbe, assertBackendPins } from './network-policy.mjs';

const env = { SUPABASE_URL: 'https://fixture-project.supabase.co', DATABASE_URL: 'postgresql://user:fixture@aws-0-region.pooler.supabase.com:5432/postgres' };
const pins = configuredEndpoints(env).map((endpoint, i) => ({ ...endpoint, address: ['1.1.1.1', '8.8.8.8'][i] }));
const endpoints = { backendIP: '172.22.0.2', gatewayBackendIP: '172.22.0.3', backendBridgeIP: '172.22.0.1' };

test('backend endpoints come from configuration and reject credentials in Auth, arbitrary hosts, ports and URL tricks', () => {
  assert.deepEqual(configuredEndpoints(env).map(p => p.port), [443, 5432]);
  assert.equal(configuredEndpoints({ ...env, DATABASE_URL: 'postgresql://db.fixture.supabase.co/db' })[1].port, 5432);
  assert.equal(configuredEndpoints({ ...env, DATABASE_URL: env.DATABASE_URL.replace(':5432/', ':6543/') })[1].port, 6543);
  for (const SUPABASE_URL of ['http://fixture.supabase.co', 'https://fixture.supabase.co.evil.test', 'https://user:secret@fixture.supabase.co',
    'https://fixture.supabase.co:8080', 'https://fixture.supabase.co/path', 'https://127.0.0.1', 'https://fixture.supabase.co/?url=secret']) {
    assert.throws(() => configuredEndpoints({ ...env, SUPABASE_URL }), /^Error: INVALID_BACKEND_ENDPOINT_CONFIGURATION$/);
  }
  for (const DATABASE_URL of ['postgresql://host.docker.internal/db', 'postgresql://127.0.0.1/db', 'postgresql://db.fixture.supabase.co:6543/db',
    'postgresql://aws-0-region.pooler.supabase.com:8080/db', 'https://db.fixture.supabase.co/db', 'bad-secret']) {
    assert.throws(() => configuredEndpoints({ ...env, DATABASE_URL }), /^Error: INVALID_BACKEND_ENDPOINT_CONFIGURATION$/);
  }
});

test('DNS pinning rejects local, LAN, reserved, multicast and IPv6 answers, including mixed public/private results', async () => {
  for (const ip of ['0.0.0.0', '10.0.0.1', '100.64.0.1', '127.0.0.1', '169.254.169.254', '172.16.0.1', '172.31.255.255',
    '192.168.1.1', '192.0.2.1', '198.18.0.1', '198.51.100.1', '203.0.113.1', '224.0.0.1', '255.255.255.255', '::1',
    '2606:4700::1111', '1.1.1.1; accept', '1.1.1.1/0']) {
    assert.equal(publicIPv4(ip), false, ip);
    await assert.rejects(resolveBackendEndpoints(env, async () => [{ address: '1.1.1.1', family: 4 }, { address: ip, family: 4 }]), /DNS_UNSAFE/);
  }
  await assert.rejects(resolveBackendEndpoints(env, async () => []), /DNS_UNSAFE/);
  await assert.rejects(resolveBackendEndpoints(env, async () => { throw new Error('secret configuration'); }), /^Error: BACKEND_ENDPOINT_DNS_UNAVAILABLE$/);
  const resolved = await resolveBackendEndpoints(env, async (_name, options) => {
    assert.deepEqual(options, { all: true, family: 4 });
    return [{ address: '8.8.8.8', family: 4 }, { address: '1.1.1.1', family: 4 }];
  });
  assert.ok(resolved.every(pin => pin.address === '1.1.1.1'));
  assert.deepEqual(Object.keys(endpointOverride(resolved)), ['services']);
  assert.ok(pinnedHosts(resolved).every(host => !host.includes('fixture@') && !host.includes('postgresql:')));
});

test('endpoint snapshots and Docker host pins must match the configured names and ports exactly', () => {
  const container = { Config: { Env: Object.entries(env).map(([k, v]) => `${k}=${v}`) }, HostConfig: { ExtraHosts: pinnedHosts(pins) } };
  assert.doesNotThrow(() => assertBackendPins(container, pins));
  for (const change of [p => { p[0].hostname = 'other.supabase.co'; }, p => { p[1].port = 6543; },
    p => { p[0].address = '192.168.0.1'; }, p => { p[1].command = 'accept'; }]) {
    const candidate = structuredClone(pins); change(candidate);
    assert.throws(() => assertBackendPins(container, candidate), /INVALID_BACKEND_ENDPOINT/);
  }
  container.HostConfig.ExtraHosts.push('host:host-gateway');
  assert.throws(() => assertBackendPins(container, pins), /HOST_PINS_MISMATCH/);
  assert.throws(() => validateEndpointPins([]), /INVALID_BACKEND_ENDPOINT_PINS/);
});

test('backend rules allow only pinned external IP/port tuples, specific API ingress and loopback health, with DNS and IPv6 closed', () => {
  const rules = compileRules({ role: 'backend', ...endpoints, backendEndpoints: pins });
  assert.match(rules, /ip daddr 1\.1\.1\.1 tcp dport 443 ct state new accept/);
  assert.match(rules, /ip daddr 8\.8\.8\.8 tcp dport 5432 ct state new accept/);
  assert.match(rules, /ip saddr \{ 172\.22\.0\.3, 172\.22\.0\.1 \} ip daddr 172\.22\.0\.2 tcp dport 3000 ct state new accept/);
  assert.match(rules, /ip daddr 127\.0\.0\.11 counter drop/);
  assert.match(rules, /meta l4proto \{ tcp, udp \} th dport 53 counter drop/);
  assert.equal((rules.match(/policy drop;/g) || []).length, 3);
  assert.doesNotMatch(rules, /ip6.*accept|0\.0\.0\.0\/0|tcp dport 8080.*accept/);
  assert.throws(() => compileRules({ role: 'backend', ...endpoints }), /INVALID_BACKEND_ENDPOINT_PINS/);
});

function fixture() {
  const ids = { frontend: 'a'.repeat(64), gateway: 'b'.repeat(64), backend: 'c'.repeat(64) };
  const make = (role, networks) => ({ Id: ids[role], Image: 'sha256:' + (role === 'backend' ? 'e' : 'd').repeat(64), State: { Running: true },
    Config: { User: role === 'backend' ? '65532:65532' : '101:101', Entrypoint: role === 'backend' ? backendEntrypoint : gateEntrypoint,
      Cmd: role === 'backend' ? backendCommand : [], Env: Object.entries(env).map(([k, v]) => `${k}=${v}`) }, Mounts: [],
    HostConfig: { ReadonlyRootfs: true, CapDrop: ['ALL'], CapAdd: [], SecurityOpt: ['no-new-privileges:true'], ExtraHosts: role === 'backend' ? pinnedHosts(pins) : [] },
    NetworkSettings: { Networks: networks } });
  const containers = {
    [ids.frontend]: make('frontend', { frontend: { NetworkID: 'frontend', IPAddress: '172.20.0.2' } }),
    [ids.gateway]: make('gateway', { frontend: { NetworkID: 'frontend', IPAddress: '172.20.0.3' }, edge: { NetworkID: 'edge', IPAddress: '172.21.0.2' },
      backend: { NetworkID: 'backend', IPAddress: '172.22.0.3' } }),
    [ids.backend]: make('backend', { backend: { NetworkID: 'backend', IPAddress: '172.22.0.2', Gateway: '172.22.0.1' } }),
  };
  return { ids, containers, toolsImage: 'sha256:' + 'f'.repeat(64), backendEndpoints: pins };
}

test('all three namespace policies are installed before any startup marker; backend receives no shell or privileges', () => {
  const f = fixture(); const calls = [];
  const run = (args, input) => {
    calls.push({ args, input });
    if (args[0] === 'container') return JSON.stringify([f.containers[args[2]]]);
    if (args[0] === 'exec' && (args.includes('WAITING') || args.some(v => v.includes("'WAITING'")) || args.some(v => v.includes('echo WAITING')))) return 'WAITING';
    if (args[0] === 'exec') return 'boot-token';
    if (args[0] === 'run') return 'active rules';
    throw new Error('UNEXPECTED_COMMAND');
  };
  const evidence = activatePair({ ...f.ids, run, toolsImage: f.toolsImage, backendEndpoints: pins });
  assert.ok(evidence.rules.backend);
  const lastInstall = calls.findLastIndex(c => c.args[0] === 'run' && c.args.at(-2) === '-f');
  const firstMarker = calls.findIndex(c => c.args.some(v => v.includes('/tmp/network-policy.ready')));
  assert.ok(lastInstall >= 0 && firstMarker > lastInstall);
  assert.ok(calls.filter(c => c.args[0] === 'exec' && c.args.includes(f.ids.backend)).every(c => !c.args.includes('sh')));
});

test('failure on the third namespace stops all three services and releases no marker', () => {
  const f = fixture(); const calls = [];
  const run = args => {
    calls.push(args);
    if (args[0] === 'container') return JSON.stringify([f.containers[args[2]]]);
    if (args[0] === 'exec') return 'WAITING';
    if (args[0] === 'run' && args.includes('container:' + f.ids.backend)) throw new Error('BACKEND_NFT_FAILED');
    return '';
  };
  assert.throws(() => activatePair({ ...f.ids, run, toolsImage: f.toolsImage, backendEndpoints: pins }), /BACKEND_NFT_FAILED/);
  assert.deepEqual(calls.filter(c => c[0] === 'stop').map(c => c.at(-1)).sort(), Object.values(f.ids).sort());
  assert.ok(!calls.some(args => args.some(v => v.includes('/tmp/network-policy.ready'))));
});

test('a changed runtime database endpoint is rejected before rules or startup markers are installed', () => {
  const f = fixture(); const calls = [];
  f.containers[f.ids.backend].Config.Env = Object.entries({ ...env, DATABASE_URL: env.DATABASE_URL.replace('aws-0-region', 'aws-1-other') })
    .map(([k, v]) => `${k}=${v}`);
  const run = args => {
    calls.push(args);
    if (args[0] === 'container') return JSON.stringify([f.containers[args[2]]]);
    return '';
  };
  assert.throws(() => activatePair({ ...f.ids, run, toolsImage: f.toolsImage, backendEndpoints: pins }), /INVALID_BACKEND_ENDPOINT_PINS/);
  assert.ok(!calls.some(args => ['run', 'exec'].includes(args[0])));
  assert.equal(calls.filter(args => args[0] === 'stop').length, 3);
});

test('Distroless TCP probes distinguish infrastructure failure from blocked connections', () => {
  assert.equal(nodeTcpProbe(() => 'OPEN', 'source', '1.1.1.1', 443), true);
  assert.equal(nodeTcpProbe(() => 'BLOCKED', 'source', '1.1.1.1', 443), false);
  assert.throws(() => nodeTcpProbe(() => { throw new Error('ENGINE_DOWN'); }, 'source', '1.1.1.1', 443), /ENGINE_DOWN/);
  assert.throws(() => nodeTcpProbe(() => '', 'source', '1.1.1.1', 443), /INVALID_TCP_PROBE_RESULT/);
});
