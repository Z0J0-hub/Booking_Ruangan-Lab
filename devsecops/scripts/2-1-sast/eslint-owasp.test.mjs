import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, writeFileSync, rmSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { runSast } from './sast.mjs';
import { catalog, ruleMapping } from './owasp.mjs';

const cases = JSON.parse(readFileSync(new URL('../../security/2-1-sast/fixtures/scanner-cases.json', import.meta.url), 'utf8')).cases;

for (const rule of catalog.rules.filter(entry => entry.scanner === 'eslint')) {
  test(`ESLint ${rule.owasp.join(', ')} | ${rule.id} | positive and negative controls`, async t => {
    const root = mkdtempSync(path.join(os.tmpdir(), 'reservasi-eslint-owasp-'));
    t.after(() => {
      assert.equal(path.dirname(root), path.resolve(os.tmpdir()));
      assert.ok(path.basename(root).startsWith('reservasi-eslint-owasp-'));
      rmSync(root, { recursive: true, force: true });
    });
    const fixture = cases.find(entry => entry.scanner === 'eslint' && entry.rule === rule.id);
    assert.ok(fixture, 'Every active rule requires its own positive and negative control.');
    const file = path.join(root, 'fixture.tsx');
    writeFileSync(file, fixture.positive.replaceAll('BIDI_MARKER', String.fromCodePoint(0x202e)));
    const positive = await runSast({ root, files: ['fixture.tsx'], semgrep: false });
    assert.equal(positive.exitCode, 1);
    const finding = positive.findings.find(entry => entry.rule === rule.id);
    assert.ok(finding, `${rule.id} must detect its own positive control.`);
    assert.deepEqual(finding.owasp, ruleMapping('eslint', rule.id).owasp);
    assert.deepEqual(finding.cwe, rule.cwe);
    assert.equal(finding.mappingBasis, rule.basis);
    writeFileSync(file, fixture.negative);
    const negative = await runSast({ root, files: ['fixture.tsx'], semgrep: false });
    assert.equal(negative.exitCode, 0);
    assert.equal(negative.findings.length, 0);
  });
}
