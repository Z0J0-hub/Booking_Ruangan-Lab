import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, copyFileSync, readdirSync, rmSync, symlinkSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { runPrImage, stageImageContext } from './image.mjs';
import { checksComplete, checks } from '../pr/check.mjs';

function fixture(t) {
  const root = mkdtempSync(path.join(os.tmpdir(), 'pr-image-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const source = path.join(root, 'source'); mkdirSync(path.join(source, 'apps/frontend/dist'), { recursive: true });
  mkdirSync(path.join(source, 'apps/frontend'), { recursive: true });
  writeFileSync(path.join(source, 'apps/frontend/dist', 'index.html'), '<html>PR output</html>');
  writeFileSync(path.join(source, 'apps/frontend', 'Dockerfile'), 'FROM alpine\nRUN untrusted-command');
  mkdirSync(path.join(root, 'apps/frontend/nginx'), { recursive: true });
  for (const name of ['Dockerfile', 'nginx.conf', 'nginx-main.conf', 'nginx-gateway.conf', 'start-policy.sh']) copyFileSync(new URL(`../../../apps/frontend/${name.endsWith('.conf') ? 'nginx/' + name : name}`, import.meta.url), path.join(root, 'apps/frontend', name.endsWith('.conf') ? 'nginx/' + name : name));
  mkdirSync(path.join(source, 'apps/backend/src'), { recursive: true });
  mkdirSync(path.join(root, 'apps/backend'), { recursive: true });
  copyFileSync(new URL('../../../apps/backend/Dockerfile.distroless', import.meta.url), path.join(root, 'apps/backend/Dockerfile.distroless'));
  for (const name of ['package.json', 'package-lock.json', 'src/server.mjs']) {
    writeFileSync(path.join(source, 'apps/backend', name), '{}');
  }
  writeFileSync(path.join(source, 'apps/backend/Dockerfile.distroless'), 'FROM alpine\nRUN untrusted-command');
  const provenance = { merge: 'a'.repeat(40), scannerRevision: 'b'.repeat(40) };
  mkdirSync(path.join(source, 'reports', 'build'), { recursive: true });
  writeFileSync(path.join(source, 'reports', 'build', 'summary.json'), JSON.stringify({ ...provenance, status: 'passed', exitCode: 0, backendTests: 'passed' }));
  return { source, trustedRoot: root, provenance };
}

test('image context includes PR dist and trusted runtime only; never executes PR Dockerfile', t => {
  const f = fixture(t); const destination = path.join(f.trustedRoot, 'context'); mkdirSync(destination);
  stageImageContext(f.source, destination, f.trustedRoot);
  const dockerfile = readFileSync(path.join(destination, 'Dockerfile'), 'utf8');
  assert.ok(dockerfile.startsWith('FROM ghcr.io/nginx/nginx-unprivileged:'));
  assert.ok(dockerfile.includes('COPY dist /usr/share/nginx/html'));
  assert.ok(!dockerfile.includes('untrusted-command'));
  assert.deepEqual(readdirSync(destination).sort(), ['Dockerfile', 'apps', 'dist']);
  assert.equal(readFileSync(path.join(destination, 'dist', 'index.html'), 'utf8'), '<html>PR output</html>');
  symlinkSync(path.join(f.source, 'apps/frontend/dist'), path.join(f.source, 'apps/frontend/dist', 'escape'), 'junction');
  const rejected = path.join(f.trustedRoot, 'rejected'); mkdirSync(rejected);
  assert.throws(() => stageImageContext(f.source, rejected, f.trustedRoot), /UNSAFE_IMAGE_BUILD_OUTPUT/);
});

test('runtime context permits only the reviewed package patch and rejects arbitrary RUN commands', t => {
  const f = fixture(t);
  const file = path.join(f.trustedRoot, 'apps/frontend', 'Dockerfile');
  writeFileSync(file, readFileSync(file, 'utf8').replace('USER 0:0', 'USER 0:0\nRUN echo unexpected-command'));
  const destination = path.join(f.trustedRoot, 'unsafe-context'); mkdirSync(destination);
  assert.throws(() => stageImageContext(f.source, destination, f.trustedRoot), /INVALID_TRUSTED_RUNTIME_DOCKERFILE/);
});

test('exact exported image is scanned, blocking/error decisions preserved, and temporary image/context cleaned', async t => {
  const f = fixture(t); const calls = [];
  const execute = (binary, args, options) => {
    calls.push(args);
    assert.equal(options.env.STRIDE_DATABASE_URL, undefined);
    if (args[0] === 'build' && path.basename(args[3]) === 'backend') {
      assert.deepEqual(readdirSync(args[3]).sort(), ['Dockerfile', 'package-lock.json', 'package.json', 'src']);
      assert.match(readFileSync(path.join(args[3], 'Dockerfile'), 'utf8'), /^FROM gcr\.io\/distroless\/nodejs24-debian13:/m);
    }
    if (args[0] === 'image' && args[1] === 'save') {
      assert.equal(args[4], `sha256:${'c'.repeat(64)}`);
      writeFileSync(args[3], 'exact-image-bytes');
    }
    return { status: 0, stdout: args[0] === 'info' ? 'linux\n' : args[1] === 'inspect' ? `sha256:${'c'.repeat(64)}\n` : '' };
  };
  for (const [status, exitCode] of [['passed', 0], ['blocked', 1], ['error', 2]]) {
    let runtimeCalls = 0;
    const result = await runPrImage({ ...f, execute, verifier: async ({ images }) => {
      runtimeCalls++;
      assert.equal(images.frontend.imageId, `sha256:${'c'.repeat(64)}`);
      assert.equal(images.backend.imageId, `sha256:${'c'.repeat(64)}`);
      return { exitCode: 0 };
    }, scanner: (mode, options) => {
      assert.equal(mode, 'image');
      assert.equal(readFileSync(options.imageArchive, 'utf8'), 'exact-image-bytes');
      return path.basename(options.imageArchive) === 'backend.tar'
        ? { status, exitCode, checks: 30, findings: [] }
        : { status: 'passed', exitCode: 0, checks: 30, findings: [] };
    } });
    assert.equal(result.status, status); assert.equal(result.exitCode, exitCode);
    assert.equal(runtimeCalls, exitCode === 0 ? 1 : 0);
    assert.match(result.images.frontend.archiveSha256, /^[a-f0-9]{64}$/);
    assert.match(result.images.backend.archiveSha256, /^[a-f0-9]{64}$/);
    assert.deepEqual(readdirSync(path.join(f.trustedRoot, '.runtime', 'images')), []);
  }
  assert.equal(calls.filter(args => args[0] === 'image' && args[1] === 'rm').length, 6);
  const results = Object.fromEntries(checks.map(name => [name, { status: 'passed', exitCode: 0 }]));
  delete results.image; assert.equal(checksComplete(results), false);
});

test('missing/mismatched prior build and unavailable engine fail without running a build', async t => {
  const f = fixture(t); let calls = 0;
  const unavailable = () => { calls++; return { status: 1, stdout: '' }; };
  const offline = await runPrImage({ ...f, execute: unavailable });
  assert.equal(offline.code, 'DOCKER_ENGINE_UNAVAILABLE'); assert.equal(offline.exitCode, 2); assert.equal(calls, 1);
  const mismatch = await runPrImage({ ...f, provenance: { ...f.provenance, merge: 'd'.repeat(40) }, execute: unavailable });
  assert.equal(mismatch.code, 'PR_IMAGE_REQUIRES_MATCHING_BUILD'); assert.equal(calls, 1);
});

test('a clean image cannot pass when runtime segmentation fails or cannot be verified', async t => {
  const f = fixture(t);
  const execute = (_binary, args) => {
    if (args[0] === 'image' && args[1] === 'save') writeFileSync(args[3], 'image');
    return { status: 0, stdout: args[0] === 'info' ? 'linux' : args[1] === 'inspect' ? `sha256:${'c'.repeat(64)}` : '' };
  };
  for (const exitCode of [1, 2]) {
    const result = await runPrImage({ ...f, execute, scanner: () => ({ status: 'passed', exitCode: 0, checks: 1, findings: [] }),
      verifier: async () => ({ exitCode, code: 'SEGMENTATION_RUNTIME_FAILED' }) });
    assert.equal(result.exitCode, exitCode);
    assert.equal(result.status, exitCode === 1 ? 'blocked' : 'error');
    assert.equal(result.code, 'SEGMENTATION_RUNTIME_FAILED');
    assert.deepEqual(readdirSync(path.join(f.trustedRoot, '.runtime', 'images')), []);
  }
});
