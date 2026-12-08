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
  const source = path.join(root, 'source'); mkdirSync(path.join(source, 'dist'), { recursive: true });
  mkdirSync(path.join(source, 'frontend'));
  writeFileSync(path.join(source, 'dist', 'index.html'), '<html>PR output</html>');
  writeFileSync(path.join(source, 'frontend', 'Dockerfile'), 'FROM alpine\nRUN untrusted-command');
  mkdirSync(path.join(root, 'frontend'));
  for (const name of ['Dockerfile', 'nginx.conf', 'nginx-main.conf']) copyFileSync(new URL(`../../frontend/${name}`, import.meta.url), path.join(root, 'frontend', name));
  const provenance = { merge: 'a'.repeat(40), scannerRevision: 'b'.repeat(40) };
  mkdirSync(path.join(source, 'reports', 'build'), { recursive: true });
  writeFileSync(path.join(source, 'reports', 'build', 'summary.json'), JSON.stringify({ ...provenance, status: 'passed', exitCode: 0 }));
  return { source, trustedRoot: root, provenance };
}

test('image context includes PR dist and trusted runtime only; never executes PR Dockerfile', t => {
  const f = fixture(t); const destination = path.join(f.trustedRoot, 'context'); mkdirSync(destination);
  stageImageContext(f.source, destination, f.trustedRoot);
  const dockerfile = readFileSync(path.join(destination, 'Dockerfile'), 'utf8');
  assert.ok(dockerfile.startsWith('FROM ghcr.io/nginx/nginx-unprivileged:'));
  assert.ok(dockerfile.includes('COPY dist /usr/share/nginx/html'));
  assert.ok(!dockerfile.includes('untrusted-command'));
  assert.deepEqual(readdirSync(destination).sort(), ['Dockerfile', 'dist', 'frontend']);
  assert.equal(readFileSync(path.join(destination, 'dist', 'index.html'), 'utf8'), '<html>PR output</html>');
  symlinkSync(path.join(f.source, 'dist'), path.join(f.source, 'dist', 'escape'), 'junction');
  const rejected = path.join(f.trustedRoot, 'rejected'); mkdirSync(rejected);
  assert.throws(() => stageImageContext(f.source, rejected, f.trustedRoot), /UNSAFE_IMAGE_BUILD_OUTPUT/);
});

test('SSR context contains the complete Node server output and a trusted runtime; symlinks are rejected', t => {
  const f = fixture(t);
  mkdirSync(path.join(f.source, '.output', 'server'), { recursive: true });
  writeFileSync(path.join(f.source, '.output', 'server', 'index.mjs'), 'export const built = true;');
  copyFileSync(new URL('../../frontend/Dockerfile.runtime', import.meta.url), path.join(f.trustedRoot, 'frontend', 'Dockerfile.runtime'));
  const context = path.join(f.trustedRoot, 'ssr-context'); mkdirSync(context);
  stageImageContext(f.source, context, f.trustedRoot);
  assert.ok(readFileSync(path.join(context, 'Dockerfile'), 'utf8').startsWith('FROM node:24-alpine@sha256:'));
  assert.ok(readFileSync(path.join(context, '.output', 'server', 'index.mjs'), 'utf8').includes('built'));
  assert.equal(readdirSync(context).includes('dist'), false);
  symlinkSync(path.join(f.source, 'dist'), path.join(f.source, '.output', 'escape'), 'junction');
  const rejected = path.join(f.trustedRoot, 'ssr-rejected'); mkdirSync(rejected);
  assert.throws(() => stageImageContext(f.source, rejected, f.trustedRoot), /UNSAFE_IMAGE_BUILD_OUTPUT/);
});

test('exact exported image is scanned, blocking/error decisions preserved, and temporary image/context cleaned', t => {
  const f = fixture(t); const calls = [];
  const execute = (binary, args, options) => {
    calls.push(args);
    assert.equal(options.env.STRIDE_DATABASE_URL, undefined);
    if (args[0] === 'image' && args[1] === 'save') writeFileSync(args[3], 'exact-image-bytes');
    return { status: 0, stdout: args[0] === 'info' ? 'linux\n' : args[1] === 'inspect' ? `sha256:${'c'.repeat(64)}\n` : '' };
  };
  for (const [status, exitCode] of [['passed', 0], ['blocked', 1], ['error', 2]]) {
    const result = runPrImage({ ...f, execute, scanner: (mode, options) => {
      assert.equal(mode, 'image');
      assert.equal(readFileSync(options.imageArchive, 'utf8'), 'exact-image-bytes');
      return { status, exitCode, checks: 30, findings: [] };
    } });
    assert.equal(result.status, status); assert.equal(result.exitCode, exitCode);
    assert.match(result.archiveSha256, /^[a-f0-9]{64}$/);
    assert.deepEqual(readdirSync(path.join(f.trustedRoot, '.runtime', 'images')), []);
  }
  assert.equal(calls.filter(args => args[0] === 'image' && args[1] === 'rm').length, 3);
  const results = Object.fromEntries(checks.map(name => [name, { status: 'passed', exitCode: 0 }]));
  delete results.image; assert.equal(checksComplete(results), false);
});

test('missing/mismatched prior build and unavailable engine fail without running a build', t => {
  const f = fixture(t); let calls = 0;
  const unavailable = () => { calls++; return { status: 1, stdout: '' }; };
  const offline = runPrImage({ ...f, execute: unavailable });
  assert.equal(offline.code, 'DOCKER_ENGINE_UNAVAILABLE'); assert.equal(offline.exitCode, 2); assert.equal(calls, 1);
  const mismatch = runPrImage({ ...f, provenance: { ...f.provenance, merge: 'd'.repeat(40) }, execute: unavailable });
  assert.equal(mismatch.code, 'PR_IMAGE_REQUIRES_MATCHING_BUILD'); assert.equal(calls, 1);
});
