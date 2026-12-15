import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { catalog, engines } from './owasp.mjs';

export const projectRoot = fileURLToPath(new URL('../../../', import.meta.url));
export const fixtureRoot = fileURLToPath(new URL('../../security/2-1-sast/fixtures/', import.meta.url));
export const targetLevels = ['CRITICAL', 'HIGH', 'MEDIUM', 'LOW', 'SAFE'];
export const statusLabels = { NOT_RUN: 'Belum dijalankan', DETECTED: 'Terdeteksi', SAFE_ACCEPTED: 'Kontrol aman diterima',
  MISSED: 'Temuan yang diharapkan terlewat', FALSE_POSITIVE: 'Kontrol aman ditandai', COVERAGE_GAP: 'Belum tercakup',
  UNEXPECTED_FINDING: 'Temuan di luar ekspektasi', ERROR: 'Error scanner' };
const failureStatuses = ['MISSED', 'FALSE_POSITIVE', 'UNEXPECTED_FINDING'];
const completed = result => result && [0, 1].includes(result.exitCode) && ['passed', 'blocked'].includes(result.status);
const hash = value => createHash('sha256').update(value).digest('hex');

export function loadSeverityManifest() {
  const manifest = JSON.parse(readFileSync(path.join(fixtureRoot, 'severity-scenarios.json'), 'utf8'));
  if (manifest.standard !== catalog.standard || manifest.severityClassificationSupported !== false ||
      JSON.stringify(manifest.levels.map(level => level.id)) !== JSON.stringify(targetLevels)) throw new Error('INVALID_SEVERITY_POLICY');
  if (manifest.cases.length !== catalog.rules.length * targetLevels.length || new Set(manifest.cases.map(item => item.id)).size !== manifest.cases.length) throw new Error('INVALID_SEVERITY_CASE_COUNT');
  for (const rule of catalog.rules) {
    const cases = manifest.cases.filter(item => item.primaryScanner === rule.scanner && item.primaryRule === rule.id);
    if (JSON.stringify(cases.map(item => item.targetSeverity).sort()) !== JSON.stringify([...targetLevels].sort())) throw new Error('MISSING_SEVERITY_CONTROL');
    for (const item of cases) {
      if (!rule.owasp.includes(item.category) || item.severityValidated !== false || !item.assumptions.exposure || !item.assumptions.impact) throw new Error('INVALID_SCENARIO_CONTEXT');
      if (!/^severity\/[A-Z0-9]+\/[a-zA-Z0-9/-]+\/[a-z]+\.tsx$/.test(item.file)) throw new Error('UNSAFE_FIXTURE_PATH');
      if (item.file.split('/').some(segment => !segment) || typeof item.code !== 'string' || hash(item.code) !== item.sha256) throw new Error('FIXTURE_IDENTITY_MISMATCH');
      for (const scanner of Object.keys(engines)) {
        if (!Array.isArray(item.expectedRules[scanner]) || item.expectedRules[scanner].some(id => !catalog.rules.some(entry => entry.scanner === scanner && entry.id === id && entry.owasp.includes(item.category)))) throw new Error('INVALID_SCENARIO_EXPECTATION');
      }
      if (!item.expectedRules[rule.scanner].includes(rule.id)) throw new Error('PRIMARY_RULE_NOT_TESTED');
    }
  }
  return manifest;
}

