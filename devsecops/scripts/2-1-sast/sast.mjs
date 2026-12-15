import { ESLint } from 'eslint';
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { securityConfig } from '../../config/eslint.security.config.js';
import { runSemgrep, coverage } from './semgrep.mjs';
import { catalog, ruleMapping, validateMapping } from './owasp.mjs';
import { classifyTarget, exclusions, excludedTargets, requiredGroups, selectTargets } from '../../config/sast-targets.mjs';

const projectRoot = fileURLToPath(new URL('../../..', import.meta.url));
const escape = (value) => String(value).replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;');
export async function runSast({ root = projectRoot, files, semgrep = true } = {}) {
  const directory = path.join(root, 'reports', 'sast');
  mkdirSync(directory, { recursive: true });
  const report = {
    status: 'error', exitCode: 2, tool: semgrep ? 'Semgrep CE 1.185.0 + ESLint security' : 'ESLint security',
    standard: 'OWASP Top 10:2025',
    scope: 'Selected JS/TS targets; ESLint security and Semgrep rules mapped to OWASP 2025 per scanner, including Semgrep intrafile taint; partial coverage, no SQL/RLS or whole-application assurance',
    scannedFiles: 0, findings: [], groups: {}, engines: { eslint: { status: 'not-run', scannedFiles: 0 }, semgrep: { status: semgrep ? 'not-run' : 'not-selected', scannedFiles: 0 } },
    inventory: { selected: [], scanned: [], excluded: [], exclusionRules: exclusions, failed: [] },
  };
  const save = () => {
    const mapping = coverage(report.findings, Object.fromEntries(Object.entries(report.engines).map(([name, engine]) => [name, engine.status])));
    writeFileSync(path.join(directory, 'summary.json'), JSON.stringify(report, null, 2) + '\n');
    writeFileSync(path.join(directory, 'findings.json'), JSON.stringify(report.findings, null, 2) + '\n');
    writeFileSync(path.join(directory, 'coverage.json'), JSON.stringify(mapping, null, 2) + '\n');
    writeFileSync(path.join(directory, 'policy.json'), JSON.stringify(catalog, null, 2) + '\n');
    writeFileSync(path.join(directory, 'groups.json'), JSON.stringify(report.groups, null, 2) + '\n');
    writeFileSync(path.join(directory, 'inventory.json'), JSON.stringify(report.inventory, null, 2) + '\n');
    writeFileSync(path.join(directory, 'summary.html'), '<!doctype html><meta charset="utf-8"><title>SAST OWASP 2025</title>' +
      `<h1>SAST: ${escape(report.status)}</h1><p>${escape(report.tool)}; ${report.scannedFiles} files; ${report.findings.length} findings.</p>` +
      '<h2>OWASP Top 10:2025 per scanner</h2><p>Partial coverage. Contextual mappings require review; categories without rules are not covered by that scanner.</p>' +
      '<table border="1"><tr><th>Category</th><th>ESLint: rules / status / findings</th><th>Semgrep: rules / status / findings</th></tr>' +
      mapping.categories.map(entry => `<tr><td>${escape(entry.category)}</td>` + ['eslint', 'semgrep'].map(scanner => {
        const item = entry.scanners[scanner];
        return `<td>${item.rules.length} / ${escape(item.coverage)} / ${escape(item.status)} / ${item.findings ?? 'not established'}</td>`;
      }).join('') + '</tr>').join('') + '</table>' +
      '<h2>Findings (sanitized)</h2><table border="1"><tr><th>Scanner</th><th>OWASP</th><th>CWE</th><th>Mapping basis</th><th>Rule</th><th>File</th><th>Line</th></tr>' +
      report.findings.map(finding => `<tr><td>${escape(finding.engine)}</td><td>${escape((finding.owasp || []).join(', '))}</td><td>${escape((finding.cwe || []).join(', '))}</td><td>${escape(finding.mappingBasis || 'scanner-error')}</td><td>${escape(finding.rule)}</td><td>${escape(finding.file)}</td><td>${finding.line}</td></tr>`).join('') + '</table>' +
      `<p>${escape(report.scope)}</p>`);
    writeFileSync(path.join(directory, 'summary.txt'),
      `SAST: ${report.status}; files=${report.scannedFiles}; findings=${report.findings.length}; exit=${report.exitCode}\n${report.scope}\n`);
  };
  save();
  try {
    validateMapping(Object.keys(securityConfig[0].rules));
    const selected = selectTargets(root, files);
    report.inventory.selected = selected;
    report.inventory.excluded = excludedTargets(root, selected);
    for (const group of requiredGroups) {
      report.groups[group] = { status: 'pending', files: selected.filter(name => classifyTarget(name) === group), findings: 0 };
    }
    if (!files && requiredGroups.some(group => report.groups[group].files.length === 0)) throw new Error('REQUIRED_SAST_GROUP_EMPTY');
    const scanner = new ESLint({ cwd: root, overrideConfigFile: true, overrideConfig: securityConfig, errorOnUnmatchedPattern: false });
    const results = await scanner.lintFiles(selected);
    if (results.length === 0) throw new Error('EMPTY_SCAN');
    report.scannedFiles = results.length;
    report.inventory.scanned = results.map(result => path.relative(root, result.filePath).replaceAll('\\', '/')).sort();
    report.inventory.failed = results.filter(result => result.fatalErrorCount > 0).map(result => path.relative(root, result.filePath).replaceAll('\\', '/'));
    if (JSON.stringify(report.inventory.scanned) !== JSON.stringify(selected)) throw new Error('INCOMPLETE_ESLINT_SCAN');
    const parseError = results.some((result) => result.fatalErrorCount > 0);
    report.findings = results.flatMap((result) => result.messages.map((finding) => ({
      engine: 'ESLint security',
      file: path.relative(root, result.filePath).replaceAll('\\', '/'),
      rule: finding.ruleId || 'parse-error', line: finding.line || 1,
      severity: finding.severity === 2 ? 'error' : 'warning',
      ...(finding.ruleId ? ruleMapping('eslint', finding.ruleId) : {}),
    })));
    // No raw source, message text, or matched credential is written to artifacts.
    report.exitCode = parseError ? 2 : report.findings.length ? 1 : 0;
    report.status = report.exitCode === 2 ? 'error' : report.exitCode === 1 ? 'blocked' : 'passed';
    report.engines.eslint = { status: report.status, scannedFiles: results.length };
    if (semgrep && !parseError) {
      const additional = runSemgrep({ root, files: selected });
      report.engines.semgrep = { status: additional.status, scannedFiles: additional.scannedFiles, version: additional.version };
      report.findings.push(...additional.findings);
      report.exitCode = additional.exitCode === 2 ? 2 : report.findings.length ? 1 : 0;
      report.status = report.exitCode === 2 ? 'error' : report.exitCode === 1 ? 'blocked' : 'passed';
      if (additional.code) report.code = additional.code;
      if (additional.exitCode === 2) report.inventory.failed = selected;
    }
  } catch (error) {
    report.status = 'error';
    report.exitCode = 2;
    report.code = /^[A-Z_]+$/.test(error.message) ? error.message : 'SCANNER_OR_CONFIG_ERROR';
    report.engines.eslint = { status: 'error', scannedFiles: report.scannedFiles };
  }
  for (const group of Object.values(report.groups)) {
    group.findings = report.findings.filter(finding => group.files.includes(finding.file)).length;
    group.status = report.exitCode === 2 ? 'error' : group.findings ? 'blocked' : group.files.length ? 'passed' : 'not-selected';
  }
  save();
  return report;
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  const result = await runSast();
  console.log(`SAST: ${result.status}; files=${result.scannedFiles}; findings=${result.findings.length}; exit=${result.exitCode}. Reports: reports/sast/`);
  process.exitCode = result.exitCode;
}
