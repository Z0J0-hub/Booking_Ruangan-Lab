import test from 'node:test';
import assert from 'node:assert/strict';
import { loadSeverityManifest, evaluateScenario, assembleSeverityReport, targetLevels } from './severity-report.mjs';

const manifest = loadSeverityManifest();
const specimen = manifest.cases.find(item => item.primaryRule === 'no-eval' && item.targetSeverity === 'CRITICAL');
const file = 'apps/frontend/src/control.tsx';
const finding = { engine: 'ESLint security', rule: 'no-eval', file, line: 2, severity: 'error' };

test('severity plan contains all mapped rules, ten categories, five targets and both scanner observations', () => {
  const report = assembleSeverityReport(manifest);
  assert.equal(manifest.cases.length, 135);
  assert.equal(report.rows.length, 270);
  assert.equal(report.matrix.length, 50);
  assert.equal(report.status, 'NOT_RUN');
  assert.equal(report.severityClassificationSupported, false);
  assert.equal(report.severityVerification, 'NOT_SUPPORTED_BY_CURRENT_SCANNERS');
  for (const category of new Set(manifest.cases.map(item => item.category))) {
    assert.deepEqual([...new Set(manifest.cases.filter(item => item.category === category).map(item => item.targetSeverity))].sort(), [...targetLevels].sort());
  }
});

test('detector evidence distinguishes matches, misses, false positives, coverage gaps and scanner errors', () => {
  assert.equal(evaluateScenario(specimen, 'eslint', undefined, file).status, 'NOT_RUN');
  const detected = evaluateScenario(specimen, 'eslint', { status: 'blocked', exitCode: 1, findings: [finding] }, file);
  assert.equal(detected.status, 'DETECTED');
  assert.equal(detected.riskSeverityFromScanner, null);
  assert.equal(detected.targetSeverity, 'CRITICAL');
  assert.deepEqual(detected.scannerSeverity, ['error']);
  assert.equal(evaluateScenario(specimen, 'eslint', { status: 'passed', exitCode: 0, findings: [] }, file).status, 'MISSED');
  const safe = manifest.cases.find(item => item.primaryRule === 'no-eval' && item.targetSeverity === 'SAFE');
  assert.equal(evaluateScenario(safe, 'eslint', { status: 'passed', exitCode: 0, findings: [] }, file).status, 'SAFE_ACCEPTED');
  assert.equal(evaluateScenario(safe, 'eslint', { status: 'blocked', exitCode: 1, findings: [finding] }, file).status, 'FALSE_POSITIVE');
  const gap = manifest.cases.find(item => item.category === 'A01' && item.targetSeverity === 'HIGH');
  assert.equal(evaluateScenario(gap, 'eslint', { status: 'passed', exitCode: 0, findings: [] }, file).status, 'COVERAGE_GAP');
  assert.equal(evaluateScenario(specimen, 'eslint', { status: 'error', exitCode: 2, findings: [] }, file).status, 'ERROR');
  assert.equal(evaluateScenario(specimen, 'eslint', { status: 'blocked', exitCode: 1, findings: [{ ...finding, rule: 'unexpected-rule' }] }, file).status, 'UNEXPECTED_FINDING');
});

test('complete simulated detector matches cannot conceal coverage gaps or claim severity accuracy', () => {
  const files = Object.fromEntries(manifest.cases.map(item => [item.id, `apps/frontend/src/${item.id}.tsx`]));
  const results = Object.fromEntries(['eslint', 'semgrep'].map(scanner => [scanner, {
    status: 'blocked', exitCode: 1,
    findings: manifest.cases.filter(item => item.targetSeverity !== 'SAFE').flatMap(item => item.expectedRules[scanner].map(rule => ({
      rule, file: files[item.id], severity: 'error', line: 2,
    }))),
  }]));
  const report = assembleSeverityReport(manifest, results, files);
  assert.equal(report.detectionStatus, 'PASSED');
  assert.equal(report.coverageStatus, 'PARTIAL');
  assert.equal(report.status, 'PARTIAL');
  assert.equal(report.exitCode, 1);
  assert.ok(report.plannedGaps > 0);
  assert.equal(report.severityClassificationSupported, false);
  results.semgrep = { status: 'error', exitCode: 2, code: 'SCANNER_FAILED', findings: [] };
  const errored = assembleSeverityReport(manifest, results, files);
  assert.equal(errored.status, 'ERROR');
  assert.equal(errored.exitCode, 2);
});
