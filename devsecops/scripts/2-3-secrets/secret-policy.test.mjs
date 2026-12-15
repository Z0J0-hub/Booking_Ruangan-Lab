import test from 'node:test';
import assert from 'node:assert/strict';
import { sensitiveFile } from './secret-policy.mjs';
test('sensitive files are denied even when force-added; public templates and CA remain allowed', () => {
  for (const name of ['.env', 'apps/backend/.env.production', '.secrets/api.txt', '.jenkins-auth.local.json', '.npmrc', 'private/server.pem', 'id_ed25519', 'credentials.json', '.aws/credentials', '.runtime/images/image.tar']) assert.equal(sensitiveFile(name), true, name);
  const publicCertificate = ['security', 'certificates', 'prod-ca-2021.crt'].join('/');
  const allowed = ['.env.example', publicCertificate,
    ['scripts', 'ci', 'secrets.mjs'].join('/'),
    ['scripts', 'jenkins', 'credentials.mjs'].join('/'), 'id_ed25519.pub'];
  for (const name of allowed) assert.equal(sensitiveFile(name), false, name);
});