export function evaluateScenario(item, scanner, result, runtimeFile) {
  const expected = item.expectedRules[scanner];
  const findings = (result?.findings || []).filter(finding => finding.file === runtimeFile);
  const actual = [...new Set(findings.map(finding => finding.rule))].sort();
  const missing = expected.filter(rule => !actual.includes(rule));
  const unexpected = actual.filter(rule => !expected.includes(rule));
  let status = 'NOT_RUN';
  if (result) {
    if (!completed(result)) status = 'ERROR';
    else if (item.targetSeverity === 'SAFE' && actual.length) status = 'FALSE_POSITIVE';
    else if (unexpected.length) status = 'UNEXPECTED_FINDING';
    else if (!expected.length) status = 'COVERAGE_GAP';
    else if (item.targetSeverity === 'SAFE') status = 'SAFE_ACCEPTED';
    else if (missing.length) status = 'MISSED';
    else status = 'DETECTED';
  }
  return { scenarioId: item.id, category: item.category, targetSeverity: item.targetSeverity, scanner,
    test: item.description, context: item.context, assumptions: item.assumptions, mappingBasis: item.mappingBasis,
    limitation: item.limitation, severityBasis: item.severityBasis, severityValidated: false,
    fixture: `severity-scenarios.json#${item.id}`, sha256: item.sha256,
    expectedBehavior: !expected.length ? 'Tidak ada aturan terpetakan untuk pola ini pada scanner ini.'
      : item.targetSeverity === 'SAFE' ? 'Tidak ada temuan dari scanner.' : 'Seluruh aturan yang diharapkan terdeteksi pada file skenario ini.',
    expectedRules: expected, detectedRules: actual, missingRules: item.targetSeverity === 'SAFE' ? [] : missing,
    unexpectedRules: unexpected, scannerSeverity: [...new Set(findings.map(finding => finding.severity))],
    riskSeverityFromScanner: null, status, scannerError: status === 'ERROR' ? result.code || 'SCANNER_FAILED' : null,
    findings: findings.map(finding => ({ rule: finding.rule, line: finding.line, severity: finding.severity,
      owasp: finding.owasp, cwe: finding.cwe, mappingBasis: finding.mappingBasis })) };
}

export function assembleSeverityReport(manifest, results = {}, runtimeFiles = {}, provenance = {}) {
  const rows = manifest.cases.flatMap(item => Object.keys(engines).map(scanner => evaluateScenario(item, scanner, results[scanner], runtimeFiles[item.id])));
  const counts = Object.fromEntries(Object.keys(statusLabels).map(status => [status, rows.filter(row => row.status === status).length]));
  const plannedGaps = rows.filter(row => !row.expectedRules.length).length;
  const failures = failureStatuses.reduce((sum, status) => sum + counts[status], 0);
  const pending = counts.NOT_RUN > 0;
  const status = counts.ERROR ? 'ERROR' : pending ? 'NOT_RUN' : failures ? 'FAILED' : plannedGaps ? 'PARTIAL' : 'PASSED';
  const matrix = catalog.categories.flatMap(category => manifest.levels.map(level => {
    const selected = rows.filter(row => row.category === category.id && row.targetSeverity === level.id);
    return { category: category.id, categoryName: category.name, targetSeverity: level.id,
      tests: [...new Set(selected.map(row => row.test))], scenarios: selected.length / 2,
      scanners: Object.fromEntries(Object.keys(engines).map(scanner => {
        const matches = selected.filter(row => row.scanner === scanner);
        return [scanner, { plannedGaps: matches.filter(row => !row.expectedRules.length).length,
          counts: Object.fromEntries(Object.keys(statusLabels).map(code => [code, matches.filter(row => row.status === code).length])) }];
      })) };
  }));
  return { standard: catalog.standard, ...provenance, status, exitCode: status === 'NOT_RUN' ? null : status === 'ERROR' ? 2 : status === 'PASSED' ? 0 : 1,
    detectionStatus: counts.ERROR ? 'ERROR' : pending ? 'NOT_RUN' : failures ? 'FAILED' : 'PASSED',
    coverageStatus: plannedGaps ? 'PARTIAL' : 'MAPPED_CASES_ONLY',
    severityVerification: 'NOT_SUPPORTED_BY_CURRENT_SCANNERS', severityClassificationSupported: false,
    severityMeaning: manifest.severityMeaning, proofScope: manifest.proofScope,
    assumptionsValidated: false, categories: catalog.categories.length, targetLevels: manifest.levels,
    fixtureCount: manifest.cases.length, scannerObservations: rows.length, plannedGaps, counts, matrix, rows };
}

