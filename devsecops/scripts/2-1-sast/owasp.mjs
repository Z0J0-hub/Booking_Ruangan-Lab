import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { parse } from 'yaml';

export const catalog = JSON.parse(readFileSync(new URL('../../security/2-1-sast/owasp-2025-mapping.json', import.meta.url), 'utf8'));
export const semgrepConfig = fileURLToPath(new URL('../../security/2-1-sast/owasp-2025.yaml', import.meta.url));
export const semgrepRules = parse(readFileSync(semgrepConfig, 'utf8')).rules;
export const categories = catalog.categories.map(category => category.name);
export const engines = { eslint: 'ESLint security', semgrep: 'Semgrep CE' };

export function ruleMapping(scanner, rule) {
  const entry = catalog.rules.find(item => item.scanner === scanner && item.id === rule);
  if (!entry) throw new Error('UNMAPPED_SAST_RULE');
  return { owasp: entry.owasp.map(id => catalog.categories.find(category => category.id === id).name),
    cwe: entry.cwe, mappingBasis: entry.basis };
}

export function validateMapping(eslintRules) {
  const identifiers = catalog.categories.map(category => category.id);
  if (identifiers.length !== 10 || new Set(identifiers).size !== 10 || catalog.standard !== 'OWASP Top 10:2025') throw new Error('INVALID_OWASP_CATEGORIES');
  if (new Set(catalog.rules.map(rule => `${rule.scanner}:${rule.id}`)).size !== catalog.rules.length) throw new Error('DUPLICATE_OWASP_RULE');
  for (const rule of catalog.rules) {
    if (!engines[rule.scanner] || !rule.owasp.length || rule.owasp.some(id => !identifiers.includes(id)) || !rule.cwe.length || !['cwe', 'contextual'].includes(rule.basis)) throw new Error('INVALID_OWASP_MAPPING');
  }
  const equal = (a, b) => JSON.stringify([...a].sort()) === JSON.stringify([...b].sort());
  if (!equal(eslintRules, catalog.rules.filter(rule => rule.scanner === 'eslint').map(rule => rule.id)) ||
      !equal(semgrepRules.map(rule => rule.id), catalog.rules.filter(rule => rule.scanner === 'semgrep').map(rule => rule.id))) throw new Error('SAST_MAPPING_CONFIG_MISMATCH');
  for (const rule of semgrepRules) {
    const mapped = ruleMapping('semgrep', rule.id);
    if (!equal(mapped.owasp, rule.metadata.owasp) || !equal(mapped.cwe, rule.metadata.cwe)) throw new Error('SEMGREP_MAPPING_MISMATCH');
  }
}

export function coverage(findings = [], states = {}) {
  return { standard: catalog.standard, source: catalog.source,
    limitation: catalog.interpretation + ' Pemeriksaan JS/TS sebagian; SQL/RLS, deployment, dependency dan jaminan lintas file diperiksa terpisah.',
    categories: catalog.categories.map(category => {
      const selected = catalog.rules.filter(rule => rule.owasp.includes(category.id));
      return { category: category.name, coverage: selected.length ? 'partial' : 'not-covered',
        rules: selected.map(rule => `${rule.scanner}:${rule.id}`),
        findings: findings.filter(finding => finding.owasp?.includes(category.name)).length,
        complementary: category.complementary,
        scanners: Object.fromEntries(Object.entries(engines).map(([scanner, engine]) => {
          const rules = selected.filter(rule => rule.scanner === scanner);
          const status = states[scanner] || 'not-run';
          const available = ['passed', 'blocked'].includes(status);
          return [scanner, { coverage: rules.length ? 'partial' : 'not-covered', status,
            rules: rules.map(rule => rule.id),
            contextualRules: rules.filter(rule => rule.basis === 'contextual').map(rule => rule.id),
            findings: rules.length && available ? findings.filter(finding => finding.engine === engine && finding.owasp?.includes(category.name)).length : null }];
        })) };
    }) };
}
