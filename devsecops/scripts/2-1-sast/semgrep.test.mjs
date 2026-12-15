import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync, rmSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { runSemgrep, categories, rules } from './semgrep.mjs';
import { ruleMapping } from './owasp.mjs';

test('real Semgrep detects representative fixtures for every OWASP 2025 category and accepts the negative control', (t) => {
  const runtime = fileURLToPath(new URL('../../../.runtime', import.meta.url)); mkdirSync(runtime, { recursive: true });
  const root = mkdtempSync(path.join(runtime, 'reservasi-owasp-'));
  t.after(() => { const relative = path.relative(runtime, root); assert.match(relative, /^reservasi-owasp-[^\\/]+$/); rmSync(root, { recursive: true, force: true }); });
  mkdirSync(path.join(root, 'apps/frontend/src'), { recursive: true });
  writeFileSync(path.join(root, '-scanner.config.js'), 'export const safe = true;');
  mkdirSync(path.join(root, 'apps/backend', 'node_modules', 'dependency'), { recursive: true });
  writeFileSync(path.join(root, 'apps/backend', 'node_modules', 'dependency', 'fixture.js'), 'eval("dependency fixture");');
  const file = path.join(root, 'apps/frontend/src', 'fixture.mjs');
  writeFileSync(file, readFileSync(new URL('../../security/2-1-sast/fixtures/vulnerable.txt', import.meta.url)));
  const blocked = runSemgrep({ root, files: ['apps/frontend/src/fixture.mjs', '-scanner.config.js'] });
  assert.equal(blocked.exitCode, 1, JSON.stringify(blocked));
  assert.deepEqual([...new Set(blocked.findings.flatMap((finding) => finding.owasp))].sort(), categories);
  assert.deepEqual([...new Set(blocked.findings.map((finding) => finding.rule))].sort(), rules.map((rule) => rule.id).sort());
  assert.equal(categories.length, 10);
  assert.ok(blocked.findings.every((finding) => !finding.file.includes('node_modules')));
  writeFileSync(file, readFileSync(new URL('../../security/2-1-sast/fixtures/safe.txt', import.meta.url)));
  const safe = runSemgrep({ root, files: ['apps/frontend/src/fixture.mjs', '-scanner.config.js'] }); assert.equal(safe.exitCode, 0, JSON.stringify(safe));
});

test('Semgrep OWASP categories | each rule detects its positive control and accepts its negative control', async t => {
  const runtime = fileURLToPath(new URL('../../../.runtime', import.meta.url));
  mkdirSync(runtime, { recursive: true });
  const root = mkdtempSync(path.join(runtime, 'reservasi-semgrep-cases-'));
  t.after(() => {
    assert.match(path.relative(runtime, root), /^reservasi-semgrep-cases-[^\\/]+$/);
    rmSync(root, { recursive: true, force: true });
  });
  const fixtures = JSON.parse(readFileSync(new URL('../../security/2-1-sast/fixtures/scanner-cases.json', import.meta.url), 'utf8')).cases;
  const files = rules.map((rule, index) => `apps/frontend/src/case-${index}.mjs`);
  mkdirSync(path.join(root, 'apps/frontend/src'), { recursive: true });
  const example = rule => {
    const fixture = fixtures.find(entry => entry.scanner === 'semgrep' && entry.rule === rule.id);
    assert.ok(fixture, `${rule.id} requires both controls.`);
    return fixture;
  };
  rules.forEach((rule, index) => writeFileSync(path.join(root, files[index]), example(rule).positive));
  const positive = runSemgrep({ root, files });
  assert.equal(positive.exitCode, 1, JSON.stringify({ code: positive.code, exitCode: positive.exitCode }));
  rules.forEach((rule, index) => writeFileSync(path.join(root, files[index]), example(rule).negative));
  const negative = runSemgrep({ root, files });
  assert.equal(negative.exitCode, 0, JSON.stringify({ code: negative.code, exitCode: negative.exitCode }));
  for (const [index, rule] of rules.entries()) {
    await t.test(`${rule.metadata.owasp.join(', ')} | ${rule.id}`, () => {
      const finding = positive.findings.find(entry => entry.rule === rule.id && entry.file === files[index]);
      assert.ok(finding, `${rule.id} must match its own fixture file.`);
      assert.deepEqual(finding.owasp, ruleMapping('semgrep', rule.id).owasp);
      assert.deepEqual(finding.cwe, rule.metadata.cwe);
      assert.equal(negative.findings.some(entry => entry.file === files[index]), false);
    });
  }
});