const escapeHtml = value => String(value ?? '').replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;').replaceAll("'", '&#39;');
const formatCounts = item => {
  const visible = Object.entries(item.counts).filter(([key, value]) => value && key !== 'COVERAGE_GAP');
  if (!visible.length || item.plannedGaps && visible.every(([key]) => key === 'NOT_RUN')) return '—';
  return visible.map(([key, value]) => `${statusLabels[key]}: ${value}`).join('; ');
};
const fileConditions = {
  A01: ['Kode browser memanggil API admin Supabase.', 'Kode memakai API pengguna biasa.'],
  A02: ['CORS menerima origin bebas sekaligus mengizinkan credential.', 'CORS memakai origin yang dibatasi.'],
  A03: ['Kode membuat Buffer dengan konstruktor lama.', 'Kode memakai Buffer.from atau Buffer.alloc.'],
  A04: ['Kode memuat MD5/SHA1, pematian verifikasi TLS, atau API angka acak lama.', 'Kode pembanding memakai SHA256, verifikasi TLS aktif, atau randomBytes.'],
  A05: ['Kode memuat evaluasi teks, perintah shell dinamis, atau penyisipan HTML mentah.', 'Kode pembanding memakai parsing data, pemanggilan tanpa shell, atau keluaran teks.'],
  A06: ['Keputusan admin memakai role dari input pengguna.', 'Keputusan admin memakai profil pembanding yang dianggap terverifikasi.'],
  A07: ['Kode hanya membaca JWT atau mengabaikan masa berlakunya.', 'Kode memanggil verifikasi JWT tanpa melewati kedaluwarsa.'],
  A08: ['Kode memuat modul/deserialisasi dari input atau karakter penyamar tampilan.', 'Kode memakai modul/payload pembanding tetap atau teks biasa.'],
  A09: ['Kode menulis password atau header autentikasi ke log.', 'Kode hanya mencatat nama kejadian tanpa credential.'],
  A10: ['Kode memuat catch kosong, sukses saat gagal, regex berisiko, atau flag Buffer lama.', 'Kode pembanding meneruskan error/menolak akses, memakai regex sederhana, atau tanpa flag lama.'],
};
const severityContexts = {
  CRITICAL: 'Asumsi: dapat diakses tanpa login; dampak ke banyak pengguna atau operasi inti.',
  HIGH: 'Asumsi: dapat diakses akun biasa; dampak ke data penting layanan.',
  MEDIUM: 'Asumsi: membutuhkan akun/prasyarat tertentu; dampak ke sebagian data atau fungsi.',
  LOW: 'Asumsi: lingkungan terbatas, data sintetis, dan dampak kecil.',
};
const describeTest = (category, level) => level === 'SAFE'
  ? `Kondisi: ${fileConditions[category][1]}\nUji: pindai file pembanding dan periksa bahwa scanner tidak memberi temuan.`
  : `Kondisi: ${fileConditions[category][0]} ${severityContexts[level]}\nUji: pindai file tanpa menjalankan kodenya, lalu cocokkan temuan dengan ID aturan yang diharapkan.`;
const descriptionHtml = (category, level) => escapeHtml(describeTest(category, level)).replaceAll('\n', '<br>');
const csv = value => {
  let text = String(value ?? '').replaceAll('"', '""');
  if (/^[=+@\-\t\r]/.test(text)) text = "'" + text;
  return '"' + text + '"';
};

