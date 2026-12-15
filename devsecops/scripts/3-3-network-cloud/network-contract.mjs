import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { isDeepStrictEqual } from 'node:util';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { inspectSegmentation } from './segmentation.mjs';

export const root = fileURLToPath(new URL('../../..', import.meta.url));
export const policyFile = 'devsecops/security/3-3-network-cloud/network-policy.json';
export const gateEntrypoint = ['sh', '/usr/local/bin/start-policy.sh'];
export const backendEntrypoint = ['/nodejs/bin/node'];
export const backendCommand = ['src/start-policy.mjs'];
export const sha256 = value => createHash('sha256').update(value).digest('hex');

export const ceiling = {
  version: 3, managedServices: ['gateway', 'frontend', 'backend'], enforcement: 'container-netns-nftables', defaultAction: 'deny', runtimeDns: 'disabled',
  gateway: { ingress: { network: 'edge', protocol: 'tcp', port: 8080 }, egress: [
    { service: 'frontend', protocol: 'tcp', port: 8080 }, { service: 'backend', protocol: 'tcp', port: 3000 },
  ] },
  frontend: { ingress: [{ service: 'gateway', protocol: 'tcp', port: 8080 }], egress: [] },
  backend: { ingress: [{ service: 'gateway', protocol: 'tcp', port: 3000 }, { service: 'host-loopback-publish', protocol: 'tcp', port: 3000 }],
    egress: [{ service: 'configured-supabase-auth', protocol: 'tcp', ports: [443] },
      { service: 'configured-supabase-postgresql', protocol: 'tcp', ports: [5432, 6543] }],
    endpoints: 'host-resolved-public-ipv4-pins', healthcheck: { address: '127.0.0.1', protocol: 'tcp', port: 3000 } },
  healthcheck: { address: '127.0.0.1', protocol: 'tcp', port: 8080 }, exceptions: [],
};

export function validatePolicy(policy) {
  if (!isDeepStrictEqual(policy, ceiling)) {
    const error = new Error('NETWORK_POLICY_EXCEEDS_TRUSTED_CONTRACT'); error.exitCode = 1; throw error;
  }
  return policy;
}

export function loadPolicy(sourceRoot = root) {
  return validatePolicy(JSON.parse(readFileSync(path.join(sourceRoot, policyFile), 'utf8')));
}

export function inspectNetworkPolicy(sourceRoot = root) {
  loadPolicy(sourceRoot);
  const checks = inspectSegmentation(sourceRoot);
  for (const name of ['Dockerfile', 'Dockerfile.slim']) {
    const dockerfile = readFileSync(path.join(sourceRoot, 'apps/frontend', name.endsWith('.conf') ? 'nginx/' + name : name), 'utf8');
    const production = dockerfile.split(/^FROM /m).at(-1);
    checks.push({ name: `${name}: guarded startup`, passed: /^ENTRYPOINT \["sh", "\/usr\/local\/bin\/start-policy\.sh"\]\s*$/m.test(production) &&
      production.includes('COPY apps/frontend/start-policy.sh /usr/local/bin/start-policy.sh') });
  }
  for (const name of ['start-policy.sh', 'nginx-gateway.conf']) {
    const candidate = readFileSync(path.join(sourceRoot, 'apps/frontend', name.endsWith('.conf') ? 'nginx/' + name : name), 'utf8').replaceAll('\r\n', '\n');
    const trusted = readFileSync(path.join(root, 'apps/frontend', name.endsWith('.conf') ? 'nginx/' + name : name), 'utf8').replaceAll('\r\n', '\n');
    checks.push({ name: `${name}: trusted runtime configuration`, passed: candidate === trusted });
  }
  const backendDockerfile = readFileSync(path.join(sourceRoot, 'apps/backend/Dockerfile.distroless'), 'utf8');
  checks.push({ name: 'backend: guarded Distroless startup', passed: /^CMD \["src\/start-policy\.mjs"\]\s*$/m.test(backendDockerfile) &&
    /^COPY --chown=65532:65532 src \.\/src$/m.test(backendDockerfile) });
  checks.push({ name: 'backend: trusted startup guard', passed:
    readFileSync(path.join(sourceRoot, 'apps/backend/src/start-policy.mjs'), 'utf8').replaceAll('\r\n', '\n') ===
    readFileSync(path.join(root, 'apps/backend/src/start-policy.mjs'), 'utf8').replaceAll('\r\n', '\n') });
  const gateway = readFileSync(path.join(sourceRoot, 'apps/frontend/nginx/nginx-gateway.conf'), 'utf8');
  checks.push({ name: 'no runtime DNS dependency', passed: !/\bresolver\s/.test(gateway) &&
    gateway.includes('include /tmp/network-policy-upstream.conf;') && gateway.includes('proxy_pass http://policy_frontend;') });
  return checks;
}
