import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { secretConsole } from './console.mjs';

test('secret console identifies rule and location while excluding values, source, and raw scanner diagnostics', () => {
  const marker = randomUUID();
  const output = secretConsole({ status: 'blocked', scannedFiles: 12, Secret: marker, message: marker, stderr: marker,
    findings: [{ file: 'apps/frontend/src/auth.ts', line: 20, rule: 'hardcoded-sensitive-assignment', Secret: marker, Match: marker, code: marker }] });
  assert.ok(output.includes('apps/frontend/src/auth.ts:20')); assert.ok(output.includes('hardcoded-sensitive-assignment'));
  assert.ok(output.includes('DITOLAK')); assert.ok(output.includes('environment server'));
  assert.ok(output.includes('rotasi')); assert.equal(output.includes(marker), false);
  assert.ok(secretConsole({ status: 'passed', findings: [], scannedFiles: 12 }).includes('LOLOS'));
  assert.ok(secretConsole({ status: 'error', findings: [], message: marker }).includes('ERROR'));
});

test('secret console bounds findings and strips control characters from location metadata', () => {
  const output = secretConsole({ status: 'blocked', findings: Array.from({ length: 25 }, () => ({ file: 'apps/frontend/src/a\nINJECT.ts', line: 1, rule: 'rule\u001b' })) });
  assert.equal(output.includes('\nINJECT'), false); assert.equal(output.includes('\u001b'), false);
  assert.ok(output.includes('5 temuan lain'));
  assert.equal(output.split('\n').filter(line => line.startsWith('- ')).length, 20);
});