export function writeSeverityReport(report, directory) {
  const summary = `${report.status}; deteksi=${report.detectionStatus}; cakupan=${report.coverageStatus}; fixture=${report.fixtureCount}; observasi=${report.scannerObservations}`;
  writeFileSync(path.join(directory, 'summary.json'), JSON.stringify(report, null, 2) + '\n');
  writeFileSync(path.join(directory, 'summary.txt'), summary + '\n' + report.severityMeaning + '\n' + report.proofScope + '\n');
  const headers = ['category', 'targetSeverity', 'scanner', 'scenarioId', 'test', 'expectedBehavior', 'expectedRules', 'detectedRules', 'scannerSeverity', 'status', 'fixture'];
  const table = [headers, ...report.rows.map(row => headers.map(key => Array.isArray(row[key]) ? row[key].join('; ') : row[key]))];
  writeFileSync(path.join(directory, 'details.csv'), table.map(row => row.map(csv).join(',')).join('\n') + '\n');
  writeFileSync(path.join(directory, 'matrix.json'), JSON.stringify(report.matrix, null, 2) + '\n');
  let markdown = '# Bukti uji SAST OWASP: kategori dan target severity\n\n' + summary + '\n\n' + report.severityMeaning + '\n\n' + report.proofScope + '\n\n';
  markdown += '| Kategori | Target | Skenario | ESLint | Semgrep |\n|---|---|---|---|---|\n';
  for (const item of report.matrix) markdown += `| ${item.categoryName} | ${item.targetSeverity} | ${item.scenarios} | ${formatCounts(item.scanners.eslint)} | ${formatCounts(item.scanners.semgrep)} |\n`;
  writeFileSync(path.join(directory, 'summary.md'), markdown);
  let html = '<!doctype html><html lang="id"><meta charset="utf-8"><title>Uji SAST OWASP per target severity</title><style>body{font:15px system-ui;margin:24px;color:#182430}table{border-collapse:collapse;width:100%;margin:18px 0}th,td{border:1px solid #ccd4dc;padding:8px;text-align:left;vertical-align:top}th{background:#eef3f7}code{overflow-wrap:anywhere}details{margin:16px 0}.notice{padding:14px;background:#fff2cb}h1{font-size:24px}</style><body><h1>Uji SAST OWASP per target severity</h1>';
  html += `<p>${escapeHtml(summary)}</p><div class="notice"><p>${escapeHtml(report.severityMeaning)}</p><p>${escapeHtml(report.proofScope)}</p><p>Severity dari scanner belum diklasifikasikan menjadi Low–Critical. Aman adalah kontrol negatif. Status NOT_RUN berarti belum ada bukti eksekusi.</p></div>`;
  html += '<h2>Ringkasan 10 kategori × 5 target</h2><table><tr><th>Kategori OWASP</th><th>Target severity</th><th>Test yang dilakukan</th><th>ESLint</th><th>Semgrep</th></tr>';
  for (const category of catalog.categories) {
    const items = report.matrix.filter(item => item.category === category.id);
    html += '<tbody>';
    for (const [index, item] of items.entries()) html += `<tr>${index === 0 ? `<th rowspan="${items.length}" scope="rowgroup">${escapeHtml(category.name)}</th>` : ''}<td>${escapeHtml(item.targetSeverity === 'SAFE' ? 'Aman' : item.targetSeverity)}</td><td>${descriptionHtml(item.category, item.targetSeverity)}</td><td>${escapeHtml(formatCounts(item.scanners.eslint))}</td><td>${escapeHtml(formatCounts(item.scanners.semgrep))}</td></tr>`;
    html += '</tbody>';
  }
  html += '</table><h2>Rincian per kategori, file dan scanner</h2>';
  for (const category of catalog.categories) {
    html += `<details><summary>${escapeHtml(category.name)}</summary><table><tr><th>Skenario/target</th><th>Test dan asumsi</th><th>Scanner</th><th>Ekspektasi</th><th>Hasil aktual</th><th>Status</th><th>File</th></tr>`;
    for (const row of report.rows.filter(item => item.category === category.id)) html += `<tr><td>${escapeHtml(row.scenarioId)}<br>${escapeHtml(row.targetSeverity === 'SAFE' ? 'Aman' : row.targetSeverity)}</td><td>${descriptionHtml(row.category, row.targetSeverity)}<br>Aturan contoh: ${escapeHtml(row.primaryRule || row.expectedRules.join(', ') || '—')}</td><td>${escapeHtml(row.scanner)}</td><td>${escapeHtml(row.expectedRules.length ? row.expectedBehavior : '—')}<br>${escapeHtml(row.expectedRules.join(', '))}</td><td>${escapeHtml(row.detectedRules.join(', ') || '—')}<br>Level aturan: ${escapeHtml(row.scannerSeverity.join(', ') || '—')}<br>${escapeHtml(row.scannerError || '')}</td><td>${escapeHtml(row.status === 'COVERAGE_GAP' ? '—' : statusLabels[row.status])}</td><td><code>${escapeHtml(row.fixture)}</code></td></tr>`;
    html += '</table></details>';
  }
  writeFileSync(path.join(directory, 'summary.html'), html + '</body></html>');
}
