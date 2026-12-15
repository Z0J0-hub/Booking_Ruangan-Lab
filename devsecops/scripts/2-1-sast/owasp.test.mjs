import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { securityConfig } from '../../config/eslint.security.config.js';
import { catalog, categories, engines, semgrepRules, validateMapping, ruleMapping, coverage } from './owasp.mjs';

test('OWASP policy maps every active scanner rule and provides both detector controls', () => {
  validateMapping(Object.keys(securityConfig[0].rules));
  assert.equal(categories.length, 10);
  assert.equal(catalog.rules.filter(rule => rule.scanner === 'eslint').length, 12);
  assert.equal(semgrepRules.length, 15);
  const cases = JSON.parse(readFileSync(new URL('../../security/2-1-sast/fixtures/scanner-cases.json', import.meta.url), 'utf8')).cases;
  assert.equal(cases.length, catalog.rules.length);
  assert.equal(new Set(cases.map(entry => `${entry.scanner}:${entry.rule}`)).size, cases.length);
  for (const rule of catalog.rules) {
    const example = cases.find(entry => entry.scanner === rule.scanner && entry.rule === rule.id);
    assert.ok(example?.positive && example?.negative);
    assert.notEqual(example.positive, example.negative);
  }
  assert.throws(() => ruleMapping('eslint', 'unmapped-rule'), /UNMAPPED_SAST_RULE/);
  assert.throws(() => validateMapping([...Object.keys(securityConfig[0].rules), 'new-rule-without-mapping']), /MAPPING_CONFIG_MISMATCH/);
});

test('OWASP coverage distinguishes missing rules, unrun engines and real zero findings', () => {
  const idle = coverage();
  assert.equal(idle.categories.find(entry => entry.category.startsWith('A01')).scanners.eslint.coverage, 'not-covered');
  assert.equal(idle.categories.find(entry => entry.category.startsWith('A05')).scanners.eslint.status, 'not-run');
  assert.equal(idle.categories.find(entry => entry.category.startsWith('A05')).scanners.eslint.findings, null);
  const findings = [
    { engine: engines.eslint, rule: 'no-eval', ...ruleMapping('eslint', 'no-eval') },
    { engine: engines.semgrep, rule: 'owasp2025-a10-empty-catch', ...ruleMapping('semgrep', 'owasp2025-a10-empty-catch') },
  ];
  const result = coverage(findings, { eslint: 'blocked', semgrep: 'blocked' });
  assert.equal(result.categories.find(entry => entry.category.startsWith('A05')).scanners.eslint.findings, 1);
  assert.equal(result.categories.find(entry => entry.category.startsWith('A05')).scanners.semgrep.findings, 0);
  assert.equal(result.categories.find(entry => entry.category.startsWith('A10')).scanners.semgrep.findings, 1);
  assert.ok(result.categories.find(entry => entry.category.startsWith('A10')).scanners.eslint.contextualRules.includes('security/detect-unsafe-regex'));
  assert.deepEqual(ruleMapping('semgrep', 'owasp2025-a04-disabled-tls').owasp, ['A04:2025 - Cryptographic Failures']);
  const failed = coverage(findings, { eslint: 'error', semgrep: 'not-selected' });
  assert.equal(failed.categories.find(entry => entry.category.startsWith('A05')).scanners.eslint.findings, null);
  assert.equal(failed.categories.find(entry => entry.category.startsWith('A05')).scanners.semgrep.findings, null);
});
