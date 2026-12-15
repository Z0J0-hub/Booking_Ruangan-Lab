import { readFileSync, writeFileSync } from 'node:fs';
import { dockerRunner } from '../3-3-network-cloud/firewall/docker.mjs';

const [phase] = process.argv.slice(2);
const tag = process.env.RELEASE_TAG || '';
if (!['candidate', 'staging', 'staging-confirm', 'promote', 'prod'].includes(phase) || !/^release-[a-f0-9-]{36}$/.test(tag)) {
  throw new Error('INVALID_RELEASE_IMAGE_CHECK');
}

const run = dockerRunner();
const read = file => JSON.parse(readFileSync(file, 'utf8').replace(/^\uFEFF/, ''));
const frontend = read('reports/image/identity.json');
const backend = read('reports/image/backend-identity.json');
const images = {};
for (const [role, evidence] of Object.entries({ frontend, backend })) {
  if (evidence.imageScanExitCode !== 0 || !/^sha256:[a-f0-9]{64}$/.test(evidence.imageId) ||
      run(['image', 'inspect', `reservasi-${role}:${tag}`, '--format', '{{.Id}}']) !== evidence.imageId) {
    throw new Error(`RELEASE_IMAGE_MISMATCH_${role.toUpperCase()}`);
  }
  images[role] = evidence.imageId;
}

if (phase !== 'candidate' && phase !== 'promote') {
  const environment = phase === 'prod' ? 'prod' : 'staging';
  const containers = {};
  for (const [service, imageId] of Object.entries({ ...images, gateway: images.frontend })) {
    const container = run(['ps', '-q', '--filter', `label=com.docker.compose.project=library-booking-${environment}`,
      '--filter', `label=com.docker.compose.service=${service}`]);
    if (!/^[a-f0-9]{12,64}$/.test(container) || run(['container', 'inspect', container, '--format', '{{.Image}}']) !== imageId) {
      throw new Error(`DEPLOYED_IMAGE_MISMATCH_${service.toUpperCase()}`);
    }
    containers[service] = { id: container, startedAt: run(['container', 'inspect', container, '--format', '{{.State.StartedAt}}']) };
  }
  const evidence = { tag, images, containers };
  if (phase === 'staging-confirm' && JSON.stringify(read('reports/dast-release/staging-images.json')) !== JSON.stringify(evidence)) {
    throw new Error('STAGING_CONTAINERS_CHANGED_DURING_TEST');
  }
  writeFileSync(`reports/dast-release/${phase}-images.json`, JSON.stringify(evidence, null, 2) + '\n');
}

if (phase === 'promote') {
  const staged = read('reports/dast-release/staging-confirm-images.json');
  const scan = read('reports/dast-release/summary.json');
  const access = read('reports/dast-release/access.json');
  if (staged.tag !== tag || staged.images?.frontend !== images.frontend || staged.images?.backend !== images.backend ||
      [scan, access].some(report => report.status !== 'passed' || report.exitCode !== 0)) throw new Error('STAGING_GATE_NOT_PASSED');
}

console.log(`Release image verification passed for ${phase}.`);
