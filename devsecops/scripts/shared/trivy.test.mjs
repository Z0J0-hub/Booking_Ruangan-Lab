import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { parse, stringify } from 'yaml';
import { composeFindings, trivyFindings, trivyGateExitCode } from './trivy.mjs';

test('Compose gate rejects privilege, public exposure, host mounts, and missing isolation', () => {
  const source = readFileSync(new URL('../../infra/compose/docker-compose.yml', import.meta.url), 'utf8');
  const document = parse(source);
  assert.equal(composeFindings(source, 'compose').findings.length, 0);
  document.services.frontend.privileged = true;
  document.services.frontend.ports = ['0.0.0.0:8081:8080'];
  document.services.frontend.volumes = ['/var/run/docker.sock:/var/run/docker.sock'];
  document.networks.frontend.internal = false;
  const result = composeFindings(stringify(document), 'compose');
  assert.deepEqual(result.findings.map((item) => item.rule).sort(), ['ISOLATED_NETWORK', 'LOOPBACK_ONLY', 'NO_HOST_MOUNTS', 'NO_HOST_PRIVILEGES']);
});

test('Trivy results reject empty scans and preserve high severity for gating', () => {
  assert.throws(() => trivyFindings({ Results: [] }, 'config'));
  assert.throws(() => trivyFindings({ Results: [{ Target: 'Dockerfile' }] }, 'config'));
  const result = trivyFindings({ Results: [{ Target: 'Dockerfile', MisconfSummary: { Successes: 1, Failures: 1 }, Misconfigurations: [{ ID: 'root-user', Severity: 'HIGH', Status: 'FAIL' }] }] }, 'config');
  assert.equal(result.checks, 2); assert.equal(result.findings[0].severity, 'HIGH');
  assert.throws(() => trivyFindings({ Results: [{}] }, 'image'));
});

test('image gate blocks HIGH and CRITICAL while retaining lower and UNKNOWN findings', () => {
  const severities = ['UNKNOWN', 'LOW', 'MEDIUM', 'HIGH', 'CRITICAL'];
  const raw = {
    Metadata: { ImageID: 'test-image' },
    Results: [{ Vulnerabilities: severities.map(Severity => ({ Severity })) }],
  };
  const { findings } = trivyFindings(raw, 'image');

  assert.deepEqual(findings.map(({ severity }) => severity), severities);
  assert.equal(trivyGateExitCode(findings.slice(0, 3), 'image'), 0);
  assert.equal(trivyGateExitCode(findings.slice(0, 4), 'image'), 1);
  assert.equal(trivyGateExitCode(findings.slice(4), 'image'), 1);
  assert.equal(trivyGateExitCode(findings.slice(0, 1), 'config'), 1);
});

test('all Compose environments enforce the same hardening and network policy', () => {
  for (const name of ['devsecops/infra/compose/docker-compose.yml', 'devsecops/infra/compose/docker-compose.staging.yml', 'devsecops/infra/compose/docker-compose.prod.yml']) {
    const source = readFileSync(new URL('../../../' + name, import.meta.url), 'utf8');
    assert.deepEqual(composeFindings(source, name).findings, []);
  }
});

test('policy blocks additional services, secret injection and isolation bypasses', () => {
  const source = readFileSync(new URL('../../infra/compose/docker-compose.yml', import.meta.url), 'utf8');
  const cases = [
    ['EXPECTED_SERVICES_ONLY', doc => { doc.services.unreviewed = { image: 'alpine' }; }],
    ['NO_HOST_PRIVILEGES', doc => { doc.services.frontend.devices = ['/dev/kvm']; }],
    ['NO_HOST_MOUNTS', doc => { doc.services.frontend.volumes_from = ['other']; }],
    ['NO_PRIVILEGE_ESCALATION', doc => { doc.services.frontend.security_opt.push('seccomp:unconfined'); }],
    ['BOUNDED_TEMP_STORAGE', doc => { doc.services.frontend.tmpfs = ['/tmp:rw,exec']; }],
    ['NO_RUNTIME_SECRETS_IN_FRONTEND', doc => { doc.services.frontend.env_file = '.env'; }],
    ['RESOURCE_LIMITS', doc => { doc.services.frontend.mem_limit = '-1'; }],
    ['ISOLATED_NETWORK', doc => { doc.networks.frontend.external = true; }],
    ['ISOLATED_NETWORK', doc => { doc.networks.other = {}; }],
    ['NO_NETWORK_OVERRIDES', doc => { doc.services.frontend.extra_hosts = ['host:host-gateway']; }],
  ];
  for (const [rule, mutate] of cases) {
    const doc = parse(source);
    mutate(doc);
    assert.ok(composeFindings(stringify(doc), 'candidate').findings.some(finding => finding.rule === rule), rule);
  }
});
