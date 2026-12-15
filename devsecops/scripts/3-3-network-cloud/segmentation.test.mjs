import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { parse } from 'yaml';
import { inspectSegmentation } from './segmentation.mjs';
import { networkRules, deploymentRules, deployments } from './policy.mjs';
import { hardeningRules } from '../3-2-iac-hardening/policy.mjs';

const original = () => parse(readFileSync(new URL('../../infra/compose/docker-compose.yml', import.meta.url), 'utf8'));

test('Semua lingkungan memisahkan gateway dan frontend dengan hardening aktif', () => {
  assert.deepEqual(inspectSegmentation().filter(result => !result.passed), []);
});

const mutations = [
  ['Build frontend memakai context folder Compose — ditolak', 'FRONTEND_BUILD_CONTEXT', doc => { doc.services.frontend.build.context = '.'; }],
  ['Frontend dipublikasikan langsung — ditolak', 'LOOPBACK_ONLY', doc => { doc.services.frontend.ports = ['127.0.0.1:9000:8080']; }],
  ['Gateway dipublikasikan ke semua interface — ditolak', 'LOOPBACK_ONLY', doc => { doc.services.gateway.ports = ['0.0.0.0:8081:8080']; }],
  ['Frontend bergabung ke network edge — ditolak', 'ISOLATED_NETWORK', doc => { doc.services.frontend.networks.push('edge'); }],
  ['Network frontend mendapat akses keluar — ditolak', 'ISOLATED_NETWORK', doc => { doc.networks.frontend.internal = false; }],
  ['Network eksternal bersama ditambahkan — ditolak', 'ISOLATED_NETWORK', doc => { doc.networks.shared = { external: true }; }],
  ['Nama network digunakan lintas project — ditolak', 'ISOLATED_NETWORK', doc => { doc.networks.frontend.name = 'shared'; }],
  ['Gateway memakai host network — ditolak', 'NO_NETWORK_OVERRIDES', doc => { doc.services.gateway.network_mode = 'host'; }],
  ['Gateway menambahkan host-gateway — ditolak', 'NO_NETWORK_OVERRIDES', doc => { doc.services.gateway.extra_hosts = ['host:host-gateway']; }],
  ['Service tambahan di luar rancangan — ditolak', 'EXPECTED_SERVICES_ONLY', doc => { doc.services.database = { image: 'postgres' }; }],
  ['Gateway berjalan sebagai root — ditolak', 'NON_ROOT', doc => { doc.services.gateway.user = '0'; }],
  ['Gateway memasang Docker socket — ditolak', 'NO_HOST_MOUNTS', doc => { doc.services.gateway.volumes = ['/var/run/docker.sock:/var/run/docker.sock']; }],
  ['Gateway mendapat credential runtime — ditolak', 'NO_RUNTIME_SECRETS_IN_FRONTEND', doc => { doc.services.gateway.env_file = '.env'; }],
  ['Gateway mendapat capability tambahan — ditolak', 'NO_HOST_PRIVILEGES', doc => { doc.services.gateway.cap_add = ['NET_ADMIN']; }],
  ['Perintah gateway diganti — ditolak', 'TRUSTED_GATEWAY', doc => { doc.services.gateway.command = ['sh']; }],
  ['Image gateway berbeda dari image terverifikasi — ditolak', 'TRUSTED_GATEWAY', doc => { doc.services.gateway.image = 'other:latest'; }],
  ['Compose mengimpor layanan tambahan — ditolak', 'NO_SHARED_RESOURCES', doc => { doc.include = ['other.yml']; }],
  ['Backend dipublikasikan ke LAN — ditolak', 'LOOPBACK_ONLY', doc => { doc.services.backend.ports = ['0.0.0.0:3001:3000']; }],
  ['Backend bergabung ke network frontend — ditolak', 'ISOLATED_NETWORK', doc => { doc.services.backend.networks.push('frontend'); }],
  ['Gateway kehilangan jalur backend — ditolak', 'ISOLATED_NETWORK', doc => { doc.services.gateway.networks = ['edge', 'frontend']; }],
  ['Network backend dibagikan lintas project — ditolak', 'ISOLATED_NETWORK', doc => { doc.networks.backend.name = 'shared-backend'; }],
  ['Backend memakai host network — ditolak', 'NO_NETWORK_OVERRIDES', doc => { doc.services.backend.network_mode = 'host'; }],
  ['Backend berjalan sebagai root — ditolak', 'NON_ROOT', doc => { doc.services.backend.user = '0:0'; }],
  ['Backend memasang Docker socket — ditolak', 'NO_HOST_MOUNTS', doc => { doc.services.backend.volumes = ['/var/run/docker.sock:/var/run/docker.sock']; }],
  ['Backend mendapat capability tambahan — ditolak', 'NO_HOST_PRIVILEGES', doc => { doc.services.backend.cap_add = ['NET_ADMIN']; }],
  ['Backend disembunyikan oleh profile — ditolak', 'LOCAL_BACKEND', doc => { doc.services.backend.profiles = ['hidden']; }],
  ['Entrypoint backend diganti — ditolak', 'LOCAL_BACKEND', doc => { doc.services.backend.entrypoint = ['sh']; }],
  ['Backend menerima seluruh env root — ditolak', 'BACKEND_RUNTIME_ENVIRONMENT', doc => { doc.services.backend.env_file = '.env'; }],
  ['Backend mendapat injeksi NODE_OPTIONS — ditolak', 'BACKEND_RUNTIME_ENVIRONMENT', doc => { doc.services.backend.environment.NODE_OPTIONS = '--inspect=0.0.0.0'; }],
  ['Password database ditulis literal dalam Compose — ditolak', 'BACKEND_RUNTIME_ENVIRONMENT', doc => { doc.services.backend.environment.DATABASE_URL = 'postgresql://user:fixture@db.example/database'; }],
];

for (const [name, rule, mutate] of mutations) {
  test(name, () => {
    const document = original();
    mutate(document);
    assert.equal({ ...hardeningRules(document), ...networkRules(document) }[rule], false);
  });
}

test('Lokal, staging, dan produksi tidak boleh memakai project atau port lingkungan lain', () => {
  const documents = Object.fromEntries(deployments.map(({ file }) => [file, parse(readFileSync(new URL('../../../' + file, import.meta.url), 'utf8'))]));
  assert.ok(Object.values(deploymentRules(documents)).every(Boolean));
  documents['devsecops/infra/compose/docker-compose.staging.yml'].name = documents['devsecops/infra/compose/docker-compose.yml'].name;
  assert.equal(deploymentRules(documents).ENVIRONMENT_STAGING, false);
  documents['devsecops/infra/compose/docker-compose.prod.yml'].services.gateway.ports = ['127.0.0.1:8081:8080'];
  assert.equal(deploymentRules(documents).ENVIRONMENT_PROD, false);
});

test('Staging menolak backend lokal yang dapat dibangun ulang dan dipublikasikan', () => {
  const document = original();
  document.name = 'library-booking-staging';
  assert.equal(hardeningRules(document).LOCAL_BACKEND, false);
  assert.equal(networkRules(document).LOOPBACK_ONLY, false);
});
